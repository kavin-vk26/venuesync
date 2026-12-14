const pool = require('../config/database');
const { success } = require('../utils/response');

async function getOrganiserDashboard(req, res, next) {
  try {
    const uid = req.user.id;
    const [counts, recent, feedback] = await Promise.all([
      pool.query(
        `SELECT status, COUNT(*) AS count FROM events WHERE organiser_id = $1 GROUP BY status`,
        [uid]
      ),
      pool.query(
        `SELECT e.id, e.title, e.status, e.starts_at, e.ends_at, s.name AS space
         FROM events e JOIN spaces s ON s.id = e.space_id
         WHERE e.organiser_id = $1 ORDER BY e.updated_at DESC LIMIT 8`,
        [uid]
      ),
      pool.query(
        `SELECT al.notes, al.action, al.created_at, e.title
         FROM event_audit_log al
         JOIN events e ON e.id = al.event_id
         WHERE e.organiser_id = $1 AND al.notes IS NOT NULL
         ORDER BY al.created_at DESC LIMIT 5`,
        [uid]
      ),
    ]);
    const byStatus = {};
    counts.rows.forEach(r => { byStatus[r.status] = parseInt(r.count); });
    return success(res, { by_status: byStatus, recent_events: recent.rows, recent_feedback: feedback.rows });
  } catch (err) { return next(err); }
}

async function getDashboard(req, res, next) {
  try {
    const today = new Date();
    const weekStart = new Date(today); weekStart.setUTCHours(0,0,0,0);
    const weekEnd   = new Date(weekStart); weekEnd.setUTCDate(weekStart.getUTCDate() + 7);

    const isOps = req.user.role === 'operations_manager';
    let assignedSpaceIds = null;

    if (isOps) {
      const { rows: areas } = await pool.query(
        `SELECT space_id FROM manager_area_assignments
         WHERE manager_id = $1 AND is_active = TRUE`,
        [req.user.id]
      );
      if (areas.length) {
        assignedSpaceIds = areas.map(a => a.space_id);
      }
      // If ops manager has no areas assigned, return empty dashboard instead of crashing
      if (!assignedSpaceIds) {
        return success(res, {
          pending_approvals:   [],
          upcoming_events:     [],
          space_utilisation:   [],
          resource_load_today: [],
          assigned_areas:      [],
          no_areas_message:    'No areas assigned yet. Ask an admin to assign you to arena spaces.',
        });
      }
    }

    // Build queries with safe, non-conflicting parameter numbering
    const pendingRows = assignedSpaceIds
      ? await pool.query(
          `SELECT e.id, e.title, e.starts_at, e.ends_at, u.name AS organiser, s.name AS space
           FROM events e
           JOIN users u  ON u.id = e.organiser_id
           JOIN spaces s ON s.id = e.space_id
           WHERE e.status = 'submitted'
             AND (e.space_id = ANY($1::uuid[])
                  OR EXISTS (
                    SELECT 1 FROM event_space_requests esr2
                    WHERE esr2.event_id = e.id
                      AND esr2.space_id = ANY($1::uuid[])
                  ))
           ORDER BY e.starts_at LIMIT 20`,
          [assignedSpaceIds]
        )
      : await pool.query(
          `SELECT e.id, e.title, e.starts_at, e.ends_at, u.name AS organiser, s.name AS space
           FROM events e
           JOIN users u  ON u.id = e.organiser_id
           JOIN spaces s ON s.id = e.space_id
           WHERE e.status = 'submitted'
           ORDER BY e.starts_at LIMIT 20`
        );

    const upcomingRows = assignedSpaceIds
      ? await pool.query(
          `SELECT e.id, e.title, e.starts_at, e.ends_at, s.name AS space, l.name AS layout
           FROM events e
           JOIN spaces s  ON s.id = e.space_id
           JOIN layouts l ON l.id = e.layout_id
           WHERE e.status = 'approved'
             AND e.starts_at BETWEEN $1 AND $2
             AND (e.space_id = ANY($3::uuid[])
                  OR EXISTS (
                    SELECT 1 FROM event_space_requests esr2
                    WHERE esr2.event_id = e.id
                      AND esr2.space_id = ANY($3::uuid[])
                  ))
           ORDER BY e.starts_at LIMIT 20`,
          [weekStart.toISOString(), weekEnd.toISOString(), assignedSpaceIds]
        )
      : await pool.query(
          `SELECT e.id, e.title, e.starts_at, e.ends_at, s.name AS space, l.name AS layout
           FROM events e
           JOIN spaces s  ON s.id = e.space_id
           JOIN layouts l ON l.id = e.layout_id
           WHERE e.status = 'approved'
             AND e.starts_at BETWEEN $1 AND $2
           ORDER BY e.starts_at LIMIT 20`,
          [weekStart.toISOString(), weekEnd.toISOString()]
        );

    const [utilisation, resourceLoad] = await Promise.all([
      pool.query(
        `SELECT s.name AS space,
                ROUND(100.0 * COALESCE(SUM(
                  EXTRACT(EPOCH FROM (e.ends_at - e.starts_at)) / 3600
                ), 0) / (7 * 17), 2) AS utilisation_pct
         FROM spaces s
         LEFT JOIN events e ON e.space_id = s.id
           AND e.status = 'approved'
           AND e.starts_at BETWEEN $1 AND $2
         WHERE s.is_active = TRUE
         GROUP BY s.id, s.name
         ORDER BY s.name`,
        [weekStart.toISOString(), weekEnd.toISOString()]
      ),
      pool.query(
        `SELECT r.name, r.type, r.total_quantity,
                COALESCE(SUM(er.quantity), 0) AS booked_today
         FROM resources r
         LEFT JOIN event_resources er ON er.resource_id = r.id
         LEFT JOIN events e ON e.id = er.event_id
           AND e.status = 'approved'
           AND e.starts_at::date = CURRENT_DATE
         WHERE r.is_active = TRUE
         GROUP BY r.id, r.name, r.type, r.total_quantity
         ORDER BY r.type, r.name`
      ),
    ]);

    return success(res, {
      pending_approvals:   pendingRows.rows,
      upcoming_events:     upcomingRows.rows,
      space_utilisation:   utilisation.rows,
      resource_load_today: resourceLoad.rows,
      assigned_areas:      assignedSpaceIds || null,
    });
  } catch (err) { return next(err); }
}

module.exports = { getDashboard, getOrganiserDashboard };
