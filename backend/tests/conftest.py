"""Test setup.

By default tests run against an in-memory SQLite database built from the ORM models.
Set TEST_DATABASE_URL to run them against a real (throwaway!) Postgres database instead;
its public schema is dropped and rebuilt from database/01_schema.sql for every test:

    TEST_DATABASE_URL=postgresql+psycopg://shift:change_me@localhost:5432/shift_handoff_test pytest
"""

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import get_db
from app.main import app
from app.models import Base, Organization, User
from app.security import hash_password

SCHEMA_SQL = Path(__file__).resolve().parents[2] / "database" / "01_schema.sql"
TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL")


def _sqlite_engine():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)

    @event.listens_for(engine, "connect")
    def _enable_fks(dbapi_conn, _):
        dbapi_conn.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    return engine


def _postgres_engine():
    engine = create_engine(TEST_DATABASE_URL)
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))
        conn.exec_driver_sql(SCHEMA_SQL.read_text())
    return engine


@pytest.fixture
def session_factory():
    engine = _postgres_engine() if TEST_DATABASE_URL else _sqlite_engine()
    yield sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    engine.dispose()


@pytest.fixture
def client(session_factory):
    def override_get_db():
        with session_factory() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def make_org(session_factory):
    """Create an organization and return its id."""

    def _make(name="Test Hotel"):
        with session_factory() as db:
            org = Organization(name=name)
            db.add(org)
            db.commit()
            return org.id

    return _make


@pytest.fixture
def make_user(client, session_factory, make_org):
    """Create a user, log in, and return (user_json, auth_headers).

    Users are added straight to the database. Unless org_id is given, everyone goes into
    one shared test organization, like coworkers at the same hotel.
    """
    counter = iter(range(1, 10_000))
    default_org = []

    def _make(name="Test User", department="Front Desk", password="password123", role="employee", org_id=None):
        if org_id is None:
            if not default_org:
                default_org.append(make_org())
            org_id = default_org[0]
        email = f"user{next(counter)}@example.com"
        with session_factory() as db:
            db.add(User(org_id=org_id, name=name, email=email, password_hash=hash_password(password), role=role, department=department))
            db.commit()
        r = client.post("/auth/login", json={"email": email, "password": password})
        assert r.status_code == 200, r.text
        return r.json()["user"], {"Authorization": f"Bearer {r.json()['access_token']}"}

    return _make
