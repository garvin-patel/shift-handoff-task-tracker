from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models import User

# Arbitrary constant key for the Postgres advisory lock that serializes shift start/end.
SHIFT_LOCK_KEY = 74_201


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(dt: datetime) -> datetime:
    """Times without a time zone are taken as UTC. SQLite (used by the fast tests) drops the zone."""
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def not_found(what: str, id_: int) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{what} {id_} not found")


def conflict(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


def bad_request(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)


def forbidden(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


def is_supervisor(user: User) -> bool:
    return user.role == "supervisor"


def lock_shifts(db: Session, org_id: int) -> None:
    """Serialize shift start/end within one organization, so it can't get two active shifts.

    Held until the transaction ends. No-op on non-Postgres databases (tests).
    """
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(:key, :org)"), {"key": SHIFT_LOCK_KEY, "org": org_id})
