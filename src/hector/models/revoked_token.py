"""Revoked JWT denylist for server-side logout (T-207)."""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from .base import BaseModel


class RevokedToken(BaseModel):
    """One revoked access or refresh token, keyed by its unique jti claim."""

    __tablename__ = "revoked_tokens"

    jti: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        unique=True,
        index=True,
        doc="Unique JWT identifier (jti claim) of the revoked token",
    )

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
        doc="Owner of the revoked token",
    )

    token_type: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        doc="Token type: access or refresh",
    )

    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        index=True,
        doc="Original token expiry; rows past this time can be purged",
    )

    revoked_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(UTC),
        doc="When the token was revoked",
    )

    def __repr__(self) -> str:
        """Return string representation of the revoked token."""
        return f"<RevokedToken(jti={self.jti}, token_type={self.token_type})>"
