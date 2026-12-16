"""GET /clinics admin visibility and GET /clinics/me (clinic profile lookup)."""

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from factories import bearer, make_clinic, make_user
from hector.models.user import UserRole


async def _seed_approved_and_pending(db: AsyncSession) -> None:
    await make_clinic(db, "Approved Vet", is_approved=True)
    await make_clinic(db, "Pending Vet", is_approved=False)
    await make_clinic(db, "Rejected Vet", is_approved=False, is_active=False)


async def test_admin_sees_pending_clinics(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Admins with a Bearer token see approved and pending active clinics."""
    await _seed_approved_and_pending(db_session)
    admin = await make_user(db_session, "list-admin@example.com", UserRole.ADMIN)

    response = await async_client.get("/clinics", headers=bearer(admin))

    assert response.status_code == 200
    names = sorted(c["name"] for c in response.json())
    assert names == ["Approved Vet", "Pending Vet"]


async def test_non_admin_and_anonymous_see_only_approved(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Owners, staff, anonymous, and bad-token callers only see approved clinics."""
    await _seed_approved_and_pending(db_session)
    owner = await make_user(db_session, "list-owner@example.com", UserRole.DOG_OWNER)
    staff = await make_user(db_session, "list-staff@example.com", UserRole.CLINIC_STAFF)

    for headers in (
        bearer(owner),
        bearer(staff),
        {},
        {"Authorization": "Bearer not-a-real-token"},
    ):
        response = await async_client.get("/clinics", headers=headers)
        assert response.status_code == 200
        assert [c["name"] for c in response.json()] == ["Approved Vet"]


async def test_clinics_me_unlinked_staff_gets_404(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Staff without a clinic get a clear 404."""
    staff = await make_user(db_session, "me-unlinked@example.com", UserRole.CLINIC_STAFF)

    response = await async_client.get("/clinics/me", headers=bearer(staff))

    assert response.status_code == 404
    assert response.json()["detail"] == "No clinic profile registered yet"


async def test_clinics_me_returns_linked_pending_clinic(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Linked staff see their clinic, even while it waits for approval."""
    staff = await make_user(db_session, "me-linked@example.com", UserRole.CLINIC_STAFF)
    clinic = await make_clinic(db_session, "Mine Vet", is_approved=False, staff=[staff])

    response = await async_client.get("/clinics/me", headers=bearer(staff))

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == str(clinic.id)
    assert body["is_approved"] is False


async def test_clinics_me_ignores_inactive_clinic(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """A rejected (soft-deleted) clinic no longer counts as the staff's profile."""
    staff = await make_user(db_session, "me-rejected@example.com", UserRole.CLINIC_STAFF)
    await make_clinic(db_session, "Gone Vet", is_active=False, staff=[staff])

    response = await async_client.get("/clinics/me", headers=bearer(staff))

    assert response.status_code == 404


async def test_clinics_me_auth_rules(async_client: AsyncClient, db_session: AsyncSession) -> None:
    """Anonymous callers get 401/403; dog owners get 403."""
    owner = await make_user(db_session, "me-owner@example.com", UserRole.DOG_OWNER)

    anonymous = await async_client.get("/clinics/me")
    assert anonymous.status_code in (401, 403)

    as_owner = await async_client.get("/clinics/me", headers=bearer(owner))
    assert as_owner.status_code == 403
