const pool = require('../config/database');
const { success, error } = require('../utils/response');

// ─── SPACES ──────────────────────────────────────────────────────────────────
async function listSpaces(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT s.*, json_agg(json_build_object(
         'id', l.id, 'name', l.name, 'capacity', l.capacity, 'image_url', l.image_url
       ) ORDER BY l.capacity DESC) AS layouts
       FROM spaces s
       LEFT JOIN layouts l ON l.space_id = s.id
       WHERE s.is_active = TRUE
       GROUP BY s.id
       ORDER BY s.name`
    );
    return success(res, rows);
  } catch (err) { return next(err); }
}

async function getSpace(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT s.*, json_agg(json_build_object(
         'id', l.id, 'name', l.name, 'capacity', l.capacity
       ) ORDER BY l.capacity DESC) AS layouts
       FROM spaces s
       LEFT JOIN layouts l ON l.space_id = s.id
       WHERE s.id = $1
       GROUP BY s.id`,
      [req.params.id]
    );
    if (!rows[0]) return error(res, 'Space not found', 404);
    return success(res, rows[0]);
  } catch (err) { return next(err); }
}

async function createSpace(req, res, next) {
  try {
    const { name, description, opens_at, closes_at } = req.body;
    const { rows } = await pool.query(
      `INSERT INTO spaces (name, description, opens_at, closes_at)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [name, description, opens_at || '06:00', closes_at || '23:59']
    );
    return success(res, rows[0], 201);
  } catch (err) { return next(err); }
}

async function updateSpace(req, res, next) {
  try {
    const { name, description, opens_at, closes_at, is_active } = req.body;
    const { rows } = await pool.query(
      `UPDATE spaces SET
         name = COALESCE($1, name),
         description = COALESCE($2, description),
         opens_at = COALESCE($3, opens_at),
         closes_at = COALESCE($4, closes_at),
         is_active = COALESCE($5, is_active)
       WHERE id = $6 RETURNING *`,
      [name, description, opens_at, closes_at, is_active, req.params.id]
    );
    if (!rows[0]) return error(res, 'Space not found', 404);
    return success(res, rows[0]);
  } catch (err) { return next(err); }
}

// ─── LAYOUTS ─────────────────────────────────────────────────────────────────
async function createLayout(req, res, next) {
  try {
    const { name, capacity } = req.body;
    const { rows } = await pool.query(
      `INSERT INTO layouts (space_id, name, capacity) VALUES ($1, $2, $3) RETURNING *`,
      [req.params.id, name, capacity]
    );
    return success(res, rows[0], 201);
  } catch (err) { return next(err); }
}

async function updateLayout(req, res, next) {
  try {
    const { name, capacity } = req.body;
    const { rows } = await pool.query(
      `UPDATE layouts SET
         name = COALESCE($1, name),
         capacity = COALESCE($2, capacity)
       WHERE id = $3 AND space_id = $4 RETURNING *`,
      [name, capacity, req.params.layoutId, req.params.id]
    );
    if (!rows[0]) return error(res, 'Layout not found', 404);
    return success(res, rows[0]);
  } catch (err) { return next(err); }
}

async function deleteLayout(req, res, next) {
  try {
    const { rowCount } = await pool.query(
      'DELETE FROM layouts WHERE id = $1 AND space_id = $2',
      [req.params.layoutId, req.params.id]
    );
    if (!rowCount) return error(res, 'Layout not found', 404);
    return success(res, { message: 'Layout deleted' });
  } catch (err) { return next(err); }
}

module.exports = { listSpaces, getSpace, createSpace, updateSpace, createLayout, updateLayout, deleteLayout };
