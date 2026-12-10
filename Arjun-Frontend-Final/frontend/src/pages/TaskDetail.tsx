import { useEffect, useState, type FormEvent } from "react";
import { useParams, Link } from "react-router-dom";
import { api } from "../api/client";
import type { Task, Status, Priority, TaskPatch } from "../types";
import { Badge, ErrorBox, fmt, age } from "../components/Layout";
import { useAuth } from "../auth";
import { DEPARTMENTS } from "./CreateTask";

export default function TaskDetail() {
  const id = Number(useParams().id);
  const { user } = useAuth(); const isSup = user?.role === "supervisor";
  const [t, setT] = useState<Task | null>(null); const [err, setErr] = useState(""); const [notFound, setNotFound] = useState(false);
  const [note, setNote] = useState(""); const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: "", description: "" }); const [assignee, setAssignee] = useState("");

  useEffect(() => {
    api.getTask(id).then((x) => { setT(x); setAssignee(x.assignee); }).catch(() => setNotFound(true));
  }, [id]);
  if (notFound) return <div className="card"><p>Task not found.</p><Link to="/">← Back to dashboard</Link></div>;
  if (!t) return <p>Loading…</p>;

  const upd = async (p: TaskPatch) => {
    try { const x = await api.updateTask(t.id, p); setT(x); setAssignee(x.assignee); setErr(""); return true; }
    catch (e) { setErr((e as Error).message); return false; }
  };
  async function addNote(e: FormEvent) {
    e.preventDefault(); if (!note.trim()) return;
    try { setT(await api.addNote(t!.id, note)); setNote(""); setErr(""); } catch (x) { setErr((x as Error).message); }
  }

  return (
    <div className="detail">
      <Link to="/" className="muted">← Back to dashboard</Link>
      <div className="card">
        {editing ? (
          <form onSubmit={async (e) => { e.preventDefault(); if (await upd(draft)) setEditing(false); }}>
            <label>Title<input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
            <label>Description<textarea rows={3} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
            <div className="actions"><button type="button" className="ghost" onClick={() => setEditing(false)}>Cancel</button><button>Save</button></div>
          </form>
        ) : (
          <>
            <div className="title-row">
              <h2>{t.title}</h2>
              <button className="ghost small" onClick={() => { setDraft({ title: t.title, description: t.description }); setEditing(true); }}>Edit</button>
            </div>
            <div className="meta">
              <Badge v={t.priority} /><Badge v={t.status} />
              {t.carriedCount > 0 && <span className="badge b-carried">Carried {t.carriedCount}×</span>}
              <span>Created by {t.createdBy} · {fmt(t.createdAt)} · {t.status === "Completed" ? `completed ${fmt(t.completedAt ?? t.updatedAt)}` : `open ${age(t.createdAt)}`}</span>
            </div>
            <p className="desc">{t.description || <i className="muted">No description</i>}</p>
          </>
        )}
        <div className="row">
          <label>Status
            <select value={t.status} onChange={(e) => upd({ status: e.target.value as Status })}><option>Open</option><option>In Progress</option><option>Completed</option></select>
          </label>
          <label>Priority {!isSup && <small className="muted">(supervisor only)</small>}
            <select value={t.priority} disabled={!isSup} onChange={(e) => upd({ priority: e.target.value as Priority })}><option>Low</option><option>Medium</option><option>High</option></select>
          </label>
          <label>Assigned to {!isSup && <small className="muted">(supervisor only)</small>}
            <input list="departments" value={assignee} disabled={!isSup} onChange={(e) => setAssignee(e.target.value)}
              onBlur={() => assignee !== t.assignee && upd({ assignee })} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
            <datalist id="departments">{DEPARTMENTS.map((d) => <option key={d} value={d} />)}</datalist>
          </label>
        </div>
        <ErrorBox msg={err} />
        {t.status !== "Completed"
          ? <button onClick={() => upd({ status: "Completed" })}>✓ Mark Completed</button>
          : <button className="ghost" onClick={() => upd({ status: "Open" })}>Reopen task</button>}
      </div>

      <div className="card">
        <h3>Notes and history</h3>
        <form className="note-form" onSubmit={addNote}>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note for the next shift, e.g. 'Technician coming at 9 AM'" aria-label="New note" />
          <button disabled={!note.trim()}>Add note</button>
        </form>
        <ul className="timeline">
          {[...t.history].reverse().map((h, i) => (
            <li key={i} className={`h-${h.kind}`}>
              {h.kind === "note" ? <><span className="note-label">Note</span> {h.action}</> : <b>{h.action}</b>}
              <span className="muted"> — {h.by}, {fmt(h.at)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
