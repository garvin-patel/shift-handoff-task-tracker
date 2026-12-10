from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, EmailStr, Field, computed_field, field_validator


class TaskStatus(StrEnum):
    open = "open"
    in_progress = "in_progress"
    completed = "completed"


class TaskPriority(StrEnum):
    low = "low"
    medium = "medium"
    high = "high"


class UserRole(StrEnum):
    employee = "employee"
    supervisor = "supervisor"


class ShiftName(StrEnum):
    """The regular shift a staff member works."""

    morning = "Morning"
    evening = "Evening"
    night = "Night"


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- Users & auth ----------


def _check_password(value: str) -> str:
    # bcrypt only looks at the first 72 bytes and rejects longer input.
    if len(value.encode()) > 72:
        raise ValueError("Password must be at most 72 bytes")
    return value


class UserBrief(ORMModel):
    id: int
    name: str
    department: str | None


class UserOut(ORMModel):
    id: int
    name: str
    email: str
    role: str
    department: str | None
    usual_shift: str | None
    email_notifications: bool
    created_at: datetime
    org_id: int
    organization_name: str


class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8)
    department: str | None = Field(default=None, max_length=100)

    _password = field_validator("password")(_check_password)


class UserCreate(RegisterRequest):
    """Supervisor-only: create a user with any role."""

    role: UserRole = UserRole.employee
    usual_shift: ShiftName | None = None


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8)

    _new_password = field_validator("new_password")(_check_password)


class SignupRequest(BaseModel):
    """A new customer: creates their organization and its first supervisor account."""

    organization_name: str = Field(min_length=1, max_length=100, examples=["Grand Harbor Hotel"])
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8)

    _password = field_validator("password")(_check_password)

    @field_validator("organization_name", "name")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Can't be blank")
        return v.strip()


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    new_password: str = Field(min_length=8)

    _new_password = field_validator("new_password")(_check_password)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------- Shifts ----------


class ShiftStart(BaseModel):
    name: str = Field(min_length=1, max_length=50, examples=["Morning", "Evening", "Night"])


