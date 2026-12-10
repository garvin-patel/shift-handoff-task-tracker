# Arjun: final frontend package

1. **frontend/**: replace the old `frontend/` folder in our GitHub repo with this one
   (branch `feature/frontend-final`, then a pull request into main).
2. **shift-handoff-app.html**: the whole app in one file. Double-click to run the demo (works offline).
3. **Arjun-Frontend-Final-Slides.pptx**: my 6 slides. They go in the Technical Implementation section.
4. **API-for-backend.md**: the endpoints and rules the frontend expects (for Sadbhab and Garvin).

## What's new since the midterm
- Notes on each task for the next shift; edit and reopen tasks
- Roles: only the supervisor (garvin) can change priority or reassign
- Two-person handoff: the person who ended the shift cannot acknowledge it
- "Carried N×" badge, handoff-waiting banner, History page
- 18 automated tests: `cd frontend && npm install && npm test`

## Demo scenario (about 3 minutes)
1. Log in as **arjun** (evening). Create "Room 312 AC not working", High, Maintenance.
2. Set it to In Progress and add a note: "Called maintenance, technician at 9 AM".
3. Create "Restock towels", Medium, Housekeeping. Complete one small task.
4. Handoff → End Shift (Evening → Morning). Arjun can't acknowledge his own handoff.
5. Log out, log in as **sadbhab** (morning). Banner shows the waiting handoff → acknowledge.
6. Log in as **garvin** (supervisor) → reassign a task. Show History.

All passwords are 1234. Use "Clear all data" at the bottom of the dashboard before presenting.
