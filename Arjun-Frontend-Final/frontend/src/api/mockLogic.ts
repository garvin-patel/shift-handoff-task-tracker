// The business rules of the app, written as plain functions over an in-memory database.
// The mock API uses them while the FastAPI backend is not connected, and the unit tests
// in mockLogic.test.ts check them. They mirror what the real backend is expected to do.
import type { Task, Shift, Handoff, User, NewTask, TaskPatch } from "../types";

export interface DB { tasks: Task[]; shifts: Shift[]; handoffs: Handoff[]; nextId: number; }

export const USERS: (User & { password: string })[] = [
  { id: 1, name: "Arjun Lekhak", username: "arjun", password: "1234", role: "employee" },
  { id: 2, name: "Sadbhab Ghimire", username: "sadbhab", password: "1234", role: "employee" },
  { id: 3, name: "Garvin Patel", username: "garvin", password: "1234", role: "supervisor" },
];

export class RuleError extends Error {}

export function authenticate(username: string, password: string): User {
  const u = USERS.find((x) => x.username === username.trim().toLowerCase() && x.password === password);
  if (!u) throw new RuleError("Invalid username or password");
  const { password: _pw, ...user } = u;
  return user;
}

export function emptyDB(now: string, startedBy = "System"): DB {
  return { nextId: 2, tasks: [], handoffs: [], shifts: [{ id: 1, name: "Evening Shift", startedAt: now, startedBy }] };
}

export function sampleDB(now: string): DB {
  const db = emptyDB(now, "Arjun Lekhak");
  const add = (title: string, description: string, priority: Task["priority"], assignee: string, by: string) =>
    createTask(db, { title, description, priority, assignee }, by, now);
  const ac = add("Room 312 AC not working", "Guest reported the AC failed at 8:00 PM.", "High", "Maintenance", "Arjun Lekhak");
  updateTask(db, ac.id, { status: "In Progress" }, USERS[0], now);
  addNote(db, ac.id, "Called maintenance at 8:10 PM. Technician says a part is needed.", "Arjun Lekhak", now);
  add("Restock towels on floor 2", "Housekeeping cart on floor 2 is empty.", "Medium", "Housekeeping", "Arjun Lekhak");
  const late = add("Late checkout for Room 108", "Approved until 1 PM.", "Low", "Front Desk", "Arjun Lekhak");
  updateTask(db, late.id, { status: "Completed" }, USERS[0], now);
  return db;
}

export const currentShift = (db: DB) => db.shifts.find((s) => !s.endedAt) ?? null;

export function createTask(db: DB, data: NewTask, by: string, now: string): Task {
  const title = data.title.trim(), assignee = data.assignee.trim();
  if (title.length < 3) throw new RuleError("Title must be at least 3 characters.");
  if (!assignee) throw new RuleError("Please say who is responsible.");
  const shift = currentShift(db);
  if (!shift) throw new RuleError("No active shift. Start a shift first.");
  const task: Task = {
    id: db.nextId++, title, description: data.description.trim(), priority: data.priority, assignee,
    status: "Open", createdBy: by, createdAt: now, updatedAt: now, shiftId: shift.id, carriedCount: 0,
    history: [{ at: now, by, action: `Created task (${data.priority} priority, assigned to ${assignee})`, kind: "change" }],
  };
  db.tasks.unshift(task);
  return task;
}

/** Only supervisors may reassign a task or change its priority once it exists. */
export function updateTask(db: DB, id: number, patch: TaskPatch, user: User, now: string): Task {
  const t = db.tasks.find((x) => x.id === id);
  if (!t) throw new RuleError("Task not found");
  if (user.role !== "supervisor" && ((patch.assignee !== undefined && patch.assignee !== t.assignee) || (patch.priority !== undefined && patch.priority !== t.priority)))
    throw new RuleError("Only a supervisor can reassign a task or change its priority.");
  if (patch.title !== undefined && patch.title.trim().length < 3) throw new RuleError("Title must be at least 3 characters.");
  if (patch.assignee !== undefined && !patch.assignee.trim()) throw new RuleError("Please say who is responsible.");
  const labels: Record<string, string> = { status: "Status", priority: "Priority", assignee: "Assigned to", title: "Title", description: "Description" };
  for (const [k, raw] of Object.entries(patch)) {
    const v = typeof raw === "string" && k !== "status" && k !== "priority" ? raw.trim() : raw;
    const old = (t as unknown as Record<string, unknown>)[k];
    if (v === undefined || old === v) continue;
    (t as unknown as Record<string, unknown>)[k] = v;
    t.history.push({ at: now, by: user.name, kind: "change",
      action: k === "description" ? "Edited the description" : `${labels[k]}: ${old} → ${v}` });
  }
  if (patch.status === "Completed" && !t.completedAt) t.completedAt = now;
  if (patch.status && patch.status !== "Completed") delete t.completedAt;
  t.updatedAt = now;
  return t;
}

export function addNote(db: DB, id: number, text: string, by: string, now: string): Task {
  const t = db.tasks.find((x) => x.id === id);
  if (!t) throw new RuleError("Task not found");
  if (!text.trim()) throw new RuleError("Note is empty.");
  t.history.push({ at: now, by, action: text.trim(), kind: "note" });
  t.updatedAt = now;
  return t;
}

/** Ends the active shift, starts the next one, and moves every unfinished task into a handoff. */
export function endShift(db: DB, nextShiftName: string, by: string, now: string): Handoff {
  const cur = currentShift(db);
  if (!cur) throw new RuleError("No active shift.");
  if (db.handoffs.some((h) => !h.acknowledgedBy))
    throw new RuleError("The previous handoff has not been acknowledged yet.");
  cur.endedAt = now; cur.endedBy = by;
  const next: Shift = { id: db.nextId++, name: nextShiftName, startedAt: now, startedBy: by };
  db.shifts.push(next);
  const open = db.tasks.filter((t) => t.status !== "Completed");
  open.forEach((t) => {
    t.shiftId = next.id; t.carriedCount += 1;
    t.history.push({ at: now, by: "System", kind: "system", action: `Carried forward: ${cur.name} → ${next.name}` });
  });
  const h: Handoff = { id: db.nextId++, fromShiftId: cur.id, fromShiftName: cur.name, toShiftId: next.id, toShiftName: next.name,
    createdBy: by, createdAt: now, taskIds: open.map((t) => t.id) };
  db.handoffs.unshift(h);
  return h;
}

/** The incoming shift confirms the handoff. The person who ended the shift cannot acknowledge it. */
export function acknowledge(db: DB, id: number, user: User, now: string): Handoff {
  const h = db.handoffs.find((x) => x.id === id);
  if (!h) throw new RuleError("Handoff not found");
  if (h.acknowledgedBy) throw new RuleError("This handoff was already acknowledged.");
  if (h.createdBy === user.name) throw new RuleError("The incoming shift must acknowledge the handoff, not the person who ended the shift.");
  h.acknowledgedBy = user.name; h.acknowledgedAt = now;
  return h;
}
