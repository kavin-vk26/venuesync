const pool = require('../config/database');
const { success, error } = require('../utils/response');

// ─── LIST ALL ASSIGNMENTS (admin view) ───────────────────────────────────────
async function listAssignments(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT maa.id, maa.is_active, maa.assigned_at,
              json_build_object('id', u.id, 'name', u.name, 'email', u.email, 'is_active', u.is_active) AS manager,
              json_build_object('id', s.id, 'name', s.name) AS space,
              json_build_object('id', a.id, 'name', a.name) AS assigned_by_user
       FROM manager_area_assignments maa
       JOIN users  u ON u.id = maa.manager_id
       JOIN spaces s ON s.id = maa.space_id
       LEFT JOIN users a ON a.id = maa.assigned_by
       ORDER BY u.name, s.name`
    );
    return success(res, rows);
  } catch (err) { return next(err); }
}

// ─── GET ASSIGNMENTS FOR A SPECIFIC MANAGER ───────────────────────────────────
async function getManagerAssignments(req, res, next) {
  try {
    const managerId = req.params.managerId || req.user.id;

    // Ops managers can only query their own; admin can query anyone
    if (req.user.role === 'operations_manager' && managerId !== req.user.id) {
      return error(res, 'Forbidden', 403);
    }

    const { rows } = await pool.query(
      `SELECT maa.id, maa.is_active, maa.assigned_at,
              s.id AS space_id, s.name AS space_name,
              s.opens_at, s.closes_at,
              s.description AS space_description,
              (SELECT COUNT(*) FROM events e
               WHERE e.space_id = s.id AND e.status = 'submitted') AS pending_count,
              (SELECT COUNT(*) FROM events e
               WHERE e.space_id = s.id AND e.status = 'approved'
                 AND e.starts_at > NOW()) AS upcoming_count
       FROM manager_area_assignments maa
       JOIN spaces s ON s.id = maa.space_id
       WHERE maa.manager_id = $1 AND maa.is_active = TRUE
       ORDER BY s.name`,
      [managerId]
    );
    return success(res, rows);
  } catch (err) { return next(err); }
}

// ─── ASSIGN A MANAGER TO AN AREA ─────────────────────────────────────────────
async function assignManager(req, res, next) {
  try {
    const { manager_id, space_id } = req.body;
    if (!manager_id || !space_id) return error(res, 'manager_id and space_id are required', 400);

    // Validate manager exists and has correct role
    const { rows: [mgr] } = await pool.query(
      'SELECT id, name, role FROM users WHERE id = $1 AND is_active = TRUE',
      [manager_id]
    );
    if (!mgr) return error(res, 'Manager not found or inactive', 404);
    if (mgr.role !== 'operations_manager') return error(res, 'User must be an operations_manager', 400);

    // Validate space exists
    const { rows: [space] } = await pool.query(
      'SELECT id, name FROM spaces WHERE id = $1 AND is_active = TRUE',
      [space_id]
    );
    if (!space) return error(res, 'Space not found or inactive', 404);

    const { rows: [assignment] } = await pool.query(
      `INSERT INTO manager_area_assignments (manager_id, space_id, assigned_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (manager_id, space_id) DO UPDATE
         SET is_active = TRUE, assigned_by = $3, assigned_at = NOW()
       RETURNING *`,
      [manager_id, space_id, req.user.id]
    );

    return success(res, {
      ...assignment,
      manager_name: mgr.name,
      space_name: space.name,
    }, 201);
  } catch (err) { return next(err); }
}

// ─── REMOVE (deactivate) AN ASSIGNMENT ───────────────────────────────────────
async function removeAssignment(req, res, next) {
  try {
    const { rows: [row] } = await pool.query(
      `UPDATE manager_area_assignments SET is_active = FALSE
       WHERE id = $1 RETURNING *`,
      [req.params.id]
    );
    if (!row) return error(res, 'Assignment not found', 404);
    return success(res, { message: 'Assignment removed' });
  } catch (err) { return next(err); }
}

// ─── GET WORKLOAD SUMMARY PER MANAGER ────────────────────────────────────────
async function getWorkloadSummary(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT
         u.id, u.name, u.email, u.is_active,
         COUNT(DISTINCT maa.space_id) FILTER (WHERE maa.is_active = TRUE)   AS areas_assigned,
         COUNT(DISTINCT e.id) FILTER (WHERE e.status = 'submitted')          AS pending_reviews,
         COUNT(DISTINCT e.id) FILTER (WHERE e.status = 'approved'
                                        AND e.starts_at > NOW())             AS upcoming_events,
         COUNT(DISTINCT al.id) FILTER (WHERE al.created_at > NOW() - INTERVAL '30 days'
                                         AND al.action IN ('approve','reject','request_changes')) AS actions_last_30d
       FROM users u
       LEFT JOIN manager_area_assignments maa ON maa.manager_id = u.id AND maa.is_active = TRUE
       LEFT JOIN events e ON e.space_id = maa.space_id
       LEFT JOIN event_audit_log al ON al.actor_id = u.id
       WHERE u.role = 'operations_manager'
       GROUP BY u.id, u.name, u.email, u.is_active
       ORDER BY u.name`
    );
    return success(res, rows);
  } catch (err) { return next(err); }
}

