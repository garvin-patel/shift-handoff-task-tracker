# Test Plan

This plan turns the testing strategy in our project proposal (Section 4) into concrete tests. The proposal asks six questions about the workflows that would hurt most if they broke. Each question below lists its tests.

## Status

Everything is built and every test passes (Dec 10 2026).

| Coverage | Tests | Meaning |
|---|---|---|
| ✅ | 42 | An automated test checks this. |
| 🧑 | 10 | Manual, checked in the browser. All 10 passed on Dec 10 2026. |

There are no partly covered (🟡) or untested (⬜) items left. The 9 earlier gaps are now covered by [`backend/tests/test_plan_gaps.py`](../backend/tests/test_plan_gaps.py), where each test is named after its item (for example `test_4_3_...`).

**Where the automated tests are:**
- [`backend/tests/`](../backend/tests/) has 77 pytest tests. They send real requests through the API (using FastAPI's `TestClient`) and check what comes back. So one test usually covers both a "unit" item and an "integration" item below.
- [`database/tests/constraints_test.sql`](../database/tests/constraints_test.sql) has 95 checks that the database enforces its rules.
- **GitHub Actions** ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)) runs all of them on every pull request: pytest on SQLite and on Postgres, the 95 database checks, the frontend type-check, lint and build, and the Docker image builds. A pull request with a red check shouldn't be merged.

