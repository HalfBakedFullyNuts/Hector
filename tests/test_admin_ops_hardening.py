"""Admin guardrails, email header safety, token purge, SPA NUL paths (review fixes)."""

from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from factories import bearer, make_clinic, make_user
from hector.models.email_log import EmailLog
from hector.models.revoked_token import RevokedToken
from hector.models.user import UserRole

# --- Admin guardrails -----------------------------------------------------------------


async def test_admin_cannot_disable_own_account(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Self-lockout is refused; disabling somebody else still works."""
    admin = await make_user(db_session, "self-admin@example.com", UserRole.ADMIN)
    owner = await make_user(db_session, "target-owner@example.com", UserRole.DOG_OWNER)

    own = await async_client.post(
        f"/admin/users/{admin.id}/toggle-active", json={}, headers=bearer(admin)
    )
    other = await async_client.post(
        f"/admin/users/{owner.id}/toggle-active", json={}, headers=bearer(admin)
    )

    assert own.status_code == 400
    assert own.json()["detail"] == "You cannot disable your own account"
    await db_session.refresh(admin)
    assert admin.is_active is True
    assert other.status_code == 200 and other.json()["is_active"] is False


async def test_rejected_clinic_cannot_be_approved(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Approving an inactive (rejected) clinic is a 404 and changes nothing."""
    admin = await make_user(db_session, "approve-admin@example.com", UserRole.ADMIN)
    clinic = await make_clinic(db_session, "Rejected Vet", is_approved=False, is_active=False)

    response = await async_client.post(
        f"/admin/clinics/{clinic.id}/approve", json={}, headers=bearer(admin)
    )

    assert response.status_code == 404
    await db_session.refresh(clinic)
    assert clinic.is_approved is False


async def test_reject_clears_approval(async_client: AsyncClient, db_session: AsyncSession) -> None:
    """Rejecting an approved clinic sets both is_active and is_approved to False."""
    admin = await make_user(db_session, "reject-admin@example.com", UserRole.ADMIN)
    clinic = await make_clinic(db_session, "Was Approved Vet", is_approved=True)

    response = await async_client.post(
        f"/admin/clinics/{clinic.id}/reject",
        json={"rejection_reason": "Licence revoked"},
        headers=bearer(admin),
    )

    assert response.status_code == 204
    await db_session.refresh(clinic)
    assert clinic.is_active is False
    assert clinic.is_approved is False


async def test_clinic_emails_skip_disabled_staff(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Deactivated staff accounts receive no clinic decision emails."""
    admin = await make_user(db_session, "mail-admin2@example.com", UserRole.ADMIN)
    active = await make_user(db_session, "active@vet.test", UserRole.CLINIC_STAFF)
    disabled = await make_user(
        db_session, "disabled@vet.test", UserRole.CLINIC_STAFF, is_active=False
    )
    clinic = await make_clinic(
        db_session,
        "Staffed Vet",
        is_approved=False,
        email="desk@vet.test",
        staff=[active, disabled],
    )

    response = await async_client.post(
        f"/admin/clinics/{clinic.id}/approve", json={}, headers=bearer(admin)
    )

    assert response.status_code == 200
    recipients = sorted((await db_session.scalars(select(EmailLog.recipient))).all())
    assert recipients == ["active@vet.test", "desk@vet.test"]


# --- Email header safety --------------------------------------------------------------


async def test_subject_newlines_are_stripped(
    db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    """CR/LF in a subject (e.g. from a clinic name) neither crashes nor injects headers."""
    from hector.config import Settings
    from hector.services import email as email_module

    sent: dict[str, object] = {}

    class FakeSMTP:
        def __init__(self, **_kwargs: object) -> None:
            pass

        async def connect(self) -> None:
            return None

        async def login(self, *_args: object) -> None:
            return None

        async def send_message(self, message: object) -> None:
            sent["message"] = message

        async def quit(self) -> None:
            return None

    smtp_settings = Settings(
        _env_file=None,  # type: ignore[call-arg]
        environment="test",
        database_url="postgresql+asyncpg://u:p@localhost/db",
        jwt_secret_key="test-only-signing-key-with-more-than-32-characters",
        smtp_host="smtp.example.com",
    )
    monkeypatch.setattr(email_module, "get_settings", lambda: smtp_settings)
    monkeypatch.setattr(email_module.aiosmtplib, "SMTP", FakeSMTP)

    status = await email_module.send_email(
        db_session,
        recipient="clinic@example.com",
        subject="Your clinic Evil\r\nBcc: victim@example.com is approved",
        body_text="Hello",
    )

    assert status is email_module.EmailStatus.SENT
    message = sent["message"]
    assert message["Subject"] == "Your clinic Evil Bcc: victim@example.com is approved"  # type: ignore[index]
    assert message["Bcc"] is None  # type: ignore[index]
    row = (await db_session.scalars(select(EmailLog))).one()
    assert "\n" not in row.subject and "\r" not in row.subject


# --- Revoked token purge --------------------------------------------------------------


async def test_purge_removes_only_expired_revoked_tokens(db_session: AsyncSession) -> None:
    """Expired denylist rows go; rows for still-valid tokens stay."""
    from hector.jobs.purge_revoked_tokens import purge_expired_revoked_tokens

    user = await make_user(db_session, "purge@example.com", UserRole.DOG_OWNER)
    now = datetime.now(UTC)
    for jti, expires_at in (("old", now - timedelta(minutes=1)), ("live", now + timedelta(days=1))):
        db_session.add(
            RevokedToken(
                jti=f"{jti}-{uuid4()}",
                user_id=user.id,
                token_type="refresh",
                expires_at=expires_at,
            )
        )
    await db_session.commit()

    removed = await purge_expired_revoked_tokens(db_session, now=now)

    assert removed == 1
    remaining = (await db_session.scalars(select(RevokedToken.jti))).all()
    assert len(remaining) == 1 and remaining[0].startswith("live-")


def test_revoked_token_expiry_is_indexed() -> None:
    """The purge filters on expires_at, so the column carries an index."""
    assert RevokedToken.__table__.c.expires_at.index is True


# --- SPA fallback ---------------------------------------------------------------------


async def test_spa_fallback_rejects_nul_bytes(tmp_path: Path) -> None:
    """A %00 in the path is a clean 404, not a server error."""
    from hector.app import create_app
    from hector.config import Settings

    (tmp_path / "index.html").write_text("<!doctype html><div id=app></div>", encoding="utf-8")
    app = create_app(Settings(frontend_dist_dir=str(tmp_path)))  # type: ignore[call-arg]

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/favicon%00.svg")

    assert response.status_code == 404
