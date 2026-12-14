-- ─── DEMO USERS ──────────────────────────────────────────────────────────────
-- admin@venuesync.com       / Admin@1234   (already seeded in 001)
-- organiser@venuesync.com  / Organiser@1234
-- ops@venuesync.com        / Ops@1234

INSERT INTO users (id, email, password_hash, name, role) VALUES
  (
    '00000000-0000-0000-0001-000000000002',
    'organiser@venuesync.com',
    '$2b$12$3NvWes5O1wnj9MZpAj9LnOuCoPAXBz3lrHiY7EDZzuvoTThro7bTa',
    'Alex Organiser',
    'organiser'
  ),
  (
    '00000000-0000-0000-0001-000000000003',
    'ops@venuesync.com',
    '$2b$12$H98te3aLruJvJoFnHcWOH.zCcnfmTf7uupNBgkLPgBf3NmMk6m652',
    'Sam Operations',
    'operations_manager'
  )
ON CONFLICT (email) DO UPDATE SET
  password_hash = EXCLUDED.password_hash,
  name          = EXCLUDED.name,
  role          = EXCLUDED.role;

-- ─── WIPE OLD SMOKE-TEST EVENTS ───────────────────────────────────────────────
DELETE FROM event_audit_log WHERE event_id IN (
  SELECT id FROM events WHERE organiser_id IN (
    SELECT id FROM users WHERE email IN (
      'ops_test@venuesync.com','ops_test2@venuesync.com',
      'org_roletest@venuesync.com','test_1797143708823@test.com'
    )
  )
);
DELETE FROM event_resources WHERE event_id IN (
  SELECT id FROM events WHERE organiser_id IN (
    SELECT id FROM users WHERE email IN (
      'ops_test@venuesync.com','ops_test2@venuesync.com',
      'org_roletest@venuesync.com','test_1797143708823@test.com'
    )
  )
);
DELETE FROM events WHERE organiser_id IN (
  SELECT id FROM users WHERE email IN (
    'ops_test@venuesync.com','ops_test2@venuesync.com',
    'org_roletest@venuesync.com','test_1797143708823@test.com'
  )
);
DELETE FROM users WHERE email IN (
  'ops_test@venuesync.com','ops_test2@venuesync.com',
  'org_roletest@venuesync.com','test_1797143708823@test.com'
);

-- ─── DEMO EVENTS (various statuses) ──────────────────────────────────────────
INSERT INTO events (
  id, title, description, organiser_id, space_id, layout_id,
  starts_at, ends_at, setup_minutes, teardown_minutes,
  expected_attendance, status, recurrence
) VALUES
  -- 1. APPROVED + PUBLISHED — upcoming concert (10 days from now)
  (
    '00000000-0000-0000-0003-000000000001',
    'Summer Rock Festival',
    'Annual rock music festival featuring top local and international bands. Three stages, 20+ acts across a single unforgettable evening.',
    '00000000-0000-0000-0001-000000000002',
    '00000000-0000-0000-0000-000000000001',
    (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Concert'),
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '10 days')::timestamptz,
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '10 days' + INTERVAL '6 hours')::timestamptz,
    120, 90, 15000, 'approved', 'none'
  ),
  -- 2. SUBMITTED — awaiting approval (20 days from now)
  (
    '00000000-0000-0000-0003-000000000002',
    'Corporate Leadership Summit 2025',
    'Annual leadership conference for senior executives across the region. Keynote speakers, workshops and networking sessions.',
    '00000000-0000-0000-0001-000000000002',
    '00000000-0000-0000-0000-000000000001',
    (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Conference'),
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '20 days')::timestamptz,
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '20 days' + INTERVAL '8 hours')::timestamptz,
    60, 60, 4500, 'submitted', 'none'
  ),
  -- 3. DRAFT — not yet submitted
  (
    '00000000-0000-0000-0003-000000000003',
    'Basketball Championship Finals',
    'Regional basketball championship final match. Live commentary, halftime shows and fan zones.',
    '00000000-0000-0000-0001-000000000002',
    '00000000-0000-0000-0000-000000000001',
    (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Basketball'),
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '35 days')::timestamptz,
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '35 days' + INTERVAL '4 hours')::timestamptz,
    90, 60, 10000, 'draft', 'none'
  ),
  -- 4. CHANGES_REQUESTED — ops asked for edits
  (
    '00000000-0000-0000-0003-000000000004',
    'Tech Expo 2025',
    'Technology exhibition showcasing innovations from 50+ companies. Product demos, investor pitches, networking.',
    '00000000-0000-0000-0001-000000000002',
    '00000000-0000-0000-0000-000000000002',
    (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000002' AND name = 'Open Exhibition'),
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '25 days')::timestamptz,
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '27 days')::timestamptz,
    120, 120, 2500, 'changes_requested', 'none'
  ),
  -- 5. APPROVED + PUBLISHED — boxing night (15 days)
  (
    '00000000-0000-0000-0003-000000000005',
    'International Boxing Night',
    'World-class boxing event featuring championship bouts. VIP ringside seating available.',
    '00000000-0000-0000-0001-000000000002',
    '00000000-0000-0000-0000-000000000001',
    (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Boxing/MMA'),
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '15 days')::timestamptz,
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '15 days' + INTERVAL '5 hours')::timestamptz,
    90, 60, 7500, 'approved', 'none'
  ),
  -- 6. REJECTED — attendance exceeds safe capacity
  (
    '00000000-0000-0000-0003-000000000006',
    'Outdoor Music Festival',
    'Open-air music festival — rejected due to venue constraints.',
    '00000000-0000-0000-0001-000000000002',
    '00000000-0000-0000-0000-000000000001',
    (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Concert'),
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '30 days')::timestamptz,
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '30 days' + INTERVAL '8 hours')::timestamptz,
    120, 90, 17000, 'rejected', 'none'
  ),
  -- 7. COMPLETED — past event (30 days ago)
  (
    '00000000-0000-0000-0003-000000000007',
    'New Year Gala Concert',
    'Spectacular New Year celebration concert with fireworks and live performances.',
    '00000000-0000-0000-0001-000000000002',
    '00000000-0000-0000-0000-000000000001',
    (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000001' AND name = 'Concert'),
    (NOW() AT TIME ZONE 'Asia/Dubai' - INTERVAL '30 days')::timestamptz,
    (NOW() AT TIME ZONE 'Asia/Dubai' - INTERVAL '30 days' + INTERVAL '5 hours')::timestamptz,
    120, 90, 16000, 'completed', 'none'
  ),
  -- 8. SUBMITTED — from ops user (28 days)
  (
    '00000000-0000-0000-0003-000000000008',
    'Nectar Arena Trade Fair',
    'Annual trade fair connecting local businesses with international buyers.',
    '00000000-0000-0000-0001-000000000003',
    '00000000-0000-0000-0000-000000000002',
    (SELECT id FROM layouts WHERE space_id = '00000000-0000-0000-0000-000000000002' AND name = 'Open Exhibition'),
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '28 days')::timestamptz,
    (NOW() AT TIME ZONE 'Asia/Dubai' + INTERVAL '30 days')::timestamptz,
    120, 90, 2800, 'submitted', 'none'
  )
