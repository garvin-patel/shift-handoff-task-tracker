import { describe, it, expect, beforeEach } from "vitest";
import * as L from "./mockLogic";

const T0 = "2026-12-10T20:00:00.000Z";
const T1 = "2026-12-10T23:00:00.000Z";
const T2 = "2026-12-11T07:00:00.000Z";
const [arjun, sadbhab, garvin] = L.USERS.map(({ password: _p, ...u }) => u);
const newTask = (title = "Room 312 AC not working", assignee = "Maintenance") =>
  ({ title, description: "Guest reported it", priority: "High" as const, assignee });

let db: L.DB;
beforeEach(() => { db = L.emptyDB(T0, arjun.name); });

describe("login", () => {
  it("accepts a correct username and password", () => {
    expect(L.authenticate("arjun", "1234").role).toBe("employee");
  });
  it("rejects a wrong password", () => {
    expect(() => L.authenticate("arjun", "nope")).toThrow("Invalid username or password");
  });
  it("never returns the password", () => {
    expect(L.authenticate("garvin", "1234")).not.toHaveProperty("password");
  });
});

describe("creating tasks", () => {
  it("creates an Open task in the current shift with a history entry", () => {
    const t = L.createTask(db, newTask(), arjun.name, T0);
    expect(t.status).toBe("Open");
    expect(t.shiftId).toBe(1);
    expect(t.history).toHaveLength(1);
    expect(db.tasks).toHaveLength(1);
  });
  it("rejects a title shorter than 3 characters", () => {
    expect(() => L.createTask(db, newTask("AC"), arjun.name, T0)).toThrow(/at least 3/);
  });
  it("requires someone to be responsible", () => {
    expect(() => L.createTask(db, newTask("Broken AC", "  "), arjun.name, T0)).toThrow(/responsible/);
  });
});

describe("updating tasks", () => {
  it("records every status change in the history", () => {
    const t = L.createTask(db, newTask(), arjun.name, T0);
    L.updateTask(db, t.id, { status: "In Progress" }, arjun, T1);
    expect(t.history.at(-1)?.action).toBe("Status: Open → In Progress");
  });
  it("sets completedAt when completed and clears it when reopened", () => {
    const t = L.createTask(db, newTask(), arjun.name, T0);
    L.updateTask(db, t.id, { status: "Completed" }, arjun, T1);
    expect(t.completedAt).toBe(T1);
    L.updateTask(db, t.id, { status: "Open" }, arjun, T2);
    expect(t.completedAt).toBeUndefined();
  });
  it("does not let an employee reassign a task", () => {
    const t = L.createTask(db, newTask(), arjun.name, T0);
    expect(() => L.updateTask(db, t.id, { assignee: "Front Desk" }, arjun, T1)).toThrow(/supervisor/);
    expect(t.assignee).toBe("Maintenance");
  });
  it("lets a supervisor reassign and change priority", () => {
    const t = L.createTask(db, newTask(), arjun.name, T0);
    L.updateTask(db, t.id, { assignee: "Front Desk", priority: "Low" }, garvin, T1);
    expect([t.assignee, t.priority]).toEqual(["Front Desk", "Low"]);
  });
  it("adds notes to the history", () => {
    const t = L.createTask(db, newTask(), arjun.name, T0);
    L.addNote(db, t.id, "Technician coming at 9 AM", arjun.name, T1);
    expect(t.history.at(-1)).toMatchObject({ kind: "note", action: "Technician coming at 9 AM" });
  });
});

describe("shift handoff", () => {
  it("carries every unfinished task forward and leaves completed ones behind", () => {
    const a = L.createTask(db, newTask("Room 312 AC"), arjun.name, T0);
    const b = L.createTask(db, newTask("Restock towels"), arjun.name, T0);
    const c = L.createTask(db, newTask("Late checkout 108"), arjun.name, T0);
    L.updateTask(db, b.id, { status: "In Progress" }, arjun, T0);
    L.updateTask(db, c.id, { status: "Completed" }, arjun, T0);

    const h = L.endShift(db, "Morning Shift", arjun.name, T1);
    expect(h.taskIds.sort()).toEqual([a.id, b.id].sort());
    expect(a.carriedCount).toBe(1);
    expect(c.carriedCount).toBe(0);
    expect(L.currentShift(db)?.name).toBe("Morning Shift");
    expect(a.shiftId).toBe(h.toShiftId);
  });
  it("never loses or duplicates a task in a handoff", () => {
    for (let i = 0; i < 5; i++) L.createTask(db, newTask(`Task number ${i}`), arjun.name, T0);
    const before = db.tasks.length;
    const h = L.endShift(db, "Morning Shift", arjun.name, T1);
    expect(db.tasks).toHaveLength(before);
    expect(new Set(h.taskIds).size).toBe(h.taskIds.length);
  });
  it("keeps the old shift's end time and who ended it", () => {
    L.endShift(db, "Morning Shift", arjun.name, T1);
    expect(db.shifts[0]).toMatchObject({ endedAt: T1, endedBy: arjun.name });
  });
  it("does not let the person who ended the shift acknowledge it", () => {
    const h = L.endShift(db, "Morning Shift", arjun.name, T1);
    expect(() => L.acknowledge(db, h.id, arjun, T2)).toThrow(/incoming shift/);
  });
  it("lets the incoming employee acknowledge, only once", () => {
    const h = L.endShift(db, "Morning Shift", arjun.name, T1);
    L.acknowledge(db, h.id, sadbhab, T2);
    expect(h).toMatchObject({ acknowledgedBy: sadbhab.name, acknowledgedAt: T2 });
    expect(() => L.acknowledge(db, h.id, garvin, T2)).toThrow(/already/);
  });
  it("blocks ending the next shift until the last handoff is acknowledged", () => {
    L.endShift(db, "Morning Shift", arjun.name, T1);
    expect(() => L.endShift(db, "Day Shift", sadbhab.name, T2)).toThrow(/not been acknowledged/);
  });
  it("carries a task through several shifts until it is completed", () => {
    const t = L.createTask(db, newTask(), arjun.name, T0);
    const h1 = L.endShift(db, "Morning Shift", arjun.name, T1); L.acknowledge(db, h1.id, sadbhab, T1);
    const h2 = L.endShift(db, "Day Shift", sadbhab.name, T2); L.acknowledge(db, h2.id, arjun, T2);
    expect(t.carriedCount).toBe(2);
    L.updateTask(db, t.id, { status: "Completed" }, arjun, T2);
    const h3 = L.endShift(db, "Evening Shift", arjun.name, T2);
    expect(h3.taskIds).not.toContain(t.id);
  });
});
