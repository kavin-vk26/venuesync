const bcrypt = require('bcryptjs');
const pool = require('../config/database');
const { issueAccessToken, issueRefreshToken, rotateRefreshToken, revokeRefreshToken } = require('../services/tokenService');
const { success, error } = require('../utils/response');

async function register(req, res, next) {
  try {
    const { email, password, name, role } = req.body;
    // Self-registration is always organiser; admins assign privileged roles via /api/users/:id
    const userRole = 'organiser';

    const hash = await bcrypt.hash(password, 12);
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, name, role`,
      [email.toLowerCase(), hash, name, userRole]
    );
    const user = rows[0];
    const accessToken  = issueAccessToken(user);
    const refreshToken = await issueRefreshToken(user.id);
    return success(res, { user, accessToken, refreshToken }, 201);
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const { rows } = await pool.query(
      'SELECT id, email, name, role, password_hash, is_active FROM users WHERE email = $1',
      [email.toLowerCase()]
    );
    const user = rows[0];
    if (!user || !user.is_active) return error(res, 'Invalid credentials', 401);
    if (!user.password_hash)      return error(res, 'Use OAuth to sign in', 400);

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return error(res, 'Invalid credentials', 401);

    const accessToken  = issueAccessToken(user);
    const refreshToken = await issueRefreshToken(user.id);
    const { password_hash, ...safeUser } = user;
    return success(res, { user: safeUser, accessToken, refreshToken });
  } catch (err) {
    return next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return error(res, 'Refresh token required', 400);

    const userId = await rotateRefreshToken(refreshToken);
    if (!userId) return error(res, 'Invalid or expired refresh token', 401);

    const { rows } = await pool.query(
      'SELECT id, email, name, role FROM users WHERE id = $1 AND is_active = TRUE',
      [userId]
    );
    if (!rows[0]) return error(res, 'User not found', 401);

    const accessToken    = issueAccessToken(rows[0]);
    const newRefreshToken = await issueRefreshToken(userId);
    return success(res, { accessToken, refreshToken: newRefreshToken });
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    const { refreshToken } = req.body;
    if (refreshToken) await revokeRefreshToken(refreshToken);
    return success(res, { message: 'Logged out' });
  } catch (err) {
    return next(err);
  }
}

async function googleCallback(req, res) {
  const user = req.user;
  const accessToken  = issueAccessToken(user);
  const refreshToken = await issueRefreshToken(user.id);
  // Redirect to the login page which handles ?accessToken= in the URL
  const base = process.env.FRONTEND_URL || 'http://127.0.0.1:5500';
  return res.redirect(`${base}/pages/login.html?accessToken=${accessToken}&refreshToken=${refreshToken}`);
}

async function me(req, res) {
  return success(res, req.user);
}

module.exports = { register, login, refresh, logout, googleCallback, me };
