import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import type { Handoff as H, Shift, Task } from "../types";
import { Badge, ErrorBox, fmt } from "../components/Layout";
import { useAuth } from "../auth";

const SHIFTS = ["Morning Shift", "Day Shift", "Evening Shift", "Night Shift"];
// Default rotation: Morning → Day → Evening → Morning. Night Shift can still be picked by hand.
const NEXT: Record<string, string> = { "Morning Shift": "Day Shift", "Day Shift": "Evening Shift", "Evening Shift": "Morning Shift", "Night Shift": "Morning Shift" };
const nextName = (cur?: string) => NEXT[cur ?? ""] ?? "Morning Shift";

export default function Handoff() {
  const { user } = useAuth();
  const [shift, setShift] = useState<Shift | null>(null); const [handoffs, setH] = useState<H[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]); const [next, setNext] = useState("Morning Shift");
  const [error, setError] = useState(""); const [msg, setMsg] = useState("");

  const reload = async () => {
    const [s, h, t] = await Promise.all([api.getCurrentShift(), api.getHandoffs(), api.getTasks()]);
    setShift(s); setH(h); setTasks(t); setNext(nextName(s?.name));
  };
  useEffect(() => { reload().catch((e) => setError(e.message)); }, []);

  const unfinished = tasks.filter((t) => t.status !== "Completed");
  const pending = handoffs.find((h) => !h.acknowledgedBy);
  const P = { High: 0, Medium: 1, Low: 2 };
  const rank = (id: number) => { const t = tasks.find((x) => x.id === id); return t ? P[t.priority] : 9; };
  const iEndedIt = pending?.createdBy === user?.name;

  async function endShift() {
    if (!confirm(`End ${shift?.name}? ${unfinished.length} unfinished task(s) will carry forward to ${next}.`)) return;
    try { const h = await api.endShift(next); setMsg(`${h.taskIds.length} task(s) handed to ${h.toShiftName}.`); setError(""); await reload(); }
    catch (e) { setError((e as Error).message); }
  }
  async function ack(id: number) {
    try { await api.acknowledge(id); setMsg("Handoff acknowledged."); setError(""); await reload(); }
    catch (e) { setError((e as Error).message); }
  }

  return (
    <>
      <h2>Shift Handoff</h2>
      {msg && <div className="success" role="status">{msg}</div>}
      <ErrorBox msg={error} />

      {pending && (
        <div className="card handoff-new">
          <h3>Incoming handoff: {pending.fromShiftName} → {pending.toShiftName}</h3>
          <p className="muted">Ended by {pending.createdBy} · {fmt(pending.createdAt)} · {pending.taskIds.length} unfinished task(s)</p>
          {pending.taskIds.length === 0 ? <p>Nothing was left unfinished.</p> : (
            <ul className="plain">{[...pending.taskIds].sort((a, b) => rank(a) - rank(b)).map((id) => { const t = tasks.find((x) => x.id === id); return t && (
              <li key={id}>
                <Link to={`/tasks/${id}`}>{t.title}</Link> <Badge v={t.priority} /> <Badge v={t.status} /> <span className="muted">→ {t.assignee}</span>
                {t.history.filter((h) => h.kind === "note").slice(-1).map((n, i) => <div key={i} className="last-note">Last note: “{n.action}” — {n.by}</div>)}
              </li>); })}
            </ul>
          )}
          {iEndedIt
            ? <p className="muted">Waiting for the incoming shift to log in and acknowledge. (You ended this shift, so you can’t acknowledge it yourself.)</p>
            : <button onClick={() => ack(pending.id)}>✓ I have reviewed this handoff</button>}
        </div>
      )}

      <div className="card">
        <h3>Current shift: {shift?.name ?? "none"}</h3>
        <p>{unfinished.length} unfinished task(s) will be carried to the next shift{unfinished.length ? ":" : "."}</p>
        {unfinished.length > 0 && <ul className="chips">{[...unfinished].sort((a, b) => P[a.priority] - P[b.priority]).map((t) => <li key={t.id}><Badge v={t.priority} /> {t.title}</li>)}</ul>}
        <div className="row">
          <label>Next shift<select value={next} onChange={(e) => setNext(e.target.value)}>{SHIFTS.map((s) => <option key={s}>{s}</option>)}</select></label>
        </div>
        <button className="danger" onClick={endShift} disabled={!shift || !!pending}>End Shift & Create Handoff</button>
        {pending && <p className="muted small-note">You can end the next shift once the current handoff is acknowledged.</p>}
      </div>

      <div className="card">
        <h3>Handoff log</h3>
        {handoffs.length === 0 ? <p className="muted">No handoffs yet.</p> : (
          <div className="table-wrap"><table>
            <thead><tr><th>From → To</th><th>Tasks</th><th>Ended by</th><th>Acknowledged</th></tr></thead>
            <tbody>{handoffs.map((h) => <tr key={h.id}><td>{h.fromShiftName} → {h.toShiftName}<br /><small className="muted">{fmt(h.createdAt)}</small></td><td>{h.taskIds.length}</td><td>{h.createdBy}</td>
              <td>{h.acknowledgedBy ? <>{h.acknowledgedBy}<br /><small className="muted">{fmt(h.acknowledgedAt!)}</small></> : <Badge v="Pending" />}</td></tr>)}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}
