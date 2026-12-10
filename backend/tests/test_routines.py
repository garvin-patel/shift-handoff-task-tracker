"""Routines (repeating tasks), due times and overdue tasks, and the CSV export."""

import csv
import io
from datetime import datetime, timedelta, timezone

from app.models import Task


def _start(client, headers, name):
    r = client.post("/shifts", json={"name": name}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def _end(client, headers, shift_id):
    r = client.post(f"/shifts/{shift_id}/end", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _in(**delta) -> str:
    return (datetime.now(timezone.utc) + timedelta(**delta)).isoformat()


def _parse(value: str) -> datetime:
    dt = datetime.fromisoformat(value)
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


# ---------- Routines ----------


def test_routine_creates_a_task_each_time_its_shift_starts(client, make_user):
    _, sup = make_user(name="Sofia", role="supervisor")
    leo, _ = make_user(name="Leo", department="Maintenance")

    r = client.post("/routines", headers=sup, json={
        "title": "Check pool chemicals", "priority": "high", "shift_name": "Night",
        "assigned_user_id": leo["id"], "due_after_minutes": 180,
    })
    assert r.status_code == 201, r.text
    routine = r.json()
    assert routine["assigned_department"] == "Maintenance"  # follows the assignee
    assert routine["active"] is True

    # A Morning shift doesn't match.
    morning = _start(client, sup, "Morning")
    assert client.get(f"/tasks?created_in_shift={morning['id']}", headers=sup).json() == []
    _end(client, sup, morning["id"])

    # "night" matches "Night": case and spaces don't matter.
    night = _start(client, sup, "  night ")
    tasks = client.get(f"/tasks?created_in_shift={night['id']}", headers=sup).json()
    assert len(tasks) == 1
    task = tasks[0]
    assert (task["title"], task["priority"], task["status"]) == ("Check pool chemicals", "high", "open")
    assert task["assigned_user_id"] == leo["id"] and task["routine_id"] == routine["id"]
    due = _parse(task["due_at"]) - _parse(night["started_at"])
    assert due == timedelta(minutes=180)

    detail = client.get(f"/tasks/{task['id']}", headers=sup).json()
    assert [e["action"] for e in detail["events"]] == ["created", "assigned"]

    # Next night: one more task, so one per shift.
    _end(client, sup, night["id"])
    night2 = _start(client, sup, "Night")
    assert len(client.get(f"/tasks?created_in_shift={night2['id']}", headers=sup).json()) == 1


def test_paused_routine_creates_nothing_and_can_resume(client, make_user):
    _, sup = make_user(role="supervisor")
    routine = client.post("/routines", headers=sup, json={"title": "Count drawer", "shift_name": "Evening"}).json()

    r = client.patch(f"/routines/{routine['id']}", headers=sup, json={"active": False})
    assert r.status_code == 200 and r.json()["active"] is False
    shift = _start(client, sup, "Evening")
    assert client.get(f"/tasks?created_in_shift={shift['id']}", headers=sup).json() == []
    _end(client, sup, shift["id"])

    client.patch(f"/routines/{routine['id']}", headers=sup, json={"active": True, "title": "Count the cash drawer"})
    shift = _start(client, sup, "Evening")
    titles = [t["title"] for t in client.get(f"/tasks?created_in_shift={shift['id']}", headers=sup).json()]
    assert titles == ["Count the cash drawer"]
    task = client.get(f"/tasks?created_in_shift={shift['id']}", headers=sup).json()[0]
    assert task["due_at"] is None  # no due_after_minutes


def test_deleting_a_routine_keeps_its_tasks(client, make_user):
    _, sup = make_user(role="supervisor")
    routine = client.post("/routines", headers=sup, json={"title": "Walk floors", "shift_name": "Morning"}).json()
    shift = _start(client, sup, "Morning")
    task = client.get(f"/tasks?created_in_shift={shift['id']}", headers=sup).json()[0]

    assert client.delete(f"/routines/{routine['id']}", headers=sup).status_code == 204
    assert client.get("/routines", headers=sup).json() == []
    kept = client.get(f"/tasks/{task['id']}", headers=sup)
    assert kept.status_code == 200 and kept.json()["routine_id"] is None


def test_only_supervisors_manage_routines_and_input_is_checked(client, make_user, make_org):
    _, sup = make_user(role="supervisor")
    _, emp = make_user()
    other, _ = make_user(org_id=make_org("Other Hotel"))

    body = {"title": "Check pool", "shift_name": "Night"}
    assert client.post("/routines", headers=emp, json=body).status_code == 403
    routine = client.post("/routines", headers=sup, json=body).json()
    assert client.patch(f"/routines/{routine['id']}", headers=emp, json={"active": False}).status_code == 403
    assert client.delete(f"/routines/{routine['id']}", headers=emp).status_code == 403
    assert [r["id"] for r in client.get("/routines", headers=emp).json()] == [routine["id"]]  # everyone can see them

    for bad in ({"title": "  ", "shift_name": "Night"}, {"title": "x", "shift_name": " "},
                {"title": "x", "shift_name": "Night", "due_after_minutes": 0},
                {"title": "x", "shift_name": "Night", "due_after_minutes": 1441},
                {"title": "x", "shift_name": "Night", "priority": "urgent"}):
        assert client.post("/routines", headers=sup, json=bad).status_code == 422, bad
    # Can't assign someone from another organization.
    r = client.post("/routines", headers=sup, json={**body, "assigned_user_id": other["id"]})
    assert r.status_code == 400
    assert client.patch(f"/routines/{routine['id']}", headers=sup, json={"title": None}).status_code == 400


def test_routines_are_kept_per_organization(client, make_user, make_org):
    _, a = make_user(role="supervisor")
    _, b = make_user(role="supervisor", org_id=make_org("Lakeside Inn"))
    routine = client.post("/routines", headers=a, json={"title": "Check pool", "shift_name": "Night"}).json()

    assert client.get("/routines", headers=b).json() == []
    assert client.patch(f"/routines/{routine['id']}", headers=b, json={"active": False}).status_code == 404
    assert client.delete(f"/routines/{routine['id']}", headers=b).status_code == 404
    # B's Night shift doesn't pick up A's routine.
    shift = _start(client, b, "Night")
    assert client.get(f"/tasks?created_in_shift={shift['id']}", headers=b).json() == []


# ---------- Due times ----------


def test_due_time_set_changed_and_removed(client, make_user):
    me, emp = make_user()

    r = client.post("/tasks", headers=emp, json={"title": "VIP amenity", "due_at": _in(hours=3)})
    assert r.status_code == 201, r.text
    task = r.json()
    assert _parse(task["due_at"]) > datetime.now(timezone.utc)

    # A deadline in the past is refused, on create and on edit.
    assert client.post("/tasks", headers=emp, json={"title": "x", "due_at": _in(minutes=-5)}).status_code == 400
    assert client.patch(f"/tasks/{task['id']}", headers=emp, json={"due_at": _in(hours=-1)}).status_code == 400

    later = _in(hours=5)
    r = client.patch(f"/tasks/{task['id']}", headers=emp, json={"due_at": later})
    assert r.status_code == 200 and _parse(r.json()["due_at"]) == _parse(later)
    r = client.patch(f"/tasks/{task['id']}", headers=emp, json={"due_at": None})
    assert r.json()["due_at"] is None

    events = [e for e in client.get(f"/tasks/{task['id']}", headers=emp).json()["events"] if e["action"] == "due_changed"]
    assert len(events) == 2
    assert events[1]["new_value"] is None

    # Sending the same time again doesn't add history.
    client.patch(f"/tasks/{task['id']}", headers=emp, json={"due_at": None})
    events = [e for e in client.get(f"/tasks/{task['id']}", headers=emp).json()["events"] if e["action"] == "due_changed"]
    assert len(events) == 2


def test_overdue_filter_and_insights(client, make_user, session_factory):
    _, sup = make_user(role="supervisor")
    late = client.post("/tasks", headers=sup, json={"title": "Late", "due_at": _in(hours=1)}).json()
    soon = client.post("/tasks", headers=sup, json={"title": "Soon", "due_at": _in(hours=1)}).json()
    done = client.post("/tasks", headers=sup, json={"title": "Done late", "due_at": _in(hours=1)}).json()
    client.post("/tasks", headers=sup, json={"title": "No deadline"})

    # Move two deadlines into the past, as if time had passed.
    with session_factory() as db:
        for task_id in (late["id"], done["id"]):
            t = db.get(Task, task_id)
            t.created_at = datetime.now(timezone.utc) - timedelta(hours=3)
            t.due_at = datetime.now(timezone.utc) - timedelta(minutes=30)
        db.commit()
    client.put(f"/tasks/{done['id']}/status", headers=sup, json={"status": "completed"})

    overdue = client.get("/tasks?overdue=true", headers=sup).json()
    assert [t["id"] for t in overdue] == [late["id"]]  # not the finished one, nor the one due later
    assert soon["id"] not in [t["id"] for t in overdue]
    assert client.get("/reports/insights", headers=sup).json()["overdue"] == 1


# ---------- CSV export ----------


def test_csv_export(client, make_user, make_org):
    _, sup = make_user(name="Daniel", role="supervisor")
    marcus, _ = make_user(name="Marcus", department="Maintenance")
    client.post("/tasks", headers=sup, json={"title": "Room 312 AC, broken", "priority": "high",
                                             "assigned_user_id": marcus["id"], "due_at": _in(hours=2)})
    client.post("/tasks", headers=sup, json={"title": "=HYPERLINK(\"http://x\")", "description": "line 1\nline 2"})
    _, other = make_user(org_id=make_org("Other Hotel"))
    client.post("/tasks", headers=other, json={"title": "Not ours"})

    r = client.get("/tasks/export", headers=sup)
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/csv")
    assert "attachment" in r.headers["content-disposition"]
    rows = list(csv.DictReader(io.StringIO(r.text)))
    assert [row["Title"] for row in rows] == ["Room 312 AC, broken", "'=HYPERLINK(\"http://x\")"]
    first = rows[0]
    assert (first["Priority"], first["Assigned to"], first["Department"], first["Created by"]) == (
        "high", "Marcus", "Maintenance", "Daniel")
    assert first["Due at"].endswith("UTC")
    assert rows[1]["Description"] == "line 1\nline 2"

    assert client.get("/tasks/export").status_code == 401
