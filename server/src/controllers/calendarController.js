const pool = require('../config/database');
const { success, error } = require('../utils/response');

// GET /api/calendar?view=day|week|month&date=2025-01-15&space_id=...&resource_id=...
async function getCalendar(req, res, next) {
  try {
    const { view = 'week', date, space_id, resource_id } = req.query;
    if (!date) return error(res, 'date is required (YYYY-MM-DD)', 400);

    const d = new Date(date);
    let from, to;

    if (view === 'day') {
      from = new Date(d); from.setUTCHours(0, 0, 0, 0);
      to   = new Date(d); to.setUTCHours(23, 59, 59, 999);
    } else if (view === 'week') {
      const day = d.getUTCDay();
      from = new Date(d); from.setUTCDate(d.getUTCDate() - day); from.setUTCHours(0, 0, 0, 0);
      to   = new Date(from); to.setUTCDate(from.getUTCDate() + 6); to.setUTCHours(23, 59, 59, 999);
    } else if (view === 'month') {
      from = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
      to   = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 23, 59, 59, 999));
    } else {
      return error(res, 'view must be day, week, or month', 400);
    }

    // Show events that overlap the window in any way:
    // event starts before window ends AND event ends after window starts
    const conditions = [
      `e.starts_at < $2`,   // event starts before window end
      `e.ends_at   > $1`,   // event ends after window start
      `e.status NOT IN ('cancelled', 'rejected')`,
    ];
    const params = [from.toISOString(), to.toISOString()];

    if (space_id)    { params.push(space_id);    conditions.push(`e.space_id = $${params.length}`); }
    if (resource_id) { params.push(resource_id); conditions.push(`er.resource_id = $${params.length}`); }

    const { rows } = await pool.query(
      `SELECT e.id, e.title, e.status, e.starts_at, e.ends_at,
              e.setup_minutes, e.teardown_minutes, e.is_public,
              s.name AS space_name, l.name AS layout_name,
              u.name AS organiser_name
       FROM events e
       JOIN spaces s  ON s.id = e.space_id
       JOIN layouts l ON l.id = e.layout_id
       JOIN users u   ON u.id = e.organiser_id
       ${resource_id ? 'JOIN event_resources er ON er.event_id = e.id' : ''}
       WHERE ${conditions.join(' AND ')}
       ORDER BY e.starts_at`,
      params
    );
    return success(res, { view, from: from.toISOString(), to: to.toISOString(), events: rows });
  } catch (err) { return next(err); }
}

module.exports = { getCalendar };
