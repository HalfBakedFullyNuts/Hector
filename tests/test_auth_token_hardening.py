"""Refresh-token rotation, expired-token logout, and coordinate clearing (review fixes)."""

from datetime import timedelta

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from factories import bearer, make_user
from hector.auth.jwt import create_access_token, create_refresh_token
from hector.models.revoked_token import RevokedToken
from hector.models.user import User, UserRole

EXPIRED = timedelta(seconds=-30)


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _access(user: User, expires: timedelta | None = None) -> str:
    return create_access_token(user.id, user.email, user.role.value, expires_delta=expires)


def _refresh(user: User) -> str:
    return create_refresh_token(user.id, user.email, user.role.value)


async def _refresh_works(client: AsyncClient, token: str) -> bool:
    response = await client.post("/auth/refresh", json={"refresh_token": token})
    return response.status_code == 200


# --- POST /auth/refresh rotation ------------------------------------------------------


async def test_refresh_token_is_single_use(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """A used refresh token is revoked; the newly issued one keeps working."""
    user = await make_user(db_session, "rotate@example.com", UserRole.DOG_OWNER)
    original = _refresh(user)

    first = await async_client.post("/auth/refresh", json={"refresh_token": original})
    replay = await async_client.post("/auth/refresh", json={"refresh_token": original})

    assert first.status_code == 200
    assert replay.status_code == 401
    assert replay.json()["detail"] == "Token has been revoked"
    assert await _refresh_works(async_client, first.json()["refresh_token"])
    types = (await db_session.scalars(select(RevokedToken.token_type))).all()
    assert types == ["refresh", "refresh"]


# --- POST /auth/logout with expired or missing access tokens -------------------------


async def test_logout_with_expired_access_still_revokes_refresh(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """An expired but validly signed access token plus own refresh token logs out."""
    user = await make_user(db_session, "expired-logout@example.com", UserRole.DOG_OWNER)
    refresh = _refresh(user)

    response = await async_client.post(
        "/auth/logout",
        json={"refresh_token": refresh},
        headers=_auth(_access(user, EXPIRED)),
    )

    assert response.status_code == 204
    assert not await _refresh_works(async_client, refresh)


async def test_logout_without_access_token_revokes_refresh(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """No Authorization header: a valid refresh token alone is enough to revoke itself."""
    user = await make_user(db_session, "header-less@example.com", UserRole.DOG_OWNER)
    refresh = _refresh(user)

    response = await async_client.post("/auth/logout", json={"refresh_token": refresh})

    assert response.status_code == 204
    assert not await _refresh_works(async_client, refresh)


async def test_logout_expired_access_cannot_revoke_other_users_refresh(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """The refresh token must belong to the user named in the (expired) access token."""
    me = await make_user(db_session, "me-expired@example.com", UserRole.DOG_OWNER)
    other = await make_user(db_session, "other-victim@example.com", UserRole.DOG_OWNER)
    their_refresh = _refresh(other)

    response = await async_client.post(
        "/auth/logout",
        json={"refresh_token": their_refresh},
        headers=_auth(_access(me, EXPIRED)),
    )

    assert response.status_code == 401
    assert await _refresh_works(async_client, their_refresh)


async def test_logout_rejects_when_no_usable_token(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Nothing sent, only an expired access token, or a bad refresh token: 401."""
    user = await make_user(db_session, "nothing-valid@example.com", UserRole.DOG_OWNER)

    nothing = await async_client.post("/auth/logout")
    expired_only = await async_client.post("/auth/logout", headers=_auth(_access(user, EXPIRED)))
    bad_refresh = await async_client.post("/auth/logout", json={"refresh_token": "not-a-jwt"})
    access_as_refresh = await async_client.post(
        "/auth/logout", json={"refresh_token": _access(user)}
    )

    assert nothing.status_code == 401
    assert expired_only.status_code == 401
    assert bad_refresh.status_code == 401
    assert access_as_refresh.status_code == 401


async def test_logout_rejects_forged_access_token(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """A tampered signature is never accepted, even with a valid refresh token."""
    user = await make_user(db_session, "forged@example.com", UserRole.DOG_OWNER)
    head, payload, signature = _access(user).split(".")
    forged = f"{head}.{payload}.{signature[::-1]}"
    refresh = _refresh(user)

    response = await async_client.post(
        "/auth/logout", json={"refresh_token": refresh}, headers=_auth(forged)
    )

    assert response.status_code == 401
    assert await _refresh_works(async_client, refresh)


# --- PATCH /auth/me coordinates -------------------------------------------------------


async def test_patch_me_null_coordinates_clear_location(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Sending both coordinates as null removes the stored location."""
    owner = await make_user(
        db_session, "clear-coords@example.com", UserRole.DOG_OWNER, latitude=52.5, longitude=13.4
    )

    response = await async_client.patch(
        "/auth/me", json={"latitude": None, "longitude": None}, headers=bearer(owner)
    )

    assert response.status_code == 200
    assert response.json()["latitude"] is None
    assert response.json()["longitude"] is None
    await db_session.refresh(owner)
    assert owner.latitude is None and owner.longitude is None


async def test_patch_me_rejects_half_a_coordinate_pair(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """One number with one null (or a missing partner) is a 422."""
    owner = await make_user(db_session, "half-coords@example.com", UserRole.DOG_OWNER)
    headers = bearer(owner)

    for payload in (
        {"latitude": 52.5, "longitude": None},
        {"latitude": None, "longitude": 13.4},
        {"latitude": 52.5},
        {"longitude": 13.4},
    ):
        response = await async_client.patch("/auth/me", json=payload, headers=headers)
        assert response.status_code == 422, payload


async def test_patch_me_without_coordinates_keeps_location(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Updating only the city leaves stored coordinates alone."""
    owner = await make_user(
        db_session, "keep-coords@example.com", UserRole.DOG_OWNER, latitude=52.5, longitude=13.4
    )

    response = await async_client.patch("/auth/me", json={"city": "Berlin"}, headers=bearer(owner))

    assert response.status_code == 200
    assert response.json()["latitude"] == 52.5 and response.json()["longitude"] == 13.4