ON CONFLICT (id) DO UPDATE SET
  title               = EXCLUDED.title,
  description         = EXCLUDED.description,
  organiser_id        = EXCLUDED.organiser_id,
  space_id            = EXCLUDED.space_id,
  layout_id           = EXCLUDED.layout_id,
  starts_at           = EXCLUDED.starts_at,
  ends_at             = EXCLUDED.ends_at,
  setup_minutes       = EXCLUDED.setup_minutes,
  teardown_minutes    = EXCLUDED.teardown_minutes,
  expected_attendance = EXCLUDED.expected_attendance,
  status              = EXCLUDED.status,
  recurrence          = EXCLUDED.recurrence;

-- ─── EVENT RESOURCES for demo events ─────────────────────────────────────────
INSERT INTO event_resources (event_id, resource_id, quantity)
SELECT '00000000-0000-0000-0003-000000000001', id, 15 FROM resources WHERE name = 'Security Staff' LIMIT 1
ON CONFLICT DO NOTHING;
INSERT INTO event_resources (event_id, resource_id, quantity)
SELECT '00000000-0000-0000-0003-000000000001', id, 4  FROM resources WHERE name = 'Medical Team' LIMIT 1
ON CONFLICT DO NOTHING;
INSERT INTO event_resources (event_id, resource_id, quantity)
SELECT '00000000-0000-0000-0003-000000000001', id, 8  FROM resources WHERE name = 'Sound Systems' LIMIT 1
ON CONFLICT DO NOTHING;
INSERT INTO event_resources (event_id, resource_id, quantity)
SELECT '00000000-0000-0000-0003-000000000005', id, 10 FROM resources WHERE name = 'Security Staff' LIMIT 1
ON CONFLICT DO NOTHING;
INSERT INTO event_resources (event_id, resource_id, quantity)
SELECT '00000000-0000-0000-0003-000000000005', id, 3  FROM resources WHERE name = 'Medical Team' LIMIT 1
ON CONFLICT DO NOTHING;

