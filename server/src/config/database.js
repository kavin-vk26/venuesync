const { Pool } = require('pg');

// Neon: use the pooled URL for the app (PgBouncer handles connection reuse)
// SSL is always required for Neon regardless of environment
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  // Neon serverless: keep pool small to stay within free-tier connection limits
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.connect((err, client, release) => {
  if (err) {
    console.error('Database connection error:', err.message);
  } else {
    console.log('Database connected successfully');
    release();
  }
});

module.exports = pool;
