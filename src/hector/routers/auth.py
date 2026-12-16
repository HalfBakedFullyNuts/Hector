"""Authentication and user management endpoints."""

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from hector.auth.dependencies import (
    TOKEN_REVOKED_DETAIL,
    CurrentUser,
    is_token_revoked,
    optional_bearer_scheme,
)
from hector.auth.jwt import (
    TokenPayload,
    create_token_pair,
    decode_token_allow_expired,
    verify_token,
)
from hector.auth.password import hash_password, verify_password
from hector.config import get_settings
from hector.database import get_db
from hector.models.password_reset_token import PasswordResetToken
from hector.models.revoked_token import RevokedToken
from hector.models.user import User
from hector.schemas.auth import (
    ForgotPasswordRequest,
    LogoutRequest,
    ResetPasswordRequest,
    TokenRefreshRequest,
    TokenResponse,
    UserLoginRequest,
    UserProfileUpdate,
    UserRegisterRequest,
    UserResponse,
)
from hector.services.rate_limit import get_login_limiter

router = APIRouter(prefix="/auth", tags=["auth"])


async def _revoke(db: AsyncSession, payload: TokenPayload) -> bool:
    """Add the token's jti to the denylist (T-207).

    Returns True when this call revoked the token, False when it was already revoked.
    Legacy tokens without a jti cannot be keyed, so they report True.
    """
    if not payload.jti:
        return True  # legacy token without jti: nothing to key the denylist on
    stmt = (
        pg_insert(RevokedToken)
        .values(
            jti=payload.jti,
            user_id=UUID(payload.sub),
            token_type=payload.token_type,
            expires_at=datetime.fromtimestamp(payload.exp, UTC),
            revoked_at=datetime.now(UTC),
        )
        .on_conflict_do_nothing(index_elements=[RevokedToken.jti])
        .returning(RevokedToken.id)
    )
    inserted = (await db.execute(stmt)).scalar_one_or_none()
    return inserted is not None


def _unauthorized(detail: str) -> HTTPException:
    """Build a 401 response carrying the Bearer challenge header."""
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new user",
    description="Create a new user account with email, password, and role",
)
async def register_user(
    request: UserRegisterRequest,
    db: AsyncSession = Depends(get_db),
) -> User:
    """
    Register a new user account.

    Args:
        request: User registration data
        db: Database session

    Returns:
        Created user data (excluding password)

    Raises:
        409: Email already registered
        422: Invalid request data
    """
    # Check if user already exists
    stmt = select(User).where(User.email == request.email)
    result = await db.execute(stmt)
    existing_user = result.scalar_one_or_none()

    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )

    # Hash password
    hashed_password = hash_password(request.password)

    # Create new user
    new_user = User(
        email=request.email,
        hashed_password=hashed_password,
        role=request.role,
        is_active=True,
        is_verified=False,
    )

    try:
        db.add(new_user)
        await db.commit()
        await db.refresh(new_user)
        return new_user
    except IntegrityError:
        # Race condition: another request created user with same email
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        ) from None


@router.post(
    "/login",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Login user",
    description="Authenticate user and return access and refresh tokens",
)
async def login_user(
    request: UserLoginRequest,
    http_request: Request,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    """
    Authenticate user and return JWT tokens.

    Args:
        request: User login credentials
        http_request: Raw request (used to key rate limiting by client IP)
        db: Database session

    Returns:
        Access and refresh tokens

    Raises:
        401: Invalid credentials or inactive account
        429: Too many failed login attempts from this IP
        422: Invalid request data
    """
    limiter = get_login_limiter()
    client_ip = http_request.client.host if http_request.client else "unknown"
    rate_limit_key = f"login:{client_ip}"

    blocked, retry_after = limiter.check(rate_limit_key)
    if blocked:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts. Try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    # Find user by email
    stmt = select(User).where(User.email == request.email)
    result = await db.execute(stmt)
    user = result.scalar_one_or_none()

    # Check if user exists and password is correct
    if not user or not verify_password(request.password, user.hashed_password):
        limiter.record_failure(rate_limit_key)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Check if user account is active
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account disabled",
        )

    # Generate token pair
    token_pair = create_token_pair(
        user_id=user.id,
        email=user.email,
        role=user.role.value,
    )

    limiter.reset(rate_limit_key)

    return TokenResponse(
        access_token=token_pair.access_token,
        refresh_token=token_pair.refresh_token,
        token_type=token_pair.token_type,
    )


