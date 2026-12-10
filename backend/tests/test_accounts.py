"""Sign-up, keeping each organization's data separate, and resetting a forgotten password."""

import re
from datetime import timedelta

import pytest
from sqlalchemy import select

from app import mailer
from app.models import PasswordResetToken
from app.services.common import utcnow


def _signup(client, org="Grand Harbor Hotel", email="maria@grandharbor.com", name="Maria Lopez", password="harbor-pass-1"):
    r = client.post("/auth/signup", json={"organization_name": org, "name": name, "email": email, "password": password})
    assert r.status_code == 201, r.text
    return r.json()["user"], {"Authorization": f"Bearer {r.json()['access_token']}"}


# ---------- Sign-up ----------


def test_signup_creates_organization_and_first_supervisor(client):
    user, headers = _signup(client)
    assert user["role"] == "supervisor"
    assert user["organization_name"] == "Grand Harbor Hotel"

    r = client.post("/auth/login", json={"email": "MARIA@grandharbor.com", "password": "harbor-pass-1"})
    assert r.status_code == 200
    assert client.get("/users/me", headers=headers).json()["org_id"] == user["org_id"]
    assert [u["name"] for u in client.get("/users", headers=headers).json()] == ["Maria Lopez"]


def test_signup_validation(client):
    _signup(client)
    dup = {"organization_name": "Other", "name": "X", "email": "Maria@GrandHarbor.com", "password": "password123"}
    assert client.post("/auth/signup", json=dup).status_code == 409
    base = {"organization_name": "Hotel", "name": "X", "email": "x@example.com", "password": "password123"}
    assert client.post("/auth/signup", json={**base, "organization_name": "   "}).status_code == 422
    assert client.post("/auth/signup", json={**base, "password": "short"}).status_code == 422
    assert client.post("/auth/signup", json={**base, "email": "not-an-email"}).status_code == 422


def test_new_organization_adds_staff_who_can_sign_in(client):
    _, boss = _signup(client)
    r = client.post("/users", headers=boss, json={
        "name": "Nina Patel", "email": "nina@grandharbor.com", "password": "Welcome-4821", "role": "employee",
        "department": "Front Desk", "usual_shift": "Morning",
    })
    assert r.status_code == 201, r.text
    assert r.json()["organization_name"] == "Grand Harbor Hotel"
    login = client.post("/auth/login", json={"email": "nina@grandharbor.com", "password": "Welcome-4821"})
    assert login.status_code == 200
    assert login.json()["user"]["role"] == "employee"


# ---------- Each organization sees only its own data ----------


def test_organizations_are_kept_apart(client):
    _, harbor = _signup(client, "Grand Harbor Hotel", "maria@grandharbor.com")
    _, lake = _signup(client, "Lakeside Inn", "omar@lakeside.com", name="Omar Haddad")

    # Both can run a shift at the same time.
    harbor_shift = client.post("/shifts", json={"name": "Evening"}, headers=harbor).json()
    lake_shift = client.post("/shifts", json={"name": "Morning"}, headers=lake)
    assert lake_shift.status_code == 201
    assert client.get("/shifts/current", headers=lake).json()["id"] == lake_shift.json()["id"]

    task = client.post("/tasks", json={"title": "Room 312 AC broken"}, headers=harbor).json()
    tid = task["id"]

    # Lakeside can't see or touch Grand Harbor's task.
    assert client.get("/tasks", headers=lake).json() == []
    assert client.get(f"/tasks/{tid}", headers=lake).status_code == 404
    assert client.get(f"/tasks/{tid}/events", headers=lake).status_code == 404
    assert client.put(f"/tasks/{tid}/status", json={"status": "completed"}, headers=lake).status_code == 404
    assert client.post(f"/tasks/{tid}/comments", json={"text": "hi"}, headers=lake).status_code == 404
    assert client.patch(f"/tasks/{tid}", json={"title": "x"}, headers=lake).status_code == 404
    assert client.get(f"/tasks/{tid}", headers=harbor).json()["status"] == "open"

    # Staff lists and assignment stay inside one organization.
    harbor_ids = [u["id"] for u in client.get("/users", headers=harbor).json()]
    assert all(u["id"] not in harbor_ids for u in client.get("/users", headers=lake).json())
    assert client.get(f"/users/{harbor_ids[0]}", headers=lake).status_code == 404
    lake_task = client.post("/tasks", json={"title": "Lake dock light"}, headers=lake).json()
    r = client.put(f"/tasks/{lake_task['id']}/assignment", json={"assigned_user_id": harbor_ids[0]}, headers=lake)
    assert r.status_code == 400

    # Shifts and handoffs too.
    assert client.post(f"/shifts/{harbor_shift['id']}/end", headers=lake).status_code == 404
    handoff = client.post(f"/shifts/{harbor_shift['id']}/end", headers=harbor).json()
    assert [t["id"] for t in handoff["tasks"]] == [tid]  # not Lakeside's task
    assert client.get(f"/handoffs/{handoff['id']}", headers=lake).status_code == 404
    assert client.post(f"/handoffs/{handoff['id']}/acknowledge", headers=lake).status_code == 404
    assert client.get("/handoffs", headers=lake).json() == []

    # Insights count only your own work.
    assert client.get("/reports/insights", headers=lake).json()["open"] == 1
    assert client.get("/reports/insights", headers=harbor).json()["open"] == 1


