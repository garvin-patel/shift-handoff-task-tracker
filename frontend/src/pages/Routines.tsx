import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api/client";
import { useAppData } from "../appData";
import { useAuth } from "../auth";
import LocationInput from "../components/LocationInput";
import { useToast } from "../components/Toast";
import { Avatar, ConfirmDialog, EmptyState, Icon, Modal, PriorityTag, Skeleton } from "../components/ui";
import { PRIORITY_LABEL, SHIFT_HOURS, SHIFT_NAMES, afterStart, plural } from "../format";
import type { NewRoutine, Priority, Routine, ShiftName } from "../types";

const PRIORITIES: Priority[] = ["low", "medium", "high"];
// Choices for "due after the shift starts", in minutes.
const DUE_CHOICES = [30, 60, 120, 180, 240, 360, 480];

// Repeating jobs: each one becomes a task automatically every time its shift starts.
export default function Routines() {
  const { isSupervisor } = useAuth();
  const { version } = useAppData();
  const toast = useToast();
  const [routines, setRoutines] = useState<Routine[] | null>(null);
  const [editing, setEditing] = useState<Routine | "new" | null>(null);
  const [deleting, setDeleting] = useState<Routine | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => api.routines().then(setRoutines).catch((e) => toast(e.message, "error"));
  useEffect(() => { load(); }, [version]);

  async function togglePause(r: Routine) {
    try {
      await api.updateRoutine(r.id, { active: !r.active });
      toast(r.active ? `Paused "${r.title}".` : `"${r.title}" is back on.`);
      load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.deleteRoutine(deleting.id);
      toast(`Deleted "${deleting.title}". Tasks it already made are kept.`);
      setDeleting(null);
      load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
    setBusy(false);
  }

  // Morning, Evening, Night first, then any other shift names the team uses.
  const shiftNames = [...SHIFT_NAMES, ...new Set((routines ?? []).map((r) => r.shift_name).filter((n) => !SHIFT_NAMES.includes(n as ShiftName)))];
  const groups = shiftNames
    .map((name) => ({ name, routines: (routines ?? []).filter((r) => r.shift_name.toLowerCase() === name.toLowerCase()) }))
    .filter((g) => g.routines.length > 0);

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Routines</h1>
          <p className="subtle">{routines ? `${plural(routines.filter((r) => r.active).length, "routine")} on` : "Loading…"}</p>
        </div>
        {isSupervisor && <button className="btn btn-primary" onClick={() => setEditing("new")}><Icon name="plus" /> New routine</button>}
      </header>

      <p className="subtle routines-intro">
        Jobs that happen every shift, like counting the cash drawer or checking the pool. When a supervisor starts
        that shift, each routine becomes a task on the board automatically, already assigned and with its due time.
      </p>

      {!routines ? (
        <Skeleton rows={3} />
      ) : groups.length === 0 ? (
        <div className="panel">
          <EmptyState icon="repeat" title="No routines yet">
            {isSupervisor ? "Add the jobs your team does every shift, and they'll show up on the board by themselves." : "A supervisor can add jobs that repeat every shift."}
          </EmptyState>
        </div>
      ) : (
        <div className="team-grid">
          {groups.map((g) => (
            <section key={g.name} className="panel team-group">
              <header className="team-group-head">
                <div>
                  <h2>{g.name}</h2>
                  {SHIFT_HOURS[g.name as ShiftName] && <span className="subtle">{SHIFT_HOURS[g.name as ShiftName]}</span>}
                </div>
                <span className="subtle">{plural(g.routines.length, "routine")}</span>
              </header>
              <ul className="routine-list">
                {g.routines.map((r) => (
                  <li key={r.id} className={`routine-row ${r.active ? "" : "is-paused"}`}>
                    <span className="routine-icon"><Icon name={r.active ? "repeat" : "pause"} size={16} /></span>
                    <div className="routine-main">
                      <strong>{r.title}</strong>
                      <div className="routine-meta">
                        <PriorityTag priority={r.priority} />
                        {r.location && <span><Icon name="pin" size={12} /> {r.location}</span>}
                        <span><Icon name="clock" size={12} /> {afterStart(r.due_after_minutes)}</span>
                        {r.assignee ? (
                          <span className="person"><Avatar name={r.assignee.name} size="sm" /> {r.assignee.name}</span>
                        ) : (
                          <span>{r.assigned_department ?? "Unassigned"}</span>
                        )}
                        {!r.active && <span className="tag">Paused</span>}
                      </div>
                    </div>
                    {isSupervisor && (
                      <div className="routine-actions">
                        <button className="icon-btn" onClick={() => setEditing(r)} title="Edit" aria-label={`Edit ${r.title}`}><Icon name="edit" size={16} /></button>
                        <button className="icon-btn" onClick={() => togglePause(r)} title={r.active ? "Pause" : "Turn back on"}
                          aria-label={r.active ? `Pause ${r.title}` : `Turn ${r.title} back on`}>
                          <Icon name={r.active ? "pause" : "play"} size={16} />
                        </button>
                        <button className="icon-btn" onClick={() => setDeleting(r)} title="Delete" aria-label={`Delete ${r.title}`}><Icon name="trash" size={16} /></button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <Modal open={editing !== null} title={editing === "new" ? "New routine" : "Edit routine"} onClose={() => setEditing(null)} wide>
        {editing !== null && (
          <RoutineForm routine={editing === "new" ? null : editing} onCancel={() => setEditing(null)}
            onSaved={(saved, isNew) => {
              toast(isNew ? `"${saved.title}" will be added every ${saved.shift_name} shift.` : "Routine updated.");
              setEditing(null);
              load();
            }} />
        )}
      </Modal>

      <ConfirmDialog open={deleting !== null} title="Delete routine?" confirmLabel="Delete" danger busy={busy}
        onConfirm={remove} onClose={() => setDeleting(null)}>
        <p>"{deleting?.title}" won't be added to future shifts. Tasks it already created stay on the board.
          To stop it for a while instead, pause it.</p>
      </ConfirmDialog>
    </>
  );
}

function RoutineForm({ routine, onCancel, onSaved }: {
  routine: Routine | null; onCancel: () => void; onSaved: (r: Routine, isNew: boolean) => void;
}) {
  const { users, departments, shift } = useAppData();
  const [title, setTitle] = useState(routine?.title ?? "");
  const [description, setDescription] = useState(routine?.description ?? "");
  const [location, setLocation] = useState(routine?.location ?? "");
  const [shiftName, setShiftName] = useState(routine?.shift_name ?? shift?.name ?? "Morning");
  const [priority, setPriority] = useState<Priority>(routine?.priority ?? "medium");
  const [department, setDepartment] = useState(routine?.assigned_department ?? "");
  const [assignee, setAssignee] = useState(routine?.assigned_user_id ? String(routine.assigned_user_id) : "");
  const [dueAfter, setDueAfter] = useState(routine?.due_after_minutes ? String(routine.due_after_minutes) : "120");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const people = users.filter((u) => !department || u.department === department);
  const dueChoices = [...new Set([...DUE_CHOICES, ...(routine?.due_after_minutes ? [routine.due_after_minutes] : [])])].sort((a, b) => a - b);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError("Give the routine a short title.");
    setBusy(true);
    setError("");
    const data: NewRoutine = {
      title: title.trim(),
      description: description.trim() || null,
      priority,
      shift_name: shiftName,
      assigned_department: department || null,
      location: location.trim() || null,
      assigned_user_id: assignee ? Number(assignee) : null,
      due_after_minutes: dueAfter ? Number(dueAfter) : null,
    };
    try {
      const saved = routine ? await api.updateRoutine(routine.id, data) : await api.createRoutine(data);
      onSaved(saved, !routine);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <label className="field"><span>What needs doing</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Check pool chemicals and log the readings" maxLength={200} autoFocus />
      </label>
      <label className="field"><span>Location <em>optional</em></span>
        <LocationInput value={location} onChange={setLocation} />
      </label>
      <label className="field"><span>Details <em>optional</em></span>
        <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000}
          placeholder="Steps, where to record it, who to call if something's wrong" />
      </label>

      <div className="field-row">
        <fieldset className="field">
          <legend>Every</legend>
          <div className="segmented">
            {SHIFT_NAMES.map((s) => (
              <label key={s} className={`segment ${shiftName === s ? "is-on" : ""}`}>
                <input type="radio" name="shift" checked={shiftName === s} onChange={() => setShiftName(s)} />
                {s}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="field"><span>Due</span>
          <select value={dueAfter} onChange={(e) => setDueAfter(e.target.value)}>
            <option value="">No due time</option>
            {dueChoices.map((m) => <option key={m} value={m}>{afterStart(m).replace(/^Due /, "")}</option>)}
          </select>
        </label>
      </div>

      <fieldset className="field">
        <legend>Priority</legend>
        <div className="segmented" role="radiogroup">
          {PRIORITIES.map((p) => (
            <label key={p} className={`segment ${priority === p ? "is-on" : ""}`}>
              <input type="radio" name="priority" checked={priority === p} onChange={() => setPriority(p)} />
              <span className={`prio prio-${p}`}><span className="prio-bars" aria-hidden="true"><i /><i /><i /></span>{PRIORITY_LABEL[p]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="field-row">
        <label className="field"><span>Department</span>
          <select value={department} onChange={(e) => { setDepartment(e.target.value); setAssignee(""); }}>
            <option value="">No department</option>
            {departments.map((d) => <option key={d}>{d}</option>)}
          </select>
        </label>
        <label className="field"><span>Assign to</span>
          <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Nobody (the shift picks)</option>
            {people.map((u) => <option key={u.id} value={u.id}>{u.name}{u.usual_shift ? ` · ${u.usual_shift}` : ""}</option>)}
          </select>
        </label>
      </div>

      <p className="form-note">Starts with the next {shiftName} shift. It doesn't add a task to a shift that's already running.</p>
      {error && <div className="form-error" role="alert"><Icon name="alert" size={16} /> {error}</div>}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : routine ? "Save" : "Add routine"}</button>
      </div>
    </form>
  );
}
