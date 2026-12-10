"""Numbers for the Insights page: how much work is open, what keeps getting handed over, and how fast handoffs are read.

Everything is computed from the existing tables, so there is nothing extra to keep in sync.
"""

from collections import Counter
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models import Handoff, Task, handoff_tasks
from app.services.common import utcnow


def _utc(dt: datetime) -> datetime:
    # SQLite (used by the fast tests) returns times without a time zone; they are stored in UTC.
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _brief(t: Task) -> dict:
    return {"id": t.id, "title": t.title, "priority": t.priority, "status": t.status, "created_at": t.created_at}


def insights(db: Session, org_id: int) -> dict:
    now = utcnow()
    day_ago = now - timedelta(hours=24)
    week_ago = now - timedelta(days=7)

    tasks = list(db.scalars(select(Task).where(Task.org_id == org_id).options(selectinload(Task.assignee))))
    status = Counter(t.status for t in tasks)
    unfinished = [t for t in tasks if t.status != "completed"]

    recent_done = [t for t in tasks if t.completed_at and _utc(t.completed_at) >= week_ago]
    avg_hours = (
        round(sum((_utc(t.completed_at) - _utc(t.created_at)).total_seconds() for t in recent_done) / len(recent_done) / 3600, 1)
        if recent_done else None
    )

    # How many handoffs each unfinished task has been part of.
    times = dict(
        db.execute(
            select(handoff_tasks.c.task_id, func.count())
            .join(Task, Task.id == handoff_tasks.c.task_id)
            .where(Task.org_id == org_id)
            .group_by(handoff_tasks.c.task_id)
        ).all()
    )
    carried = sorted(
        (t for t in unfinished if times.get(t.id, 0) >= 2),
        key=lambda t: (-times[t.id], t.id),
    )

    handoffs = list(db.scalars(select(Handoff).where(Handoff.org_id == org_id).options(selectinload(Handoff.from_shift), selectinload(Handoff.tasks))
                               .order_by(Handoff.created_at.desc(), Handoff.id.desc())))
    acked = [h for h in handoffs if h.acknowledged_at]
    avg_ack = (
        round(sum((_utc(h.acknowledged_at) - _utc(h.created_at)).total_seconds() for h in acked) / len(acked) / 60)
        if acked else None
    )

    by_department = Counter(t.assigned_department or "No department" for t in unfinished)
    by_person = Counter(t.assignee.name for t in unfinished if t.assignee)

    return {
        "open": status["open"],
        "in_progress": status["in_progress"],
        "completed": status["completed"],
        "unfinished_high": sum(t.priority == "high" for t in unfinished),
        "unassigned_unfinished": sum(t.assigned_user_id is None for t in unfinished),
        "completed_last_24h": sum(bool(t.completed_at) and _utc(t.completed_at) >= day_ago for t in tasks),
        "created_last_24h": sum(_utc(t.created_at) >= day_ago for t in tasks),
        "avg_hours_to_complete": avg_hours,
        "avg_minutes_to_acknowledge": avg_ack,
        "handoffs_total": len(handoffs),
        "handoffs_acknowledged": len(acked),
        "oldest_unfinished": [_brief(t) for t in sorted(unfinished, key=lambda t: (_utc(t.created_at), t.id))[:3]],
        "carried_over": [{**_brief(t), "times_handed_over": times[t.id]} for t in carried[:5]],
        "by_department": [{"name": n, "count": c} for n, c in by_department.most_common()],
        "by_person": [{"name": n, "count": c} for n, c in by_person.most_common(6)],
        "recent_handoffs": [
            {"id": h.id, "shift_name": h.from_shift.name, "created_at": h.created_at,
             "task_count": len(h.tasks), "acknowledged": h.acknowledged_at is not None}
            for h in reversed(handoffs[:8])
        ],
    }
