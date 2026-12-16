"""Blood donation request management endpoints."""

import logging
from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from hector.auth.dependencies import CurrentUser, RoleChecker
from hector.database import get_db
from hector.models.clinic import Clinic
from hector.models.clinic_staff import clinic_staff_association
from hector.models.dog_profile import DogProfile
from hector.models.donation_request import BloodDonationRequest, RequestStatus, RequestUrgency
from hector.models.donation_response import DonationResponse
from hector.models.user import User, UserRole
from hector.schemas.donation_request import (
    CompatibleDonationRequest,
    DonationRequestCreate,
    DonationRequestResponse,
    DonationRequestUpdate,
    DonationRequestWithDistance,
    DonationRequestWithResponseCount,
)
from hector.services.notifications import notify_compatible_owners
from hector.services.request_queries import (
    RequestSort,
    fetch_compatible_requests,
    fetch_donation_requests,
)

LOG = logging.getLogger(__name__)

router = APIRouter(prefix="/requests", tags=["donation_requests"])

# Role checker for clinic staff and admin
clinic_staff_or_admin = RoleChecker([UserRole.CLINIC_STAFF, UserRole.ADMIN])
StaffUser = Annotated[User, Depends(clinic_staff_or_admin)]


@router.post(
    "",
    response_model=DonationRequestResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create donation request",
    description="Create a new blood donation request (clinic staff only)",
)
async def create_donation_request(
    request: DonationRequestCreate,
    current_user: CurrentUser,
    db: AsyncSession = Depends(get_db),
) -> BloodDonationRequest:
    """Create a new blood donation request for an approved clinic."""
    if current_user.role != UserRole.CLINIC_STAFF:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only clinic staff can create donation requests",
        )

    # Only an active, admin-approved clinic may post requests
    clinic_id = await db.scalar(
        select(Clinic.id)
        .join(clinic_staff_association, clinic_staff_association.c.clinic_id == Clinic.id)
        .where(
            clinic_staff_association.c.user_id == current_user.id,
            Clinic.is_active == True,  # noqa: E712
            Clinic.is_approved == True,  # noqa: E712
        )
        .order_by(Clinic.created_at)
        .limit(1)
    )
    if clinic_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your clinic must be approved by an administrator before posting requests",
        )

    new_request = BloodDonationRequest(
        clinic_id=clinic_id,
        created_by_user_id=current_user.id,
        blood_type_needed=request.blood_type_needed,
        volume_ml=request.volume_ml,
        urgency=request.urgency,
        patient_info=request.patient_info,
        needed_by_date=request.needed_by_date,
        status=RequestStatus.OPEN,
    )

    db.add(new_request)
    await db.commit()
    await db.refresh(new_request)

    # Best-effort owner notifications; must not fail the request (T-1002)
    try:
        await notify_compatible_owners(db, new_request)
    except Exception as exc:  # noqa: BLE001
        LOG.error("match notification failed: %s", exc)

    return new_request


@router.get(
    "/my-clinic",
    response_model=list[DonationRequestResponse],
    status_code=status.HTTP_200_OK,
    summary="List my clinic's requests",
    description="List all requests created by my clinic (clinic staff only)",
)
async def list_my_clinic_requests(
    current_user: StaffUser,
    status_filter: RequestStatus | None = Query(
        None, alias="status", description="Filter by status"
    ),
    limit: int = Query(50, ge=1, le=100, description="Number of results to return"),
    offset: int = Query(0, ge=0, description="Number of results to skip"),
    db: AsyncSession = Depends(get_db),
) -> list[BloodDonationRequest]:
    """List all donation requests created by the current user's clinic."""
    stmt = select(User).where(User.id == current_user.id).options(selectinload(User.clinics))
    user_with_clinics = (await db.execute(stmt)).scalar_one()

    if not user_with_clinics.clinics:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You must be linked to a clinic to view clinic requests",
        )

    clinic_ids = [clinic.id for clinic in user_with_clinics.clinics]
    requests_stmt = select(BloodDonationRequest).where(
        BloodDonationRequest.clinic_id.in_(clinic_ids)
    )
    if status_filter:
        requests_stmt = requests_stmt.where(BloodDonationRequest.status == status_filter)

    requests_stmt = (
        requests_stmt.order_by(BloodDonationRequest.created_at.desc()).limit(limit).offset(offset)
    )
    return list((await db.execute(requests_stmt)).scalars().all())


@router.get(
    "/compatible",
    response_model=list[CompatibleDonationRequest],
    status_code=status.HTTP_200_OK,
    summary="List compatible donation requests",
    description="List donation requests compatible with a specific dog (T-604)",
)
async def list_compatible_requests(
    current_user: CurrentUser,
    dog_id: UUID = Query(..., description="Dog ID to check compatibility for"),
    limit: int = Query(50, ge=1, le=100, description="Number of results to return"),
    offset: int = Query(0, ge=0, description="Number of results to skip"),
    db: AsyncSession = Depends(get_db),
) -> list[CompatibleDonationRequest]:
    """List open donation requests compatible with a specific dog owned by the caller."""
    dog = (await db.execute(select(DogProfile).where(DogProfile.id == dog_id))).scalar_one_or_none()
    if not dog:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dog profile not found",
        )

    # Ownership check: never leak eligibility data for other users' dogs
    if dog.owner_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This dog does not belong to you",
        )

    if not dog.is_eligible_for_donation:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dog is not eligible for donation (check weight, age, and last donation date)",
        )

    return await fetch_compatible_requests(db, dog, limit=limit, offset=offset)


