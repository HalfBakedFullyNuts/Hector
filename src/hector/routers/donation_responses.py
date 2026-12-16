"""Blood donation response management endpoints."""

import logging
from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from hector.auth.dependencies import CurrentUser
from hector.database import get_db
from hector.models.clinic import Clinic
from hector.models.dog_profile import DogProfile
from hector.models.donation_request import BloodDonationRequest, RequestStatus
from hector.models.donation_response import DonationResponse, ResponseStatus
from hector.models.user import UserRole
from hector.schemas.donation_response import (
    DonationResponseCreate,
    DonationResponseResponse,
    DonationResponseWithDetails,
)
from hector.services.notifications import notify_clinic_of_response

LOG = logging.getLogger(__name__)

router = APIRouter(prefix="/requests", tags=["donation-requests"])


def _ineligibility_reasons(dog: DogProfile) -> list[str]:
    """Collect human-readable reasons why an active, available dog cannot donate."""
    reasons: list[str] = []
    if dog.weight_kg < 25:
        reasons.append("weight must be at least 25kg")
    age = dog.age_years
    if age < 1 or age > 8:
        reasons.append("age must be between 1-8 years")
    if dog.last_donation_date:
        weeks_since = (datetime.now(UTC).date() - dog.last_donation_date).days // 7
        if weeks_since < 8:
            reasons.append(f"last donation was only {weeks_since} weeks ago (need 8+)")
    return reasons


@router.get(
    "/my-responses",
    response_model=list[DonationResponseWithDetails],
    status_code=status.HTTP_200_OK,
    summary="List my dogs' responses",
    description="List all responses for authenticated user's dogs",
)
async def list_my_responses(
    current_user: CurrentUser,
    status_filter: ResponseStatus | None = Query(
        None, alias="status", description="Filter by status"
    ),
    limit: int = Query(50, ge=1, le=100, description="Number of results to return"),
    offset: int = Query(0, ge=0, description="Number of results to skip"),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    """List all donation responses for the current user's dogs."""
    responses_stmt = (
        select(DonationResponse)
        .where(DonationResponse.owner_id == current_user.id)
        .options(
            selectinload(DonationResponse.dog),
            selectinload(DonationResponse.request).selectinload(BloodDonationRequest.clinic),
        )
    )
    if status_filter:
        responses_stmt = responses_stmt.where(DonationResponse.status == status_filter)
    responses_stmt = (
        responses_stmt.order_by(DonationResponse.created_at.desc()).limit(limit).offset(offset)
    )

    responses = (await db.execute(responses_stmt)).scalars().all()
    return [
        {
            **DonationResponseResponse.model_validate(resp).model_dump(),
            "dog": resp.dog,
            "owner_email": current_user.email,
            "request": resp.request,
            "clinic": resp.request.clinic if resp.request else None,
        }
        for resp in responses
    ]


@router.post(
    "/responses/{response_id}/complete",
    response_model=DonationResponseResponse,
    status_code=status.HTTP_200_OK,
    summary="Mark response as completed",
    description="Mark a donation response as completed (clinic staff only)",
)
async def complete_donation_response(
    response_id: UUID,
    current_user: CurrentUser,
    db: AsyncSession = Depends(get_db),
) -> DonationResponse:
    """Mark an accepted donation response as completed and update the dog's last donation date."""
    stmt = (
        select(DonationResponse)
        .where(DonationResponse.id == response_id)
        .options(
            selectinload(DonationResponse.dog),
            selectinload(DonationResponse.request)
            .selectinload(BloodDonationRequest.clinic)
            .selectinload(Clinic.staff),
        )
    )
    donation_response = (await db.execute(stmt)).scalar_one_or_none()
    if not donation_response:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donation response not found",
        )

    if donation_response.status != ResponseStatus.ACCEPTED:
        detail_msg = (
            f"Can only complete responses with status ACCEPTED "
            f"(current: {donation_response.status})"
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=detail_msg,
        )

    is_staff = any(staff.id == current_user.id for staff in donation_response.request.clinic.staff)
    if not is_staff and current_user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You must be staff of the clinic that created the request",
        )

    donation_response.status = ResponseStatus.COMPLETED
    donation_response.dog.last_donation_date = datetime.now(UTC).date()

    await db.commit()
    await db.refresh(donation_response)
    return donation_response


