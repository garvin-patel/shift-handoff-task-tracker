import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import type { Shift, Task } from "../types";
import { Badge, ErrorBox, fmt } from "../components/Layout";

export default function History() {
  const [shifts, setShifts] = useState<Shift[]>([]); const [tasks, setTasks] = useState<Task[]>([]); const [error, setError] = useState(""); const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([api.getShifts(), api.getTasks()]).then(([s, t]) => { setShifts(s); setTasks(t); }).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, []);
  const done = tasks.filter((t) => t.status === "Completed").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const longest = tasks.filter((t) => t.status !== "Completed" && t.carriedCount > 0).sort((a, b) => b.carriedCount - a.carriedCount);
  if (loading) return <p>Loading…</p>;
  return (
    <>
      <h2>History</h2>
      <ErrorBox msg={error} />
      <div className="grid2">
        <div className="card">
          <h3>Shifts</h3>
          <ul className="plain">{shifts.map((s) => (
            <li key={s.id}><b>{s.name}</b> {s.endedAt ? <Badge v="Ended" /> : <Badge v="Active" />}<br />
              <small className="muted">Started {fmt(s.startedAt)} by {s.startedBy}{s.endedAt && ` · ended ${fmt(s.endedAt)} by ${s.endedBy}`}</small></li>
          ))}</ul>
        </div>
        <div className="card">
          <h3>Still open after a shift change</h3>
          {longest.length === 0 ? <p className="muted">None. Every task finished within its shift.</p> : (
            <ul className="plain">{longest.map((t) => <li key={t.id}><Link to={`/tasks/${t.id}`}>{t.title}</Link> <span className="badge b-carried">Carried {t.carriedCount}×</span> <Badge v={t.priority} /></li>)}</ul>
          )}
        </div>
      </div>
      <div className="card">
        <h3>Completed tasks ({done.length})</h3>
        {done.length === 0 ? <p className="muted">No completed tasks yet.</p> : (
          <ul className="plain">{done.map((t) => <li key={t.id}><Link to={`/tasks/${t.id}`}>{t.title}</Link> <span className="muted">→ {t.assignee} · completed {fmt(t.completedAt ?? t.updatedAt)}</span></li>)}</ul>
        )}
      </div>
    </>
  );
}
