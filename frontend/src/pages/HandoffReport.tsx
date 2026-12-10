// A clean, printable record of one handoff, for a clipboard, a binder or a PDF.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api/client";
import { Icon, Logo } from "../components/ui";
import { PRIORITY_LABEL, STATUS_LABEL, fullDate } from "../format";
import type { Handoff } from "../types";

export default function HandoffReport() {
  const id = Number(useParams().id);
  const [h, setH] = useState<Handoff | null>(null);
  const [error, setError] = useState("");

  useEffect(() => { api.handoff(id).then(setH).catch((e) => setError(e.message)); }, [id]);

  if (error) return <div className="report"><p>{error}</p><Link to="/handoff">Back to handoffs</Link></div>;
  if (!h) return <div className="report"><p className="muted">Loading…</p></div>;

  const stillOpen = h.tasks.filter((t) => t.status !== "completed").length;

  return (
    <div className="report">
      <div className="report-actions no-print">
        <Link to="/handoff" className="btn btn-ghost"><Icon name="back" size={16} /> Back</Link>
        <button className="btn btn-primary" onClick={() => window.print()}><Icon name="print" size={16} /> Print or save as PDF</button>
      </div>

      <header className="report-head">
        <div className="report-brand"><Logo /><span>Shift Handoff</span></div>
        <h1>{h.from_shift.name} → {h.to_shift?.name ?? "next shift"} handoff</h1>
        <dl className="report-meta">
          <div><dt>Shift ended</dt><dd>{fullDate(h.created_at)}</dd></div>
          <div><dt>Started by</dt><dd>{h.from_shift.started_by_user?.name ?? "–"}</dd></div>
          <div><dt>Acknowledged</dt><dd>{h.acknowledged_at ? `${h.acknowledged_by_user?.name}, ${fullDate(h.acknowledged_at)}` : "Not yet"}</dd></div>
          <div><dt>Tasks</dt><dd>{h.task_count} handed over · {stillOpen} still open now</dd></div>
        </dl>
      </header>

      {h.note && (
        <section className="report-note">
          <h2>Note from the {h.from_shift.name} shift</h2>
          <p>{h.note}</p>
        </section>
      )}

      {h.tasks.length === 0 ? <p>No tasks were handed over. The shift finished everything.</p> : (
        <table className="report-table">
          <thead>
            <tr><th>#</th><th>Task</th><th>Priority</th><th>Status now</th><th>Owner</th><th className="check-col">Seen</th></tr>
          </thead>
          <tbody>
            {h.tasks.map((t) => (
              <tr key={t.id}>
                <td>{t.id}</td>
                <td><strong>{t.title}</strong>{t.location && <> · {t.location}</>}{t.description && <p>{t.description}</p>}</td>
                <td>{PRIORITY_LABEL[t.priority]}</td>
                <td>{STATUS_LABEL[t.status]}</td>
                <td>{t.assignee?.name ?? t.assigned_department ?? "Unassigned"}</td>
                <td className="check-col"><span className="box" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <footer className="report-foot">Printed {fullDate(new Date().toISOString())} · Handoff #{h.id}</footer>
    </div>
  );
}
