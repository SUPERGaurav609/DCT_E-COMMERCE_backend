const env = require('../config/env');
const { sendError } = require('../utils/response');

function notFoundHandler(req, res) {
  return sendError(res, { statusCode: 404, message: `Route not found: ${req.method} ${req.originalUrl}` });
}

function errorHandler(err, req, res, next) {
  if (env.nodeEnv !== 'test') console.error('[ORVEXA API Error]:', err);

  if (err.code === 11000) {
    const fields = Object.keys(err.keyPattern || {});
    return sendError(res, {
      statusCode: 409,
      message: `Duplicate value for ${fields.join(', ') || 'unique field'}`,
      errors: fields.map((f) => ({ field: f, message: `${f} already exists` })),
    });
  }

  if (err.name === 'ValidationError') {
    return sendError(res, {
      statusCode: 400,
      message: 'Validation failed',
      errors: Object.values(err.errors || {}).map((e) => ({ field: e.path, message: e.message })),
    });
  }

  if (err.name === 'CastError') {
    return sendError(res, { statusCode: 400, message: `Invalid ${err.path || 'ID'} format` });
  }

  const statusCode = err.statusCode || err.status || 500;
  return sendError(res, {
    statusCode,
    message: statusCode >= 500 && env.nodeEnv === 'production' ? 'Internal server error' : err.message || 'Internal server error',
    errors: err.errors || [],
  });
}

module.exports = { notFoundHandler, errorHandler };
