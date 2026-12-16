"""Query, filtering, compatibility, and geo-sorting helpers for donation requests."""

from datetime import UTC, datetime
from typing import Literal

from fastapi import HTTPException, status
from sqlalchemy import Select, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from hector.geo_compat import GEO_WINDOW_LIMIT, build_geo_page
from hector.models.clinic import Clinic
from hector.models.dog_profile import BloodType, DogProfile
from hector.models.donation_request import BloodDonationRequest, RequestStatus, RequestUrgency
from hector.schemas.donation_request import (
    CompatibleDonationRequest,
    DonationRequestWithClinic,
    DonationRequestWithDistance,
)
from hector.services.compatibility import compatibility_score
from hector.services.geo import bounding_box

RequestSort = Literal["urgency", "date", "distance"]

# CRITICAL first, then URGENT, then ROUTINE
URGENCY_RANK = case(
    (BloodDonationRequest.urgency == RequestUrgency.CRITICAL, 0),
    (BloodDonationRequest.urgency == RequestUrgency.URGENT, 1),
    (BloodDonationRequest.urgency == RequestUrgency.ROUTINE, 2),
    else_=3,
)


def parse_blood_types(raw: str | None) -> list[BloodType]:
    """Parse one or more comma-separated blood types; 422 on any unknown value."""
    if raw is None:
        return []
    parts = [part.strip().upper() for part in raw.split(",") if part.strip()]
    allowed = {member.value for member in BloodType}
    invalid = [part for part in parts if part not in allowed]
    if invalid:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                f"Invalid blood_type value(s): {', '.join(invalid)}. "
                f"Allowed: {', '.join(sorted(allowed))}"
            ),
        )
    return [BloodType(part) for part in dict.fromkeys(parts)]


def as_utc(value: datetime | None) -> datetime | None:
    """Treat naive query datetimes as UTC so timestamptz comparisons are safe."""
    if value is None or value.tzinfo is not None:
        return value
    return value.replace(tzinfo=UTC)


def _visible_requests_base_query() -> Select[BloodDonationRequest]:
    """Select requests belonging to active, approved clinics with clinic preloaded."""
    # Every request has a clinic (non-null FK), so the inner join keeps all rows.
    # Pending or rejected clinics never leak into public or compatible listings.
    return (
        select(BloodDonationRequest)
        .join(Clinic, BloodDonationRequest.clinic_id == Clinic.id)
        .where(
            Clinic.is_approved == True,  # noqa: E712
            Clinic.is_active == True,  # noqa: E712
        )
        .options(selectinload(BloodDonationRequest.clinic))
    )


def apply_blood_type_compatibility_filter(
    stmt: Select[BloodDonationRequest],
    dog_blood_type: BloodType | None,
) -> Select[BloodDonationRequest]:
    """Restrict a request query to blood types compatible with the given donor dog."""
    if not dog_blood_type or dog_blood_type == BloodType.DEA_1_1_NEGATIVE:
        # Unknown dog blood type or universal donor (DEA 1.1 negative)
        return stmt
    if dog_blood_type == BloodType.DEA_1_1_POSITIVE:
        return stmt.where(
            (BloodDonationRequest.blood_type_needed == BloodType.DEA_1_1_POSITIVE)
            | (BloodDonationRequest.blood_type_needed.is_(None))
        )
    return stmt.where(
        (BloodDonationRequest.blood_type_needed == dog_blood_type)
        | (BloodDonationRequest.blood_type_needed.is_(None))
    )


async def fetch_compatible_requests(
    db: AsyncSession,
    dog: DogProfile,
    *,
    limit: int,
    offset: int,
) -> list[CompatibleDonationRequest]:
    """Return OPEN requests from visible clinics compatible with dog, scored and paged."""
    stmt = _visible_requests_base_query().where(BloodDonationRequest.status == RequestStatus.OPEN)
    stmt = apply_blood_type_compatibility_filter(stmt, dog.blood_type)
    stmt = stmt.order_by(URGENCY_RANK, BloodDonationRequest.created_at).limit(limit).offset(offset)

    requests = (await db.execute(stmt)).scalars().all()

    scored: list[CompatibleDonationRequest] = []
    for req in requests:
        base = DonationRequestWithClinic.model_validate(req)
        scored.append(
            CompatibleDonationRequest(
                **base.model_dump(),
                compatibility_score=compatibility_score(dog.blood_type, req.blood_type_needed),
            )
        )
    return scored


