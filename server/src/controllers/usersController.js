const pool = require('../config/database');
const bcrypt = require('bcryptjs');
const { success, error } = require('../utils/response');

async function listUsers(req, res, next) {
  try {
    const { role } = req.query;
    const { rows } = await pool.query(
      `SELECT u.id, u.email, u.name, u.role, u.timezone, u.is_active, u.created_at,
              COALESCE(
                json_agg(json_build_object('space_id', maa.space_id, 'space_name', s.name))
                FILTER (WHERE maa.space_id IS NOT NULL AND maa.is_active = TRUE),
                '[]'
              ) AS assigned_areas
       FROM users u
       LEFT JOIN manager_area_assignments maa ON maa.manager_id = u.id AND maa.is_active = TRUE
       LEFT JOIN spaces s ON s.id = maa.space_id
       ${role ? 'WHERE u.role = $1' : ''}
       GROUP BY u.id
       ORDER BY u.name`,
      role ? [role] : []
    );
    return success(res, rows);
  } catch (err) { return next(err); }
}

async function createUser(req, res, next) {
  try {
    const { email, password, name, role } = req.body;
    if (!email || !password || !name || !role) {
      return error(res, 'email, password, name and role are required', 400);
    }
    // Admin can create any role except another admin for safety
    const allowedRoles = ['organiser', 'operations_manager'];
    if (!allowedRoles.includes(role)) return error(res, 'Role must be organiser or operations_manager', 400);

    const hash = await bcrypt.hash(password, 12);
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, name, role, is_active, created_at`,
      [email.toLowerCase(), hash, name, role]
    );
    return success(res, rows[0], 201);
  } catch (err) {
    if (err.code === '23505') return error(res, 'Email already in use', 409);
    return next(err);
  }
}

async function updateUser(req, res, next) {
  try {
    const { name, role, timezone, is_active } = req.body;
    const { rows } = await pool.query(
      `UPDATE users SET
         name = COALESCE($1, name),
         role = COALESCE($2, role),
         timezone = COALESCE($3, timezone),
         is_active = COALESCE($4, is_active)
       WHERE id = $5
       RETURNING id, email, name, role, timezone, is_active`,
      [name, role, timezone, is_active, req.params.id]
    );
    if (!rows[0]) return error(res, 'User not found', 404);
    return success(res, rows[0]);
  } catch (err) { return next(err); }
}

module.exports = { listUsers, createUser, updateUser };
