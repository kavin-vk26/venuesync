-- ─── SPACES ──────────────────────────────────────────────────────────────────
INSERT INTO spaces (id, name, description, opens_at, closes_at) VALUES
  ('00000000-0000-0000-0000-000000000001', 'Main Arena',        'Primary indoor arena floor',          '06:00', '23:59'),
  ('00000000-0000-0000-0000-000000000002', 'Exhibition Hall',   'Multi-purpose exhibition space',      '07:00', '22:00'),
  ('00000000-0000-0000-0000-000000000003', 'Hospitality Suite A','Premium hospitality suite, east wing','08:00', '23:00'),
  ('00000000-0000-0000-0000-000000000004', 'Hospitality Suite B','Premium hospitality suite, west wing','08:00', '23:00'),
  ('00000000-0000-0000-0000-000000000005', 'Parking Zone North','North outdoor parking area',          '05:00', '23:59'),
  ('00000000-0000-0000-0000-000000000006', 'Parking Zone South','South outdoor parking area',          '05:00', '23:59');

-- ─── LAYOUTS ─────────────────────────────────────────────────────────────────
INSERT INTO layouts (space_id, name, capacity) VALUES
  -- Main Arena
  ('00000000-0000-0000-0000-000000000001', 'Concert',           18000),
  ('00000000-0000-0000-0000-000000000001', 'Basketball',        12000),
  ('00000000-0000-0000-0000-000000000001', 'Ice Hockey',        11000),
  ('00000000-0000-0000-0000-000000000001', 'Boxing/MMA',         8000),
  ('00000000-0000-0000-0000-000000000001', 'Conference',         5000),
  -- Exhibition Hall
  ('00000000-0000-0000-0000-000000000002', 'Open Exhibition',    3000),
  ('00000000-0000-0000-0000-000000000002', 'Banquet',            1200),
  ('00000000-0000-0000-0000-000000000002', 'Theatre',            2000),
  -- Hospitality Suite A
  ('00000000-0000-0000-0000-000000000003', 'Boardroom',           50),
  ('00000000-0000-0000-0000-000000000003', 'Reception',          200),
  -- Hospitality Suite B
  ('00000000-0000-0000-0000-000000000004', 'Boardroom',           50),
  ('00000000-0000-0000-0000-000000000004', 'Reception',          200),
  -- Parking zones (capacity = vehicle spaces)
  ('00000000-0000-0000-0000-000000000005', 'Standard',          1500),
  ('00000000-0000-0000-0000-000000000006', 'Standard',          1500);

-- ─── RESOURCES ───────────────────────────────────────────────────────────────
INSERT INTO resources (name, type, total_quantity) VALUES
  -- Staff teams
  ('Security Team',        'staff',     50),
  ('Cleaning Team',        'staff',     30),
  ('Medical Team',         'staff',     10),
  ('Event Stewards',       'staff',    100),
  ('Technical Crew',       'staff',     20),
  -- Equipment
  ('LED Screen (Large)',   'equipment',  8),
  ('LED Screen (Small)',   'equipment', 20),
  ('Sound System (Main)',  'equipment',  4),
  ('Sound System (Stage)', 'equipment',  8),
  ('Crowd Barriers',       'equipment', 500),
  ('Stage Platform',       'equipment',  6),
  ('Lighting Rig',         'equipment', 10);

-- ─── ADMIN USER (password: Admin@1234) ───────────────────────────────────────
INSERT INTO users (id, email, password_hash, name, role) VALUES
  (
    '00000000-0000-0000-0001-000000000001',
    'admin@venuesync.com',
    '$2b$12$uOA.bFr3u1KD5Fx9zbEDqOzKpYc/PE7URHECZVdwe2Jf9F.SrcHYG',
    'System Admin',
    'admin'
  );
