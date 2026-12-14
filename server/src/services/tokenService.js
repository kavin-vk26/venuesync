const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const pool = require('../config/database');

const ACCESS_TTL  = process.env.JWT_EXPIRES_IN || '15m';
const REFRESH_TTL_DAYS = 7;

function issueAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TTL }
  );
}

async function issueRefreshToken(userId) {
  const raw   = crypto.randomBytes(40).toString('hex');
  const hash  = crypto.createHash('sha256').update(raw).digest('hex');
  const expires = new Date(Date.now() + REFRESH_TTL_DAYS * 86400 * 1000);

  await pool.query(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, hash, expires]
  );
  return raw;
}

async function rotateRefreshToken(raw) {
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  const { rows } = await pool.query(
    `DELETE FROM refresh_tokens WHERE token_hash = $1 AND expires_at > NOW()
     RETURNING user_id`,
    [hash]
  );
  if (!rows[0]) return null;
  return rows[0].user_id;
}

async function revokeRefreshToken(raw) {
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  await pool.query('DELETE FROM refresh_tokens WHERE token_hash = $1', [hash]);
}

module.exports = { issueAccessToken, issueRefreshToken, rotateRefreshToken, revokeRefreshToken };