@router.get(
    "/me",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    summary="Get current user",
    description="Retrieve the currently authenticated user's information",
)
async def get_current_user_info(
    current_user: CurrentUser,
) -> User:
    """
    Get current authenticated user information.

    Args:
        current_user: Current user from JWT token (dependency)

    Returns:
        Current user data (excluding password)

    Raises:
        401: Invalid or expired token
    """
    return current_user


@router.post(
    "/refresh",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Refresh access token",
    description="Use refresh token to obtain new access and refresh tokens",
)
async def refresh_token(
    request: TokenRefreshRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    """
    Refresh access token using a valid refresh token.

    Args:
        request: Refresh token request
        db: Database session

    Returns:
        New access and refresh tokens

    Raises:
        401: Invalid or expired refresh token, or user not found/inactive
        422: Invalid request data
    """
    # Verify and decode refresh token
    payload = verify_token(request.refresh_token, expected_type="refresh")
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if await is_token_revoked(db, payload.jti):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=TOKEN_REVOKED_DETAIL,
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Get user from database
    stmt = select(User).where(User.id == payload.sub)
    result = await db.execute(stmt)
    user = result.scalar_one_or_none()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Check if user account is active
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Rotation: each refresh token works once. The atomic insert also stops two
    # concurrent refreshes with the same token from both succeeding.
    if not await _revoke(db, payload):
        await db.rollback()
        raise _unauthorized(TOKEN_REVOKED_DETAIL)
    await db.commit()

    # Generate new token pair
    token_pair = create_token_pair(
        user_id=user.id,
        email=user.email,
        role=user.role.value,
    )

    return TokenResponse(
        access_token=token_pair.access_token,
        refresh_token=token_pair.refresh_token,
        token_type=token_pair.token_type,
    )


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Log out",
    description=(
        "Revoke the current access token and/or a refresh token (T-207). "
        "Works with an expired access token as long as a valid refresh token is sent."
    ),
)
async def logout(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(optional_bearer_scheme)],
    body: LogoutRequest | None = None,
    db: AsyncSession = Depends(get_db),
) -> Response:
    """
    Revoke the caller's Bearer access token and an optional refresh token.

    Logout is idempotent: already-revoked tokens still return 204. An expired (but
    validly signed) access token still identifies the caller, so a refresh token from
    the same user is revoked. Without any access token, a valid refresh token alone is
    enough proof to revoke itself.

    Args:
        credentials: Optional Bearer access token to revoke
        body: Optional refresh token to revoke too
        db: Database session

    Returns:
        Empty 204 response

    Raises:
        401: Access token is forged or malformed, no valid token was sent,
            or the token's user no longer exists
    """
    access: TokenPayload | None = None
    if credentials is not None:
        access = decode_token_allow_expired(credentials.credentials, expected_type="access")
        if access is None:
            raise _unauthorized("Invalid or expired token")
    access_live = access is not None and access.exp > int(datetime.now(UTC).timestamp())

    refresh: TokenPayload | None = None
    if body is not None and body.refresh_token:
        refresh = verify_token(body.refresh_token, expected_type="refresh")
        # Only revoke refresh tokens that belong to the same caller
        if refresh is not None and access is not None and refresh.sub != access.sub:
            refresh = None

    if not access_live and refresh is None:
        raise _unauthorized("Invalid or expired token")

    owner = access if access is not None else refresh
    assert owner is not None, "a live access token or a valid refresh token is required"
    user_id = await db.scalar(select(User.id).where(User.id == UUID(owner.sub)))
    if user_id is None:
        raise _unauthorized("User not found")

    if access_live:
        assert access is not None
        await _revoke(db, access)
    if refresh is not None:
        await _revoke(db, refresh)

    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch(
    "/me",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    summary="Update my location",
    description="Store optional coordinates and city used for matching (T-1004)",
)
async def update_my_location(
    update: UserProfileUpdate,
    current_user: CurrentUser,
    db: AsyncSession = Depends(get_db),
) -> User:
    """
    Persist optional latitude/longitude and city for the authenticated user.

    Args:
        update: Optional coordinate and city values
        current_user: Current authenticated user
        db: Database session

    Returns:
        Updated user data (excluding password)

    Raises:
        401: Invalid or expired token
        422: Coordinates out of range or city too long
    """
    assert current_user is not None
    # Coordinates are a pair; the schema guarantees both-or-neither when either is sent
    if "latitude" in update.model_fields_set or "longitude" in update.model_fields_set:
        current_user.latitude = update.latitude  # explicit nulls clear the location
        current_user.longitude = update.longitude
    if "city" in update.model_fields_set:
        current_user.city = update.city  # explicit null or blank clears it
    await db.commit()
    await db.refresh(current_user)
    return current_user


