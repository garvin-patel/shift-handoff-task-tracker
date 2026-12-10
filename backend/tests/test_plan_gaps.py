"""Tests that close the gaps listed in docs/TEST_PLAN.md (the 🟡 and ⬜ items).

Each test names the test-plan item it covers.
"""

import time
from pathlib import Path

import pytest
from sqlalchemy import text

from tests.conftest import TEST_DATABASE_URL

SEED_SQL = Path(__file__).resolve().parents[2] / "database" / "02_seed.sql"


def _task(client, headers, title, **body):
    r = client.post("/tasks", json={"title": title, **body}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def _status(client, headers, task_id, status):
    r = client.put(f"/tasks/{task_id}/status", json={"status": status}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _end(client, headers, shift_id):
    r = client.post(f"/shifts/{shift_id}/end", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _start(client, headers, name):
    r = client.post("/shifts", json={"name": name}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def test_1_1_priority_defaults_to_medium(client, make_user):
    _, headers = make_user(role="supervisor")
    task = _task(client, headers, "Only a title")
    assert task["status"] == "open"
    assert task["priority"] == "medium"
    assert task["created_at"] is not None
    events = client.get(f"/tasks/{task['id']}/events", headers=headers).json()
    assert [e["action"] for e in events] == ["created"]


def test_2_1_status_events_record_old_and_new_values(client, make_user):
    _, headers = make_user(role="supervisor")
    task = _task(client, headers, "Room 312 AC broken")

    time.sleep(0.01)
    started = _status(client, headers, task["id"], "in_progress")
    assert started["updated_at"] > task["updated_at"]

    time.sleep(0.01)
    done = _status(client, headers, task["id"], "completed")
    assert done["updated_at"] > started["updated_at"]
    assert done["completed_at"] is not None

    events = client.get(f"/tasks/{task['id']}/events", headers=headers).json()
    changes = [(e["old_value"], e["new_value"]) for e in events if e["action"] == "status_changed"]
    assert changes == [("open", "in_progress"), ("in_progress", "completed")]


def test_2_3_status_update_on_missing_task_is_404(client, make_user):
    _, headers = make_user(role="supervisor")
    r = client.put("/tasks/999/status", json={"status": "completed"}, headers=headers)
    assert r.status_code == 404


def test_3_1_ending_a_shift_changes_no_task_status(client, make_user):
    _, headers = make_user(role="supervisor")
    shift = _start(client, headers, "Morning")
    done = _task(client, headers, "Restock towels")
    _status(client, headers, done["id"], "completed")
    still_open = _task(client, headers, "Elevator noise")

    _end(client, headers, shift["id"])

    assert client.get(f"/tasks/{done['id']}", headers=headers).json()["status"] == "completed"
    assert client.get(f"/tasks/{still_open['id']}", headers=headers).json()["status"] == "open"


def test_3_3_completed_task_stays_closed_across_shifts(client, make_user):
    _, headers = make_user(role="supervisor")
    first = _start(client, headers, "Morning")
    task = _task(client, headers, "Restock towels")
    completed_at = _status(client, headers, task["id"], "completed")["completed_at"]

    handoffs = [_end(client, headers, first["id"])]
    second = _start(client, headers, "Evening")
    handoffs.append(_end(client, headers, second["id"]))

    after = client.get(f"/tasks/{task['id']}", headers=headers).json()
    assert after["status"] == "completed"
    assert after["completed_at"] == completed_at
    assert after["handoff_ids"] == []
    for h in handoffs:
        assert task["id"] not in [t["id"] for t in h["tasks"]]


def test_5_2_second_acknowledge_changes_nothing_and_missing_is_404(client, make_user):
    _, maria = make_user(name="Maria", role="supervisor")
    _, daniel = make_user(name="Daniel", role="supervisor")
    morning = _start(client, maria, "Morning")
    handoff = _end(client, maria, morning["id"])
    _start(client, daniel, "Evening")

    first = client.post(f"/handoffs/{handoff['id']}/acknowledge", headers=daniel).json()
    assert client.post(f"/handoffs/{handoff['id']}/acknowledge", headers=maria).status_code == 409

    again = client.get(f"/handoffs/{handoff['id']}", headers=maria).json()
    assert again["acknowledged_by_user"]["name"] == "Daniel"
    assert again["acknowledged_at"] == first["acknowledged_at"]

    assert client.post("/handoffs/999/acknowledge", headers=daniel).status_code == 404


def test_5_3_acknowledge_requires_login(client, make_user):
    _, maria = make_user(name="Maria", role="supervisor")
    _, daniel = make_user(name="Daniel", role="supervisor")
    morning = _start(client, maria, "Morning")
    handoff = _end(client, maria, morning["id"])
    _start(client, daniel, "Evening")

    assert client.post(f"/handoffs/{handoff['id']}/acknowledge").status_code == 401
    assert client.get(f"/handoffs/{handoff['id']}", headers=daniel).json()["acknowledged_at"] is None


def test_6_4_long_running_task_is_listed_once_in_each_of_three_handoffs(client, make_user):
    _, headers = make_user(role="supervisor")
    shift = _start(client, headers, "Morning")
    stuck = _task(client, headers, "Elevator noise")

    handoff_ids = []
    for next_name in ["Evening", "Night", "Morning"]:
        handoff = _end(client, headers, shift["id"])
        ids = [t["id"] for t in handoff["tasks"]]
        assert ids.count(stuck["id"]) == 1
        handoff_ids.append(handoff["id"])
        shift = _start(client, headers, next_name)

    assert client.get(f"/tasks/{stuck['id']}", headers=headers).json()["handoff_ids"] == handoff_ids


@pytest.mark.skipif(not TEST_DATABASE_URL, reason="the seed file uses Postgres-only SQL; set TEST_DATABASE_URL")
def test_4_3_ending_the_seeded_evening_shift(client, session_factory):
    with session_factory() as db:
        db.connection().exec_driver_sql(SEED_SQL.read_text())
        db.commit()
        assert db.execute(text("SELECT id FROM shifts WHERE ended_at IS NULL")).scalar_one() == 3

    r = client.post("/auth/login", json={"email": "daniel.brooks@example.com", "password": "password123"})
    assert r.status_code == 200, r.text
    daniel = {"Authorization": f"Bearer {r.json()['access_token']}"}

    handoff = _end(client, daniel, 3)
    assert handoff["from_shift"]["id"] == 3
    # 7 is the cash drawer count, created by the Evening routine when shift 3 started.
    assert sorted(t["id"] for t in handoff["tasks"]) == [1, 4, 6, 7]
    assert [h["id"] for h in client.get("/handoffs", headers=daniel).json()].count(handoff["id"]) == 1

    # Sofia starts the Night shift: the seeded Night routine creates the pool check, assigned to Leo (9).
    r = client.post("/auth/login", json={"email": "sofia.rossi@example.com", "password": "password123"})
    sofia = {"Authorization": f"Bearer {r.json()['access_token']}"}
    # As a supervisor, Sofia was told the Evening shift handed over its 4 tasks.
    latest = client.get("/notifications", headers=sofia).json()["items"][0]
    assert (latest["kind"], latest["message"]) == ("handoff", "Evening shift handed over 4 tasks")
    night = client.post("/shifts", json={"name": "Night"}, headers=sofia).json()
    created = client.get(f"/tasks?created_in_shift={night['id']}", headers=sofia).json()
    assert [(t["title"], t["routine_id"], t["assigned_user_id"]) for t in created] == [
        ("Check pool chemicals and log the readings", 3, 9)
    ]
