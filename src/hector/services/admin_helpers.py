"""Admin statistics aggregation, user count serialization, and clinic email helpers."""

import logging
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute, selectinload
from sqlalchemy.sql.selectable import Select

from hector.models.base import BaseModel
from hector.models.clinic import Clinic
from hector.models.clinic_staff import clinic_staff_association
from hector.models.dog_profile import DogProfile
from hector.models.donation_request import BloodDonationRequest
from hector.models.donation_response import DonationResponse, ResponseStatus
from hector.models.user import User
from hector.schemas.admin import PlatformStatistics
from hector.services.email import send_email

LOG = logging.getLogger(__name__)


async def _clinic_recipients(db: AsyncSession, clinic_id: UUID, clinic_email: str) -> list[str]:
    """Clinic contact email plus linked active staff emails, deduplicated case-insensitively."""
    staff_emails = (
        await db.scalars(
            select(User.email)
            .join(clinic_staff_association, clinic_staff_association.c.user_id == User.id)
            .where(
                clinic_staff_association.c.clinic_id == clinic_id,
                User.is_active == True,  # noqa: E712 - disabled staff get no mail
            )
            .order_by(User.email)
        )
    ).all()
    recipients: list[str] = []
    seen: set[str] = set()
    for address in [clinic_email, *staff_emails]:
        key = (address or "").strip().lower()
        if key and key not in seen:
            seen.add(key)
            recipients.append(address.strip())
    return recipients


async def _notify_clinic(
    db: AsyncSession, clinic: Clinic, subject: str, body: str, template: str
) -> None:
    """Email every clinic recipient; failures are logged and never fail the request."""
    # Copy plain values first: a rollback below would expire the ORM instance.
    clinic_id, clinic_email = clinic.id, clinic.email
    try:
        recipients = await _clinic_recipients(db, clinic_id, clinic_email)
    except Exception as exc:  # noqa: BLE001 - notifications are best-effort
        LOG.error("clinic notification lookup failed clinic=%s: %s", clinic_id, exc)
        await db.rollback()
        return
    for recipient in recipients:
        try:
            await send_email(
                db,
                recipient=recipient,
                subject=subject,
                body_text=body,
                template=template,
                related_type="clinic",
                related_id=clinic_id,
            )
        except Exception as exc:  # noqa: BLE001 - notifications are best-effort
            LOG.error("clinic notification failed to=%s: %s", recipient, exc)
            await db.rollback()


async def send_clinic_approved_emails(
    db: AsyncSession, clinic: Clinic, approval_notes: str | None = None
) -> None:
    """Send German approval notification emails to a clinic and its active staff."""
    notes = (approval_notes or "").strip()
    notes_block = f"\n\nHinweise vom Hector-Team:\n{notes}" if notes else ""
    await _notify_clinic(
        db,
        clinic,
        subject=f"Ihre Tierklinik wurde freigegeben: {clinic.name}",
        body=(
            "Guten Tag,\n\n"
            f"gute Nachrichten: Ihre Tierklinik {clinic.name} wurde auf Hector freigegeben.\n\n"
            "Ihr Team kann ab sofort Blutspendeanfragen erstellen, und Hundehalterinnen sowie "
            f"Hundehalter können Ihre Klinik auf der Plattform finden.{notes_block}\n\n"
            "Vielen Dank für Ihre Zusammenarbeit!\n"
            "Ihr Hector-Team"
        ),
        template="clinic_approved",
    )


async def send_clinic_rejected_emails(
    db: AsyncSession, clinic: Clinic, rejection_reason: str
) -> None:
    """Send German rejection notification emails to a clinic and its active staff."""
    await _notify_clinic(
        db,
        clinic,
        subject=f"Aktualisierung zu Ihrer Klinik-Registrierung: {clinic.name}",
        body=(
            "Guten Tag,\n\n"
            f"wir haben Ihre Registrierung für {clinic.name} geprüft und konnten sie "
            "leider noch nicht freigeben.\n\n"
            f"Begründung:\n{rejection_reason}\n\n"
            "Falls Sie Rückfragen haben oder korrigierte Angaben einreichen möchten, "
            "wenden Sie sich gerne an das Hector-Team oder registrieren Sie Ihre Klinik "
            "mit angepassten Daten erneut.\n\n"
            "Mit freundlichen Grüßen\n"
            "Ihr Hector-Team"
        ),
        template="clinic_rejected",
    )