@router.post(
    "/{request_id}/respond",
    response_model=DonationResponseResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Respond to donation request",
    description="Create a response to a donation request (dog owners only)",
)
async def respond_to_donation_request(
    request_id: UUID,
    response: DonationResponseCreate,
    current_user: CurrentUser,
    db: AsyncSession = Depends(get_db),
) -> DonationResponse:
    """Create a dog owner's response to an open blood donation request."""
    if current_user.role != UserRole.DOG_OWNER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only dog owners can respond to donation requests",
        )

    donation_request = (
        await db.execute(select(BloodDonationRequest).where(BloodDonationRequest.id == request_id))
    ).scalar_one_or_none()
    if not donation_request:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Donation request not found",
        )
    if donation_request.status != RequestStatus.OPEN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot respond to request with status {donation_request.status}",
        )

    dog = (
        await db.execute(select(DogProfile).where(DogProfile.id == response.dog_id))
    ).scalar_one_or_none()
    if not dog:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dog profile not found",
        )
    if dog.owner_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This dog does not belong to you",
        )

    if response.status == ResponseStatus.ACCEPTED:
        if not dog.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Dog profile is inactive",
            )
        if not dog.is_available_for_donation:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Dog is not marked as available for donation",
            )
        if not dog.is_eligible_for_donation:
            reasons = _ineligibility_reasons(dog)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Dog is not eligible for donation: {'; '.join(reasons)}",
            )

    existing_response = (
        await db.execute(
            select(DonationResponse).where(
                and_(
                    DonationResponse.request_id == request_id,
                    DonationResponse.dog_id == response.dog_id,
                )
            )
        )
    ).scalar_one_or_none()
    if existing_response:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already responded to this request with this dog",
        )

    new_response = DonationResponse(
        request_id=request_id,
        dog_id=response.dog_id,
        owner_id=current_user.id,
        status=response.status,
        response_message=response.response_message,
    )
    db.add(new_response)

    try:
        await db.commit()
        await db.refresh(new_response)
    except IntegrityError:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already responded to this request with this dog",
        )

    # Clinic notification on acceptances only (T-1003)
    if response.status == ResponseStatus.ACCEPTED:
        try:
            await notify_clinic_of_response(db, new_response)
        except Exception as exc:  # noqa: BLE001
            LOG.error("response notification failed: %s", exc)

    return new_response


@router.get(
    "/{request_id}/responses",
    response_model=list[DonationResponseWithDetails],
    status_code=status.HTTP_200_OK,
    summary="List responses to request",
    description="List all responses to a donation request (clinic staff only)",
)
async def list_request_responses(
    request_id: UUID,
    current_user: CurrentUser,
    status_filter: ResponseStatus | None = Query(
        None, alias="status", description="Filter by status"
    ),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    """List all responses to a donation request for authorized clinic staff or admins."""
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

    is_staff = any(staff.id == current_user.id for staff in donation_request.clinic.staff)
    if not is_staff and current_user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You must be staff of the clinic that created this request",
        )

    responses_stmt = (
        select(DonationResponse)
        .where(DonationResponse.request_id == request_id)
        .options(
            selectinload(DonationResponse.dog),
            selectinload(DonationResponse.owner),
        )
    )
    if status_filter:
        responses_stmt = responses_stmt.where(DonationResponse.status == status_filter)
    responses_stmt = responses_stmt.order_by(DonationResponse.created_at)

    responses = (await db.execute(responses_stmt)).scalars().all()
    return [
        {
            **DonationResponseResponse.model_validate(resp).model_dump(),
            "dog": resp.dog,
            "owner_email": resp.owner.email,
        }
        for resp in responses
    ]
