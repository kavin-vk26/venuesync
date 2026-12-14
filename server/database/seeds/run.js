require('dotenv').config();

const fs   = require('fs');
const path = require('path');
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function runSeeds() {
  const seedsDir = __dirname;

  const files = fs
    .readdirSync(seedsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  if (!files.length) {
    console.log('No seed files found.');
    await pool.end();
    return;
  }

  // Ensure tracking table exists
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _seeds (
      name       TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  for (const file of files) {
    const { rows } = await pool.query('SELECT 1 FROM _seeds WHERE name = $1', [file]);
    if (rows.length) {
      console.log(`  ↷ ${file} (already applied)`);
      continue;
    }

    const sql = fs.readFileSync(path.join(seedsDir, file), 'utf8');
    console.log(`Running seed: ${file}`);
    try {
      await pool.query(sql);
      await pool.query('INSERT INTO _seeds (name) VALUES ($1) ON CONFLICT DO NOTHING', [file]);
      console.log(`  ✓ ${file}`);
    } catch (err) {
      console.error(`Seed failed: ${err.message}`);
      await pool.end();
      process.exit(1);
    }
  }

  console.log('\nAll seeds completed successfully.');
  await pool.end();
}

runSeeds();
