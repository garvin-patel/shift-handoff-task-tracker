"""Handoff notes and the Insights numbers."""


def _task(client, headers, title, **body):
    r = client.post("/tasks", json={"title": title, **body}, headers=headers)
    assert r.status_code == 201, r.text
    return r.json()


def test_handoff_note_is_saved_and_shown(client, make_user):
    _, maria = make_user(name="Maria", role="supervisor")
    shift = client.post("/shifts", json={"name": "Morning"}, headers=maria).json()

    r = client.post(f"/shifts/{shift['id']}/end", json={"note": "  VIP in 1010 arrives at 2 AM  "}, headers=maria)
    assert r.status_code == 200, r.text
    assert r.json()["note"] == "VIP in 1010 arrives at 2 AM"
    assert client.get("/handoffs", headers=maria).json()[0]["note"] == "VIP in 1010 arrives at 2 AM"


def test_handoff_note_is_optional_and_blank_means_none(client, make_user):
    _, maria = make_user(role="supervisor")
    first = client.post("/shifts", json={"name": "Morning"}, headers=maria).json()
    assert client.post(f"/shifts/{first['id']}/end", headers=maria).json()["note"] is None  # no body at all
    second = client.post("/shifts", json={"name": "Evening"}, headers=maria).json()
    assert client.post(f"/shifts/{second['id']}/end", json={"note": "   "}, headers=maria).json()["note"] is None


def test_handoff_note_too_long_is_rejected(client, make_user):
    _, maria = make_user(role="supervisor")
    shift = client.post("/shifts", json={"name": "Morning"}, headers=maria).json()
    assert client.post(f"/shifts/{shift['id']}/end", json={"note": "x" * 2001}, headers=maria).status_code == 422
    assert client.get("/shifts/current", headers=maria).json()["id"] == shift["id"]  # still running


def test_insights_empty(client, make_user):
    _, headers = make_user()
    data = client.get("/reports/insights", headers=headers).json()
    assert data["open"] == data["in_progress"] == data["completed"] == 0
    assert data["avg_hours_to_complete"] is None
    assert data["avg_minutes_to_acknowledge"] is None
    assert data["recent_handoffs"] == []


def test_insights_counts_and_stuck_tasks(client, make_user):
    _, sup = make_user(name="Sup", role="supervisor")
    marcus, _ = make_user(name="Marcus", department="Maintenance")

    shift = client.post("/shifts", json={"name": "Morning"}, headers=sup).json()
    stuck = _task(client, sup, "Elevator noise", priority="high", assigned_user_id=marcus["id"])
    done = _task(client, sup, "Towels", assigned_department="Housekeeping")
    client.put(f"/tasks/{done['id']}/status", json={"status": "completed"}, headers=sup)
    _task(client, sup, "Late checkout")

    # Two shift changes: the elevator task is handed over twice.
    for name in ["Evening", "Night"]:
        client.post(f"/shifts/{shift['id']}/end", headers=sup)
        shift = client.post("/shifts", json={"name": name}, headers=sup).json()
    incoming = client.get("/handoffs/incoming", headers=sup).json()
    client.post(f"/handoffs/{incoming['id']}/acknowledge", headers=sup)

    data = client.get("/reports/insights", headers=sup).json()
    assert (data["open"], data["in_progress"], data["completed"]) == (2, 0, 1)
    assert data["unfinished_high"] == 1
    assert data["unassigned_unfinished"] == 1
    assert data["completed_last_24h"] == 1
    assert data["created_last_24h"] == 3
    assert data["avg_hours_to_complete"] is not None
    assert data["handoffs_total"] == 2 and data["handoffs_acknowledged"] == 1
    assert [(t["title"], t["times_handed_over"]) for t in data["carried_over"]][0] == ("Elevator noise", 2)
    assert {"name": "Maintenance", "count": 1} in data["by_department"]
    assert data["by_person"] == [{"name": "Marcus", "count": 1}]
    assert [h["task_count"] for h in data["recent_handoffs"]] == [2, 2]
    assert data["oldest_unfinished"][0]["title"] == "Elevator noise"


def test_insights_requires_login(client):
    assert client.get("/reports/insights").status_code == 401
