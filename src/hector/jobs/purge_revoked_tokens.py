"""Denylist housekeeping for revoked JWTs (T-207)."""

import logging
from datetime import UTC, datetime

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from hector.models.revoked_token import RevokedToken

LOG = logging.getLogger(__name__)


async def purge_expired_revoked_tokens(db: AsyncSession, now: datetime | None = None) -> int:
    """Delete denylist rows whose token already expired; returns the number removed.

    An expired token already fails the JWT expiry check, so its row is dead weight.
    """
    cutoff = now or datetime.now(UTC)
    result = await db.execute(delete(RevokedToken).where(RevokedToken.expires_at < cutoff))
    await db.commit()
    removed = int(getattr(result, "rowcount", 0) or 0)
    if removed:
        LOG.info("Purged %d expired revoked tokens", removed)
    return removed