def _apply_request_filters(
    stmt: Select[BloodDonationRequest],
    *,
    status_filter: RequestStatus | None,
    q: str | None,
    blood_types: list[BloodType],
    urgency: RequestUrgency | None,
    city: str | None,
    needed_before: datetime | None,
    needed_after: datetime | None,
) -> Select[BloodDonationRequest]:
    """Apply status, blood type, urgency, search, date-window, and city filters."""
    if status_filter:
        stmt = stmt.where(BloodDonationRequest.status == status_filter)
    if blood_types:
        stmt = stmt.where(BloodDonationRequest.blood_type_needed.in_(blood_types))
    if urgency:
        stmt = stmt.where(BloodDonationRequest.urgency == urgency)

    search = (q or "").strip()
    if search:
        stmt = stmt.where(
            or_(
                BloodDonationRequest.patient_info.icontains(search, autoescape=True),
                Clinic.name.icontains(search, autoescape=True),
                Clinic.city.icontains(search, autoescape=True),
            )
        )

    before, after = as_utc(needed_before), as_utc(needed_after)
    if before is not None:
        stmt = stmt.where(BloodDonationRequest.needed_by_date <= before)
    if after is not None:
        stmt = stmt.where(BloodDonationRequest.needed_by_date >= after)

    if city:
        stmt = stmt.where(func.lower(Clinic.city) == city.strip().lower())
    return stmt


def _apply_geo_bounding_box(
    stmt: Select[BloodDonationRequest],
    lat: float | None,
    lng: float | None,
    max_distance_km: float | None,
) -> Select[BloodDonationRequest]:
    """Apply SQL bounding-box prefilter before exact Haversine filtering in Python."""
    if lat is None or lng is None or max_distance_km is None:
        return stmt
    lat_min, lat_max, lng_min, lng_max = bounding_box(lat, lng, max_distance_km)
    stmt = stmt.where(Clinic.latitude >= lat_min, Clinic.latitude <= lat_max)
    if lng_min <= lng_max:
        return stmt.where(Clinic.longitude >= lng_min, Clinic.longitude <= lng_max)
    # Antimeridian wrap
    return stmt.where((Clinic.longitude >= lng_min) | (Clinic.longitude <= lng_max))


def _apply_request_sort(
    stmt: Select[BloodDonationRequest],
    sort: RequestSort | None,
) -> Select[BloodDonationRequest]:
    """Order requests by date or urgency (which also serves as distance tie-breaker)."""
    if sort == "date":
        return stmt.order_by(
            BloodDonationRequest.needed_by_date, URGENCY_RANK, BloodDonationRequest.created_at
        )
    return stmt.order_by(
        URGENCY_RANK, BloodDonationRequest.needed_by_date, BloodDonationRequest.created_at
    )


async def fetch_donation_requests(
    db: AsyncSession,
    *,
    status_filter: RequestStatus | None,
    q: str | None,
    blood_type: str | None,
    urgency: RequestUrgency | None,
    city: str | None,
    needed_before: datetime | None,
    needed_after: datetime | None,
    sort: RequestSort | None,
    lat: float | None,
    lng: float | None,
    max_distance_km: float | None,
    limit: int,
    offset: int,
) -> list[DonationRequestWithDistance]:
    """Query, filter, sort, and optionally geo-paginate donation requests (T-1004, T-1006)."""
    blood_types = parse_blood_types(blood_type)

    stmt = _visible_requests_base_query()
    stmt = _apply_request_filters(
        stmt,
        status_filter=status_filter,
        q=q,
        blood_types=blood_types,
        urgency=urgency,
        city=city,
        needed_before=needed_before,
        needed_after=needed_after,
    )
    stmt = _apply_geo_bounding_box(stmt, lat, lng, max_distance_km)
    stmt = _apply_request_sort(stmt, sort)

    if lat is None or lng is None:
        stmt = stmt.limit(limit).offset(offset)
        result = await db.execute(stmt)
        return [DonationRequestWithDistance.model_validate(r) for r in result.scalars().all()]

    by_distance = sort in (None, "distance")
    if by_distance or max_distance_km is not None:
        # Exact distance work happens in Python, so page after the radius filter
        stmt = stmt.limit(GEO_WINDOW_LIMIT)
        page_limit, page_offset = limit, offset
    else:
        # Urgency/date sort without a radius: SQL paging stays exact
        stmt = stmt.limit(limit).offset(offset)
        page_limit, page_offset = limit, 0

    result = await db.execute(stmt)
    return build_geo_page(
        list(result.scalars().all()),
        lat,
        lng,
        page_limit,
        page_offset,
        max_distance_km=max_distance_km,
        sort_by_distance=by_distance,
    )
