"""Admin endpoints for platform management."""

import logging
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute, selectinload
from sqlalchemy.sql.selectable import Select

from hector.auth.dependencies import RoleChecker
from hector.database import get_db
from hector.models.audit_log import AuditLog
from hector.models.base import BaseModel
from hector.models.clinic import Clinic
from hector.models.clinic_staff import clinic_staff_association
from hector.models.dog_profile import DogProfile
from hector.models.donation_request import BloodDonationRequest
from hector.models.donation_response import DonationResponse, ResponseStatus
from hector.models.user import User, UserRole
from hector.schemas.admin import (
    ApproveClinicRequest,
    AuditLogResponse,
    DeleteUserRequest,
    PlatformStatistics,
    RejectClinicRequest,
    ToggleUserActiveRequest,
    UserWithCounts,
)
from hector.schemas.clinic import ClinicResponse
from hector.services.email import send_email

LOG = logging.getLogger(__name__)

router = APIRouter(prefix="/admin", tags=["admin"])

# Admin-only role checker
admin_only = RoleChecker([UserRole.ADMIN])
AdminUser = Annotated[User, Depends(admin_only)]


async def _record_action(
    db: AsyncSession,
    actor_user_id: UUID,
    action: str,
    target_type: str,
    target_id: str,
    details: dict | None = None,
) -> None:
    """Persist one immutable audit entry for a privileged action."""
    assert action and target_type and target_id
    db.add(
        AuditLog(
            actor_user_id=actor_user_id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            details=details,
        )
    )


async def _clinic_recipients(db: AsyncSession, clinic_id: UUID, clinic_email: str) -> list[str]:
    """Clinic contact email plus linked staff emails, deduplicated case-insensitively."""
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


