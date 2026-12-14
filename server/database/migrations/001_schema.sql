-- Enable pgcrypto for gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ─── ENUMS ───────────────────────────────────────────────────────────────────
CREATE TYPE user_role AS ENUM ('admin', 'organiser', 'operations_manager', 'public');
CREATE TYPE event_status AS ENUM ('draft', 'submitted', 'approved', 'rejected', 'changes_requested', 'completed', 'cancelled');
CREATE TYPE resource_type AS ENUM ('staff', 'equipment');
CREATE TYPE recurrence_type AS ENUM ('none', 'daily', 'weekly', 'monthly');

-- ─── USERS ───────────────────────────────────────────────────────────────────
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT,                        -- NULL for OAuth-only accounts
  name          TEXT NOT NULL,
  role          user_role NOT NULL DEFAULT 'organiser',
  oauth_provider TEXT,                       -- 'google'
  oauth_id       TEXT,
  timezone       TEXT NOT NULL DEFAULT 'Asia/Dubai',  -- UTC+4
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX users_oauth_idx ON users (oauth_provider, oauth_id)
  WHERE oauth_provider IS NOT NULL;

-- ─── REFRESH TOKENS ──────────────────────────────────────────────────────────
CREATE TABLE refresh_tokens (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── SPACES ──────────────────────────────────────────────────────────────────
CREATE TABLE spaces (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT NOT NULL UNIQUE,
  description  TEXT,
  -- opening hours stored as TIME in venue timezone (UTC+4)
  opens_at     TIME NOT NULL DEFAULT '06:00',
  closes_at    TIME NOT NULL DEFAULT '23:59',
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── LAYOUTS ─────────────────────────────────────────────────────────────────
CREATE TABLE layouts (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id   UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,               -- 'Concert', 'Basketball', 'Exhibition'
  capacity   INT NOT NULL CHECK (capacity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (space_id, name)
);

-- ─── RESOURCES ───────────────────────────────────────────────────────────────
CREATE TABLE resources (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL UNIQUE,
  type          resource_type NOT NULL,
  total_quantity INT NOT NULL CHECK (total_quantity > 0),
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── EVENTS ──────────────────────────────────────────────────────────────────
CREATE TABLE events (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title               TEXT NOT NULL,
  description         TEXT,
  organiser_id        UUID NOT NULL REFERENCES users(id),
  space_id            UUID NOT NULL REFERENCES spaces(id),
  layout_id           UUID NOT NULL REFERENCES layouts(id),
  -- All times stored in UTC; venue is UTC+4
  starts_at           TIMESTAMPTZ NOT NULL,
  ends_at             TIMESTAMPTZ NOT NULL,
  setup_minutes       INT NOT NULL DEFAULT 60  CHECK (setup_minutes >= 0),
  teardown_minutes    INT NOT NULL DEFAULT 60  CHECK (teardown_minutes >= 0),
  expected_attendance INT NOT NULL CHECK (expected_attendance > 0),
  status              event_status NOT NULL DEFAULT 'draft',
  -- Recurrence
  recurrence          recurrence_type NOT NULL DEFAULT 'none',
  recurrence_end_date DATE,
  parent_event_id     UUID REFERENCES events(id) ON DELETE CASCADE,
  -- AI-generated fields (require human approval before publish)
  ai_summary          TEXT,
  ai_announcement     TEXT,
  published_summary   TEXT,
  published_announcement TEXT,
  -- Approval workflow
  reviewed_by         UUID REFERENCES users(id),
  reviewed_at         TIMESTAMPTZ,
  review_notes        TEXT,
  -- Public listing
  is_public           BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ends_after_starts CHECK (ends_at > starts_at),
  CONSTRAINT recurrence_end_required CHECK (
    recurrence = 'none' OR recurrence_end_date IS NOT NULL
  )
);

-- ─── EVENT RESOURCES ─────────────────────────────────────────────────────────
CREATE TABLE event_resources (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id    UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  resource_id UUID NOT NULL REFERENCES resources(id),
  quantity    INT NOT NULL CHECK (quantity > 0),
  UNIQUE (event_id, resource_id)
);

-- ─── AUDIT LOG ───────────────────────────────────────────────────────────────
CREATE TABLE event_audit_log (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id   UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  actor_id   UUID REFERENCES users(id),
  action     TEXT NOT NULL,
  old_status event_status,
  new_status event_status,
  notes      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── INDEXES ─────────────────────────────────────────────────────────────────
-- Clash detection: find events overlapping a time window for a space
CREATE INDEX events_space_time_idx ON events (space_id, starts_at, ends_at)
  WHERE status = 'approved';

-- Resource availability queries
CREATE INDEX event_resources_resource_idx ON event_resources (resource_id);

-- Calendar queries
CREATE INDEX events_starts_at_idx ON events (starts_at);
CREATE INDEX events_status_idx    ON events (status);
CREATE INDEX events_organiser_idx ON events (organiser_id);

-- ─── updated_at TRIGGER ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;

CREATE TRIGGER users_updated_at  BEFORE UPDATE ON users  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER events_updated_at BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION set_updated_at();
