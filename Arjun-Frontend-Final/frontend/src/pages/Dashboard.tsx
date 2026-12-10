import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, usingRealBackend } from "../api/client";
import type { Task, Shift, Status, Handoff } from "../types";
import { Badge, ErrorBox, age } from "../components/Layout";

const ORDER = { High: 0, Medium: 1, Low: 2 };
type Filter = Status | "Active";

export default function Dashboard() {
  const [tasks, setTasks] = useState<Task[]>([]); const [shift, setShift] = useState<Shift | null>(null);
  const [pending, setPending] = useState<Handoff | null>(null);
  const [filter, setFilter] = useState<Filter>("Active"); const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true); const [error, setError] = useState("");

  const refresh = async () => {
    try {
      const [t, s, h] = await Promise.all([api.getTasks(), api.getCurrentShift(), api.getHandoffs()]);
      setTasks(t); setShift(s); setPending(h.find((x) => !x.acknowledgedBy) ?? null); setError("");
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  };
  useEffect(() => { refresh(); }, []);

  const count = (s: Status) => tasks.filter((t) => t.status === s).length;
  const shown = tasks
    .filter((t) => (filter === "Active" ? t.status !== "Completed" : t.status === filter))
    .filter((t) => `${t.title} ${t.assignee} ${t.description}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => ORDER[a.priority] - ORDER[b.priority] || a.createdAt.localeCompare(b.createdAt));

  async function quickStatus(t: Task, status: Status) {
    try { const u = await api.updateTask(t.id, { status }); setTasks((all) => all.map((x) => (x.id === u.id ? u : x))); }
    catch (e) { setError((e as Error).message); }
  }
  async function demo(action: "clear" | "samples") {
    if (action === "clear" && !confirm("Delete ALL tasks, shifts and handoffs and start empty?")) return;
    if (action === "clear") api.clearAll(); else api.loadSamples();
    setFilter("Active"); await refresh();
  }

  return (
    <>
      <div className="page-head">
        <div><h2>Task Dashboard</h2><p className="muted">Current shift: <b>{shift?.name ?? "none"}</b></p></div>
        <Link className="btn" to="/tasks/new">+ New Task</Link>
      </div>
      {pending && (
        <Link to="/handoff" className="banner">
          <b>Handoff waiting:</b> {pending.taskIds.length} task(s) from {pending.fromShiftName}. Review and acknowledge →
        </Link>
      )}
      <ErrorBox msg={error} />
      <div className="stats">
        {(["Open", "In Progress", "Completed"] as Status[]).map((s) => (
          <button key={s} className={`stat ${filter === s ? "on" : ""}`} onClick={() => setFilter(filter === s ? "Active" : s)} aria-pressed={filter === s}>
            <span>{count(s)}</span>{s}
          </button>
        ))}
      </div>
      <div className="filter-row">
        <span className="muted">{filter === "Active" ? "Showing active tasks (completed are hidden)" : `Showing: ${filter}`}</span>
        <span>
          {filter !== "Active" && <button className="ghost small" onClick={() => setFilter("Active")}>Show active</button>}
          {filter !== "Completed" && <button className="ghost small" onClick={() => setFilter("Completed")}>Show completed ({count("Completed")})</button>}
        </span>
      </div>
      <input className="search" placeholder="Search by title, owner or description…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tasks" />
      {loading ? <p>Loading…</p> : shown.length === 0 ? (
        <p className="empty">{tasks.length === 0 ? "No tasks yet. Click + New Task to add one." : filter === "Active" ? "All tasks are completed. Nice work." : "No tasks match."}</p>
      ) : (
        <div className="list">
          {shown.map((t) => (
            <div key={t.id} className={`card task p-${t.priority.toLowerCase()}`}>
              <div className="task-main">
                <Link to={`/tasks/${t.id}`} className="task-title">{t.title}</Link>
                <div className="meta">
                  <Badge v={t.priority} /><Badge v={t.status} />
                  {t.carriedCount > 0 && <span className="badge b-carried" title="Shift changes this task has survived">Carried {t.carriedCount}×</span>}
                  <span>→ {t.assignee}</span>
                  <span>· {t.status === "Completed" ? "done" : `open ${age(t.createdAt)}`}</span>
                </div>
              </div>
              <select value={t.status} onChange={(e) => quickStatus(t, e.target.value as Status)} aria-label={`Status of ${t.title}`}>
                <option>Open</option><option>In Progress</option><option>Completed</option>
              </select>
            </div>
          ))}
        </div>
      )}
      {!usingRealBackend && (
        <div className="demo-tools">
          <span className="muted">Demo tools:</span>
          <button className="ghost small" onClick={() => demo("clear")}>Clear all data</button>
          <button className="ghost small" onClick={() => demo("samples")}>Load sample tasks</button>
        </div>
      )}
    </>
  );
}
