// The ONLY place the frontend talks to the backend.
// - If VITE_API_URL is set (frontend/.env), every call goes to the FastAPI REST API.
// - Otherwise a local mock runs the same rules (mockLogic.ts) and saves to the browser.
import type { Task, Shift, Handoff, User, NewTask, TaskPatch } from "../types";
import * as L from "./mockLogic";

const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "");
export const usingRealBackend = Boolean(API_URL);

async function http<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem("token");
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      ...opts,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch {
    throw new Error("Cannot reach the server. Check that the backend is running.");
  }
  if (res.status === 401) { localStorage.removeItem("token"); localStorage.removeItem("user"); }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.detail ?? `Request failed (${res.status})`);
  }
  return res.json();
}

// ---------- local mock ----------
const KEY = "shift-handoff-db-v2";
const now = () => new Date().toISOString();
const load = (): L.DB => {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch { /* fall through */ }
  const db = L.sampleDB(now()); save(db); return db;
};
function save(db: L.DB) { localStorage.setItem(KEY, JSON.stringify(db)); }
const me = (): User => {
  const u = JSON.parse(localStorage.getItem("user") || "null");
  if (!u) throw new Error("Please log in again.");
  return u;
};
const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 120));
function mutate<T>(fn: (db: L.DB) => T): Promise<T> {
  const db = load(); const out = fn(db); save(db); return wait(out);
}

export const api = {
  async login(username: string, password: string): Promise<{ token: string; user: User }> {
    if (API_URL) return http("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
    return wait({ token: "local-demo-token", user: L.authenticate(username, password) });
  },
  async getTasks(): Promise<Task[]> {
    if (API_URL) return http("/tasks");
    return wait(load().tasks);
  },
  async getTask(id: number): Promise<Task> {
    if (API_URL) return http(`/tasks/${id}`);
    const t = load().tasks.find((x) => x.id === id);
    if (!t) throw new Error("Task not found");
    return wait(t);
  },
  async createTask(data: NewTask): Promise<Task> {
    if (API_URL) return http("/tasks", { method: "POST", body: JSON.stringify(data) });
    return mutate((db) => L.createTask(db, data, me().name, now()));
  },
  async updateTask(id: number, patch: TaskPatch): Promise<Task> {
    if (API_URL) return http(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
    return mutate((db) => L.updateTask(db, id, patch, me(), now()));
  },
  async addNote(id: number, text: string): Promise<Task> {
    if (API_URL) return http(`/tasks/${id}/notes`, { method: "POST", body: JSON.stringify({ text }) });
    return mutate((db) => L.addNote(db, id, text, me().name, now()));
  },
  async getCurrentShift(): Promise<Shift | null> {
    if (API_URL) return http("/shifts/current");
    return wait(L.currentShift(load()));
  },
  async getShifts(): Promise<Shift[]> {
    if (API_URL) return http("/shifts");
    return wait([...load().shifts].reverse());
  },
  async endShift(nextShiftName: string): Promise<Handoff> {
    if (API_URL) return http("/shifts/end", { method: "POST", body: JSON.stringify({ next_shift_name: nextShiftName }) });
    return mutate((db) => L.endShift(db, nextShiftName, me().name, now()));
  },
  async getHandoffs(): Promise<Handoff[]> {
    if (API_URL) return http("/handoffs");
    return wait(load().handoffs);
  },
  async acknowledge(id: number): Promise<Handoff> {
    if (API_URL) return http(`/handoffs/${id}/acknowledge`, { method: "POST" });
    return mutate((db) => L.acknowledge(db, id, me(), now()));
  },
  // Demo tools: only for the local mock.
  clearAll() { save(L.emptyDB(now(), me().name)); },
  loadSamples() { save(L.sampleDB(now())); },
};
