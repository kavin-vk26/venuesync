const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const { success, error } = require('../utils/response');

router.get('/', async (req, res, next) => {
  try {
    await pool.query('SELECT 1');
    return success(res, {
      status: 'ok',
      message: 'VenueSync API is running',
      timestamp: new Date().toISOString(),
      database: 'connected',
    });
  } catch (err) {
    return error(res, 'Database unreachable', 503);
  }
});

module.exports = router;
