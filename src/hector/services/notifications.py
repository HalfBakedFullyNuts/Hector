"""Notification services (T-1002, T-1003)."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import contains_eager

from hector.models.clinic import Clinic
from hector.models.dog_profile import DogProfile
from hector.models.donation_request import BloodDonationRequest, RequestUrgency
from hector.models.donation_response import DonationResponse
from hector.models.email_log import EmailLog
from hector.models.user import User
from hector.services.compatibility import compatibility_score
from hector.services.email import UNSUBSCRIBE_FOOTER, send_email

MAX_EMAILS_PER_USER_PER_DAY = 5

URGENCY_LABELS_DE: dict[RequestUrgency, str] = {
    RequestUrgency.CRITICAL: "Kritisch",
    RequestUrgency.URGENT: "Dringend",
    RequestUrgency.ROUTINE: "Planbar",
}


async def emails_sent_today(db: AsyncSession, recipient: str) -> int:
    """Count emails already sent/logged to a recipient in the last 24h."""
    since = datetime.now(UTC) - timedelta(days=1)
    stmt = (
        select(func.count(EmailLog.id))
        .where(EmailLog.recipient == recipient)
        .where(EmailLog.status != "failed")
        .where(EmailLog.created_at >= since)
    )
    return int((await db.execute(stmt)).scalar() or 0)


async def _candidate_dogs(db: AsyncSession, request: BloodDonationRequest) -> list[DogProfile]:
    """Active, available dogs with active owners worth scoring against the new request."""
    stmt = (
        select(DogProfile)
        .join(DogProfile.owner)
        .where(
            DogProfile.is_active == True,  # noqa: E712
            DogProfile.is_available_for_donation == True,  # noqa: E712
            User.is_active == True,  # noqa: E712
        )
        .options(contains_eager(DogProfile.owner))
    )
    if request.blood_type_needed is not None:
        # Unknown blood type is too weak a signal to justify an email.
        stmt = stmt.where(DogProfile.blood_type.isnot(None))
    return list((await db.execute(stmt)).scalars().unique().all())


def _cities_match(owner_city: str | None, clinic_city: str | None) -> bool:
    """Match cities case-insensitively with whitespace trimmed; blank owner/clinic city matches."""
    owner_norm = (owner_city or "").strip().casefold()
    clinic_norm = (clinic_city or "").strip().casefold()
    if not owner_norm or not clinic_norm:
        return True
    return owner_norm == clinic_norm


async def notify_compatible_owners(db: AsyncSession, request: BloodDonationRequest) -> int:
    """Email eligible compatible active owners about a new request (T-1002).

    Owners without a city are treated as matching any clinic location.
    Returns the number of notification emails actually sent.
    """
    clinic = await db.scalar(select(Clinic).where(Clinic.id == request.clinic_id))
    assert clinic is not None, "request must reference an existing clinic"

    urgency_de = URGENCY_LABELS_DE.get(request.urgency, request.urgency.value)
    clinic_name = clinic.name
    clinic_city = clinic.city
    volume_ml = request.volume_ml
    request_id = request.id

    sent = 0
    seen_owners: set[UUID] = set()
    for dog in await _candidate_dogs(db, request):
        if compatibility_score(dog.blood_type, request.blood_type_needed) <= 0:
            continue
        if not dog.is_eligible_for_donation or dog.owner_id in seen_owners:
            continue

        owner = dog.owner
        assert owner is not None, "dog must have an owner"
        seen_owners.add(dog.owner_id)

        if not owner.is_active:
            continue
        if not _cities_match(owner.city, clinic_city):
            continue
        if await emails_sent_today(db, owner.email) >= MAX_EMAILS_PER_USER_PER_DAY:
            continue

        body = (
            "Guten Tag,\n\n"
            f"{clinic_name} in {clinic_city} benötigt eine Blutspende "
            f"({volume_ml} ml, Dringlichkeit: {urgency_de}).\n"
            f"Ihr Hund {dog.name} kommt als passender Spender infrage.\n\n"
            "Öffnen Sie bitte Hector, um die Anfrage einzusehen und direkt zu antworten.\n\n"
            "Vielen Dank für Ihre Hilfsbereitschaft!\n"
            "Ihr Hector-Team"
            f"{UNSUBSCRIBE_FOOTER}"
        )
        await send_email(
            db=db,
            recipient=owner.email,
            subject=f"Blutspende benötigt: {clinic_name} ({urgency_de})",
            body_text=body,
            template="match_notification",
            related_type="donation_request",
            related_id=request_id,
        )
        sent += 1

    return sent


async def notify_clinic_of_response(
    db: AsyncSession,
    response: DonationResponse,
) -> None:
    """Tell the requesting clinic that a donor accepted (T-1003)."""
    request = await db.scalar(
        select(BloodDonationRequest).where(BloodDonationRequest.id == response.request_id)
    )
    assert request is not None, "response must reference a request"
    clinic = await db.scalar(select(Clinic).where(Clinic.id == request.clinic_id))
    dog = await db.scalar(select(DogProfile).where(DogProfile.id == response.dog_id))
    assert clinic is not None and dog is not None, "related entities must exist"

    breed_label = dog.breed or "Mischling"
    body = (
        "Guten Tag,\n\n"
        "gute Nachrichten: Eine Hundehalterin oder ein Hundehalter hat den Hund "
        f"{dog.name} ({breed_label}) für Ihre Blutspendeanfrage angeboten.\n\n"
        "Bitte melden Sie sich bei Hector an und nehmen Sie dort Kontakt auf, "
        "um das weitere Vorgehen und einen Termin zu vereinbaren.\n\n"
        "Mit freundlichen Grüßen\n"
        "Ihr Hector-Team"
        f"{UNSUBSCRIBE_FOOTER}"
    )
    await send_email(
        db=db,
        recipient=clinic.email,
        subject="Neue Spendezusage für Ihre Blutspendeanfrage",
        body_text=body,
        template="response_received",
        related_type="donation_response",
        related_id=response.id,
    )
