const jwt = require('jsonwebtoken');
const env = require('../config/env');
const Admin = require('../../models/Admin');
const { AppError, asyncHandler } = require('../utils/response');

function signAdminToken(admin) {
  return jwt.sign({ id: String(admin._id), role: 'admin' }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

const protectAdmin = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new AppError('Authorization token missing', 401);
  }

  const token = authHeader.slice(7).trim();
  let decoded;
  try {
    decoded = jwt.verify(token, env.jwtSecret);
  } catch {
    throw new AppError('Invalid or expired token', 401);
  }

  if (decoded.role !== 'admin') {
    throw new AppError('Access denied: Admin privileges required', 403);
  }

  const admin = await Admin.findById(decoded.id);
  if (!admin) {
    throw new AppError('Admin account not found', 401);
  }

  req.admin = admin;
  return next();
});

module.exports = { signAdminToken, protectAdmin };
