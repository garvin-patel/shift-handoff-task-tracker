"""Notifications: tell people when something needs them.

Who hears about what (never about your own actions):
  assigned   a task is assigned to you (also when a routine creates it for you)
  comment    someone adds a note to a task you're assigned to or reported
  completed  someone finishes a task you reported
  handoff    a shift ended and handed over its work (every supervisor)

Each one is a row in `notifications`, shown under the bell. People who leave email
notifications on also get "assigned" and "handoff" ones by email. Emails are queued on the
database session and sent only after the change is committed, so a rolled-back change
never sends mail, and in the background, so a slow mail server never slows the app.
"""

from sqlalchemy import event, func, select, update
from sqlalchemy.orm import Session

from app import mailer
from app.config import settings
from app.models import Handoff, Notification, Task, User
from app.services.common import not_found, utcnow

EMAIL_KINDS = {"assigned", "handoff"}
_PENDING = "pending_emails"


def _quote(title: str) -> str:
    return f'"{title if len(title) <= 80 else title[:77] + "..."}"'


def _add(db: Session, user: User, actor: User | None, kind: str, message: str, *,
         task: Task | None = None, handoff: Handoff | None = None, email_subject: str | None = None,
         link: str = "") -> None:
    if actor is not None and user.id == actor.id:
        return  # nobody needs to be told about their own action
    db.add(Notification(user_id=user.id, kind=kind, message=message[:500],
                        task_id=task.id if task else None, handoff_id=handoff.id if handoff else None,
                        actor_id=actor.id if actor else None))
    if kind in EMAIL_KINDS and user.email_notifications:
        text = (
            f"Hi {user.name.split()[0]},\n\n{message}.\n\nOpen it here: {settings.app_url}/#{link}\n\n"
            "You can turn these emails off from your profile menu in Shift Handoff."
        )
        db.info.setdefault(_PENDING, []).append((user.email, email_subject or message, text))


def task_assigned(db: Session, task: Task, assignee_id: int | None, actor: User) -> None:
    if assignee_id is None:
        return
    assignee = db.get(User, assignee_id)
    if assignee is None:
        return
    where = f" ({task.location})" if task.location else ""
    _add(db, assignee, actor, "assigned", f"{actor.name} assigned you {_quote(task.title)}{where}",
         task=task, email_subject=f"New task for you: {task.title}", link=f"/tasks/{task.id}")


def note_added(db: Session, task: Task, actor: User) -> None:
    for user_id in {task.assigned_user_id, task.created_by} - {None}:
        user = db.get(User, user_id)
        if user is not None:
            _add(db, user, actor, "comment", f"{actor.name} added a note on {_quote(task.title)}", task=task)


def task_completed(db: Session, task: Task, actor: User) -> None:
    creator = db.get(User, task.created_by)
    if creator is not None:
        _add(db, creator, actor, "completed", f"{actor.name} marked {_quote(task.title)} done", task=task)


def handoff_ready(db: Session, handoff: Handoff, shift_name: str, actor: User | None) -> None:
    count = len(handoff.tasks)
    message = f"{shift_name} shift handed over {count} task{'' if count == 1 else 's'}"
    supervisors = db.scalars(select(User).where(User.org_id == handoff.org_id, User.role == "supervisor"))
    for sup in supervisors:
        _add(db, sup, actor, "handoff", message, handoff=handoff,
             email_subject=f"Handoff ready: {message}", link="/handoff")


# ---------- Reading them ----------


def list_for(db: Session, user: User, limit: int = 30) -> tuple[int, list[Notification]]:
    unread = db.scalar(
        select(func.count()).select_from(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))
    )
    items = list(db.scalars(
        select(Notification).where(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc(), Notification.id.desc()).limit(limit)
    ))
    return unread, items


def mark_read(db: Session, user: User, notification_id: int) -> Notification:
    n = db.get(Notification, notification_id)
    if n is None or n.user_id != user.id:
        raise not_found("Notification", notification_id)
    if n.read_at is None:
        n.read_at = utcnow()
        db.commit()
    return n


def mark_all_read(db: Session, user: User) -> None:
    db.execute(update(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None)).values(read_at=utcnow()))
    db.commit()


# ---------- Sending the queued emails ----------


@event.listens_for(Session, "after_commit")
def _send_after_commit(session: Session) -> None:
    emails = session.info.pop(_PENDING, None)
    if emails:
        mailer.send_in_background(emails)


@event.listens_for(Session, "after_rollback")
def _drop_after_rollback(session: Session) -> None:
    session.info.pop(_PENDING, None)