@router.get(
    "/users",
    response_model=list[UserWithCounts],
    status_code=status.HTTP_200_OK,
    summary="List all users",
    description="List all users with filters and counts (admin only)",
)
async def list_all_users(
    current_user: AdminUser,
    role_filter: UserRole | None = Query(None, alias="role", description="Filter by role"),
    is_active: bool | None = Query(None, description="Filter by active status"),
    is_verified: bool | None = Query(None, description="Filter by verified status"),
    email: str | None = Query(None, description="Search by email (partial match)"),
    limit: int = Query(50, ge=1, le=100, description="Number of results to return"),
    offset: int = Query(0, ge=0, description="Number of results to skip"),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    """
    List all users with filtering and pagination.

    Args:
        current_user: Current authenticated admin user
        role_filter: Optional role filter
        is_active: Optional active status filter
        is_verified: Optional verified status filter
        email: Optional email search (partial match)
        limit: Maximum number of results
        offset: Number of results to skip
        db: Database session

    Returns:
        List of users with dog and clinic counts

    Raises:
        403: User is not an admin
    """
    # Build query
    stmt = select(User)

    # Apply filters
    if role_filter:
        stmt = stmt.where(User.role == role_filter)
    if is_active is not None:
        stmt = stmt.where(User.is_active == is_active)
    if is_verified is not None:
        stmt = stmt.where(User.is_verified == is_verified)
    if email:
        stmt = stmt.where(User.email.ilike(f"%{email}%"))

    # Sort by created_at descending
    stmt = stmt.order_by(User.created_at.desc())

    # Apply pagination
    stmt = stmt.limit(limit).offset(offset)

    result = await db.execute(stmt)
    users = result.scalars().all()

    # Get counts for each user
    user_list = []
    for user in users:
        # Count dogs
        dog_count_stmt = select(func.count(DogProfile.id)).where(DogProfile.owner_id == user.id)
        dog_count_result = await db.execute(dog_count_stmt)
        dog_count = dog_count_result.scalar() or 0

        # Count clinics - load clinics and count
        user_with_clinics_stmt = (
            select(User).where(User.id == user.id).options(selectinload(User.clinics))
        )
        user_with_clinics_result = await db.execute(user_with_clinics_stmt)
        user_with_clinics = user_with_clinics_result.scalar_one()
        clinic_count = len(user_with_clinics.clinics)

        user_list.append(
            {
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
        )

    return user_list


@router.post(
    "/users/{user_id}/toggle-active",
    response_model=UserWithCounts,
    status_code=status.HTTP_200_OK,
    summary="Toggle user active status",
    description="Enable or disable a user account (admin only)",
)
async def toggle_user_active(
    user_id: UUID,
    request: ToggleUserActiveRequest,
    current_user: AdminUser,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """
    Toggle a user's active status.

    Args:
        user_id: User UUID
        request: Optional reason for toggle
        current_user: Current authenticated admin user
        db: Database session

    Returns:
        Updated user with counts

    Raises:
        400: Admin tried to disable their own account
        403: User is not an admin
        404: User not found
    """
    # Get user
    stmt = select(User).where(User.id == user_id)
    result = await db.execute(stmt)
    user = result.scalar_one_or_none()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # An admin locking themselves out could leave the platform with no admin
    if user.id == current_user.id and user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot disable your own account",
        )

    # Toggle active status and record who did it (T-701)
    user.is_active = not user.is_active
    await _record_action(
        db,
        actor_user_id=current_user.id,
        action="user.toggle_active",
        target_type="user",
        target_id=str(user.id),
        details={"reason": request.reason or "", "new_state": user.is_active},
    )
    await db.commit()
    await db.refresh(user)

    # Get counts
    dog_count_stmt = select(func.count(DogProfile.id)).where(DogProfile.owner_id == user.id)
    dog_count_result = await db.execute(dog_count_stmt)
    dog_count = dog_count_result.scalar() or 0

    user_with_clinics_stmt = (
        select(User).where(User.id == user.id).options(selectinload(User.clinics))
    )
    user_with_clinics_result = await db.execute(user_with_clinics_stmt)
    user_with_clinics = user_with_clinics_result.scalar_one()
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


@router.delete(
    "/users/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete user account",
    description="Soft delete a user account (admin only)",
)
async def delete_user(
    user_id: UUID,
    request: DeleteUserRequest,
    current_user: AdminUser,
    db: AsyncSession = Depends(get_db),
) -> None:
    """
    Soft delete a user account.

    Args:
        user_id: User UUID
        request: Confirmation with user_id and optional reason
        current_user: Current authenticated admin user
        db: Database session

    Returns:
        None (204 No Content)

    Raises:
        400: User ID confirmation mismatch or trying to delete another admin
        403: User is not an admin
        404: User not found
    """
    # Verify user_id confirmation matches
    if str(user_id) != request.user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User ID confirmation does not match",
        )

    # Get user
    stmt = select(User).where(User.id == user_id)
    result = await db.execute(stmt)
    user = result.scalar_one_or_none()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    # Cannot delete other admins
    if user.role == UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete admin users",
        )

    # Soft delete: set is_active to False
    # This preserves all historical data and relationships
    user.is_active = False

    # Also mark all their dogs as inactive
    dogs_stmt = select(DogProfile).where(DogProfile.owner_id == user_id)
    dogs_result = await db.execute(dogs_stmt)
    dogs = dogs_result.scalars().all()

    for dog in dogs:
        dog.is_active = False

    await _record_action(
        db,
        actor_user_id=current_user.id,
        action="user.delete",
        target_type="user",
        target_id=str(user.id),
        details={"reason": request.reason or ""},
    )
    await db.commit()


@router.get(
    "/stats",
    response_model=PlatformStatistics,
    status_code=status.HTTP_200_OK,
    summary="View platform statistics",
    description="View platform-wide statistics (admin only)",
)
async def get_platform_statistics(
    current_user: AdminUser,
    start_date: datetime | None = Query(None, description="Start date for filtering"),
    end_date: datetime | None = Query(None, description="End date for filtering"),
    db: AsyncSession = Depends(get_db),
) -> PlatformStatistics:
    """
    Get platform-wide statistics with grouped aggregates (T-703).

    Args:
        current_user: Current authenticated admin user
        start_date: Optional lower bound on record creation time
        end_date: Optional upper bound on record creation time
        db: Database session

    Returns:
        Platform statistics

    Raises:
        403: User is not an admin
    """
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


