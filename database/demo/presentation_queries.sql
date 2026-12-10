-- Queries for showing the database in class. Run them in Adminer (http://localhost:8080 → "SQL command")
-- or in the terminal:
--   docker exec -it shift_handoff_db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
-- They only read data, so they're safe to run any time.
-- (This folder is not run when the database is created; only the files directly in database/ are.)

-- 1. The 10 tables and how many rows each has.
SELECT 'organizations' AS table_name, count(*) FROM organizations
UNION ALL SELECT 'users',                 count(*) FROM users
UNION ALL SELECT 'shifts',                count(*) FROM shifts
UNION ALL SELECT 'tasks',                 count(*) FROM tasks
UNION ALL SELECT 'task_events',           count(*) FROM task_events
UNION ALL SELECT 'handoffs',              count(*) FROM handoffs
UNION ALL SELECT 'handoff_tasks',         count(*) FROM handoff_tasks
UNION ALL SELECT 'routines',              count(*) FROM routines
UNION ALL SELECT 'notifications',         count(*) FROM notifications
UNION ALL SELECT 'password_reset_tokens', count(*) FROM password_reset_tokens;

-- 2. Passwords are never stored, only bcrypt hashes.
SELECT name, email, role, left(password_hash, 20) || '...' AS password_hash FROM users ORDER BY id LIMIT 4;

-- 3. Every task with who it's assigned to and where (a JOIN across users and tasks).
SELECT t.id, t.title, t.location, t.status, t.priority, u.name AS assigned_to, t.due_at
FROM tasks t LEFT JOIN users u ON u.id = t.assigned_user_id
ORDER BY t.id;

-- 4. The Room 312 story: its full history, oldest first (task_events is never edited, only added to).
SELECT e.created_at, u.name AS who, e.action, e.old_value, e.new_value
FROM task_events e LEFT JOIN users u ON u.id = e.user_id
WHERE e.task_id = 1
ORDER BY e.created_at, e.id;

-- 5. Handoffs: which shift handed what to whom, and who acknowledged it.
SELECT h.id, f.name AS from_shift, t.name AS to_shift, u.name AS acknowledged_by,
       count(ht.task_id) AS tasks, string_agg(ht.task_id::text, ', ' ORDER BY ht.task_id) AS task_ids
FROM handoffs h
JOIN shifts f ON f.id = h.from_shift_id
LEFT JOIN shifts t ON t.id = h.to_shift_id
LEFT JOIN users u ON u.id = h.acknowledged_by
LEFT JOIN handoff_tasks ht ON ht.handoff_id = h.id
GROUP BY h.id, f.name, t.name, u.name
ORDER BY h.id;

-- 6. The database refuses bad data by itself. Each of these fails with an error (nothing is saved):
-- INSERT INTO tasks (org_id, title, priority, created_by) VALUES (1, 'test', 'urgent', 1);   -- priority must be low/medium/high
-- INSERT INTO shifts (org_id, name, started_by) VALUES (1, 'Second shift', 1);                -- only one active shift per organization
-- INSERT INTO handoff_tasks (handoff_id, task_id) VALUES (1, 1);                              -- a task can't be in the same handoff twice
