"""Task locations, and notifications (in the app and by email)."""

import pytest

from app import mailer


@pytest.fixture
def emails(monkeypatch):
    """Collect notification emails instead of sending them."""
    sent = []
    monkeypatch.setattr(mailer, "send_in_background", lambda batch: sent.extend(batch))
    return sent


def _notes(client, headers):
    r = client.get("/notifications", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- Locations ----------


def test_location_set_searched_changed_and_cleared(client, make_user):
    _, emp = make_user()
    r = client.post("/tasks", headers=emp, json={"title": "AC broken", "location": "  Room   312 "})
    assert r.status_code == 201, r.text
    task = r.json()
    assert task["location"] == "Room 312"  # extra spaces tidied
    client.post("/tasks", headers=emp, json={"title": "Light out", "location": "Lobby"})
    client.post("/tasks", headers=emp, json={"title": "No place"})

    assert [t["title"] for t in client.get("/tasks?location=room 312", headers=emp).json()] == ["AC broken"]
    assert [t["title"] for t in client.get("/tasks?q=lobby", headers=emp).json()] == ["Light out"]
    assert client.get("/tasks/locations", headers=emp).json() == ["Lobby", "Room 312"]

    r = client.patch(f"/tasks/{task['id']}", headers=emp, json={"location": "Room 318"})
    assert r.json()["location"] == "Room 318"
    r = client.patch(f"/tasks/{task['id']}", headers=emp, json={"location": "   "})
    assert r.json()["location"] is None
    events = [e for e in client.get(f"/tasks/{task['id']}", headers=emp).json()["events"] if e["action"] == "location_changed"]
    assert [(e["old_value"], e["new_value"]) for e in events] == [("Room 312", "Room 318"), ("Room 318", None)]

    assert client.post("/tasks", headers=emp, json={"title": "x", "location": "x" * 101}).status_code == 422


def test_routine_location_carries_to_its_task_and_csv(client, make_user, make_org):
    _, sup = make_user(role="supervisor")
    client.post("/routines", headers=sup, json={"title": "Check pool", "shift_name": "Night", "location": "Pool"})
    shift = client.post("/shifts", json={"name": "Night"}, headers=sup).json()
    task = client.get(f"/tasks?created_in_shift={shift['id']}", headers=sup).json()[0]
    assert task["location"] == "Pool"
    assert "Pool" in client.get("/tasks/export", headers=sup).text.splitlines()[1]
    # Other organizations don't see these locations.
    _, other = make_user(org_id=make_org("Other Hotel"))
    assert client.get("/tasks/locations", headers=other).json() == []


# ---------- Notifications ----------


def test_assigning_a_task_notifies_and_emails_the_person(client, make_user, emails):
    _, daniel = make_user(name="Daniel Brooks", role="supervisor")
    marcus, marcus_h = make_user(name="Marcus Reed", department="Maintenance")

    task = client.post("/tasks", headers=daniel, json={"title": "Room 312 AC broken", "location": "Room 312",
                                                       "assigned_user_id": marcus["id"]}).json()
    data = _notes(client, marcus_h)
    assert data["unread"] == 1
    n = data["items"][0]
    assert (n["kind"], n["task_id"]) == ("assigned", task["id"])
    assert n["message"] == 'Daniel Brooks assigned you "Room 312 AC broken" (Room 312)'

    assert len(emails) == 1
    to, subject, text = emails[0]
    assert to == marcus["email"] and subject == "New task for you: Room 312 AC broken"
    assert f"/#/tasks/{task['id']}" in text
    assert _notes(client, daniel)["unread"] == 0  # nothing for your own action


def test_reassigning_notifies_the_new_person_and_self_assigning_does_not(client, make_user, emails):
    me, sup = make_user(name="Sup", role="supervisor")
    a, a_h = make_user(name="Aisha")
    b, b_h = make_user(name="Ben")
    task = client.post("/tasks", headers=sup, json={"title": "Towels"}).json()

    client.put(f"/tasks/{task['id']}/assignment", headers=sup, json={"assigned_user_id": a["id"]})
    client.put(f"/tasks/{task['id']}/assignment", headers=sup, json={"assigned_user_id": b["id"]})
    client.put(f"/tasks/{task['id']}/assignment", headers=sup, json={"assigned_user_id": me["id"]})
    client.put(f"/tasks/{task['id']}/assignment", headers=sup, json={"assigned_user_id": None})
    assert _notes(client, a_h)["unread"] == 1
    assert _notes(client, b_h)["unread"] == 1
    assert _notes(client, sup)["unread"] == 0
    assert len(emails) == 2


def test_notes_and_completion_notify_the_reporter_and_assignee(client, make_user, emails):
    james, james_h = make_user(name="James Carter")
    marcus, marcus_h = make_user(name="Marcus Reed")
    _, sup = make_user(name="Sup", role="supervisor")
    task = client.post("/tasks", headers=james_h, json={"title": "Elevator noise"}).json()
    client.put(f"/tasks/{task['id']}/assignment", headers=sup, json={"assigned_user_id": marcus["id"]})
    emails.clear()

    client.post(f"/tasks/{task['id']}/comments", headers=marcus_h, json={"text": "Called the service company"})
    assert [n["message"] for n in _notes(client, james_h)["items"]] == ['Marcus Reed added a note on "Elevator noise"']
    assert _notes(client, marcus_h)["unread"] == 1  # only the assignment, not his own note

    client.put(f"/tasks/{task['id']}/status", headers=marcus_h, json={"status": "completed", "comment": "Fixed"})
    # James reported it: he hears about both notes and that it's done.
    assert sorted(n["kind"] for n in _notes(client, james_h)["items"]) == ["comment", "comment", "completed"]
    assert emails == []  # notes and completions are in-app only


def test_ending_a_shift_notifies_other_supervisors(client, make_user, emails):
    _, maria = make_user(name="Maria", role="supervisor")
    daniel, daniel_h = make_user(name="Daniel", role="supervisor")
    _, emp = make_user(name="James")
    shift = client.post("/shifts", json={"name": "Morning"}, headers=maria).json()
    client.post("/tasks", headers=maria, json={"title": "Open one"})
    client.post(f"/shifts/{shift['id']}/end", headers=maria)

    data = _notes(client, daniel_h)
    assert [(n["kind"], n["message"]) for n in data["items"]] == [("handoff", "Morning shift handed over 1 task")]
    assert data["items"][0]["handoff_id"] is not None
    assert _notes(client, maria)["unread"] == 0 and _notes(client, emp)["unread"] == 0
    assert [e[0] for e in emails] == [daniel["email"]]


def test_routine_task_notifies_its_assignee(client, make_user, emails):
    _, sup = make_user(name="Sofia", role="supervisor")
    leo, leo_h = make_user(name="Leo")
    client.post("/routines", headers=sup, json={"title": "Check pool", "shift_name": "Night", "assigned_user_id": leo["id"]})
    client.post("/shifts", json={"name": "Night"}, headers=sup)
    assert _notes(client, leo_h)["items"][0]["message"] == 'Sofia assigned you "Check pool"'


def test_marking_read_and_email_setting(client, make_user, emails):
    _, sup = make_user(role="supervisor")
    emp, emp_h = make_user()
    _, other_h = make_user()
    for title in ("One", "Two"):
        client.post("/tasks", headers=sup, json={"title": title, "assigned_user_id": emp["id"]})

    items = _notes(client, emp_h)["items"]
    assert client.post(f"/notifications/{items[0]['id']}/read", headers=other_h).status_code == 404  # not yours
    r = client.post(f"/notifications/{items[0]['id']}/read", headers=emp_h)
    assert r.status_code == 200 and r.json()["read_at"] is not None
    assert _notes(client, emp_h)["unread"] == 1
    assert client.post("/notifications/read-all", headers=emp_h).status_code == 204
    assert _notes(client, emp_h)["unread"] == 0

    # Turning emails off still keeps the in-app notification.
    emails.clear()
    r = client.put("/notifications/settings", headers=emp_h, json={"email_notifications": False})
    assert r.status_code == 200 and r.json()["email_notifications"] is False
    client.post("/tasks", headers=sup, json={"title": "Three", "assigned_user_id": emp["id"]})
    assert emails == []
    assert _notes(client, emp_h)["unread"] == 1
    assert client.get("/notifications").status_code == 401


def test_failed_change_sends_no_email(client, make_user, emails):
    _, sup = make_user(role="supervisor")
    emp, _ = make_user()
    # A due time in the past is refused after the assignee was looked up; nothing is saved or sent.
    r = client.post("/tasks", headers=sup, json={"title": "x", "assigned_user_id": emp["id"], "due_at": "2000-01-01T00:00:00Z"})
    assert r.status_code == 400
    client.post("/tasks", headers=sup, json={"title": "ok"})
    assert emails == []
