# Database

PostgreSQL 17, running in Docker. The tables are defined in [`01_schema.sql`](01_schema.sql) and the demo data is in [`02_seed.sql`](02_seed.sql).

## The 10 tables

| Table | What it's for |
|---|---|
| `organizations` | Each customer: one hotel (or hospital, warehouse...). It's created when someone signs up. Every user, shift, task and handoff below has an `org_id`, and the app only shows people the rows of their own organization. |
| `users` | Everyone who logs in. `role` is `employee` or `supervisor`, `department` is e.g. Front Desk or Maintenance, and `usual_shift` is the shift they normally work. `email_notifications` says whether they also want notifications by email. |
| `shifts` | A block of work time, such as "Evening". `ended_at` is empty while the shift is still going. Each organization can have only one shift going at a time. |
| `tasks` | A piece of work: title, priority, status, `location` ("Room 312"), who it's assigned to, which shift created it, and an optional `due_at` deadline. `routine_id` is set when a routine created it. |
| `routines` | Repeating tasks, such as "check the pool every Night". When a shift whose name matches `shift_name` starts, the app creates a task from each active routine, due `due_after_minutes` later. |
| `task_events` | A task's history. A new row is added every time something about a task changes; old rows are never edited. |
| `handoffs` | One shift handing over to the next. Each shift can be handed off only once. |
| `handoff_tasks` | Which tasks were included in a handoff. |
| `notifications` | One message for one person, such as "Daniel assigned you Room 312 AC broken". `read_at` is empty until they open it. Deleting a user, task or handoff deletes its notifications. |
| `password_reset_tokens` | "Forgot password" links. Only a SHA-256 hash of each link's secret is stored. A link expires after an hour and works once. |

## How they connect

```mermaid
erDiagram
    organizations {
        int id PK
        text name
        timestamptz created_at
    }
    password_reset_tokens {
        int id PK
        int user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz used_at
    }
    users {
        int id PK
        int org_id FK
        text name
        text email UK
        text password_hash
        text role
        text department
        text usual_shift
        timestamptz created_at
    }
    shifts {
        int id PK
        text name
        timestamptz started_at
        timestamptz ended_at
        int started_by FK
    }
    tasks {
        int id PK
        text title
        text description
        text priority
        text status
        int assigned_user_id FK
        text assigned_department
        int created_by FK
        int created_in_shift FK
        timestamptz created_at
        timestamptz updated_at
        timestamptz completed_at
        text location
        timestamptz due_at
        int routine_id FK
    }
    notifications {
        int id PK
        int user_id FK
        text kind
        text message
        int task_id FK
        int handoff_id FK
        timestamptz read_at
    }
    routines {
        int id PK
        text title
        text shift_name
        int due_after_minutes
        boolean active
        int assigned_user_id FK
    }
    task_events {
        int id PK
        int task_id FK
        int user_id FK
        text action
        text old_value
        text new_value
        timestamptz created_at
    }
    handoffs {
        int id PK
        int from_shift_id FK "UNIQUE"
        int to_shift_id FK
        timestamptz created_at
        int acknowledged_by FK
        timestamptz acknowledged_at
        text note
    }
    handoff_tasks {
        int handoff_id PK, FK
        int task_id PK, FK
    }

    organizations ||--o{ users    : "employs"
    organizations ||--o{ shifts   : "runs"
    organizations ||--o{ tasks    : "owns"
    organizations ||--o{ handoffs : "owns"
    users  ||--o{ password_reset_tokens : "asks to reset"
    organizations ||--o{ routines : "owns"
    routines |o--o{ tasks          : "creates"
    users    ||--o{ notifications  : "receives"
    tasks    |o--o{ notifications  : "about"
    users  |o--o{ shifts        : "starts"
    users  ||--o{ tasks         : "creates"
    users  |o--o{ tasks         : "is assigned"
    shifts |o--o{ tasks         : "created in"
    tasks  ||--o{ task_events   : "has history"
    users  |o--o{ task_events   : "made change"
    shifts ||--o| handoffs      : "hands off (from)"
    shifts |o--o{ handoffs      : "receives (to)"
    users  |o--o{ handoffs      : "acknowledges"
    handoffs ||--o{ handoff_tasks : "contains"
    tasks    ||--o{ handoff_tasks : "included in"
```

