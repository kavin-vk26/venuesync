-- ─── MIGRATION 002: Area-Manager Allocations, Pricing, Notifications ─────────
-- All changes are ADDITIVE. No existing tables are modified.

-- ─── MANAGER AREA ASSIGNMENTS ────────────────────────────────────────────────
-- Many-to-many: one ops manager can manage multiple spaces (areas),
-- one space can have multiple ops managers.
-- "spaces" ARE the areas — Main Arena, Exhibition Hall, etc.
CREATE TABLE IF NOT EXISTS manager_area_assignments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  manager_id  UUID NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  space_id    UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES users(id),          -- admin who made the assignment
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (manager_id, space_id)
);

CREATE INDEX maa_manager_idx ON manager_area_assignments (manager_id) WHERE is_active = TRUE;
CREATE INDEX maa_space_idx   ON manager_area_assignments (space_id)   WHERE is_active = TRUE;

-- ─── EVENT PRICING ────────────────────────────────────────────────────────────
-- Financial estimates attached to an event.
-- All fields nullable — estimates are optional and clearly labelled.
CREATE TABLE IF NOT EXISTS event_pricing (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id          UUID NOT NULL UNIQUE REFERENCES events(id) ON DELETE CASCADE,

  -- Revenue estimates (what the venue earns)
  venue_hire_fee        NUMERIC(12,2),   -- base space hire
  additional_services   NUMERIC(12,2),   -- AV, catering, etc.
  equipment_hire        NUMERIC(12,2),   -- screens, sound rigs
  estimated_revenue     NUMERIC(12,2),   -- total revenue estimate

  -- Cost estimates (what the venue spends)
  staffing_cost         NUMERIC(12,2),
  cleaning_cost         NUMERIC(12,2),
  maintenance_cost      NUMERIC(12,2),
  other_costs           NUMERIC(12,2),
  estimated_cost        NUMERIC(12,2),   -- total cost estimate

  -- Computed
  estimated_profit      NUMERIC(12,2),   -- revenue - cost
  revenue_per_hour      NUMERIC(12,2),

  -- Metadata
  currency              TEXT NOT NULL DEFAULT 'AED',
  notes                 TEXT,            -- assumptions/caveats
  is_actual             BOOLEAN NOT NULL DEFAULT FALSE,  -- FALSE = estimate
  created_by            UUID REFERENCES users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER event_pricing_updated_at
  BEFORE UPDATE ON event_pricing
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ─── NOTIFICATIONS ────────────────────────────────────────────────────────────
-- In-app notifications for status changes and important updates.
CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id    UUID REFERENCES events(id) ON DELETE SET NULL,
  type        TEXT NOT NULL,     -- 'event_submitted','event_approved','event_rejected',
                                 -- 'changes_requested','event_cancelled','event_completed'
  title       TEXT NOT NULL,
  message     TEXT NOT NULL,
  is_read     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX notifications_user_idx  ON notifications (user_id, is_read, created_at DESC);
CREATE INDEX notifications_event_idx ON notifications (event_id);
