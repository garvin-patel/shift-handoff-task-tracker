import type { Priority, ShiftName, Status } from "./types";

export const STATUS_LABEL: Record<Status, string> = {
  open: "Open",
  in_progress: "In progress",
  completed: "Completed",
};

export const PRIORITY_LABEL: Record<Priority, string> = { low: "Low", medium: "Medium", high: "High" };
export const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

// The hotel's three shifts, their usual hours, and which one comes next.
export const SHIFT_NAMES: ShiftName[] = ["Morning", "Evening", "Night"];
export const SHIFT_HOURS: Record<ShiftName, string> = {
  Morning: "7 AM – 3 PM",
  Evening: "3 PM – 11 PM",
  Night: "11 PM – 7 AM",
};
const NEXT_SHIFT: Record<ShiftName, ShiftName> = { Morning: "Evening", Evening: "Night", Night: "Morning" };
export const nextShiftName = (current?: string): ShiftName => NEXT_SHIFT[current as ShiftName] ?? "Morning";

export function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

export const fullDate = (iso: string) =>
  new Date(iso).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export const clockTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

// How a deadline reads on a card: "Overdue 30 min", "Due in 2 h", "Due Fri 7:00 PM".
export function dueInfo(dueIso: string, status: string): { text: string; tone: "overdue" | "soon" | "later" | "done" } {
  const minutes = Math.round((new Date(dueIso).getTime() - Date.now()) / 60_000);
  const span = (m: number) => (m < 60 ? `${m} min` : m < 48 * 60 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`);
  if (status === "completed") return { text: `Was due ${clockTime(dueIso)}`, tone: "done" };
  if (minutes < 0) return { text: `Overdue ${span(-minutes)}`, tone: "overdue" };
  if (minutes <= 120) return { text: `Due in ${span(Math.max(minutes, 1))}`, tone: "soon" };
  if (minutes < 24 * 60) return { text: `Due ${clockTime(dueIso)}`, tone: "later" };
  return { text: `Due ${new Date(dueIso).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}`, tone: "later" };
}

export const isOverdue = (t: { due_at: string | null; status: string }) =>
  !!t.due_at && t.status !== "completed" && new Date(t.due_at).getTime() < Date.now();

// <input type="datetime-local"> works in local time without a zone ("2026-12-10T19:00").
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const fromLocalInput = (value: string): string | null => (value ? new Date(value).toISOString() : null);

// "3 h after the shift starts", "90 min after…"
export function afterStart(minutes: number | null): string {
  if (!minutes) return "No due time";
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return `Due ${h ? `${h} h` : ""}${h && m ? " " : ""}${m ? `${m} min` : ""} after the shift starts`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export const firstName = (name: string) => name.split(" ")[0];

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const IRREGULAR: Record<string, string> = { person: "people" };
export const plural = (n: number, word: string) => `${n} ${n === 1 ? word : IRREGULAR[word] ?? `${word}s`}`;
