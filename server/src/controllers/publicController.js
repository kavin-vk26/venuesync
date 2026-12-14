const pool = require('../config/database');
const { success } = require('../utils/response');

async function listPublicEvents(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT e.id, e.title, e.published_summary, e.published_announcement,
              e.poster_url,
              e.starts_at, e.ends_at, s.name AS space, l.name AS layout, l.capacity
       FROM events e
       JOIN spaces s  ON s.id = e.space_id
       JOIN layouts l ON l.id = e.layout_id
       WHERE e.is_public = TRUE
         AND e.status = 'approved'
         AND e.ends_at > NOW()
       ORDER BY e.starts_at`
    );
    return success(res, rows);
  } catch (err) { return next(err); }
}

module.exports = { listPublicEvents };