-- ─── AUDIT LOG ────────────────────────────────────────────────────────────────
DELETE FROM event_audit_log WHERE event_id IN (
  '00000000-0000-0000-0003-000000000001',
  '00000000-0000-0000-0003-000000000002',
  '00000000-0000-0000-0003-000000000003',
  '00000000-0000-0000-0003-000000000004',
  '00000000-0000-0000-0003-000000000005',
  '00000000-0000-0000-0003-000000000006',
  '00000000-0000-0000-0003-000000000007',
  '00000000-0000-0000-0003-000000000008'
);
INSERT INTO event_audit_log (event_id, actor_id, action, old_status, new_status, notes) VALUES
  ('00000000-0000-0000-0003-000000000001', '00000000-0000-0000-0001-000000000002', 'created',         NULL,        'draft',             NULL),
  ('00000000-0000-0000-0003-000000000001', '00000000-0000-0000-0001-000000000002', 'submitted',       'draft',     'submitted',         NULL),
  ('00000000-0000-0000-0003-000000000001', '00000000-0000-0000-0001-000000000001', 'approve',         'submitted', 'approved',          'Great event — approved. Please ensure security briefing is complete 24h before the event.'),
  ('00000000-0000-0000-0003-000000000002', '00000000-0000-0000-0001-000000000002', 'created',         NULL,        'draft',             NULL),
  ('00000000-0000-0000-0003-000000000002', '00000000-0000-0000-0001-000000000002', 'submitted',       'draft',     'submitted',         NULL),
  ('00000000-0000-0000-0003-000000000003', '00000000-0000-0000-0001-000000000002', 'created',         NULL,        'draft',             NULL),
  ('00000000-0000-0000-0003-000000000004', '00000000-0000-0000-0001-000000000002', 'created',         NULL,        'draft',             NULL),
  ('00000000-0000-0000-0003-000000000004', '00000000-0000-0000-0001-000000000002', 'submitted',       'draft',     'submitted',         NULL),
  ('00000000-0000-0000-0003-000000000004', '00000000-0000-0000-0001-000000000001', 'request_changes', 'submitted', 'changes_requested', 'Please reduce setup time to 60 min and confirm exact attendance figures. Also check parking plan for exhibitor vehicles.'),
  ('00000000-0000-0000-0003-000000000005', '00000000-0000-0000-0001-000000000002', 'created',         NULL,        'draft',             NULL),
  ('00000000-0000-0000-0003-000000000005', '00000000-0000-0000-0001-000000000002', 'submitted',       'draft',     'submitted',         NULL),
  ('00000000-0000-0000-0003-000000000005', '00000000-0000-0000-0001-000000000001', 'approve',         'submitted', 'approved',          'Approved. Ringside medical team must be present. Gate 3 reserved for VIP access.'),
  ('00000000-0000-0000-0003-000000000006', '00000000-0000-0000-0001-000000000002', 'created',         NULL,        'draft',             NULL),
  ('00000000-0000-0000-0003-000000000006', '00000000-0000-0000-0001-000000000002', 'submitted',       'draft',     'submitted',         NULL),
  ('00000000-0000-0000-0003-000000000006', '00000000-0000-0000-0001-000000000001', 'reject',          'submitted', 'rejected',          'Attendance of 17,000 exceeds the Concert layout safe capacity. Please reduce expected attendance or switch to a different layout configuration.'),
  ('00000000-0000-0000-0003-000000000007', '00000000-0000-0000-0001-000000000002', 'created',         NULL,        'draft',             NULL),
  ('00000000-0000-0000-0003-000000000007', '00000000-0000-0000-0001-000000000002', 'submitted',       'draft',     'submitted',         NULL),
  ('00000000-0000-0000-0003-000000000007', '00000000-0000-0000-0001-000000000001', 'approve',         'submitted', 'approved',          'Approved. Excellent event. All resources confirmed.'),
  ('00000000-0000-0000-0003-000000000007', '00000000-0000-0000-0001-000000000001', 'completed',       'approved',  'completed',         'Event completed successfully. Attendance: ~15,800. No incidents.'),
  ('00000000-0000-0000-0003-000000000008', '00000000-0000-0000-0001-000000000003', 'created',         NULL,        'draft',             NULL),
  ('00000000-0000-0000-0003-000000000008', '00000000-0000-0000-0001-000000000003', 'submitted',       'draft',     'submitted',         NULL);

-- ─── PUBLISH approved events to public listing ────────────────────────────────
UPDATE events SET
  is_public              = TRUE,
  published_summary      = 'The biggest rock festival of the summer returns to Nectar Arena!',
  published_announcement = 'Get ready for an electrifying night of rock music featuring the best local and international bands. Summer Rock Festival is back at Nectar Arena for one night only! Doors open 2 hours before showtime. Strictly 16+. No outside food or beverages.'
WHERE id = '00000000-0000-0000-0003-000000000001';

UPDATE events SET
  is_public              = TRUE,
  published_summary      = 'World-class boxing championship night at Nectar Arena.',
  published_announcement = 'Join us for an unforgettable evening of championship boxing at Nectar Arena. Featuring top-ranked fighters competing for regional titles. Gates open 2 hours before the first bout. VIP ringside packages available — book through the arena box office.'
WHERE id = '00000000-0000-0000-0003-000000000005';
