import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import type { Priority } from "../types";
import { ErrorBox } from "../components/Layout";

export const DEPARTMENTS = ["Maintenance", "Housekeeping", "Front Desk", "Kitchen", "Security", "Supervisor"];

export default function CreateTask() {
  const nav = useNavigate();
  const [f, setF] = useState({ title: "", description: "", priority: "Medium" as Priority, assignee: "" });
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault(); setError("");
    if (f.title.trim().length < 3) return setError("Title must be at least 3 characters.");
    if (!f.assignee.trim()) return setError("Please say who is responsible.");
    setBusy(true);
    try { const t = await api.createTask(f); nav(`/tasks/${t.id}`); }
    catch (err) { setError((err as Error).message); setBusy(false); }
  }
  return (
    <form className="card form" onSubmit={submit} noValidate>
      <h2>Create Task</h2>
      <label>Title *<input value={f.title} onChange={set("title")} placeholder="e.g. Room 312 AC not working" /></label>
      <label>Description<textarea rows={4} value={f.description} onChange={set("description")} placeholder="What happened, what was already tried…" /></label>
      <div className="row">
        <label>Priority<select value={f.priority} onChange={set("priority")}><option>Low</option><option>Medium</option><option>High</option></select></label>
        <label>Responsible person or department *
          <input list="departments" value={f.assignee} onChange={set("assignee")} placeholder="e.g. Maintenance" />
          <datalist id="departments">{DEPARTMENTS.map((d) => <option key={d} value={d} />)}</datalist>
        </label>
      </div>
      <ErrorBox msg={error} />
      <div className="actions">
        <button type="button" className="ghost" onClick={() => nav(-1)}>Cancel</button>
        <button disabled={busy}>{busy ? "Creating…" : "Create Task"}</button>
      </div>
    </form>
  );
}
