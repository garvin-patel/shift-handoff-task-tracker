// Live numbers about the work: what's open, what keeps getting handed over, and how fast handoffs are read.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { useAppData } from "../appData";
import { useToast } from "../components/Toast";
import { EmptyState, Icon, PriorityTag, Skeleton } from "../components/ui";
import { clockTime, fullDate, plural, timeAgo } from "../format";
import type { Insights as InsightsT } from "../types";

function duration(minutes: number | null): string {
  if (minutes === null) return "–";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const h = minutes / 60;
  return h < 48 ? `${h.toFixed(h < 10 ? 1 : 0)} h` : `${Math.round(h / 24)} days`;
}

export default function Insights() {
  const { version } = useAppData();
  const toast = useToast();
  const [data, setData] = useState<InsightsT | null>(null);

  useEffect(() => {
    api.insights().then(setData).catch((e) => toast(e.message, "error"));
  }, [version, toast]);

  if (!data) return <Skeleton rows={4} />;
  const unfinished = data.open + data.in_progress;
  const ackRate = data.handoffs_total ? Math.round((data.handoffs_acknowledged / data.handoffs_total) * 100) : null;

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Insights</h1>
          <p className="subtle">How the work is flowing between shifts. Updates live.</p>
        </div>
      </header>

      <section className="stat-grid" aria-label="Key numbers">
        <Stat label="Overdue" value={data.overdue} detail={`Past their due time · ${unfinished} unfinished in total`} tone={data.overdue ? "warn" : undefined} />
        <Stat label="High priority, not done" value={data.unfinished_high} detail={data.unassigned_unfinished ? `${data.unassigned_unfinished} unfinished with no owner` : "Every unfinished task has an owner"} tone={data.unfinished_high ? "warn" : undefined} />
        <Stat label="Completed in 24 h" value={data.completed_last_24h} detail={`${data.created_last_24h} reported in the same time`} />
        <Stat label="Average time to fix" value={duration(data.avg_hours_to_complete === null ? null : data.avg_hours_to_complete * 60)} detail="From reported to done, last 7 days" />
        <Stat label="Handoffs read" value={ackRate === null ? "–" : `${ackRate}%`} detail={`${data.handoffs_acknowledged} of ${plural(data.handoffs_total, "handoff")} acknowledged`} />
        <Stat label="Time to acknowledge" value={duration(data.avg_minutes_to_acknowledge)} detail="From shift end to the next shift's review" />
      </section>

      <section className="insight-grid">
        <div className="card insight-card">
          <h2 className="card-heading"><Icon name="fire" size={16} /> Stuck across shifts</h2>
          <p className="muted small">Unfinished tasks handed over two or more times.</p>
          {data.carried_over.length === 0 ? (
            <EmptyState icon="check" title="Nothing is stuck">No unfinished task has been handed over twice.</EmptyState>
          ) : (
            <ul className="rank-list">
              {data.carried_over.map((t) => (
                <li key={t.id}>
                  <Link to={`/tasks/${t.id}`} className="rank-title">{t.title}</Link>
                  <PriorityTag priority={t.priority} />
                  <span className="rank-count" title={`Handed over ${t.times_handed_over} times`}>{t.times_handed_over}×</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card insight-card">
          <h2 className="card-heading"><Icon name="clock" size={16} /> Waiting the longest</h2>
          <p className="muted small">The oldest tasks that aren't done yet.</p>
          {data.oldest_unfinished.length === 0 ? (
            <EmptyState icon="check" title="All caught up" />
          ) : (
            <ul className="rank-list">
              {data.oldest_unfinished.map((t) => (
                <li key={t.id}>
                  <Link to={`/tasks/${t.id}`} className="rank-title">{t.title}</Link>
                  <PriorityTag priority={t.priority} />
                  <span className="muted small" title={fullDate(t.created_at)}>{timeAgo(t.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <BarCard title="Unfinished by department" icon="board" rows={data.by_department} empty="No unfinished tasks." />
        <BarCard title="Who's carrying the most" icon="team" rows={data.by_person} empty="No unfinished tasks are assigned to a person." />

        <div className="card insight-card insight-wide">
          <h2 className="card-heading"><Icon name="handoff" size={16} /> Tasks per handoff</h2>
          <p className="muted small">The last {plural(data.recent_handoffs.length, "handoff")}, oldest first. Fewer tasks handed over means more work finished within the shift.</p>
          {data.recent_handoffs.length === 0 ? <EmptyState icon="handoff" title="No handoffs yet" /> : <HandoffColumns points={data.recent_handoffs} />}
        </div>
      </section>
    </>
  );
}

function Stat({ label, value, detail, tone }: { label: string; value: number | string; detail: string; tone?: "warn" }) {
  return (
    <div className={`card stat ${tone === "warn" ? "is-warn" : ""}`}>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      <span className="stat-detail">{detail}</span>
    </div>
  );
}

function BarCard({ title, icon, rows, empty }: { title: string; icon: "board" | "team"; rows: { name: string; count: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="card insight-card">
      <h2 className="card-heading"><Icon name={icon} size={16} /> {title}</h2>
      {rows.length === 0 ? <p className="muted small">{empty}</p> : (
        <ul className="bars">
          {rows.map((r) => (
            <li key={r.name} title={`${r.name}: ${plural(r.count, "unfinished task")}`}>
              <span className="bar-name">{r.name}</span>
              <span className="bar-track"><span className="bar-fill" style={{ width: `${(r.count / max) * 100}%` }} /></span>
              <span className="bar-value">{r.count}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HandoffColumns({ points }: { points: InsightsT["recent_handoffs"] }) {
  const max = Math.max(1, ...points.map((p) => p.task_count));
  return (
    <div className="columns-chart" role="img" aria-label={points.map((p) => `${p.shift_name}: ${p.task_count}`).join(", ")}>
      {points.map((p) => (
        <div key={p.id} className="col" title={`${p.shift_name} shift, ended ${fullDate(p.created_at)}: ${plural(p.task_count, "task")} handed over${p.acknowledged ? ", acknowledged" : ", not acknowledged yet"}`}>
          <span className="col-value">{p.task_count}</span>
          <span className="col-bar" style={{ height: `${Math.max(4, (p.task_count / max) * 100)}%` }} />
          <span className="col-label">{p.shift_name}<small>{clockTime(p.created_at)}</small></span>
        </div>
      ))}
    </div>
  );
}
