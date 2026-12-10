-- Each customer (a hotel, hospital, warehouse...) is one organization.
-- Every user, shift, task and handoff belongs to exactly one, and the app only
-- ever shows people the rows of their own organization.
CREATE TABLE organizations (
    id          SERIAL PRIMARY KEY,
    name        TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
    id             SERIAL PRIMARY KEY,
    org_id         INTEGER NOT NULL REFERENCES organizations(id),
    name           TEXT NOT NULL,
    email          TEXT NOT NULL UNIQUE,
    password_hash  TEXT NOT NULL,
    role           TEXT NOT NULL DEFAULT 'employee'
                   CHECK (role IN ('employee', 'supervisor')),
    department     TEXT,
    usual_shift    TEXT CHECK (usual_shift IN ('Morning', 'Evening', 'Night')),
    -- Also send notifications by email (on by default; each person can turn it off).
    email_notifications BOOLEAN NOT NULL DEFAULT true,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
 );

-- Emails are unique regardless of capitalization (Maria@... and maria@... are the same person).
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

CREATE TABLE shifts (
  id          SERIAL PRIMARY KEY,
  org_id      INTEGER NOT NULL REFERENCES organizations(id),
  name        TEXT NOT NULL,
  started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at    TIMESTAMPTZ,
  started_by  INTEGER REFERENCES users(id),
  CONSTRAINT shifts_ends_after_start CHECK (ended_at IS NULL OR ended_at >= started_at)
);

-- Each organization can have only one active (not ended) shift at a time.
CREATE UNIQUE INDEX shifts_one_active ON shifts (org_id) WHERE ended_at IS NULL;

-- A repeating task: "every Night shift, check the pool chemicals". When a shift whose name
-- matches shift_name starts, the app creates one task from it, due due_after_minutes later.
CREATE TABLE routines (
  id                  SERIAL PRIMARY KEY,
  org_id              INTEGER NOT NULL REFERENCES organizations(id),
  title               TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  description         TEXT,
  priority            TEXT NOT NULL DEFAULT 'medium'
                      CHECK (priority IN ('low', 'medium', 'high')),
  assigned_user_id    INTEGER REFERENCES users(id),
  assigned_department TEXT,
  location            TEXT CHECK (location IS NULL OR length(btrim(location)) BETWEEN 1 AND 100),
  shift_name          TEXT NOT NULL CHECK (length(btrim(shift_name)) BETWEEN 1 AND 50),
  due_after_minutes   INTEGER CHECK (due_after_minutes BETWEEN 1 AND 1440),
  active              BOOLEAN NOT NULL DEFAULT true,
  created_by          INTEGER NOT NULL REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE tasks (
  id                  SERIAL PRIMARY KEY,
  org_id              INTEGER NOT NULL REFERENCES organizations(id),
  title               TEXT NOT NULL,
  description         TEXT,
  priority            TEXT NOT NULL DEFAULT 'medium'
                      CHECK (priority IN ('low', 'medium', 'high')),
  status              TEXT NOT NULL DEFAULT 'open'
                      CHECK (status IN ('open', 'in_progress', 'completed')),
  assigned_user_id    INTEGER REFERENCES users(id),
  assigned_department TEXT,
  -- Where the work is: "Room 312", "Lobby", "Pool".
  location            TEXT CHECK (location IS NULL OR length(btrim(location)) BETWEEN 1 AND 100),
  created_by          INTEGER NOT NULL REFERENCES users(id),
  created_in_shift    INTEGER REFERENCES shifts(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at        TIMESTAMPTZ,
  -- Optional deadline. "Overdue" = not completed and due_at has passed.
  due_at              TIMESTAMPTZ,
  -- Set when the task was created automatically from a routine.
  routine_id          INTEGER REFERENCES routines(id) ON DELETE SET NULL,
  CONSTRAINT tasks_due_after_created CHECK (due_at IS NULL OR due_at > created_at - interval '1 minute')
);

-- A routine creates at most one task per shift, even if the start request is sent twice.
CREATE UNIQUE INDEX tasks_one_per_routine_per_shift ON tasks (routine_id, created_in_shift)
  WHERE routine_id IS NOT NULL;

CREATE TABLE task_events (
  id          SERIAL PRIMARY KEY,
  task_id     INTEGER NOT NULL REFERENCES tasks(id),
  user_id     INTEGER REFERENCES users(id),
  action      TEXT NOT NULL,
  old_value   TEXT,
  new_value   TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE handoffs (
  id               SERIAL PRIMARY KEY,
  org_id           INTEGER NOT NULL REFERENCES organizations(id),
  from_shift_id    INTEGER NOT NULL UNIQUE REFERENCES shifts(id),
  to_shift_id      INTEGER REFERENCES shifts(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  acknowledged_by  INTEGER REFERENCES users(id),
  acknowledged_at  TIMESTAMPTZ,
  -- Optional message from the supervisor who ended the shift ("VIP arrives at 2 AM").
  note             TEXT CHECK (note IS NULL OR length(note) BETWEEN 1 AND 2000),
  CONSTRAINT handoffs_not_to_self CHECK (to_shift_id IS NULL OR to_shift_id <> from_shift_id)
);

CREATE TABLE handoff_tasks (
  handoff_id  INTEGER NOT NULL REFERENCES handoffs(id),
  task_id     INTEGER NOT NULL REFERENCES tasks(id),
  PRIMARY KEY (handoff_id, task_id)
);

-- "Forgot password" links. Only a hash of the token is stored, so a database leak
-- doesn't give anyone a working link. Each link works once and expires.
CREATE TABLE password_reset_tokens (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  token_hash  TEXT NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  CONSTRAINT reset_expires_after_created CHECK (expires_at > created_at)
);

-- In-app notifications ("Daniel assigned you Room 312 AC broken"). One row per person.
-- read_at is empty until they open it.
CREATE TABLE notifications (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('assigned', 'comment', 'completed', 'handoff')),
  message     TEXT NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 500),
  task_id     INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
  handoff_id  INTEGER REFERENCES handoffs(id) ON DELETE CASCADE,
  actor_id    INTEGER REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at     TIMESTAMPTZ,
  CONSTRAINT notifications_read_after_created CHECK (read_at IS NULL OR read_at >= created_at)
);

-- Indexes for the lookups the app does most often.
CREATE INDEX users_org_id_idx             ON users (org_id);
CREATE INDEX shifts_org_id_idx            ON shifts (org_id);
CREATE INDEX tasks_org_id_idx             ON tasks (org_id);
CREATE INDEX routines_org_id_idx          ON routines (org_id);
CREATE INDEX notifications_user_unread_idx ON notifications (user_id, read_at);
CREATE INDEX handoffs_org_id_idx          ON handoffs (org_id);
CREATE INDEX password_reset_user_id_idx   ON password_reset_tokens (user_id);
CREATE INDEX tasks_status_idx             ON tasks (status);
CREATE INDEX tasks_assigned_user_id_idx   ON tasks (assigned_user_id);
CREATE INDEX tasks_created_in_shift_idx   ON tasks (created_in_shift);
CREATE INDEX task_events_task_id_idx      ON task_events (task_id);
CREATE INDEX handoffs_to_shift_id_idx     ON handoffs (to_shift_id);
CREATE INDEX handoff_tasks_task_id_idx    ON handoff_tasks (task_id);