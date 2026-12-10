export type Priority = "Low" | "Medium" | "High";
export type Status = "Open" | "In Progress" | "Completed";
export type Role = "employee" | "supervisor";

export interface User { id: number; name: string; username: string; role: Role; }

/** One line in a task's history. kind tells the UI how to show it. */
export interface HistoryEntry { at: string; by: string; action: string; kind: "change" | "note" | "system"; }

export interface Task {
  id: number;
  title: string;
  description: string;
  priority: Priority;
  status: Status;
  assignee: string;          // person or department
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  shiftId: number;           // the shift that currently owns the task
  carriedCount: number;      // how many shift changes it has survived
  history: HistoryEntry[];
}

export interface Shift { id: number; name: string; startedAt: string; endedAt?: string; startedBy: string; endedBy?: string; }

export interface Handoff {
  id: number;
  fromShiftId: number; fromShiftName: string;
  toShiftId: number; toShiftName: string;
  createdBy: string; createdAt: string;
  taskIds: number[];
  acknowledgedBy?: string; acknowledgedAt?: string;
}

export type NewTask = Pick<Task, "title" | "description" | "priority" | "assignee">;
export type TaskPatch = Partial<Pick<Task, "status" | "priority" | "assignee" | "title" | "description">>;
