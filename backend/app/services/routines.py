"""Routines: repeating tasks that are created automatically when a shift starts.

Example: "Check pool chemicals" on every Night shift, due 3 hours after it starts.
When a supervisor starts a shift, every active routine whose shift_name matches the
shift's name (ignoring case and spaces) becomes a normal task in that shift.
The database allows only one task per routine per shift, so a routine is never doubled.
"""

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models import Routine, Shift, Task, TaskEvent, User
from app.schemas import RoutineCreate, RoutineUpdate
from app.services import notifications as notify
from app.services.common import as_utc, bad_request, not_found


def _check_assignee(db: Session, org_id: int, user_id: int | None) -> User | None:
    if user_id is None:
        return None
    user = db.get(User, user_id)
    if user is None or user.org_id != org_id:
        raise bad_request(f"User {user_id} does not exist")
    return user


def get_routine(db: Session, org_id: int, routine_id: int) -> Routine:
    routine = db.scalar(
        select(Routine)
        .where(Routine.id == routine_id, Routine.org_id == org_id)
        .options(selectinload(Routine.assignee))
        .execution_options(populate_existing=True)
    )
    if routine is None:
        raise not_found("Routine", routine_id)
    return routine


def list_routines(db: Session, org_id: int) -> list[Routine]:
    # Grouped by shift in the order of a day, then by title.
    order = {"morning": 0, "evening": 1, "night": 2}
    routines = list(
        db.scalars(select(Routine).where(Routine.org_id == org_id).options(selectinload(Routine.assignee)))
    )
    return sorted(routines, key=lambda r: (order.get(r.shift_name.lower(), 3), r.shift_name.lower(), r.title.lower(), r.id))


def create_routine(db: Session, data: RoutineCreate, actor: User) -> Routine:
    assignee = _check_assignee(db, actor.org_id, data.assigned_user_id)
    routine = Routine(
        org_id=actor.org_id,
        title=data.title,
        description=data.description,
        priority=data.priority.value,
        assigned_user_id=assignee.id if assignee else None,
        assigned_department=data.assigned_department or (assignee.department if assignee else None),
        location=data.location,
        shift_name=data.shift_name,
        due_after_minutes=data.due_after_minutes,
        created_by=actor.id,
    )
    db.add(routine)
    db.commit()
    return get_routine(db, actor.org_id, routine.id)


def update_routine(db: Session, routine_id: int, data: RoutineUpdate, actor: User) -> Routine:
    routine = get_routine(db, actor.org_id, routine_id)
    fields = data.model_fields_set
    for name in ("title", "shift_name", "priority", "active"):
        if name in fields:
            value = getattr(data, name)
            if value is None or (isinstance(value, str) and not value.strip()):
                raise bad_request(f"{name} cannot be empty")
    if "title" in fields:
        routine.title = data.title.strip()
    if "shift_name" in fields:
        routine.shift_name = data.shift_name.strip()
    if "priority" in fields:
        routine.priority = data.priority.value
    if "active" in fields:
        routine.active = data.active
    if "description" in fields:
        routine.description = data.description
    if "assigned_user_id" in fields:
        assignee = _check_assignee(db, actor.org_id, data.assigned_user_id)
        routine.assigned_user_id = assignee.id if assignee else None
    if "assigned_department" in fields:
        routine.assigned_department = data.assigned_department
    if "location" in fields:
        routine.location = data.location
    if "due_after_minutes" in fields:
        routine.due_after_minutes = data.due_after_minutes
    db.commit()
    return get_routine(db, actor.org_id, routine_id)


def delete_routine(db: Session, org_id: int, routine_id: int) -> None:
    """Tasks it already created stay; they just stop pointing at the routine."""
    routine = get_routine(db, org_id, routine_id)
    db.execute(Task.__table__.update().where(Task.routine_id == routine.id).values(routine_id=None))
    db.delete(routine)
    db.commit()


def create_tasks_for_shift(db: Session, shift: Shift, actor: User) -> list[Task]:
    """Turn the matching active routines into tasks in this shift. Called by start_shift
    inside its transaction, so the shift and its tasks are saved together."""
    routines = db.scalars(
        select(Routine)
        .where(
            Routine.org_id == shift.org_id,
            Routine.active.is_(True),
            func.lower(func.trim(Routine.shift_name)) == shift.name.strip().lower(),
        )
        .order_by(Routine.id)
    )
    started = as_utc(shift.started_at)
    created = []
    for r in routines:
        task = Task(
            org_id=shift.org_id,
            title=r.title,
            description=r.description,
            priority=r.priority,
            status="open",
            assigned_user_id=r.assigned_user_id,
            assigned_department=r.assigned_department,
            location=r.location,
            created_by=actor.id,
            created_in_shift=shift.id,
            created_at=started,
            updated_at=started,
            due_at=started + timedelta(minutes=r.due_after_minutes) if r.due_after_minutes else None,
            routine_id=r.id,
        )
        db.add(task)
        db.flush()
        db.add(TaskEvent(task_id=task.id, user_id=actor.id, action="created", new_value="open", created_at=started))
        if r.assigned_user_id:
            db.add(TaskEvent(task_id=task.id, user_id=actor.id, action="assigned",
                             new_value=str(r.assigned_user_id), created_at=started))
            notify.task_assigned(db, task, r.assigned_user_id, actor)
        created.append(task)
    return created
