const pool = require('../config/database');
const { success, error } = require('../utils/response');

async function listResources(req, res, next) {
  try {
    const { type } = req.query;
    const { rows } = await pool.query(
      `SELECT * FROM resources
       WHERE is_active = TRUE ${type ? 'AND type = $1' : ''}
       ORDER BY type, name`,
      type ? [type] : []
    );
    return success(res, rows);
  } catch (err) { return next(err); }
}

async function getResource(req, res, next) {
  try {
    const { rows } = await pool.query('SELECT * FROM resources WHERE id = $1', [req.params.id]);
    if (!rows[0]) return error(res, 'Resource not found', 404);
    return success(res, rows[0]);
  } catch (err) { return next(err); }
}

async function createResource(req, res, next) {
  try {
    const { name, type, total_quantity } = req.body;
    const { rows } = await pool.query(
      `INSERT INTO resources (name, type, total_quantity) VALUES ($1, $2, $3) RETURNING *`,
      [name, type, total_quantity]
    );
    return success(res, rows[0], 201);
  } catch (err) { return next(err); }
}

async function updateResource(req, res, next) {
  try {
    const { name, total_quantity, is_active } = req.body;
    const { rows } = await pool.query(
      `UPDATE resources SET
         name = COALESCE($1, name),
         total_quantity = COALESCE($2, total_quantity),
         is_active = COALESCE($3, is_active)
       WHERE id = $4 RETURNING *`,
      [name, total_quantity, is_active, req.params.id]
    );
    if (!rows[0]) return error(res, 'Resource not found', 404);
    return success(res, rows[0]);
  } catch (err) { return next(err); }
}

// Returns available quantity of a resource for a given time window
async function getAvailability(req, res, next) {
  try {
    const { starts_at, ends_at, exclude_event_id } = req.query;
    if (!starts_at || !ends_at) return error(res, 'starts_at and ends_at required', 400);

    const { rows: [resource] } = await pool.query(
      'SELECT * FROM resources WHERE id = $1', [req.params.id]
    );
    if (!resource) return error(res, 'Resource not found', 404);

    // Sum quantities booked in overlapping approved events
    const { rows: [usage] } = await pool.query(
      `SELECT COALESCE(SUM(er.quantity), 0) AS booked
       FROM event_resources er
       JOIN events e ON e.id = er.event_id
       WHERE er.resource_id = $1
         AND e.status = 'approved'
         AND ($2::timestamptz, $3::timestamptz) OVERLAPS
             (e.starts_at - (e.setup_minutes || ' minutes')::interval,
              e.ends_at   + (e.teardown_minutes || ' minutes')::interval)
         ${exclude_event_id ? 'AND e.id != $4' : ''}`,
      exclude_event_id
        ? [req.params.id, starts_at, ends_at, exclude_event_id]
        : [req.params.id, starts_at, ends_at]
    );

    return success(res, {
      resource_id:      resource.id,
      name:             resource.name,
      total_quantity:   resource.total_quantity,
      booked_quantity:  parseInt(usage.booked),
      available_quantity: resource.total_quantity - parseInt(usage.booked),
    });
  } catch (err) { return next(err); }
}

module.exports = { listResources, getResource, createResource, updateResource, getAvailability };
