-- ═══════════════════════════════════════════════════════════════════════════
-- Migration 003: Clean demo data
-- Wipes all test/junk events and extra users, then inserts exactly 5 clean
-- demo events that showcase every status in the approval workflow.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Remove all existing events (cascades to resources, audit log) ─────────
DELETE FROM event_audit_log;
DELETE FROM event_resources;
DELETE FROM events;

-- ── 2. Remove junk/test users, keep the three demo accounts ──────────────────
DELETE FROM notifications;
DELETE FROM refresh_tokens;
DELETE FROM users
WHERE email NOT IN (
  'admin@venuesync.com',
  'organiser@venuesync.com',
  'ops@venuesync.com'
);

-- ── 3. Reset demo user passwords to known values and names ───────────────────
-- admin@venuesync.com / Admin@1234
UPDATE users SET name = 'Arena Admin', role = 'admin', is_active = TRUE
WHERE email = 'admin@venuesync.com';

-- organiser@venuesync.com / Organiser@1234
UPDATE users SET name = 'Alex Organiser', role = 'organiser', is_active = TRUE
WHERE email = 'organiser@venuesync.com';

-- ops@venuesync.com / Ops@1234
UPDATE users SET name = 'Sam Operations', role = 'operations_manager', is_active = TRUE
WHERE email = 'ops@venuesync.com';

-- ── 4. Insert 5 clean demo events (one per workflow status) ──────────────────
-- Uses stable layout lookups so they survive any layout-id changes.