`shifts`, `tasks` and `handoffs` also have an `org_id` column (left out of the boxes above to keep them short).

How to read the lines: `||` means exactly one, `|o` means zero or one, and `o{` means zero or more. For example, every task has exactly one creator, but may have no assigned user.

The database enforces these links. You can't point at a user, shift or task that doesn't exist. You also can't delete a row that something else points to, such as a user who created tasks.

## Allowed values

| Column | Allowed values | Default |
|---|---|---|
| `tasks.priority` | `low`, `medium`, `high` | `medium` |
| `tasks.status` | `open`, `in_progress`, `completed` | `open` |
| `users.role` | `employee`, `supervisor` | `employee` |
| `users.usual_shift` | `Morning`, `Evening`, `Night` | empty (no regular shift) |

These are lowercase and exact: `High`, `done` or `admin` is rejected.

The database also enforces these rules:

| Rule | Example that is rejected |
|---|---|
| Emails are unique, ignoring capitalization | `Maria.Lopez@example.com` when `maria.lopez@example.com` already exists |
| Only one shift per organization can be active at a time | Starting a shift while another in the same organization has no `ended_at` |
| A routine creates at most one task per shift | Two tasks with the same `routine_id` in the same shift |
| A routine has a title and a shift name, and is due 1 minute to 24 hours after the shift starts | A blank title or shift name; `due_after_minutes` of 0 or 1441 |
| A task can't be due before it was created | `due_at` earlier than `created_at` |
| A location, if given, is 1 to 100 characters | A blank location, or one over 100 characters |
| A notification is one of 4 kinds, for a real user, with a message | `kind` of `spam`, a blank message, an unknown user, or read before it was created |
| Every user, shift, task and handoff belongs to an organization | `org_id` empty, or pointing at an organization that doesn't exist |
| An organization needs a name | A blank name |
| A reset link expires after it's created, and can't be stored twice | `expires_at` earlier than `created_at`; the same `token_hash` twice |
| A shift can't end before it starts | `ended_at` earlier than `started_at` |
| A shift can't hand off to itself | `to_shift_id` equal to `from_shift_id` |
| A shift can be handed off only once | A second `handoffs` row with the same `from_shift_id` |
| A task can appear only once per handoff | The same task twice in `handoff_tasks` |
| A handoff note is 1 to 2000 characters, or empty (`NULL`) | A note of `''` or 2001 characters |

`task_events.action` is a convention, not enforced by the database. The backend uses these actions: `created`, `assigned`, `department_changed`, `status_changed`, `priority_changed`, `title_changed`, `description_changed`, `comment`.

## How a handoff works

1. When a shift ends, a `handoffs` row is created with `from_shift_id` set to the ending shift and `to_shift_id` set to the next shift.
2. Every task that isn't completed yet gets a row in `handoff_tasks`.
3. The tasks themselves are **not copied or closed**. They stay in `tasks` with their current status, and the next shift keeps working on the same rows.
4. When someone on the next shift reads the handoff, `acknowledged_by` and `acknowledged_at` are filled in.

The supervisor ending the shift can also leave a `note` for the next shift, such as "VIP arrives at 2 AM". It is optional.

`handoff_tasks` is a snapshot of *which* tasks were handed over. It doesn't store their status at that moment. To see a task's status right now, look at `tasks`. To see what happened to it, look at `task_events`.

**Example from the demo data:** The Evening shift handed off 3 tasks to the Morning shift. One of them, "Approve late checkout for Room 205", was completed the next morning. It's still listed in the handoff, but its row in `tasks` now says `completed`.

## Running the database

You need Docker Desktop running. Run all commands from the project root, not from `database/`.

**First time:** copy the example settings file, then change the password in `.env`:

```bash
cp .env.example .env
```

Never commit `.env`.

**Start:**

```bash
docker compose up -d
```

The first time it starts with no data, Postgres runs `01_schema.sql` and then `02_seed.sql`, in that order. It never runs them again after that. Files in subfolders such as `tests/` are never run automatically.

