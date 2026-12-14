const pool = require('../config/database');
const { success, error } = require('../utils/response');
const { suggestSlots, estimateResources, generateAnnouncement } = require('../services/aiService');
const { suggestFreeSlots } = require('../utils/clashDetection');

// POST /api/ai/suggest-slots
async function suggestSlotsHandler(req, res, next) {
  try {
    const { space_id, starts_at, ends_at, setup_minutes = 60, teardown_minutes = 60 } = req.body;
    if (!space_id || !starts_at || !ends_at) {
      return error(res, 'space_id, starts_at and ends_at are required', 400);
    }

    const { rows: [space] } = await pool.query('SELECT name FROM spaces WHERE id = $1', [space_id]);
    if (!space) return error(res, 'Space not found', 404);

    const durationMinutes = Math.round((new Date(ends_at) - new Date(starts_at)) / 60000);
    const slots = await suggestFreeSlots(space_id, starts_at, durationMinutes, setup_minutes, teardown_minutes);

    if (!slots.length) return error(res, 'No free slots found in the next 90 days', 404);

    const result = await suggestSlots(space.name, starts_at, durationMinutes, slots);
    return success(res, result);
  } catch (err) { return next(err); }
}

// POST /api/ai/estimate-resources
async function estimateResourcesHandler(req, res, next) {
  try {
    const { event_type, expected_attendance, starts_at, ends_at } = req.body;
    if (!event_type || !expected_attendance) {
      return error(res, 'event_type and expected_attendance are required', 400);
    }

    const durationMinutes = starts_at && ends_at
      ? Math.round((new Date(ends_at) - new Date(starts_at)) / 60000)
      : 180;

    const { rows: resources } = await pool.query(
      'SELECT name, type, total_quantity FROM resources WHERE is_active = TRUE ORDER BY type, name'
    );

    const result = await estimateResources(event_type, expected_attendance, durationMinutes, resources);
    return success(res, result);
  } catch (err) { return next(err); }
}

// POST /api/ai/generate-announcement/:eventId
async function generateAnnouncementHandler(req, res, next) {
  try {
    const { rows: [event] } = await pool.query(
      `SELECT e.*, s.name AS space_name, l.name AS layout_name, l.capacity AS layout_capacity
       FROM events e
       JOIN spaces s  ON s.id = e.space_id
       JOIN layouts l ON l.id = e.layout_id
       WHERE e.id = $1`,
      [req.params.eventId]
    );
    if (!event) return error(res, 'Event not found', 404);
    if (event.status !== 'approved') return error(res, 'Only approved events can have announcements generated', 400);

    const result = await generateAnnouncement(event);

    // Save AI suggestions back to event (not published until human approves)
    await pool.query(
      'UPDATE events SET ai_summary = $1, ai_announcement = $2 WHERE id = $3',
      [result.summary, result.announcement, event.id]
    );

    return success(res, {
      ...result,
      note: 'AI suggestions saved. Use POST /api/events/:id/publish to review and publish.',
    });
  } catch (err) { return next(err); }
}

module.exports = { suggestSlotsHandler, estimateResourcesHandler, generateAnnouncementHandler };
