"""Admin endpoints for platform management."""

from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from hector.auth.dependencies import RoleChecker
from hector.database import get_db
from hector.models.audit_log import AuditLog
from hector.models.clinic import Clinic
from hector.models.dog_profile import DogProfile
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
from hector.services.admin_helpers import (
    build_platform_statistics,
    build_user_with_counts,
    send_clinic_approved_emails,
    send_clinic_rejected_emails,
)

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
    details: dict[str, Any] | None = None,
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
) -> list[dict[str, Any]]:
    """List all users with filtering, pagination, and dog/clinic counts."""
    stmt = select(User)
    if role_filter:
        stmt = stmt.where(User.role == role_filter)
    if is_active is not None:
        stmt = stmt.where(User.is_active == is_active)
    if is_verified is not None:
        stmt = stmt.where(User.is_verified == is_verified)
    if email:
        stmt = stmt.where(User.email.ilike(f"%{email}%"))

    stmt = stmt.order_by(User.created_at.desc()).limit(limit).offset(offset)
    users = (await db.execute(stmt)).scalars().all()
    return [await build_user_with_counts(db, user) for user in users]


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
) -> dict[str, Any]:
    """Toggle a user's active status and record an audit entry."""
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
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
    return await build_user_with_counts(db, user)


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
    """Soft delete a user account and deactivate their dog profiles."""
    if str(user_id) != request.user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User ID confirmation does not match",
        )

    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )
    if user.role == UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete admin users",
        )

    user.is_active = False
    dogs = (await db.execute(select(DogProfile).where(DogProfile.owner_id == user_id))).scalars()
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
    """Get platform-wide statistics with grouped aggregates (T-703)."""
    assert current_user is not None
    return await build_platform_statistics(db, start_date=start_date, end_date=end_date)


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
    """Approve an active clinic registration, audit the action, and notify staff."""
    clinic = (await db.execute(select(Clinic).where(Clinic.id == clinic_id))).scalar_one_or_none()

    # Rejected (inactive) clinics must not be half-approved while staying hidden
    if not clinic or not clinic.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Clinic not found",
        )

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

    await send_clinic_approved_emails(db, clinic, approval_notes=request.approval_notes)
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
    """Soft-reject a clinic registration, audit the action, and notify staff."""
    clinic = (await db.execute(select(Clinic).where(Clinic.id == clinic_id))).scalar_one_or_none()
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

    await send_clinic_rejected_emails(db, clinic, rejection_reason=request.rejection_reason)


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
    """List audit entries with pagination, newest first."""
    assert current_user is not None
    stmt = select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).offset(offset)
    result = await db.execute(stmt)
    return list(result.scalars().all())
