# Shift Handoff Task Tracker

A web app that keeps unfinished work visible as it passes from one work shift to the next.

*Team GSA: Garvin Patel, Sadbhab Ghimire and Arjun Lekhak*

## The problem

In workplaces that run in shifts, some tasks are still unfinished when a shift ends. The next shift needs to know:
- what still needs to be done
- who is responsible for it
- how important it is
- whether it's already been completed

Today that information lives in verbal handovers, notebooks, group chats and spreadsheets, where it gets scattered, buried or forgotten.

**Example:** At 8 PM, a hotel guest reports that the AC in Room 312 isn't working. The evening employee calls maintenance. At 11 PM the shift ends, and the AC is still broken. The next morning, nobody can say whether it was fixed, who is following up, or how long it's been open.

## How it works

1. **During a shift,** employees create tasks, each with a priority, an owner and a status. They update the task as the work progresses.
2. **When the shift ends,** every unfinished task is automatically handed to the next shift. Nothing has to be typed in again.
3. **The next shift** reviews the handoff, confirms they've seen it, and keeps working until each task is marked complete.

A shift change never closes a task. Every task keeps a full history of who created it, who changed it, and when.

**For real customers:**
- **Sign up.** A manager creates an account for their business (a hotel, hospital, warehouse...) and becomes its first supervisor. Each organization's staff, tasks and handoffs are kept completely separate.
- **Add staff.** Supervisors add people from the Team page with a temporary password. Staff change it from their profile menu.
- **Forgot password.** A one-time link by email that expires after an hour. A wrong or old password is always refused.

**Everyday tools:**
- **Routines.** Jobs that happen every shift, like "count the cash drawer" every Evening. When that shift starts, each one becomes a task on the board by itself, already assigned and with its due time.
- **Due times and overdue alerts.** Give a task a deadline ("VIP arrives at 7 PM"). Cards show "Due in 1 h" in amber and "Overdue 30 min" in red, overdue work rises to the top, and an **Overdue** filter and Insights number track it.
- **Export to CSV.** Download every task as a spreadsheet for Excel or Google Sheets.
- **Locations.** Every task can say where it is ("Room 312", "Lobby", "Pool"). It shows on the cards, you can search by it, and places used before are suggested as you type.
- **Notifications.** A bell with a red count tells you when a task is assigned to you, when someone adds a note to a task you reported or own, when your task is finished, and (for supervisors) when a shift hands over. New ones pop up within 15 seconds. Assignments and handoffs are also emailed, which each person can turn off from their profile menu.

**Extras beyond the proposal:**
- **Handoff notes.** The supervisor ending a shift can leave a message ("VIP arrives at 2 AM"), shown at the top of the next shift's handoff.
- **Insights.** Live numbers: unfinished and high-priority work, tasks stuck across 2 or more shifts, who's carrying the most, average time to fix, and how fast handoffs get read.
- **Live updates.** Every screen picks up teammates' changes within 15 seconds, with no refresh needed.
- **Printable handoff report.** A clean page per handoff, with a "Seen" checkbox for each task, to print or save as a PDF.

## Tech stack

| Part | Technology |
|---|---|
| Frontend | React + TypeScript |
| Backend | Python + FastAPI (REST API) |
| Database | PostgreSQL 17 |
| Testing | pytest, SQL constraint tests and manual walkthroughs, run on every pull request by GitHub Actions |
| Environment | Docker Compose: database, API and web server |

## Project status

| Area | Status |
|---|---|
| Database: schema, demo data and constraint tests | ✅ Done |
| Test plan | ✅ Done |
| Login (password hashing + JWT) and supervisor/employee roles | ✅ Done |
| Backend API | ✅ Done |
| Frontend, connected to the backend | ✅ Done |
| Sign-up per organization, separate data per customer, password reset by email | ✅ Done |
| Routines (repeating tasks), due times and overdue alerts, CSV export | ✅ Done |
| Task locations, notifications in the app and by email | ✅ Done |
| Extras: handoff notes, Insights page, live updates, printable handoff report | ✅ Done |
| Tests: 77 pytest tests, 95 database checks, 10 manual browser checks | ✅ All passing |
| Continuous integration (GitHub Actions) | ✅ Done |
| Deployment: the whole app in Docker with one command | ✅ Done |