class ShiftEnd(BaseModel):
    # Optional message for the next shift. Blank text counts as no note.
    note: str | None = Field(default=None, max_length=2000)

    @field_validator("note")
    @classmethod
    def blank_is_none(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return v.strip() or None


class ShiftOut(ORMModel):
    id: int
    name: str
    started_at: datetime
    ended_at: datetime | None
    started_by: int | None
    started_by_user: UserBrief | None

    @computed_field
    @property
    def is_active(self) -> bool:
        return self.ended_at is None


# ---------- Tasks ----------


def _clean_location(v: str | None) -> str | None:
    """Blank means no location. Extra spaces are trimmed."""
    if v is None:
        return None
    return " ".join(v.split()) or None


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    priority: TaskPriority = TaskPriority.medium
    # Where the work is, e.g. "Room 312" or "Lobby".
    location: str | None = Field(default=None, max_length=100)
    _location = field_validator("location")(_clean_location)
    # Optional deadline, which must be in the future.
    due_at: datetime | None = None
    assigned_user_id: int | None = None
    # Defaults to the assignee's department when omitted.
    assigned_department: str | None = Field(default=None, max_length=100)


class TaskUpdate(BaseModel):
    """Partial update; only the fields you send are changed."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    priority: TaskPriority | None = None
    # Send null to remove the deadline.
    due_at: datetime | None = None
    # Send null (or "") to remove it.
    location: str | None = Field(default=None, max_length=100)
    _location = field_validator("location")(_clean_location)


class TaskAssign(BaseModel):
    """Set assigned_user_id to null to unassign.

    If assigned_department is omitted it follows the new assignee's department.
    """

    assigned_user_id: int | None
    assigned_department: str | None = Field(default=None, max_length=100)


class TaskStatusUpdate(BaseModel):
    status: TaskStatus
    comment: str | None = Field(default=None, max_length=2000)


class CommentCreate(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class TaskOut(ORMModel):
    id: int
    title: str
    description: str | None
    priority: TaskPriority
    status: TaskStatus
    assigned_user_id: int | None
    assigned_department: str | None
    location: str | None
    created_by: int
    created_in_shift: int | None
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None
    due_at: datetime | None
    routine_id: int | None
    assignee: UserBrief | None
    creator: UserBrief


class TaskEventOut(ORMModel):
    id: int
    task_id: int
    user_id: int | None
    action: str
    old_value: str | None
    new_value: str | None
    created_at: datetime
    user: UserBrief | None


class TaskDetail(TaskOut):
    events: list[TaskEventOut]
    # Handoffs this task was carried over in.
    handoff_ids: list[int]


# ---------- Routines ----------


def _strip_or_none(v: str | None) -> str | None:
    if v is None:
        return None
    return v.strip() or None


class RoutineCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    priority: TaskPriority = TaskPriority.medium
    assigned_user_id: int | None = None
    assigned_department: str | None = Field(default=None, max_length=100)
    location: str | None = Field(default=None, max_length=100)
    # Which shift creates it, matched to the started shift's name (case doesn't matter).
    shift_name: str = Field(min_length=1, max_length=50, examples=["Night"])
    # Due this many minutes after the shift starts. Leave out for no deadline.
    due_after_minutes: int | None = Field(default=None, ge=1, le=1440)

    @field_validator("title", "shift_name")
    @classmethod
    def not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("cannot be blank")
        return v.strip()

    _optional = field_validator("description", "assigned_department")(_strip_or_none)
    _location = field_validator("location")(_clean_location)


class RoutineUpdate(BaseModel):
    """Partial update; only the fields you send are changed. Set active to false to pause it."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    priority: TaskPriority | None = None
    assigned_user_id: int | None = None
    assigned_department: str | None = Field(default=None, max_length=100)
    shift_name: str | None = Field(default=None, min_length=1, max_length=50)
    due_after_minutes: int | None = Field(default=None, ge=1, le=1440)
    active: bool | None = None
    location: str | None = Field(default=None, max_length=100)

    _optional = field_validator("description", "assigned_department")(_strip_or_none)
    _location = field_validator("location")(_clean_location)


class RoutineOut(ORMModel):
    id: int
    title: str
    description: str | None
    priority: TaskPriority
    assigned_user_id: int | None
    assigned_department: str | None
    location: str | None
    shift_name: str
    due_after_minutes: int | None
    active: bool
    created_at: datetime
    assignee: UserBrief | None


# ---------- Notifications ----------


class NotificationOut(ORMModel):
    id: int
    kind: str
    message: str
    task_id: int | None
    handoff_id: int | None
    actor_id: int | None
    created_at: datetime
    read_at: datetime | None


class NotificationList(BaseModel):
    unread: int
    items: list[NotificationOut]


class NotificationSettings(BaseModel):
    email_notifications: bool


# ---------- Handoffs ----------


class HandoffSummary(ORMModel):
    id: int
    from_shift: ShiftOut
    to_shift: ShiftOut | None
    created_at: datetime
    acknowledged_by: int | None
    acknowledged_by_user: UserBrief | None
    acknowledged_at: datetime | None
    task_count: int
    note: str | None = None


class HandoffOut(HandoffSummary):
    # Tasks carried over, with their *current* state.
    tasks: list[TaskOut]


# ---------- Insights ----------


class TaskBrief(BaseModel):
    id: int
    title: str
    priority: str
    status: str
    created_at: datetime


class CarriedTask(TaskBrief):
    times_handed_over: int


class CountByName(BaseModel):
    name: str
    count: int


class HandoffPoint(BaseModel):
    id: int
    shift_name: str
    created_at: datetime
    task_count: int
    acknowledged: bool


class Insights(BaseModel):
    open: int
    overdue: int
    in_progress: int
    completed: int
    unfinished_high: int
    unassigned_unfinished: int
    completed_last_24h: int
    created_last_24h: int
    avg_hours_to_complete: float | None
    avg_minutes_to_acknowledge: float | None
    handoffs_total: int
    handoffs_acknowledged: int
    oldest_unfinished: list[TaskBrief]
    carried_over: list[CarriedTask]
    by_department: list[CountByName]
    by_person: list[CountByName]
    recent_handoffs: list[HandoffPoint]
