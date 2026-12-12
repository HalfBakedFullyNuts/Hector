"""Authentication dependencies for FastAPI endpoints."""

from collections.abc import Sequence
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from hector.auth.jwt import verify_token
from hector.database import get_db
from hector.models.revoked_token import RevokedToken
from hector.models.user import User, UserRole

# HTTP Bearer token security scheme
bearer_scheme = HTTPBearer()
# Same scheme, but missing credentials yield None instead of 403 (public endpoints)
optional_bearer_scheme = HTTPBearer(auto_error=False)

TOKEN_REVOKED_DETAIL = "Token has been revoked"


def _unauthorized(detail: str) -> HTTPException:
    """Build a 401 response carrying the Bearer challenge header."""
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


async def is_token_revoked(db: AsyncSession, jti: str) -> bool:
    """Return True when a token with this jti was revoked (legacy tokens lack a jti)."""
    if not jti:
        return False
    found = await db.scalar(select(RevokedToken.id).where(RevokedToken.jti == jti))
    return found is not None


async def _user_from_access_token(token: str, db: AsyncSession) -> User:
    """Validate an access token (signature, type, revocation) and load its active user."""
    payload = verify_token(token, expected_type="access")
    if not payload:
        raise _unauthorized("Invalid or expired token")

    if await is_token_revoked(db, payload.jti):
        raise _unauthorized(TOKEN_REVOKED_DETAIL)

    user = await db.scalar(select(User).where(User.id == payload.sub))
    if not user:
        raise _unauthorized("User not found")
    if not user.is_active:
        raise _unauthorized("User account is inactive")
    return user


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer_scheme)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> User:
    """
    Dependency to get the current authenticated user from JWT token.

    Args:
        credentials: HTTP Authorization credentials with Bearer token
        db: Database session

    Returns:
        Current authenticated user

    Raises:
        401: Invalid, expired, or revoked token, or user not found/inactive
    """
    return await _user_from_access_token(credentials.credentials, db)


async def get_optional_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(optional_bearer_scheme)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> User | None:
    """
    Resolve the caller when a valid Bearer token is sent; otherwise return None.

    Public endpoints use this to unlock extra data for signed-in users without
    rejecting anonymous callers. Invalid or revoked tokens count as anonymous.
    """
    if credentials is None:
        return None
    try:
        return await _user_from_access_token(credentials.credentials, db)
    except HTTPException:
        return None


# Type aliases for annotating dependencies
CurrentUser = Annotated[User, Depends(get_current_user)]
OptionalCurrentUser = Annotated[User | None, Depends(get_optional_current_user)]


class RoleChecker:
    """
    Dependency class for role-based authorization.

    Usage:
        @router.get("/admin-only", dependencies=[Depends(RoleChecker([UserRole.ADMIN]))])
        async def admin_endpoint(): ...

        # Or with current_user injection:
        @router.get("/staff-only")
        async def staff_endpoint(
            current_user: Annotated[
                User, Depends(RoleChecker([UserRole.CLINIC_STAFF, UserRole.ADMIN]))
            ]
        ): ...
    """

    def __init__(self, allowed_roles: Sequence[UserRole]) -> None:
        """
        Initialize role checker with allowed roles.

        Args:
            allowed_roles: List of roles that are allowed to access the endpoint
        """
        self.allowed_roles = allowed_roles

    async def __call__(self, current_user: CurrentUser) -> User:
        """
        Check if current user has one of the allowed roles.

        Args:
            current_user: Current authenticated user

        Returns:
            Current user if authorized

        Raises:
            403: User does not have required role
        """
        if current_user.role not in self.allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )
        return current_user


def require_role(*roles: UserRole) -> RoleChecker:
    """
    Create a role checker dependency for the specified roles.

    Args:
        *roles: Variable number of roles that are allowed

    Returns:
        RoleChecker dependency

    Example:
        @router.get("/admin", dependencies=[Depends(require_role(UserRole.ADMIN))])
        async def admin_only(): ...

        @router.get(
            "/staff",
            dependencies=[Depends(require_role(UserRole.CLINIC_STAFF, UserRole.ADMIN))],
        )
        async def staff_or_admin(): ...
    """
    return RoleChecker(list(roles))


# Pre-configured role dependencies
RequireAdmin = Annotated[User, Depends(RoleChecker([UserRole.ADMIN]))]
RequireClinicStaff = Annotated[
    User,
    Depends(RoleChecker([UserRole.CLINIC_STAFF, UserRole.ADMIN])),
]
RequireDogOwner = Annotated[User, Depends(RoleChecker([UserRole.DOG_OWNER]))]
