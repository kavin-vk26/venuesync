const success = (res, data, statusCode = 200) =>
  res.status(statusCode).json({ success: true, data });

const error = (res, message, statusCode = 500, details = null) =>
  res.status(statusCode).json({ success: false, message, ...(details && { details }) });

module.exports = { success, error };
