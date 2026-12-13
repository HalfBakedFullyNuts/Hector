"""Clinic approval and rejection emails (email_log rows)."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from factories import bearer, make_clinic, make_user
from hector.models.clinic import Clinic
from hector.models.email_log import EmailLog
from hector.models.user import UserRole


async def _emails(db: AsyncSession) -> list[EmailLog]:
    return list((await db.scalars(select(EmailLog).order_by(EmailLog.recipient))).all())


async def _seed(db: AsyncSession) -> tuple[Clinic, dict[str, str]]:
    """Pending clinic whose contact email duplicates one staff email (different case)."""
    admin = await make_user(db, "mail-admin@example.com", UserRole.ADMIN)
    lead = await make_user(db, "lead@vet.test", UserRole.CLINIC_STAFF)
    nurse = await make_user(db, "nurse@vet.test", UserRole.CLINIC_STAFF)
    clinic = await make_clinic(
        db, "Mail Vet", is_approved=False, email="LEAD@vet.test", staff=[lead, nurse]
    )
    return clinic, bearer(admin)


async def test_approve_emails_clinic_and_staff_once(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Approval emails the clinic address and each staff member, deduplicated."""
    clinic, headers = await _seed(db_session)

    response = await async_client.post(
        f"/admin/clinics/{clinic.id}/approve",
        json={"approval_notes": "Licence checked"},
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json()["is_approved"] is True
    emails = await _emails(db_session)
    assert sorted(e.recipient.lower() for e in emails) == ["lead@vet.test", "nurse@vet.test"]
    for email in emails:
        assert email.template == "clinic_approved"
        assert email.related_type == "clinic" and email.related_id == clinic.id
        assert email.subject == "Ihre Tierklinik wurde freigegeben: Mail Vet"
        assert "Licence checked" in email.body_text
        assert "freigegeben" in email.body_text


async def test_reject_emails_include_reason(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Rejection emails carry the admin's reason."""
    clinic, headers = await _seed(db_session)

    response = await async_client.post(
        f"/admin/clinics/{clinic.id}/reject",
        json={"rejection_reason": "Could not verify licence"},
        headers=headers,
    )

    assert response.status_code == 204
    emails = await _emails(db_session)
    assert len(emails) == 2
    for email in emails:
        assert email.template == "clinic_rejected"
        assert email.subject == "Aktualisierung zu Ihrer Klinik-Registrierung: Mail Vet"
        assert "Could not verify licence" in email.body_text
        assert "Begründung" in email.body_text


async def test_email_failure_does_not_block_approval(
    async_client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A broken mail transport never fails the admin decision."""
    clinic, headers = await _seed(db_session)

    async def _boom(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("smtp down")

    monkeypatch.setattr("hector.services.admin_helpers.send_email", _boom)

    response = await async_client.post(
        f"/admin/clinics/{clinic.id}/approve", json={}, headers=headers
    )

    assert response.status_code == 200
    assert response.json()["is_approved"] is True
    await db_session.refresh(clinic)
    assert clinic.is_approved is True