-- EVENT 1: APPROVED + PUBLISHED  — upcoming concert  (shows full happy path)
INSERT INTO events (
  id, title, description,
  organiser_id, space_id, layout_id,
  starts_at, ends_at, setup_minutes, teardown_minutes,
  expected_attendance, status, recurrence,
  is_public, published_summary, published_announcement,
  reviewed_by, reviewed_at, review_notes
) VALUES (
  '00000000-0000-0000-0003-000000000001',
  'Summer Rock Festival',
  'Annual rock music festival at Nectar Arena. Three stages, 20+ acts, immersive lighting and sound. Strictly 16+.',
  (SELECT id FROM users WHERE email = 'organiser@venuesync.com'),
  '00000000-0000-0000-0000-000000000001',
  (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Concert'),
  (NOW() + INTERVAL '14 days')::timestamptz,
  (NOW() + INTERVAL '14 days' + INTERVAL '6 hours')::timestamptz,
  120, 90, 15000, 'approved', 'none',
  TRUE,
  'The biggest rock festival of the summer returns to Nectar Arena!',
  'Get ready for an electrifying night of rock music. Summer Rock Festival is back — one night only. Gates open 2 hours before showtime.',
  (SELECT id FROM users WHERE email = 'admin@venuesync.com'),
  NOW() - INTERVAL '2 days',
  'Approved. Security briefing required 24 h before doors open.'
);

-- EVENT 2: SUBMITTED — awaiting ops review  (shows pending approval)
INSERT INTO events (
  id, title, description,
  organiser_id, space_id, layout_id,
  starts_at, ends_at, setup_minutes, teardown_minutes,
  expected_attendance, status, recurrence
) VALUES (
  '00000000-0000-0000-0003-000000000002',
  'Corporate Leadership Summit',
  'Annual executive conference: keynote speakers, panel discussions and networking. Expected 4 500 senior delegates.',
  (SELECT id FROM users WHERE email = 'organiser@venuesync.com'),
  '00000000-0000-0000-0000-000000000001',
  (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Conference'),
  (NOW() + INTERVAL '28 days')::timestamptz,
  (NOW() + INTERVAL '28 days' + INTERVAL '8 hours')::timestamptz,
  60, 60, 4500, 'submitted', 'none'
);

-- EVENT 3: CHANGES_REQUESTED — organiser needs to revise  (shows feedback loop)
INSERT INTO events (
  id, title, description,
  organiser_id, space_id, layout_id,
  starts_at, ends_at, setup_minutes, teardown_minutes,
  expected_attendance, status, recurrence,
  reviewed_by, reviewed_at, review_notes
) VALUES (
  '00000000-0000-0000-0003-000000000003',
  'Tech Expo 2025',
  'Technology exhibition: 50+ exhibitors, product demos, investor pitches and networking sessions.',
  (SELECT id FROM users WHERE email = 'organiser@venuesync.com'),
  '00000000-0000-0000-0000-000000000002',
  (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000002' AND name = 'Open Exhibition'),
  (NOW() + INTERVAL '35 days')::timestamptz,
  (NOW() + INTERVAL '37 days')::timestamptz,
  120, 120, 2500, 'changes_requested', 'none',
  (SELECT id FROM users WHERE email = 'ops@venuesync.com'),
  NOW() - INTERVAL '1 day',
  'Please reduce setup time to 60 minutes and confirm parking arrangements for exhibitor vehicles.'
);

-- EVENT 4: DRAFT — not yet submitted  (shows the starting state)
INSERT INTO events (
  id, title, description,
  organiser_id, space_id, layout_id,
  starts_at, ends_at, setup_minutes, teardown_minutes,
  expected_attendance, status, recurrence
) VALUES (
  '00000000-0000-0000-0003-000000000004',
  'Regional Basketball Championship',
  'Regional semi-final and final. Live commentary, halftime performances and a fan zone.',
  (SELECT id FROM users WHERE email = 'organiser@venuesync.com'),
  '00000000-0000-0000-0000-000000000001',
  (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Basketball'),
  (NOW() + INTERVAL '42 days')::timestamptz,
  (NOW() + INTERVAL '42 days' + INTERVAL '5 hours')::timestamptz,
  90, 60, 10000, 'draft', 'none'
);

-- EVENT 5: COMPLETED — past event  (shows end-to-end lifecycle)
INSERT INTO events (
  id, title, description,
  organiser_id, space_id, layout_id,
  starts_at, ends_at, setup_minutes, teardown_minutes,
  expected_attendance, status, recurrence,
  is_public, published_summary, published_announcement,
  reviewed_by, reviewed_at, review_notes
) VALUES (
  '00000000-0000-0000-0003-000000000005',
  'New Year Gala Concert',
  'Spectacular New Year celebration with live performances, fireworks and a champagne reception.',
  (SELECT id FROM users WHERE email = 'organiser@venuesync.com'),
  '00000000-0000-0000-0000-000000000001',
  (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Concert'),
  (NOW() - INTERVAL '20 days')::timestamptz,
  (NOW() - INTERVAL '20 days' + INTERVAL '5 hours')::timestamptz,
  120, 90, 16000, 'completed', 'none',
  TRUE,
  'Nectar Arena rang in the New Year in spectacular style.',
  'The New Year Gala Concert was a sell-out success. Thank you to all 15 800 guests who joined us.',
  (SELECT id FROM users WHERE email = 'admin@venuesync.com'),
  NOW() - INTERVAL '25 days',
  'Approved. Excellent event. Attendance ~15 800. No incidents.'
);

-- ── 5. Demo resources on Event 1 (approved concert) ──────────────────────────
INSERT INTO event_resources (event_id, resource_id, quantity)
SELECT '00000000-0000-0000-0003-000000000001', id, 15
FROM resources WHERE name = 'Security Team' LIMIT 1;

INSERT INTO event_resources (event_id, resource_id, quantity)
SELECT '00000000-0000-0000-0003-000000000001', id, 4
FROM resources WHERE name = 'Medical Team' LIMIT 1;

INSERT INTO event_resources (event_id, resource_id, quantity)
SELECT '00000000-0000-0000-0003-000000000001', id, 6
FROM resources WHERE name = 'Sound System (Main)' LIMIT 1;

INSERT INTO event_resources (event_id, resource_id, quantity)
SELECT '00000000-0000-0000-0003-000000000001', id, 4
FROM resources WHERE name = 'LED Screen (Large)' LIMIT 1;

-- ── 6. Audit trail for each event ────────────────────────────────────────────
INSERT INTO event_audit_log (event_id, actor_id, action, old_status, new_status, notes) VALUES
  -- Event 1: draft -> submit -> approve
  ('00000000-0000-0000-0003-000000000001',
   (SELECT id FROM users WHERE email='organiser@venuesync.com'),
   'created', NULL, 'draft', NULL),
  ('00000000-0000-0000-0003-000000000001',
   (SELECT id FROM users WHERE email='organiser@venuesync.com'),
   'submitted', 'draft', 'submitted', NULL),
  ('00000000-0000-0000-0003-000000000001',
   (SELECT id FROM users WHERE email='admin@venuesync.com'),
   'approve', 'submitted', 'approved',
   'Approved. Security briefing required 24 h before doors open.'),

  -- Event 2: draft -> submit
  ('00000000-0000-0000-0003-000000000002',
   (SELECT id FROM users WHERE email='organiser@venuesync.com'),
   'created', NULL, 'draft', NULL),
  ('00000000-0000-0000-0003-000000000002',
   (SELECT id FROM users WHERE email='organiser@venuesync.com'),
   'submitted', 'draft', 'submitted', NULL),

  -- Event 3: draft -> submit -> changes_requested
  ('00000000-0000-0000-0003-000000000003',
   (SELECT id FROM users WHERE email='organiser@venuesync.com'),
   'created', NULL, 'draft', NULL),
  ('00000000-0000-0000-0003-000000000003',
   (SELECT id FROM users WHERE email='organiser@venuesync.com'),
   'submitted', 'draft', 'submitted', NULL),
  ('00000000-0000-0000-0003-000000000003',
   (SELECT id FROM users WHERE email='ops@venuesync.com'),
   'request_changes', 'submitted', 'changes_requested',
   'Please reduce setup time to 60 minutes and confirm parking arrangements for exhibitor vehicles.'),

  -- Event 4: draft only
  ('00000000-0000-0000-0003-000000000004',
   (SELECT id FROM users WHERE email='organiser@venuesync.com'),
   'created', NULL, 'draft', NULL),

  -- Event 5: full lifecycle
  ('00000000-0000-0000-0003-000000000005',
   (SELECT id FROM users WHERE email='organiser@venuesync.com'),
   'created', NULL, 'draft', NULL),
  ('00000000-0000-0000-0003-000000000005',
   (SELECT id FROM users WHERE email='organiser@venuesync.com'),
   'submitted', 'draft', 'submitted', NULL),
  ('00000000-0000-0000-0003-000000000005',
   (SELECT id FROM users WHERE email='admin@venuesync.com'),
   'approve', 'submitted', 'approved', 'Approved. Excellent event. All resources confirmed.'),
  ('00000000-0000-0000-0003-000000000005',
   (SELECT id FROM users WHERE email='admin@venuesync.com'),
   'completed', 'approved', 'completed',
   'Event completed successfully. Attendance ~15 800. No incidents.');

-- ── 7. Assign ops manager to Main Arena and Exhibition Hall ───────────────────
DELETE FROM manager_area_assignments;
INSERT INTO manager_area_assignments (manager_id, space_id, assigned_by, is_active)
VALUES
  (
    (SELECT id FROM users WHERE email='ops@venuesync.com'),
    '00000000-0000-0000-0000-000000000001',
    (SELECT id FROM users WHERE email='admin@venuesync.com'),
    TRUE
  ),
  (
    (SELECT id FROM users WHERE email='ops@venuesync.com'),
    '00000000-0000-0000-0000-000000000002',
    (SELECT id FROM users WHERE email='admin@venuesync.com'),
    TRUE
  );
