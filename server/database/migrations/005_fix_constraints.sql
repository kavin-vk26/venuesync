-- Migration 005: Fix event_space_requests attendance constraint
-- Parking zones send attendance=0, which violated CHECK (expected_attendance > 0).
-- Change to >= 0 to allow parking-only requests.
ALTER TABLE event_space_requests
  DROP CONSTRAINT IF EXISTS event_space_requests_expected_attendance_check;

ALTER TABLE event_space_requests
  ADD CONSTRAINT event_space_requests_expected_attendance_check
  CHECK (expected_attendance >= 0);