// ─── GET AREA (SPACE) OVERVIEW for a manager ─────────────────────────────────
async function getAreaOverview(req, res, next) {
  try {
    const managerId = req.user.id;
    const spaceId   = req.params.spaceId;

    // Verify this manager is assigned to this space
    const { rows: [asgn] } = await pool.query(
      `SELECT 1 FROM manager_area_assignments
       WHERE manager_id = $1 AND space_id = $2 AND is_active = TRUE`,
      [managerId, spaceId]
    );
    if (!asgn && req.user.role !== 'admin') return error(res, 'Forbidden — not assigned to this area', 403);

    const [spaceRes, pendingRes, upcomingRes, utilizationRes] = await Promise.all([
      pool.query(
        `SELECT s.*, json_agg(json_build_object('id',l.id,'name',l.name,'capacity',l.capacity)) AS layouts
         FROM spaces s LEFT JOIN layouts l ON l.space_id = s.id
         WHERE s.id = $1 GROUP BY s.id`,
        [spaceId]
      ),
      pool.query(
        `SELECT e.id, e.title, e.starts_at, e.ends_at, e.expected_attendance, e.status,
                u.name AS organiser, l.name AS layout
         FROM events e
         JOIN users u   ON u.id = e.organiser_id
         JOIN layouts l ON l.id = e.layout_id
         WHERE e.space_id = $1 AND e.status = 'submitted'
         ORDER BY e.starts_at`,
        [spaceId]
      ),
      pool.query(
        `SELECT e.id, e.title, e.starts_at, e.ends_at, e.status, l.name AS layout
         FROM events e
         JOIN layouts l ON l.id = e.layout_id
         WHERE e.space_id = $1 AND e.status = 'approved' AND e.starts_at > NOW()
         ORDER BY e.starts_at LIMIT 10`,
        [spaceId]
      ),
      pool.query(
        `SELECT
           ROUND(100.0 * COALESCE(SUM(
             EXTRACT(EPOCH FROM (e.ends_at - e.starts_at)) / 3600
           ), 0) / (30 * 17), 2) AS utilisation_pct_30d
         FROM events e
         WHERE e.space_id = $1
           AND e.status = 'approved'
           AND e.starts_at >= NOW() - INTERVAL '30 days'`,
        [spaceId]
      ),
    ]);

    return success(res, {
      space:            spaceRes.rows[0],
      pending_requests: pendingRes.rows,
      upcoming_events:  upcomingRes.rows,
      utilisation_30d:  parseFloat(utilizationRes.rows[0]?.utilisation_pct_30d || 0),
    });
  } catch (err) { return next(err); }
}

module.exports = {
  listAssignments, getManagerAssignments, assignManager,
  removeAssignment, getWorkloadSummary, getAreaOverview,
};