def _ranged_count(
    created_col: InstrumentedAttribute,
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
    group_col: InstrumentedAttribute,
    created_col: InstrumentedAttribute,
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


@router.post(
    "/clinics/{clinic_id}/approve",
    response_model=ClinicResponse,
    status_code=status.HTTP_200_OK,
    summary="Approve clinic",
    description="Approve a clinic registration (admin only)",
)
async def approve_clinic(
    clinic_id: UUID,
    request: ApproveClinicRequest,
    current_user: AdminUser,
    db: AsyncSession = Depends(get_db),
) -> Clinic:
    """
    Approve a clinic registration.

    Args:
        clinic_id: Clinic UUID
        request: Optional approval notes
        current_user: Current authenticated admin user
        db: Database session

    Returns:
        Updated clinic

    Raises:
        403: User is not an admin
        404: Clinic not found or already rejected
    """
    # Get clinic
    stmt = select(Clinic).where(Clinic.id == clinic_id)
    result = await db.execute(stmt)
    clinic = result.scalar_one_or_none()

    # Rejected (inactive) clinics must not be half-approved while staying hidden
    if not clinic or not clinic.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Clinic not found",
        )

    # Set is_approved to True and record the decision (T-704)
    clinic.is_approved = True

    await _record_action(
        db,
        actor_user_id=current_user.id,
        action="clinic.approve",
        target_type="clinic",
        target_id=str(clinic.id),
        details={"notes": request.approval_notes or ""},
    )

    await db.commit()

    notes = (request.approval_notes or "").strip()
    notes_block = f"\n\nNotes from the Hector team:\n{notes}" if notes else ""
    await _notify_clinic(
        db,
        clinic,
        subject=f"Your clinic {clinic.name} is approved on Hector",
        body=(
            f"Good news: {clinic.name} is now approved on Hector.\n\n"
            "Your staff can now create blood donation requests and dog owners "
            f"can find your clinic.{notes_block}"
        ),
        template="clinic_approved",
    )
    await db.refresh(clinic)

    return clinic


@router.post(
    "/clinics/{clinic_id}/reject",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Reject clinic",
    description="Reject a clinic registration (admin only)",
)
async def reject_clinic(
    clinic_id: UUID,
    request: RejectClinicRequest,
    current_user: AdminUser,
    db: AsyncSession = Depends(get_db),
) -> None:
    """
    Reject a clinic registration.

    Args:
        clinic_id: Clinic UUID
        request: Rejection reason
        current_user: Current authenticated admin user
        db: Database session

    Returns:
        None (204 No Content)

    Raises:
        403: User is not an admin
        404: Clinic not found
    """
    # Get clinic
    stmt = select(Clinic).where(Clinic.id == clinic_id)
    result = await db.execute(stmt)
    clinic = result.scalar_one_or_none()

    if not clinic:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Clinic not found",
        )

    # Soft delete preserves historical requests and responses (T-704);
    # clearing approval keeps a rejected clinic out of every approved-only query
    clinic.is_active = False
    clinic.is_approved = False

    await _record_action(
        db,
        actor_user_id=current_user.id,
        action="clinic.reject",
        target_type="clinic",
        target_id=str(clinic.id),
        details={"reason": request.rejection_reason},
    )

    await db.commit()

    await _notify_clinic(
        db,
        clinic,
        subject=f"Your clinic registration for {clinic.name} was not approved",
        body=(
            f"We reviewed the registration for {clinic.name} and could not approve it.\n\n"
            f"Reason:\n{request.rejection_reason}\n\n"
            "If you think this is a mistake, contact the Hector team or register again "
            "with corrected details."
        ),
        template="clinic_rejected",
    )


@router.get(
    "/audit-log",
    response_model=list[AuditLogResponse],
    status_code=status.HTTP_200_OK,
    summary="List audit log entries",
    description="List privileged actions, newest first (admin only)",
)
async def list_audit_log(
    current_user: AdminUser,
    limit: int = Query(50, ge=1, le=100, description="Number of results to return"),
    offset: int = Query(0, ge=0, description="Number of results to skip"),
    db: AsyncSession = Depends(get_db),
) -> list[AuditLog]:
    """
    List audit entries with pagination, newest first.

    Args:
        current_user: Current authenticated admin user
        limit: Maximum number of entries
        offset: Number of entries to skip
        db: Database session

    Returns:
        List of audit log entries

    Raises:
        403: User is not an admin
    """
    assert current_user is not None
    stmt = select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).offset(offset)
    result = await db.execute(stmt)
    return list(result.scalars().all())
