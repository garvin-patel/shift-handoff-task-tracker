# Shift Handoff Task Tracker: Frontend
Owner: Arjun Lekhak · React 19 + TypeScript + Vite

## Run it
    npm install
    npm run dev      # opens http://localhost:5173
    npm test         # 18 automated tests of the task and handoff rules
    npm run build    # production build into dist/

Demo accounts (password `1234`): `arjun` (evening employee), `sadbhab` (morning employee), `garvin` (supervisor).

## Screens
| Screen | What it does |
|---|---|
| Login | Sign in; wrong password shows an error |
| Dashboard | Open / In Progress / Completed counts, active tasks sorted by priority, search, "Carried N×" badge, handoff-waiting banner |
| New Task | Title, description, priority, responsible person or department, with validation |
| Task Detail | Change status; supervisor-only priority and reassignment; edit; notes for the next shift; full history |
| Handoff | End shift → unfinished tasks carry forward; incoming person acknowledges; handoff log |
| History | Past shifts, tasks that survived a shift change, completed tasks |

## Structure
    src/
      types.ts            data types shared by every screen (Task, Shift, Handoff, User)
      api/client.ts       the only file that talks to the backend (REST, or local mock)
      api/mockLogic.ts    business rules: create, update, notes, end shift, acknowledge
      api/mockLogic.test.ts  unit tests for those rules (Vitest)
      auth.tsx            login state and protected routes
      components/Layout.tsx  top bar, navigation, shared badges
      pages/              Login, Dashboard, CreateTask, TaskDetail, Handoff, History

## Connect to the real backend
Create `frontend/.env` with `VITE_API_URL=http://localhost:8000` and restart `npm run dev`.
The top bar switches from "Demo data" to "Live API". Endpoints and rules: see `API.md`.