@router.get(
    "",
    response_model=list[DonationRequestWithDistance],
    status_code=status.HTTP_200_OK,
    summary="List all open donation requests",
    description="List donation requests with optional search, filters, and sort (T-1006)",
)
async def list_donation_requests(
    status_filter: RequestStatus | None = Query(
        RequestStatus.OPEN, alias="status", description="Filter by status"
    ),
    q: str | None = Query(
        None,
        max_length=200,
        description="Case-insensitive text search in patient info, clinic name, or clinic city",
    ),
    blood_type: str | None = Query(
        None,
        max_length=200,
        description="Blood type needed; one value or comma-separated (e.g. DEA_1_1_NEGATIVE)",
    ),
    urgency: RequestUrgency | None = Query(None, description="Filter by urgency level"),
    city: str | None = Query(
        None, max_length=100, description="Filter by clinic city (case-insensitive)"
    ),
    needed_before: datetime | None = Query(
        None, description="Only requests needed on or before this time"
    ),
    needed_after: datetime | None = Query(
        None, description="Only requests needed on or after this time"
    ),
    sort: RequestSort | None = Query(
        None,
        description=(
            "urgency (CRITICAL first, then needed-by date), date (needed-by date, soonest "
            "first), or distance (needs lat/lng). Default: distance with lat/lng, else urgency"
        ),
    ),
    lat: float | None = Query(None, ge=-90, le=90, description="Latitude for distance sort"),
    lng: float | None = Query(None, ge=-180, le=180, description="Longitude for distance sort"),
    max_distance_km: float | None = Query(
        None, gt=0, le=2000, description="Only include clinics within this radius"
    ),
    limit: int = Query(50, ge=1, le=100, description="Number of results to return"),
    offset: int = Query(0, ge=0, description="Number of results to skip"),
    db: AsyncSession = Depends(get_db),
) -> list[DonationRequestWithDistance]:
    """List donation requests with optional search, filtering, and sorting."""
    return await fetch_donation_requests(
        db,
        status_filter=status_filter,
        q=q,
        blood_type=blood_type,
        urgency=urgency,
        city=city,
        needed_before=needed_before,
        needed_after=needed_after,
        sort=sort,
        lat=lat,
        lng=lng,
        max_distance_km=max_distance_km,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{request_id}",
    response_model=DonationRequestWithResponseCount,
    status_code=status.HTTP_200_OK,
    summary="Get single donation request",
    description="Get details of a specific donation request (public endpoint)",
)
async def get_donation_request(
    request_id: UUID,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Get a single donation request by ID with its clinic and response count."""
    stmt = (
        select(BloodDonationRequest)
        .where(BloodDonationRequest.id == request_id)
        .options(selectinload(BloodDonationRequest.clinic))
    )
    donation_request = (await db.execute(stmt)).scalar_one_or_none()
    if not donation_request:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donation request not found",
        )

    # Count responses for this request (T-502)
    count_stmt = select(func.count(DonationResponse.id)).where(
        DonationResponse.request_id == request_id
    )
    response_count = int((await db.execute(count_stmt)).scalar() or 0)

    return {
        **DonationRequestResponse.model_validate(donation_request).model_dump(),
        "response_count": response_count,
    }


@router.put(
    "/{request_id}",
    response_model=DonationRequestResponse,
    status_code=status.HTTP_200_OK,
    summary="Update donation request",
    description="Update a donation request (staff of creating clinic only)",
)
async def update_donation_request(
    request_id: UUID,
    request: DonationRequestUpdate,
    current_user: CurrentUser,
    db: AsyncSession = Depends(get_db),
) -> BloodDonationRequest:
    """Update a donation request (only by staff of the creating clinic)."""
    stmt = (
        select(BloodDonationRequest)
        .where(BloodDonationRequest.id == request_id)
        .options(selectinload(BloodDonationRequest.clinic).selectinload(Clinic.staff))
    )
    donation_request = (await db.execute(stmt)).scalar_one_or_none()
    if not donation_request:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donation request not found",
        )

    if donation_request.status in [RequestStatus.FULFILLED, RequestStatus.CANCELLED]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Cannot update request with status {donation_request.status}",
        )

    is_staff = any(staff.id == current_user.id for staff in donation_request.clinic.staff)
    if not is_staff:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You must be staff of the clinic that created this request to update it",
        )

    for field, value in request.model_dump(exclude_unset=True).items():
        setattr(donation_request, field, value)

    await db.commit()
    await db.refresh(donation_request)
    return donation_request


@router.post(
    "/{request_id}/cancel",
    response_model=DonationRequestResponse,
    status_code=status.HTTP_200_OK,
    summary="Cancel donation request",
    description="Cancel a donation request (staff of creating clinic only)",
)
async def cancel_donation_request(
    request_id: UUID,
    current_user: CurrentUser,
    db: AsyncSession = Depends(get_db),
) -> BloodDonationRequest:
    """Cancel a donation request (only by staff of the creating clinic)."""
    stmt = (
        select(BloodDonationRequest)
        .where(BloodDonationRequest.id == request_id)
        .options(selectinload(BloodDonationRequest.clinic).selectinload(Clinic.staff))
    )
    donation_request = (await db.execute(stmt)).scalar_one_or_none()
    if not donation_request:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donation request not found",
        )

    if donation_request.status == RequestStatus.FULFILLED:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Cannot cancel a fulfilled request",
        )

    is_staff = any(staff.id == current_user.id for staff in donation_request.clinic.staff)
    if not is_staff:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You must be staff of the clinic that created this request to cancel it",
        )

    donation_request.status = RequestStatus.CANCELLED
    await db.commit()
    await db.refresh(donation_request)
    return donation_request