The project is complete for the final presentation on December 10, 2026.

## Getting started

You only need [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
git clone https://github.com/garvin-patel/shift-handoff-task-tracker.git
```

```bash
cd shift-handoff-task-tracker
```

```bash
cp .env.example .env
```

Edit `.env` and set your own password, then start everything:

```bash
docker compose up -d --build
```

This starts five containers:

| Container | Address | What it is |
|---|---|---|
| `web` | **http://localhost:3000** | The app. nginx serves the built React files and forwards API requests to `api`. |
| `api` | http://localhost:8000 (`/docs` for the interactive API page) | FastAPI |
| `db` | localhost:5432 | PostgreSQL 17, loaded with hotel demo data, including the Room 312 task |
| `mailpit` | http://localhost:8025 | A test inbox. It catches every email the app sends (password reset links and notifications), so nothing reaches real inboxes. |
| `adminer` | http://localhost:8080 | A web page for browsing the database. Only reachable from your own computer. See [showing the database](database/README.md#showing-the-database). |

Open **http://localhost:3000** and click **Sign in as Daniel** (the Evening supervisor), or type his email `daniel.brooks@example.com` and the password. The demo hotel has 9 staff across the Morning, Evening and Night shifts, and any of them can sign in by typing their email (for example `james.carter@example.com`, an employee, or `sofia.rossi@example.com`, the Night supervisor). Every demo password is `password123`. Or click **Create an account for your team** to sign up your own organization, which starts empty. For how to connect, reset and test the database, see the [database guide](database/README.md).

To reset to fresh demo data (do this right before a demo, so the times look current):

```bash
docker compose down -v
```

```bash
docker compose up -d
```

**Changing the frontend?** Run `cd frontend && npm install && npm run dev` for a dev server at http://localhost:5173 that reloads as you edit. It uses the API on port 8000.

**Using it for real customers?** In `.env`:
- set `APP_ENV=production` and a long random `JWT_SECRET`
- set `DEMO_ACCOUNTS=false` to hide the demo accounts on the sign-in page
- set `APP_URL` to the address people open
- set the `SMTP_*` settings to a real email provider, such as SendGrid or Amazon SES, so reset emails reach real inboxes

Then rebuild with `docker compose up -d --build`.

## Repository layout

```
frontend/          React + TypeScript app (see frontend/README.md)
backend/           FastAPI app and its tests (see backend/README.md)
database/          Tables, demo data and tests (see database/README.md)
docs/              Project documents, such as the test plan
docker-compose.yml Starts the database, API and web server in Docker
.github/workflows/ CI: runs every test on each pull request
.env.example       Template for your local settings (copy it to .env)
```

## Documentation

- [Frontend guide](frontend/README.md): the screens, how to run them, and how they talk to the API
- [Backend guide](backend/README.md): every endpoint and the supervisor/employee roles
- [Database guide](database/README.md): the tables, how they connect, and how to run the database
- [Test plan](docs/TEST_PLAN.md): what we test, who owns each test, and the Room 312 walkthrough

## Team

| Name | Role |
|---|---|
| Arjun Lekhak | Frontend: React + TypeScript UI |
| Sadbhab Ghimire | Backend: FastAPI endpoints, task and handoff logic |
| Garvin Patel | Database, authentication, testing and deployment |

## Contributing

- Work on a branch (`feature/...` or `docs/...`) and open a pull request. Never commit directly to `main`.
- Start every commit message with `feat:`, `fix:` or `docs:`.
- Wait for the green CI checks on your pull request before merging.
- Never commit `.env`. It holds your passwords.