# ---------- Forgot password ----------


@pytest.fixture
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(mailer, "send_email", lambda to, subject, text: sent.append({"to": to, "subject": subject, "text": text}))
    return sent


def _link_token(mail) -> str:
    return re.search(r"reset-password\?token=([\w-]+)", mail["text"]).group(1)


def test_forgot_password_emails_a_link_that_works_once(client, outbox):
    _signup(client)
    r = client.post("/auth/forgot-password", json={"email": "Maria@GrandHarbor.com"})
    assert r.status_code == 202
    assert len(outbox) == 1 and outbox[0]["to"] == "maria@grandharbor.com"
    assert "Grand Harbor Hotel" in outbox[0]["text"]
    token = _link_token(outbox[0])

    r = client.post("/auth/reset-password", json={"token": token, "new_password": "brand-new-pass"})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["email"] == "maria@grandharbor.com"  # logged straight in

    assert client.post("/auth/login", json={"email": "maria@grandharbor.com", "password": "harbor-pass-1"}).status_code == 401
    assert client.post("/auth/login", json={"email": "maria@grandharbor.com", "password": "brand-new-pass"}).status_code == 200
    # The same link can't be used again.
    assert client.post("/auth/reset-password", json={"token": token, "new_password": "another-pass-9"}).status_code == 400


def test_forgot_password_answers_the_same_for_unknown_emails(client, outbox):
    _signup(client)
    known = client.post("/auth/forgot-password", json={"email": "maria@grandharbor.com"})
    unknown = client.post("/auth/forgot-password", json={"email": "nobody@example.com"})
    assert unknown.status_code == known.status_code == 202
    assert unknown.json() == known.json()
    assert len(outbox) == 1  # only the real account got an email


def test_reset_rejects_bad_expired_and_replaced_links(client, outbox, session_factory):
    _signup(client)
    assert client.post("/auth/reset-password", json={"token": "x" * 40, "new_password": "brand-new-pass"}).status_code == 400

    client.post("/auth/forgot-password", json={"email": "maria@grandharbor.com"})
    client.post("/auth/forgot-password", json={"email": "maria@grandharbor.com"})
    first, second = _link_token(outbox[0]), _link_token(outbox[1])

    # Expire the second link.
    with session_factory() as db:
        newest = db.scalars(select(PasswordResetToken).order_by(PasswordResetToken.id.desc())).first()
        newest.expires_at = utcnow() - timedelta(minutes=1)
        newest.created_at = utcnow() - timedelta(hours=2)
        db.commit()
    assert client.post("/auth/reset-password", json={"token": second, "new_password": "brand-new-pass"}).status_code == 400

    # The first still works, and using it cancels any other open link.
    assert client.post("/auth/reset-password", json={"token": first, "new_password": "brand-new-pass"}).status_code == 200
    assert client.post("/auth/reset-password", json={"token": first, "new_password": "x-new-pass-2"}).status_code == 400
    # Too-short new password is refused before anything changes.
    client.post("/auth/forgot-password", json={"email": "maria@grandharbor.com"})
    assert client.post("/auth/reset-password", json={"token": _link_token(outbox[2]), "new_password": "short"}).status_code == 422
