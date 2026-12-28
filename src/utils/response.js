function sendSuccess(res, { statusCode = 200, message = 'Success', data = {}, pagination = null } = {}) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    pagination,
  });
}

function sendError(res, { statusCode = 500, message = 'Internal server error', errors = [] } = {}) {
  return res.status(statusCode).json({
    success: false,
    message,
    errors,
  });
}

function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

class AppError extends Error {
  constructor(message, statusCode = 400, errors = []) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
    this.isOperational = true;
  }
}

module.exports = { sendSuccess, sendError, asyncHandler, AppError };