**Walkthrough dry run, Oct 29 2026:** all 14 steps of the [Room 312 walkthrough](#manual-shift-change-walkthrough-room-312) passed. They were run through the API on a temporary copy of the seed data, since there was no frontend yet.

**Browser run, Dec 10 2026:** the 7 manual checks passed in the Docker build of the app (http://localhost:3000), signed in as James, Daniel and Sofia. No bugs were found.

## Running the tests

**Backend tests.** First set up Python as described in [`backend/README.md`](../backend/README.md). Then:

```bash
cd backend && pytest
```

By default these run on SQLite, a small in-memory database, so they're fast. To run them on real Postgres instead, follow "Tests" in the backend README. Use a throwaway database: the tests delete everything in it.

**Database tests:**

```bash
docker exec -i shift_handoff_db sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < database/tests/constraints_test.sql
```

**Manual tests** start from a fresh database:

```bash
docker compose down -v
```

```bash
docker compose up -d --build
```

## Test types and owners

| Type | What it checks | Tools | Owner |
|---|---|---|---|
| **pytest unit** | One piece of backend logic, such as "which tasks go into a handoff?" | pytest | **Garvin** fills the gaps (🟡 and ⬜) |
| **Integration** | A request through the API into a real database, then checking what got saved | pytest + `TestClient` | **Sadbhab**, who wrote the current suite |
| **Manual** | A person clicking through the app in a browser | Browser, desktop and phone | **Arjun** |
| **Shift-change walkthrough** | The whole Room 312 story, end to end | Browser (or `/docs` until the frontend exists) + `psql` | **All three, Garvin leads** |

## 1. Can a user create a task?

**1.1 A valid task is saved with the right defaults** (pytest unit, Garvin) ✅
1. Send `POST /tasks` with only a title.
2. Expect `status = open`, `priority = medium`, and `created_at` filled in.
3. Expect one `task_events` row with `action = created`.

*Covered by `test_create_task_defaults_and_events` and `test_1_1_priority_defaults_to_medium`.*

**1.2 Bad input is rejected** (pytest unit, Garvin) ✅
1. Send `POST /tasks` with each of these: an empty title, priority `urgent`, and an assigned user who doesn't exist.
2. Expect `422`, `422` and `400`.

*Covered by `test_create_task_validation`.*

**1.3 Creating through the API saves to the database** (integration, Sadbhab) ✅
1. Send `POST /tasks`: "Room 312 AC broken", priority `high`, assigned to a Maintenance user.
2. Expect `201`, with the task's `id`, its assignee, and the department copied from that assignee.
3. Expect `GET /tasks/{id}/events` to list `created`, then `assigned`.

*Covered by `test_create_task_defaults_and_events`. Run it with `TEST_DATABASE_URL` to check it on real Postgres.*

**1.4 Creating from the form** (manual, Arjun) 🧑
1. Log in, open the create-task form, and submit a task.
2. Check that it appears on the dashboard with the right priority and owner, and that it's still there after refreshing the page.
3. Submit the form with an empty title. Check that a readable error appears.

*Passed Dec 10 2026: "Give the task a short title." appeared, and the new task was still on the board after a refresh.*

## 2. Can the task status be updated?

**2.1 Allowed changes work and are recorded** (pytest unit, Garvin) ✅
1. Send `PUT /tasks/{id}/status` to move a task from `open` to `in_progress`, then to `completed`.
2. After each change, expect a `status_changed` event with the correct `old_value` and `new_value`, and a newer `updated_at`.
3. After `completed`, expect `completed_at` to be filled in.

*Covered by `test_status_changes` and `test_2_1_status_events_record_old_and_new_values`.*

**2.2 An invalid status is rejected** (pytest unit, Garvin) ✅
1. Send `PUT /tasks/{id}/status` with status `done`.
2. Expect `422`, the task unchanged, and no new event.

*Covered by `test_status_changes`.*

**2.3 Updating through the API** (integration, Sadbhab) ✅
1. Send a status update, and check the task's row and its new `task_events` row.
2. Send `PUT /tasks/999/status` for a task that doesn't exist. Expect `404`, not a crash.

*Covered by `test_status_changes` and `test_2_3_status_update_on_missing_task_is_404`.*

**2.4 Updating in the browser** (manual, Arjun) 🧑
1. Change a task's status on its detail screen.
2. Check that the dashboard and the task history both show the change.
3. Check that a second browser shows the change too, after a refresh.

*Passed Dec 10 2026: James moved a task to In progress; Daniel, signed in afterwards, saw it in that column.*

## 3. Does a completed task stay closed?

**3.1 Ending a shift doesn't change any task's status** (pytest unit, Garvin) ✅
1. Set up one completed task and one open task, then send `POST /shifts/{id}/end`.
2. Expect both tasks to keep exactly the status they had.

*Covered by `test_3_1_ending_a_shift_changes_no_task_status`.*

**3.2 Completed tasks are left out of the handoff** (pytest unit, Garvin) ✅
1. Set up tasks with each status, then end the shift.
2. Expect no `completed` task in the handoff.

*Covered by `test_unfinished_tasks_carry_over`.*

**3.3 A completed task stays closed across several shifts** (integration, Sadbhab) ✅
1. Complete a task through the API, then end two shifts in a row.
2. Expect the task to still be `completed`, with the same `completed_at`, and in neither handoff.

*Covered by `test_3_3_completed_task_stays_closed_across_shifts`.*

**3.4 Completed tasks in the browser** (manual, Arjun) 🧑
1. Check that completed tasks don't show on the next shift's handoff screen.
2. Check that they can still be found in the task history.

*Passed Dec 10 2026: after Room 312 was completed, the End shift preview listed 3 tasks without it.*

## 4. Does an unfinished task move to the next shift?

**4.1 Open and in-progress tasks are included** (pytest unit, Garvin) ✅
1. Set up tasks with each status, then end the shift.
2. Expect every `open` and `in_progress` task to be in the handoff.

*Covered by `test_unfinished_tasks_carry_over`.*

**4.2 Older unfinished tasks are included too** (pytest unit, Garvin) ✅
1. Leave a task unfinished through one shift, then end the next shift.
2. Expect the task in the second handoff too, even though the current shift didn't create it.

*Covered by `test_unfinished_tasks_carry_over` (the "Elevator noise" task).*

**4.3 Ending a shift with the seed data creates the right handoff** (integration, Sadbhab) ✅
1. Start from the seed data and send `POST /shifts/3/end` to end the current Evening shift.
2. Expect one new handoff with `from_shift.id = 3`, containing exactly tasks 1, 4 and 6: Room 312, the elevator and the VIP amenity.

*Covered by `test_4_3_ending_the_seeded_evening_shift`. It loads the real `02_seed.sql`, so it only runs on Postgres (with `TEST_DATABASE_URL`, as CI does). On SQLite it is skipped.*

**4.4 Only one shift can be active at a time** (integration, Sadbhab) ✅
1. Start a shift with `POST /shifts`, then try to start a second one.
2. Expect `409` for the second shift.

*Covered by `test_only_one_active_shift`.*

**4.5 The next shift sees the tasks** (manual, Arjun) 🧑

Covered in steps 7 to 9 of the walkthrough. *Passed Dec 10 2026.*

## 5. Can the next shift acknowledge the handoff?

**5.1 Acknowledging records who and when** (pytest unit, Garvin) ✅
1. Start the next shift, then send `POST /handoffs/{id}/acknowledge`.
2. Expect `acknowledged_by_user` to be that user and `acknowledged_at` to be filled in.

*Covered by `test_unfinished_tasks_carry_over`.*

**5.2 Acknowledging twice is rejected** (pytest unit, Garvin) ✅
1. Acknowledge the same handoff again, as anyone.
2. Expect `409`, with the original `acknowledged_by` and `acknowledged_at` unchanged.
3. Acknowledge `/handoffs/999` (a handoff that doesn't exist). Expect `404`.

*Covered by `test_5_2_second_acknowledge_changes_nothing_and_missing_is_404`.*

**5.3 Only logged-in users can acknowledge** (integration, Sadbhab) ✅
1. Send the acknowledge request without logging in. Expect `401`, with nothing saved.

*Covered by `test_5_3_acknowledge_requires_login`.*

**5.4 A handoff can't be acknowledged before the next shift starts** (integration, Sadbhab) ✅
1. End a shift. Then, before anyone starts the next shift, send `POST /handoffs/{id}/acknowledge`.
2. Expect `409`.

*Covered by `test_unfinished_tasks_carry_over`.*

**5.5 Acknowledging in the browser** (manual, Arjun) 🧑

Covered in steps 10 and 11 of the walkthrough. *Passed Dec 10 2026.*

## 6. Are tasks ever duplicated or lost in a handoff?

**6.1 Nothing is left out** (pytest unit, Garvin) ✅
1. Set up a mix of tasks, then end the shift.
2. Expect the task `id`s in the handoff to be exactly the unfinished tasks: none missing and none extra.

*Covered by `test_unfinished_tasks_carry_over`, which compares exact lists of `id`s.*

**6.2 Ending the same shift twice doesn't create a second handoff** (integration, Sadbhab) ✅
1. Send `POST /shifts/{id}/end` twice.
2. Expect `409` on the second request, and still only one handoff.

*Covered by `test_only_one_active_shift`. The database also blocks a second handoff, as the next test shows.*

**6.3 The database blocks duplicates** (database test, Garvin) ✅

`constraints_test.sql` checks 16 and 17 confirm that a shift can't be handed off twice and a task can't appear twice in one handoff.

**6.4 A long-running task is listed once per handoff** (integration, Sadbhab) ✅
1. Leave one task unfinished across three shift changes.
2. Expect it in all three handoffs, exactly once in each. `GET /tasks/{id}` should list all three in `handoff_ids`.

*Covered by `test_6_4_long_running_task_is_listed_once_in_each_of_three_handoffs`.*

**6.5 An early handoff preview is refreshed when the shift ends** (integration, Sadbhab) ✅
1. Send `POST /shifts/{id}/handoff` to build a preview of the handoff.
2. Complete one task and create another, then end the shift.
3. Expect the final handoff to reflect those changes, not the out-of-date preview.

*Covered by `test_prepare_handoff_is_refreshed_on_end`.*

**6.6 The handoff screen matches the dashboard** (manual, Arjun) 🧑

Covered in steps 6, 9 and 13 of the walkthrough. *Passed Dec 10 2026: the End shift preview and the handoff screen listed the same 4 unfinished tasks as the board.*

## 7. Do supervisors and employees have the right controls?

The proposal's user stories give supervisors the job of assigning tasks. These tests check the full role rules in [`backend/README.md`](../backend/README.md#roles). Employees get `403 Forbidden`, and nothing changes.

**7.1 Only supervisors create accounts** (integration, Sadbhab) ✅
1. As an employee, send `POST /users`. Expect `403`. As a supervisor, expect `201`.
2. Send `POST /auth/register`. Expect `404`, because self-registration is turned off.

*Covered by `test_only_supervisors_create_users` and `test_self_registration_is_off`.*

**7.2 Only supervisors start, end or preview shifts** (integration, Sadbhab) ✅
1. As an employee, send `POST /shifts`, `POST /shifts/{id}/handoff` and `POST /shifts/{id}/end`. Expect `403` each time, with the shift unchanged.
2. As a supervisor, expect them to work.

*Covered by `test_only_supervisors_start_and_end_shifts`.*

**7.3 Only supervisors assign a person; employees can set a department** (integration, Sadbhab) ✅
1. As an employee, create a task with `assigned_user_id`. Expect `403`, and no task created.
2. As an employee, create a task with only `assigned_department`. Expect `201`.
3. As an employee, send `PUT /tasks/{id}/assignment`. Expect `403`. As a supervisor, expect `200`.

*Covered by `test_only_supervisors_assign_people`.*

**7.4 Only supervisors reopen completed tasks** (integration, Sadbhab) ✅
1. As an employee, move a task through `in_progress`, back to `open`, then to `completed`. Expect all of these to work.
2. As an employee, set the completed task to `open` or `in_progress`. Expect `403`, the task still completed, and no new history entry.
3. As a supervisor, reopen it. Expect `200`, with `completed_at` cleared.

*Covered by `test_only_supervisors_reopen_completed_tasks`.*

**7.5 Only supervisors change priority** (integration, Sadbhab) ✅
1. As an employee, create a task with priority `high`. This is allowed.
2. As that employee, change it to `low`. Expect `403`.
3. As a supervisor, change it. Expect `200`.

*Covered by `test_only_supervisors_change_priority`.*

**7.6 Employees edit only their own tasks** (integration, Sadbhab) ✅
1. Have one employee edit another employee's task title. Expect `403`.
2. Have the employee who created the task edit it, and a supervisor edit it too. Expect `200` both times.

*Covered by `test_employees_edit_only_their_own_tasks`.*

**7.7 Employees can still do their everyday work** (integration, Sadbhab) ✅
1. As an employee, comment on someone else's task and change its status. Expect both to work.
2. As an employee, acknowledge a handoff. Expect it to work.

*Covered by `test_employees_can_still_do_their_work`.*

**7.8 Supervisors add staff, and staff change their own password** (integration, Sadbhab) ✅
1. As a supervisor, send `POST /users` with a usual shift. Expect `201`. The new person can sign in with the temporary password.
2. Send a usual shift of `Afternoon`. Expect `422`.
3. As the new person, change the password with `POST /users/me/password`. A wrong current password gets `400`. Afterwards the old password gets `401`, and the new one works.

*Covered by `test_users.py`.*

**7.9 Employees don't see supervisor-only buttons** (manual, Arjun) 🧑
1. Log in as James (an employee). Check that there are no buttons to start or end a shift, assign a person, reopen a completed task or change priority.
2. Log in as Maria (the supervisor). Check that all of those buttons are there.

*Passed Dec 10 2026 (James, then Daniel and Sofia as supervisors).*

**7.10 Extra features: handoff notes, Insights, live updates and the printable report** (integration + manual, Garvin) ✅
1. End a shift with a note. Expect it on the handoff (spaces trimmed). No note, or only spaces, saves no note. A note over 2000 characters gets `422`, and the shift keeps running.
2. `GET /reports/insights` returns the counts, the tasks handed over 2 or more times, workload by department and person, and handoff speed. Without logging in it gets `401`.
3. In the browser: open **Insights** in one window and change a task in another. The numbers update within 15 seconds, without a refresh. On the Handoff page, **Report** opens a printable page with the note and a "Seen" checkbox per task.

*Steps 1 and 2 are covered by `test_extras.py`. The database rule on note length is checked by `constraints_test.sql` checks 62 to 64.*

## 8. Can a new customer sign up, add staff, and recover a forgotten password?

**8.1 Sign-up creates a separate organization** (integration, Garvin) ✅
1. Sign up "Grand Harbor Hotel" with `POST /auth/signup`. Expect `201`, a supervisor account, and a login token.
2. Signing up again with the same email (any capitalization) gets `409`. A blank business name, a short password or a bad email gets `422`.

*Covered by `test_signup_creates_organization_and_first_supervisor` and `test_signup_validation`.*

**8.2 The new supervisor adds staff who can sign in** (integration, Garvin) ✅

*Covered by `test_new_organization_adds_staff_who_can_sign_in`.*

**8.3 Organizations never see each other's data** (integration, Garvin) ✅
1. Sign up two organizations. Both can run a shift at the same time.
2. The second gets `404` for the first one's tasks, events, shifts, handoffs and users, and can't assign the first one's staff. Lists, the handoff and Insights include only their own rows.

*Covered by `test_organizations_are_kept_apart`. The database side is covered by `constraints_test.sql` checks 65 to 70.*

**8.4 Forgot password** (integration, Garvin) ✅
1. `POST /auth/forgot-password` emails a link. The answer is identical for an email with no account, and no email is sent.
2. The link sets a new password and logs in. Afterwards the old password gets `401` and the new one works.
3. A used, expired, replaced or made-up link gets `400`.

*Covered by the three `test_forgot_password_*` and `test_reset_*` tests. Database rules: checks 71 to 74.*

**8.5 The whole flow in the browser** (manual, Garvin) 🧑

*Passed Dec 10 2026:*
1. Signed up "Lakeside Inn"; the board was empty, with none of Grand Harbor's tasks.
2. Added Nina from the Team page.
3. Signing in as Nina with a wrong password showed "Incorrect email or password".
4. Clicked **Forgot password?**; the email arrived in Mailpit (http://localhost:8025).
5. Opened the link and set a new password; Nina was signed in.
6. The old password and the used link were then refused.

## 9. Do routines, due times and the export work?

**9.1 A routine becomes a task when its shift starts** (integration, Garvin) ✅
1. A supervisor adds a routine for "Night", due 3 hours after the start, assigned to Leo.
2. Starting a Morning shift creates nothing. Starting "night" (any capitalization) creates one task, assigned to Leo, due exactly 3 hours after the shift started, with "created" and "assigned" in its history. The next Night creates one more.
3. A paused routine creates nothing; turned back on, it does again. Deleting a routine keeps the tasks it made.

*Covered by `test_routine_creates_a_task_each_time_its_shift_starts`, `test_paused_routine_creates_nothing_and_can_resume` and `test_deleting_a_routine_keeps_its_tasks`. The seed version is in `test_4_3_...`: Sofia's Night shift gets the pool check. Database rules: checks 75 to 81, 84 and 85.*

**9.2 Only supervisors manage routines, and each organization sees only its own** (integration, Garvin) ✅

*Covered by `test_only_supervisors_manage_routines_and_input_is_checked` and `test_routines_are_kept_per_organization`.*

**9.3 Due times and overdue** (integration, Garvin) ✅
1. A task can get a due time when created or later, and it can be removed. A time in the past gets `400`. Each change is in the history, once.
2. `?overdue=true` lists only unfinished tasks past their due time, and Insights counts them.

*Covered by `test_due_time_set_changed_and_removed` and `test_overdue_filter_and_insights`. Database rules: checks 82 and 83.*

**9.4 CSV export** (integration, Garvin) ✅
The file has a header row and one row per task in your organization only. Commas and line breaks survive, and a title starting with `=` is stored as text so a spreadsheet can't run it as a formula.

*Covered by `test_csv_export`.*

**9.5 In the browser** (manual, Garvin) 🧑

*Passed Dec 10 2026:*
1. The sign-in page shows two demo accounts. Daniel's board shows "Overdue 31 min" on Room 312, a due time on the VIP amenity and the cash drawer, and **Routine** tags.
2. On Routines, added "Lock the side entrance doors" for Night, due in 1 h, assigned to Sofia, and paused the pool check.
3. Ended the Evening shift and started Night: the new routine appeared as a task with "Due in 1 h"; the paused one didn't.
4. **Export** downloaded the CSV. Setting a due time on the elevator task showed "Due in 2 h" and a history line.

## 10. Do locations and notifications work?

**10.1 Locations** (integration, Garvin) ✅
A task's location is saved with extra spaces tidied, can be searched (`?location=` exactly, `?q=` partly), changed and cleared (each change in the history), and is suggested from places used before, per organization. A routine's location carries over to the task it creates and into the CSV.

*Covered by `test_location_set_searched_changed_and_cleared` and `test_routine_location_carries_to_its_task_and_csv`. Database rules: checks 86 to 89.*

**10.2 Who gets notified** (integration, Garvin) ✅
1. Assigning a task (on create, by reassigning, or by a routine) notifies the new assignee in the app and by email, with a link to the task. Assigning it to yourself notifies nobody.
2. A note notifies the reporter and the assignee (not the writer). Finishing a task notifies the reporter. These are in the app only.
3. Ending a shift notifies every other supervisor, by email too.
4. A refused change sends nothing.

*Covered by `test_assigning_a_task_notifies_and_emails_the_person`, `test_reassigning_notifies_the_new_person_and_self_assigning_does_not`, `test_notes_and_completion_notify_the_reporter_and_assignee`, `test_ending_a_shift_notifies_other_supervisors`, `test_routine_task_notifies_its_assignee`, `test_failed_change_sends_no_email` and the seed test `test_4_3_...`.*

**10.3 Reading notifications and turning emails off** (integration, Garvin) ✅
You can mark one or all as read, but not someone else's (`404`). With emails off, the notification still appears under the bell but no email is sent.

*Covered by `test_marking_read_and_email_setting`. Database rules: checks 90 to 95.*

**10.4 In the browser** (manual, Garvin) 🧑

*Passed Dec 10 2026:*
1. Signed in as James. The bell showed 2 unread; clicking one opened the cash drawer task and the count went down.
2. Cards and task pages showed locations.
3. Daniel assigned James "Guest locked out of their room" in Room 418. Within 15 seconds James's count went up and a message popped up, and the email arrived in Mailpit.
4. Turning off **Email me notifications** in the profile menu worked.

## Manual shift-change walkthrough: Room 312

This walks through the proposal's Room 312 story with the real app. Run it at least once before the demo, and again after any change to handoff code.

**Owners:** all three people, led by Garvin. One person drives the browser, one reads out the expected results, and one checks the database.

**Before you start**
1. Copy any new settings from `.env.example` into your `.env`.
2. Reset the database and start everything:

   ```bash
   docker compose down -v
   ```

   ```bash
   docker compose up -d --build
   ```

3. Open **http://localhost:3000** and click a demo account to sign in. Every demo user's password is `password123`. The API column shows the request behind each step, which you can also try at **http://localhost:8000/docs**.

**Starting state (from the seed):** The current shift is Evening (shift 3), run by Daniel Brooks. Room 312 (task 1) is `in_progress`, assigned to Marcus Reed, with high priority. It was carried over from the previous evening.

**Who's who:** each shift has one supervisor. Daniel runs Evening, Sofia Rossi runs Night, and Maria Lopez runs Morning. The Team page lists everyone.

### Part 1: Evening shift, logged in as James Carter

| # | Do this | API | Expect this | Checks question |
|---|---|---|---|---|
| 1 | Open the dashboard. | `GET /tasks?unfinished=true` | The unfinished tasks are Room 312, the lobby elevator, and the VIP amenity. The towels, late checkout and pool light tasks are not listed. | 3 |
| 2 | Open Room 312. | `GET /tasks/1` | Its history shows it was reported by James, assigned to Marcus by Daniel, and moved to in progress. It also has a note from Marcus (evening) and one from Tom (morning). | 2 |
| 3 | Add the note "Part arrived, installing at 8 AM." | `POST /tasks/1/comments` | The note appears in the history, with James's name and the time. | 2 |
| 4 | Create the task "Room 415 TV not turning on": priority low, department Maintenance. | `POST /tasks` | It's created with status open and `created_in_shift` 3. | 1 |
| 5 | Mark the VIP amenity task (task 6) as completed. | `PUT /tasks/6/status` | Its status is completed. | 2 |
| 6 | Try to end the shift as James. Then log in as Daniel (Evening supervisor), end it with the note "Guest in 312 is still in 318 tonight", and start the next shift. | `POST /shifts/3/end`, then `POST /shifts` with `Night` | James gets `403`, because only supervisors end shifts. When Daniel ends it, a handoff is created containing **exactly 3 tasks**: Room 312, the elevator, and Room 415. The VIP amenity task is not included. The next shift is suggested as Night. | 3, 4, 6, 7 |

### Part 2: Night shift, logged in as Sofia Rossi (Night supervisor)

| # | Do this | API | Expect this | Checks question |
|---|---|---|---|---|
| 7 | Open the Tasks page, then the handoff screen. | `GET /handoffs/incoming` | A banner says Evening handed over 3 tasks, and those cards are marked "Handed over". The handoff screen shows the same 3 tasks, with Daniel's note at the top. | 4, 6 |
| 8 | Open Room 312 from the handoff. | `GET /tasks/1` | You can see its owner (Marcus), its priority (high), and the 8 AM note from step 3. | 4 |
| 9 | Compare the handoff with the dashboard. | `GET /tasks?unfinished=true` | Nothing is listed twice, and the handoff has exactly the same tasks as the dashboard. | 6 |
| 10 | Click "I've reviewed this handoff". | `POST /handoffs/{id}/acknowledge` | The handoff shows it was acknowledged by Sofia, with the time. | 5 |
| 11 | Log in as James and acknowledge the same handoff. | Same request, logged in as James | Rejected with `409` "already acknowledged". The handoff still shows Sofia. | 5 |

### Part 3: Fixing it, logged in as Leo Park (Night maintenance)

| # | Do this | API | Expect this | Checks question |
|---|---|---|---|---|
| 12 | Mark Room 312 as completed. | `PUT /tasks/1/status` | Its status is completed, and `completed_at` is filled in. | 2 |
| 13 | Log in as Sofia and end the Night shift. | `GET /shifts/current` to find its id, then `POST /shifts/{id}/end` | The new handoff contains only the elevator and Room 415. Room 312 is not in it. | 3, 4, 6 |
| 14 | Look up Room 312's full history. | `GET /tasks/1` | It's completed. Its history runs from creation to completion, and `handoff_ids` lists 3 handoffs: the 2 from the seed and the one from step 6. | 3 |

New task, shift and handoff ids depend on what's already in the database, so check them in each response rather than expecting fixed numbers.

### Database check (after step 13)

Connect to the database with the command in [`database/README.md`](../database/README.md), then run:

```sql
-- Each handoff and its tasks. The last two handoffs should match steps 6 and 13.
SELECT h.id AS handoff, s.name AS from_shift, t.id AS task, t.title, t.status
FROM handoffs h
JOIN shifts s         ON s.id = h.from_shift_id
JOIN handoff_tasks ht ON ht.handoff_id = h.id
JOIN tasks t          ON t.id = ht.task_id
ORDER BY h.id, t.id;

-- Room 312's full history, in order.
SELECT created_at, user_id, action, old_value, new_value
FROM task_events
WHERE task_id = 1
ORDER BY created_at;
```

When you're done, run `docker compose down -v` to go back to clean demo data.

### Recording results

Write PASS or FAIL next to each step. For every FAIL, open a GitHub issue that says which step failed, what you expected, and what actually happened. Add a screenshot if it helps.

## When

These dates come from the milestones in our proposal:

| Dates | Testing work |
|---|---|
| Oct 26 – Nov 8 (Shift Handoff System) | ✅ Fill the 🟡 and ⬜ gaps in the pytest suite. |
| Nov 9 – 15 (Integration) | ✅ Write the manual tests once the frontend exists. Do the first walkthrough in the browser. |
| Nov 16 – 22 (Testing & Bug Fixing) | ✅ Run everything. Fix every FAIL. CI now runs the automated tests on every pull request. |
| Nov 23 – 30 (Deployment) | ✅ The whole app runs with one `docker compose up`. Do a final walkthrough right before the demo. |

## Decisions

The backend answered our earlier open questions. These are the current behaviors. Tell the team if you disagree, since changing them means changing code and tests.

| Question | What the backend does now |
|---|---|
| Can a completed task be reopened? | **Yes, but only by a supervisor.** Setting the status back to `open` or `in_progress` clears `completed_at` and adds a `status_changed` event. |
| Who can acknowledge a handoff? | **Any logged-in user, once the next shift has started, and only once.** A second acknowledgment gets `409`. |
| What happens if someone ends a shift that's already ended? | **`409` "already ended".** No second handoff is created. |
| Who can create accounts? | **New customers sign up** at `/signup`, which creates their organization with them as its first supervisor. **Staff are added by a supervisor** with **Add staff member** on the Team page (`POST /users`), with a temporary password they change from their profile menu. Nobody can sign up into an existing organization by themselves. |
| How does someone get back in after forgetting their password? | **A one-time link by email** (`/forgot-password`), valid for an hour. The answer never reveals whether an email has an account. |
| Who can start and end shifts? | **Supervisors only.** |
| What else is supervisor-only? | Assigning a person to a task, changing priority after creation, and editing other people's tasks. The full list is in [`backend/README.md`](../backend/README.md#roles). |

## Open questions

- ✅ **Resolved: who can create accounts, and who can start and end shifts.** Both are supervisor-only. See the Decisions table and section 7.
- ✅ **Resolved: the deployed app needs its own `JWT_SECRET`.** With `APP_ENV=production`, the API now refuses to start if `JWT_SECRET` is missing, is a placeholder, or is shorter than 32 characters. This is tested in `backend/tests/test_config.py`.