@router.post(
    "/forgot-password",
    status_code=status.HTTP_200_OK,
    summary="Request password reset",
    description="Send a reset link; always returns 200 to avoid account enumeration",
)
async def forgot_password(
    request: ForgotPasswordRequest,
    http_request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """
    Create a single-use reset token and email it when the account exists.

    Args:
        request: Account email
        http_request: Raw request (client IP recorded for audit)
        db: Database session

    Returns:
        Uniform response body regardless of account existence

    Raises:
        422: Invalid request data
    """
    import hashlib
    import secrets as secrets_module
    from datetime import UTC, datetime, timedelta

    stmt = select(User).where(User.email == request.email.lower())
    result = await db.execute(stmt)
    user = result.scalar_one_or_none()

    message = "If that email exists, a reset link has been sent."
    if user is None:
        return {"message": message}

    raw_token = secrets_module.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()

    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=datetime.now(UTC) + timedelta(hours=1),
            requested_ip=http_request.client.host if http_request.client else None,
        )
    )
    await db.commit()

    from hector.services.email import send_email

    await send_email(
        db=db,
        recipient=user.email,
        subject="Hector – Passwort zurücksetzen",
        body_text=(
            "Guten Tag,\n\n"
            "Sie haben das Zurücksetzen Ihres Passworts bei Hector angefordert.\n"
            "Bitte verwenden Sie den folgenden Einmal-Code innerhalb von 1 Stunde, "
            "um ein neues Passwort festzulegen:\n\n"
            f"{raw_token}\n\n"
            "Falls Sie diese Anfrage nicht gestellt haben, können Sie diese E-Mail "
            "einfach ignorieren.\n\n"
            "Mit freundlichen Grüßen\n"
            "Ihr Hector-Team"
        ),
        template="password_reset",
        related_type="user",
        related_id=user.id,
    )

    # Log mode exposes the token so flows are testable without SMTP (D5).
    settings = get_settings()
    payload: dict[str, str] = {"message": message}
    if not settings.smtp_host:
        payload["dev_token"] = raw_token
    return payload


@router.post(
    "/reset-password",
    status_code=status.HTTP_200_OK,
    summary="Reset password with token",
    description="Consume a valid reset token and set a new password",
)
async def reset_password(
    request: ResetPasswordRequest,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """
    Validate the token and update the account password.

    Args:
        request: Reset token plus new password
        db: Database session

    Returns:
        Confirmation message

    Raises:
        400: Unknown, used, or expired token
        422: Weak new password
    """
    import hashlib
    from datetime import UTC, datetime

    token_hash = hashlib.sha256(request.token.encode()).hexdigest()
    record = await db.scalar(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
    )

    if record is None or record.used_at is not None or record.expires_at <= datetime.now(UTC):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset token",
        )

    user = await db.scalar(select(User).where(User.id == record.user_id))
    assert user is not None, "token must reference an existing user"

    user.hashed_password = hash_password(request.new_password)
    record.used_at = datetime.now(UTC)
    await db.commit()

    return {"message": "Password updated."}
