# Frontend: Shift Handoff Task Tracker

React + TypeScript + Vite. It talks to the FastAPI backend in `../backend`.

## Run it

Start the database and API first, from the repo root:

```bash
docker compose up -d
```

Then start the frontend:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. On the dev server, the sign-in page shows one demo login: Daniel, a supervisor, with his email and password written out and a **Sign in as Daniel** button. Click one to sign in. Every demo password is `password123`.

| Shift | Staff |
|---|---|
| Morning (7 AM – 3 PM) | **Maria Lopez** (supervisor), Aisha Khan, Tom Nguyen |
| Evening (3 PM – 11 PM) | **Daniel Brooks** (supervisor), James Carter, Priya Shah, Marcus Reed |
| Night (11 PM – 7 AM) | **Sofia Rossi** (supervisor), Leo Park |

**In Docker:** `docker compose up -d --build` from the project root also builds this app and serves it at http://localhost:3000 with nginx ([`Dockerfile`](Dockerfile), [`nginx.conf`](nginx.conf)). There the app calls the API on the same address, and nginx forwards those requests to the API container. Set `DEMO_ACCOUNTS=false` in `.env` to hide the demo accounts.

The API address defaults to `http://localhost:8000`. To use a different one, create `frontend/.env` with:

```
VITE_API_URL=http://your-api-host:8000
```

## Screens

| Screen | Route | What it does |
|---|---|---|
| Sign in | `/login` | Email and password login, with links to **Forgot password?** and **Create an account**. When demo accounts are on, also the demo login (Daniel's email and password, and a one-click button). |
| Sign up | `/signup` | A new customer: business name, your name, work email and password. Creates the organization with you as its first supervisor, then opens the Team page to add staff. |
| Forgot password | `/forgot-password` | Asks for the email and sends a reset link. Says the same thing whether or not the account exists. |
| Reset password | `/reset-password?token=…` | Opened from the email link. Choose a new password, and you're signed in. |
| Tasks | `/` | A board with Open / In progress / Done columns, or a list view. Due-time tags (amber when due soon, red when overdue) and the location on each card. Search, department, "My tasks" and "Overdue" filters, an **Export** button (CSV), a banner when a handoff needs review, and quick Start / Mark done / Reopen buttons. **New task** opens a form in a dialog. |
| Task detail | `/tasks/:id` | Status, assignment, priority, editing, notes, and the full history as readable sentences |
| Handoff | `/handoff` | Review and acknowledge the incoming handoff (with the previous supervisor's note), end the shift with an optional note (supervisors), and the handoff history |
| Notifications | the bell, top of the sidebar | A red count of unread notifications. Click to see them, open the task or handoff, or mark all as read. New ones pop up as a message within 15 seconds. The profile menu has an **Email me notifications** switch. |
| Routines | `/routines` | Jobs that repeat every shift, grouped by Morning, Evening and Night. Supervisors add, edit, pause and delete them. Each becomes a task automatically when its shift starts. |
| Insights | `/insights` | Live numbers: overdue tasks, unfinished work, tasks stuck across shifts, workload by department and person, time to fix and to acknowledge |
| Handoff report | `/handoffs/:id/report` | A printable page for one handoff, without the sidebar. **Print or save as PDF** uses the browser's print dialog. |
| Team | `/team` | Staff grouped by usual shift, with the current shift marked. Supervisors can **Add staff member**: name, work email, role, department, usual shift and a temporary password to hand over. |

Everyone can change their own password from the profile menu at the bottom of the sidebar.

**Live updates:** `appData.tsx` re-checks the server every 15 seconds while the tab is visible, and right away when you come back to it. Screens reload their data when its `version` number goes up. The sidebar shows when it last updated.

Buttons follow the roles in [`backend/README.md`](../backend/README.md#roles). For example, only supervisors see "End shift", the assignment and priority dropdowns, and "Reopen". The backend enforces the same rules, so hiding a button is only for convenience.

The layout is a sidebar app on desktop. On phones it switches to a top bar with tabs along the bottom. It follows the system's light or dark mode.

## Code layout

```
src/
  api/client.ts       every backend request (the only file that calls fetch)
  types.ts            the shapes the backend returns
  auth.tsx            login state; signs out automatically when the token expires
  appData.tsx         current shift, incoming handoff and staff list, shared by all screens
  format.ts           labels, relative times and other display helpers
  components/         sidebar layout, dialogs (new task, change password), toasts and small UI pieces
  pages/              one file per screen
  index.css           the whole design system: colors, spacing, components
```

## Checks

```bash
npm run build   # type-checks with tsc, then builds
npm run lint
```