**Stop (keeps your data):**

```bash
docker compose down
```

**Reset to fresh demo data:** `-v` deletes all data in the database. Use it after pulling a schema or seed change.

```bash
docker compose down -v
```

```bash
docker compose up -d
```

**Connect and run SQL by hand:**

```bash
docker exec -it shift_handoff_db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Useful commands inside it: `\dt` lists tables, `\d tasks` describes a table, and `\q` quits.

**Connect from the backend or a GUI tool** such as TablePlus or pgAdmin: use host `localhost`, port `5432`, and the user, password and database from your `.env`. As a connection URL:

```
postgresql://<POSTGRES_USER>:<POSTGRES_PASSWORD>@localhost:5432/<POSTGRES_DB>
```

If port 5432 is already in use, you probably have another Postgres installed on your computer. Stop it first.

**Run the constraint tests:**

```bash
docker exec -i shift_handoff_db sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < database/tests/constraints_test.sql
```

Every line should say `PASS`. The tests don't change any data.

## Showing the database

**In the browser (easiest):** open **http://localhost:8080** (Adminer, started by `docker compose up`). Sign in with:

| Field | Value |
|---|---|
| System | PostgreSQL |
| Server | `db` |
| Username, Password, Database | `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` from your `.env` |

Click a table to see its columns, keys and rows. Click **SQL command** to run a query. Adminer only listens on `127.0.0.1`, so nobody else on the network or on a public link can reach it.

**Ready-made queries:** [`demo/presentation_queries.sql`](demo/presentation_queries.sql) has queries that tell the story:
1. the 10 tables and their row counts
2. passwords stored only as hashes
3. tasks joined with who they're assigned to
4. Room 312's full history
5. each handoff and its tasks
6. three statements the database refuses

Paste them into Adminer's **SQL command**, or run them in the terminal:

```bash
docker exec -it shift_handoff_db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

**The diagram:** the [How they connect](#how-they-connect) section above is drawn by GitHub when you open this file there.

## Demo data

| Table | What's in it |
|---|---|
| `organizations` | 1 customer: Grand Harbor Hotel. Everything below belongs to it. Sign up at `/#/signup` to create a second one and see that the two never see each other's data. |
| `users` | 9 staff, one supervisor per shift. Morning: Maria Lopez (supervisor), Aisha Khan, Tom Nguyen. Evening: Daniel Brooks (supervisor), James Carter, Priya Shah, Marcus Reed. Night: Sofia Rossi (supervisor), Leo Park. |
| `shifts` | Evening (yesterday, ended), Morning (today, ended), and Evening (today, started 1 hour ago and still going) |
| `notifications` | 6 that match the story: James has 2 unread (a note on Room 312 and the cash drawer assigned to him), and Marcus, Priya and Daniel have some too. Sign in as James to see the bell. |
| `routines` | 3, one per shift: walk the floors (Morning), count the cash drawer (Evening), check the pool chemicals (Night) |
| `tasks` | 8 hotel tasks, each with a location, including "Room 312 AC broken" (overdue) and the VIP amenity (due at 7 PM). Tasks 7 and 8 were created by the Evening and Morning routines. |
| `handoffs` | 2 handoffs, each with a note: Evening → Morning (3 tasks) and Morning → the current Evening (Room 312 and the elevator). Both are acknowledged. Room 312 and the elevator appear in both, so the Insights page lists them as stuck across shifts. |

**Logging in:** every demo user's password is `password123`, for example `maria.lopez@example.com` / `password123`. The sign-in page shows Daniel's login, with a one-click button. This works right after a reset, with nothing else to run. The password is public in this repo, so use this seed for local demos only, never for a deployed database.

**Times move with the reset.** All demo times are relative to when the database was created, so the story always looks recent: Room 312 was reported "yesterday evening", and the current shift started 1 hour ago. To make the times fresh again, reset the database. The clock times won't always match the shift names. For example, if you reset at 10 AM, the current "Evening" shift starts at 9 AM.

Times are stored with their time zone, but `psql` shows them in UTC.