def _ranged_count(
    created_col: InstrumentedAttribute[Any],
    start_date: datetime | None,
    end_date: datetime | None,
) -> Select[tuple[int]]:
    """Build a COUNT(*) statement bounded by the optional creation window."""
    stmt: Select[tuple[int]] = select(func.count(created_col))
    if start_date is not None:
        stmt = stmt.where(created_col >= start_date)
    if end_date is not None:
        stmt = stmt.where(created_col <= end_date)
    return stmt


async def _count_grouped(
    db: AsyncSession,
    model_cls: type[BaseModel],
    group_col: InstrumentedAttribute[Any],
    created_col: InstrumentedAttribute[Any],
    start_date: datetime | None,
    end_date: datetime | None,
) -> dict[str, int]:
    """Return one GROUP BY count query keyed by group_col values."""
    assert model_cls is not None and group_col is not None
    stmt = select(group_col, func.count()).group_by(group_col)
    if start_date is not None:
        stmt = stmt.where(created_col >= start_date)
    if end_date is not None:
        stmt = stmt.where(created_col <= end_date)
    rows = (await db.execute(stmt)).all()
    counts: dict[str, int] = {}
    for key, value in rows:
        assert isinstance(value, int)
        counts[str(key)] = value
    return counts


async def build_platform_statistics(
    db: AsyncSession,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> PlatformStatistics:
    """Aggregate platform-wide statistics with optional date filtering (T-703)."""
    users_by_role = await _count_grouped(db, User, User.role, User.created_at, start_date, end_date)
    total_users = sum(users_by_role.values())

    dogs_total_stmt = _ranged_count(DogProfile.created_at, start_date, end_date)
    total_dogs = int((await db.scalar(dogs_total_stmt)) or 0)

    clinics_by_flag = await _count_grouped(
        db, Clinic, Clinic.is_approved, Clinic.created_at, start_date, end_date
    )
    # Group keys were stringified; PostgreSQL booleans surface as "True"/"False"
    approved_clinics = clinics_by_flag.get(str(True), 0)
    total_clinics = sum(clinics_by_flag.values())
    pending_clinics = total_clinics - approved_clinics

    requests_by_status = await _count_grouped(
        db,
        BloodDonationRequest,
        BloodDonationRequest.status,
        BloodDonationRequest.created_at,
        start_date,
        end_date,
    )
    total_requests = sum(requests_by_status.values())

    responses_by_status = await _count_grouped(
        db,
        DonationResponse,
        DonationResponse.status,
        DonationResponse.updated_at,
        start_date,
        end_date,
    )
    total_responses = sum(responses_by_status.values())

    now = datetime.now(UTC)
    window_start = start_date or now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    window_end = end_date or now
    donations_stmt = (
        select(func.count(DonationResponse.id))
        .where(DonationResponse.status == ResponseStatus.COMPLETED)
        .where(DonationResponse.updated_at >= window_start)
        .where(DonationResponse.updated_at <= window_end)
    )
    successful_donations_this_month = int((await db.execute(donations_stmt)).scalar() or 0)

    return PlatformStatistics(
        total_users=total_users,
        users_by_role=users_by_role,
        total_dogs=total_dogs,
        total_clinics=total_clinics,
        approved_clinics=approved_clinics,
        pending_clinics=pending_clinics,
        total_requests=total_requests,
        requests_by_status=requests_by_status,
        total_responses=total_responses,
        responses_by_status=responses_by_status,
        successful_donations_this_month=successful_donations_this_month,
    )


async def build_user_with_counts(db: AsyncSession, user: User) -> dict[str, Any]:
    """Build the UserWithCounts response payload for a single user."""
    dog_count_stmt = select(func.count(DogProfile.id)).where(DogProfile.owner_id == user.id)
    dog_count = (await db.execute(dog_count_stmt)).scalar() or 0

    user_with_clinics = (
        await db.execute(select(User).where(User.id == user.id).options(selectinload(User.clinics)))
    ).scalar_one()
    clinic_count = len(user_with_clinics.clinics)

    return {
        "id": str(user.id),
        "email": user.email,
        "role": user.role,
        "is_active": user.is_active,
        "is_verified": user.is_verified,
        "created_at": user.created_at,
        "updated_at": user.updated_at,
        "dog_count": dog_count,
        "clinic_count": clinic_count,
    }
