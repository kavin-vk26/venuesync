const { error } = require('../utils/response');

// Express identifies a function with 4 parameters as an error handler
const errorHandler = (err, req, res, next) => {
  console.error(`[${new Date().toISOString()}] ${err.stack || err.message}`);

  // PostgreSQL unique violation
  if (err.code === '23505') {
    return error(res, 'A record with that value already exists.', 409);
  }

  // PostgreSQL foreign key violation
  if (err.code === '23503') {
    return error(res, 'Referenced record does not exist.', 400);
  }

  const statusCode = err.statusCode || 500;
  const message =
    process.env.NODE_ENV === 'production' && statusCode === 500
      ? 'An unexpected error occurred.'
      : err.message || 'An unexpected error occurred.';

  return error(res, message, statusCode);
};

module.exports = errorHandler;
