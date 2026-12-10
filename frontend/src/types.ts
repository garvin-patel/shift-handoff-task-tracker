// Shapes returned by the FastAPI backend (see backend/app/schemas.py).

export type Role = "employee" | "supervisor";
export type Priority = "low" | "medium" | "high";
export type Status = "open" | "in_progress" | "completed";
export type ShiftName = "Morning" | "Evening" | "Night";

export interface UserBrief {
  id: number;
  name: string;
  department: string | null;
}

export interface User extends UserBrief {
  email: string;
  role: Role;
  usual_shift: ShiftName | null;
  email_notifications: boolean;
  created_at: string;
  org_id: number;
  organization_name: string;
}

export interface NewUser {
  name: string;
  email: string;
  password: string;
  role: Role;
  department: string | null;
  usual_shift: ShiftName | null;
}

export interface Shift {
  id: number;
  name: string;
  started_at: string;
  ended_at: string | null;
  started_by: number | null;
  started_by_user: UserBrief | null;
  is_active: boolean;
}

export interface Task {
  id: number;
  title: string;
  description: string | null;
  priority: Priority;
  status: Status;
  assigned_user_id: number | null;
  assigned_department: string | null;
  // Where the work is: "Room 312", "Lobby".
  location: string | null;
  created_by: number;
  created_in_shift: number | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  // Optional deadline. Overdue = past this time and not completed.
  due_at: string | null;
  // Set when a routine created the task automatically.
  routine_id: number | null;
  assignee: UserBrief | null;
  creator: UserBrief;
}

export interface TaskEvent {
  id: number;
  task_id: number;
  user_id: number | null;
  action: string;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
  user: UserBrief | null;
}

export interface TaskDetail extends Task {
  events: TaskEvent[];
  handoff_ids: number[];
}

export interface HandoffSummary {
  id: number;
  from_shift: Shift;
  to_shift: Shift | null;
  created_at: string;
  acknowledged_by: number | null;
  acknowledged_by_user: UserBrief | null;
  acknowledged_at: string | null;
  task_count: number;
  // Optional message from the supervisor who ended the shift.
  note: string | null;
}

export interface Handoff extends HandoffSummary {
  // The handed-over tasks, with their current state.
  tasks: Task[];
}

export interface NewTask {
  title: string;
  description: string | null;
  priority: Priority;
  assigned_department: string | null;
  assigned_user_id?: number;
  due_at?: string | null;
  location?: string | null;
}

// A repeating task, created automatically each time a shift with this name starts.
export interface Routine {
  id: number;
  title: string;
  description: string | null;
  priority: Priority;
  assigned_user_id: number | null;
  assigned_department: string | null;
  location: string | null;
  shift_name: string;
  due_after_minutes: number | null;
  active: boolean;
  created_at: string;
  assignee: UserBrief | null;
}

export type NewRoutine = Pick<Routine, "title" | "description" | "priority" | "assigned_user_id" | "assigned_department" | "location" | "shift_name" | "due_after_minutes">;

export type NotificationKind = "assigned" | "comment" | "completed" | "handoff";

export interface Notification {
  id: number;
  kind: NotificationKind;
  message: string;
  task_id: number | null;
  handoff_id: number | null;
  actor_id: number | null;
  created_at: string;
  read_at: string | null;
}

export interface TaskBrief {
  id: number;
  title: string;
  priority: Priority;
  status: Status;
  created_at: string;
}

export interface Insights {
  open: number;
  overdue: number;
  in_progress: number;
  completed: number;
  unfinished_high: number;
  unassigned_unfinished: number;
  completed_last_24h: number;
  created_last_24h: number;
  avg_hours_to_complete: number | null;
  avg_minutes_to_acknowledge: number | null;
  handoffs_total: number;
  handoffs_acknowledged: number;
  oldest_unfinished: TaskBrief[];
  carried_over: (TaskBrief & { times_handed_over: number })[];
  by_department: { name: string; count: number }[];
  by_person: { name: string; count: number }[];
  recent_handoffs: { id: number; shift_name: string; created_at: string; task_count: number; acknowledged: boolean }[];
}
