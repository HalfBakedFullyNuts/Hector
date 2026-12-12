"""Server-side logout / token revocation (T-207) and PATCH /auth/me city."""

from datetime import UTC, datetime, timedelta

import jwt
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from factories import bearer, make_user
from hector.auth.password import hash_password
from hector.config import get_settings
from hector.models.revoked_token import RevokedToken
from hector.models.user import User, UserRole

PASSWORD = "SecurePass123"


async def _login(client: AsyncClient, db: AsyncSession, email: str) -> dict[str, str]:
    """Create a real account, log in, and return the token pair."""
    db.add(User(email=email, hashed_password=hash_password(PASSWORD), role=UserRole.DOG_OWNER))
    await db.commit()
    response = await client.post("/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200
    tokens: dict[str, str] = response.json()
    return tokens


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def test_logout_revokes_access_token(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """After logout the same access token is rejected with a clear 401."""
    tokens = await _login(async_client, db_session, "logout-access@example.com")
    assert (await async_client.get("/auth/me", headers=_auth(tokens["access_token"]))).is_success

    response = await async_client.post("/auth/logout", headers=_auth(tokens["access_token"]))

    assert response.status_code == 204
    assert response.content == b""
    me = await async_client.get("/auth/me", headers=_auth(tokens["access_token"]))
    assert me.status_code == 401
    assert me.json()["detail"] == "Token has been revoked"
    # Refresh token was not sent, so it still works
    refreshed = await async_client.post(
        "/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
    )
    assert refreshed.status_code == 200


async def test_logout_revokes_refresh_token(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Sending the refresh token on logout blocks later refreshes."""
    tokens = await _login(async_client, db_session, "logout-refresh@example.com")

    response = await async_client.post(
        "/auth/logout",
        json={"refresh_token": tokens["refresh_token"]},
        headers=_auth(tokens["access_token"]),
    )

    assert response.status_code == 204
    refreshed = await async_client.post(
        "/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
    )
    assert refreshed.status_code == 401
    assert refreshed.json()["detail"] == "Token has been revoked"
    rows = (await db_session.scalars(select(RevokedToken.token_type))).all()
    assert sorted(rows) == ["access", "refresh"]


async def test_logout_is_idempotent(async_client: AsyncClient, db_session: AsyncSession) -> None:
    """Logging out twice with the same tokens returns 204 and stores one row per token."""
    tokens = await _login(async_client, db_session, "logout-twice@example.com")
    payload = {"refresh_token": tokens["refresh_token"]}

    for _ in range(2):
        response = await async_client.post(
            "/auth/logout", json=payload, headers=_auth(tokens["access_token"])
        )
        assert response.status_code == 204

    count = await db_session.scalar(select(func.count(RevokedToken.id)))
    assert count == 2


async def test_logout_ignores_other_users_refresh_token(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """A caller cannot revoke somebody else's refresh token."""
    mine = await _login(async_client, db_session, "logout-mine@example.com")
    theirs = await _login(async_client, db_session, "logout-theirs@example.com")

    response = await async_client.post(
        "/auth/logout",
        json={"refresh_token": theirs["refresh_token"]},
        headers=_auth(mine["access_token"]),
    )

    assert response.status_code == 204
    refreshed = await async_client.post(
        "/auth/refresh", json={"refresh_token": theirs["refresh_token"]}
    )
    assert refreshed.status_code == 200


async def test_logout_requires_valid_token(async_client: AsyncClient) -> None:
    """Garbage tokens cannot log out."""
    response = await async_client.post("/auth/logout", headers=_auth("garbage"))
    assert response.status_code == 401


async def test_legacy_token_without_jti_still_works(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Tokens issued before jti existed authenticate and log out without errors."""
    user = await make_user(db_session, "legacy@example.com", UserRole.DOG_OWNER)
    settings = get_settings()
    now = datetime.now(UTC)
    legacy = jwt.encode(
        {
            "sub": str(user.id),
            "email": user.email,
            "role": user.role.value,
            "exp": int((now + timedelta(minutes=5)).timestamp()),
            "iat": int(now.timestamp()),
            "token_type": "access",
        },
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )

    assert (await async_client.get("/auth/me", headers=_auth(legacy))).status_code == 200
    assert (await async_client.post("/auth/logout", headers=_auth(legacy))).status_code == 204


async def test_patch_me_updates_city_and_coordinates(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Owners can store city plus coordinates, and clear the city again."""
    owner = await make_user(db_session, "city-owner@example.com", UserRole.DOG_OWNER)
    headers = bearer(owner)

    updated = await async_client.patch(
        "/auth/me",
        json={"city": "  Berlin ", "latitude": 52.52, "longitude": 13.405},
        headers=headers,
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["city"] == "Berlin"
    assert body["latitude"] == 52.52 and body["longitude"] == 13.405

    me = (await async_client.get("/auth/me", headers=headers)).json()
    assert me["city"] == "Berlin"

    # Omitting city keeps it; explicit null clears it
    kept = await async_client.patch(
        "/auth/me", json={"latitude": 48.1, "longitude": 11.58}, headers=headers
    )
    assert kept.json()["city"] == "Berlin" and kept.json()["latitude"] == 48.1
    cleared = await async_client.patch("/auth/me", json={"city": None}, headers=headers)
    assert cleared.json()["city"] is None
    assert cleared.json()["longitude"] == 11.58


async def test_patch_me_rejects_overlong_city(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """City is capped at the column length."""
    owner = await make_user(db_session, "city-long@example.com", UserRole.DOG_OWNER)
    response = await async_client.patch("/auth/me", json={"city": "x" * 101}, headers=bearer(owner))
    assert response.status_code == 422
