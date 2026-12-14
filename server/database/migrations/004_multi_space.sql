-- ─── MIGRATION 004: Multi-space event requests + parking slot quantity ───────
-- An organiser can now request multiple spaces in one event request.
-- Each space sub-request tracks its own layout, attendance, setup/teardown,
-- approval status, and which ops manager reviewed it.
-- The parent events row keeps its primary space for backward compatibility.

-- ── event_space_requests ─────────────────────────────────────────────────────
-- One row per space the organiser wants for this event.
-- The first row mirrors events.space_id / events.layout_id (kept for compat).
CREATE TABLE IF NOT EXISTS event_space_requests (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id           UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  space_id           UUID NOT NULL REFERENCES spaces(id),
  layout_id          UUID NOT NULL REFERENCES layouts(id),
  expected_attendance INT  NOT NULL CHECK (expected_attendance > 0),
  setup_minutes      INT  NOT NULL DEFAULT 60 CHECK (setup_minutes >= 0),
  teardown_minutes   INT  NOT NULL DEFAULT 60 CHECK (teardown_minutes >= 0),
  -- Parking-specific: how many vehicle spaces are needed
  parking_spaces_requested INT,
  -- Per-space approval (independent of the parent event status)
  status             TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','approved','rejected','changes_requested')),
  reviewed_by        UUID REFERENCES users(id),
  reviewed_at        TIMESTAMPTZ,
  review_notes       TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, space_id)   -- one entry per space per event
);

CREATE INDEX esr_event_idx  ON event_space_requests (event_id);
CREATE INDEX esr_space_idx  ON event_space_requests (space_id);

-- ── Seed existing demo events into event_space_requests ──────────────────────
-- So existing events still work after the migration.
INSERT INTO event_space_requests (
  event_id, space_id, layout_id, expected_attendance,
  setup_minutes, teardown_minutes, status
)
SELECT
  e.id, e.space_id, e.layout_id, e.expected_attendance,
  e.setup_minutes, e.teardown_minutes,
  CASE
    WHEN e.status = 'approved'   THEN 'approved'
    WHEN e.status = 'rejected'   THEN 'rejected'
    WHEN e.status IN ('changes_requested') THEN 'changes_requested'
    ELSE 'pending'
  END
FROM events e
ON CONFLICT (event_id, space_id) DO NOTHING;
