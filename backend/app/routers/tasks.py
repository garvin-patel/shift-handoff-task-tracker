import csv
import io
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.deps import CurrentUser, DbSession, Supervisor
from app.schemas import (
    CommentCreate,
    TaskAssign,
    TaskCreate,
    TaskDetail,
    TaskEventOut,
    TaskOut,
    TaskPriority,
    TaskStatus,
    TaskStatusUpdate,
    TaskUpdate,
)
from app.services import tasks as svc

router = APIRouter(prefix="/tasks", tags=["tasks"])


@router.get("", response_model=list[TaskOut])
def list_tasks(
    db: DbSession,
    user: CurrentUser,
    status_: Annotated[list[TaskStatus] | None, Query(alias="status")] = None,
    priority: TaskPriority | None = None,
    assigned_user_id: int | None = None,
    assigned_department: str | None = None,
    created_in_shift: int | None = None,
    unfinished: Annotated[bool | None, Query(description="true = not completed, false = completed")] = None,
    unassigned: bool | None = None,
    overdue: Annotated[bool | None, Query(description="true = past the due time and not completed")] = None,
    location: Annotated[str | None, Query(description='Exact location, e.g. "Room 312" (any capitalization)')] = None,
    mine: Annotated[bool, Query(description="Only tasks assigned to me")] = False,
    q: Annotated[str | None, Query(description="Search title and description")] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    """List tasks, highest priority first. `status` can be repeated: ?status=open&status=in_progress"""
    tasks = svc.list_tasks(
        db,
        user.org_id,
        status=status_,
        priority=priority.value if priority else None,
        assigned_user_id=user.id if mine else assigned_user_id,
        assigned_department=assigned_department,
        created_in_shift=created_in_shift,
        unfinished=unfinished,
        unassigned=unassigned,
        overdue=overdue,
        location=location,
        q=q,
        limit=limit,
        offset=offset,
    )
    return [TaskOut.model_validate(t) for t in tasks]


CSV_COLUMNS = ["ID", "Title", "Status", "Priority", "Location", "Department", "Assigned to", "Created by",
               "Created at", "Due at", "Completed at", "Shift", "From routine", "Description"]


def _csv_time(dt) -> str:
    return "" if dt is None else svc.as_utc(dt).strftime("%Y-%m-%d %H:%M UTC")


def _csv_text(value: str | None) -> str:
    # Spreadsheet apps run cells starting with = + - @ as formulas. A leading ' keeps them as text.
    value = value or ""
    return "'" + value if value[:1] in ("=", "+", "-", "@") else value


@router.get("/export", response_class=Response, responses={200: {"content": {"text/csv": {}}}})
def export_tasks(
    db: DbSession,
    user: CurrentUser,
    status_: Annotated[list[TaskStatus] | None, Query(alias="status")] = None,
):
    """Download every task in your organization as a CSV file (opens in Excel or Google Sheets)."""
    tasks = svc.list_tasks(db, user.org_id, status=status_, limit=100_000)
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(CSV_COLUMNS)
    for t in sorted(tasks, key=lambda t: t.id):
        writer.writerow([
            t.id, _csv_text(t.title), t.status, t.priority, _csv_text(t.location), _csv_text(t.assigned_department),
            _csv_text(t.assignee.name if t.assignee else ""), _csv_text(t.creator.name),
            _csv_time(t.created_at), _csv_time(t.due_at), _csv_time(t.completed_at),
            t.created_in_shift or "", "yes" if t.routine_id else "", _csv_text(t.description),
        ])
    return Response(
        content=out.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="tasks.csv"'},
    )


@router.get("/locations", response_model=list[str])
def list_locations(db: DbSession, user: CurrentUser):
    """Locations already used in your organization, for suggestions when typing one."""
    return svc.list_locations(db, user.org_id)


@router.post("", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def create_task(data: TaskCreate, db: DbSession, user: CurrentUser):
    """Create a task. It is stamped with the current active shift (if any).

    Employees can set a department; only supervisors can set `assigned_user_id`.
    """
    return TaskOut.model_validate(svc.create_task(db, data, user))


@router.get("/{task_id}", response_model=TaskDetail)
def get_task(task_id: int, db: DbSession, user: CurrentUser):
    task = svc.load_task(db, user.org_id, task_id, with_events=True)
    return TaskDetail(
        **TaskOut.model_validate(task).model_dump(),
        events=[TaskEventOut.model_validate(e) for e in task.events],
        handoff_ids=svc.handoff_ids_for_task(db, task_id),
    )


@router.patch("/{task_id}", response_model=TaskOut)
def update_task(task_id: int, data: TaskUpdate, db: DbSession, user: CurrentUser):
    """Edit title, description, priority, location and/or due time (`due_at: null` removes it).

    Employees can only edit tasks they created, and can't change priority.
    """
    return TaskOut.model_validate(svc.update_task(db, task_id, data, user))


@router.put("/{task_id}/assignment", response_model=TaskOut)
def assign_task(task_id: int, data: TaskAssign, db: DbSession, user: Supervisor):
    """Supervisor only: assign (or unassign with `assigned_user_id: null`) a task."""
    return TaskOut.model_validate(svc.assign_task(db, task_id, data, user))


@router.put("/{task_id}/status", response_model=TaskOut)
def change_status(task_id: int, data: TaskStatusUpdate, db: DbSession, user: CurrentUser):
    """Move a task between open / in_progress / completed, with an optional note.

    Only supervisors can reopen a completed task.
    """
    return TaskOut.model_validate(svc.change_status(db, task_id, data.status, user, data.comment))


@router.post("/{task_id}/comments", response_model=TaskEventOut, status_code=status.HTTP_201_CREATED)
def add_comment(task_id: int, data: CommentCreate, db: DbSession, user: CurrentUser):
    return TaskEventOut.model_validate(svc.add_comment(db, task_id, data.text, user))


@router.get("/{task_id}/events", response_model=list[TaskEventOut])
def list_events(task_id: int, db: DbSession, user: CurrentUser):
    """Full history of a task (creation, assignments, status changes, comments...)."""
    return [TaskEventOut.model_validate(e) for e in svc.list_events(db, user.org_id, task_id)]
