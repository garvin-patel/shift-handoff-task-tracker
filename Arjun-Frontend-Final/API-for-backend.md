# REST API the frontend expects (for Sadbhab and Garvin)

The frontend calls these endpoints when `frontend/.env` contains `VITE_API_URL=http://localhost:8000`.
Without it, the app runs the same rules locally (`src/api/mockLogic.ts`), which is how the demo runs.
JSON field names match `src/types.ts` exactly (camelCase).

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | /auth/login | `{username, password}` | `{token, user: {id, name, username, role}}` |
| GET | /tasks | | `Task[]` |
| POST | /tasks | `{title, description, priority, assignee}` | `Task` |
| GET | /tasks/{id} | | `Task` |
| PATCH | /tasks/{id} | any of `{status, priority, assignee, title, description}` | `Task` |
| POST | /tasks/{id}/notes | `{text}` | `Task` |
| GET | /shifts | | `Shift[]` (newest first) |
| GET | /shifts/current | | `Shift` or `null` |
| POST | /shifts/end | `{next_shift_name}` | `Handoff` |
| GET | /handoffs | | `Handoff[]` (newest first) |
| POST | /handoffs/{id}/acknowledge | | `Handoff` |

Every request after login sends `Authorization: Bearer <token>`. A 401 logs the user out.
Errors: return `{"detail": "message"}` (FastAPI's default); the frontend shows the message.

## Rules the backend should enforce (the frontend tests check the same rules)
1. Title is at least 3 characters; assignee is required.
2. Only a **supervisor** can change a task's priority or assignee after it is created.
3. Ending a shift moves every task that is not Completed into a handoff, adds 1 to `carriedCount`, and starts the next shift.
4. A new shift cannot be ended until the previous handoff is acknowledged.
5. The person who ended the shift cannot acknowledge that handoff; a handoff is acknowledged once.
6. Every change, note and carry-forward is added to the task's `history`.

## Allow the frontend's address in CORS (FastAPI)
```python
from fastapi.middleware.cors import CORSMiddleware
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"], allow_methods=["*"], allow_headers=["*"])
```
