const jwt = require('jsonwebtoken');
const env = require('../config/env');
const Admin = require('../../models/Admin');
const { AppError, asyncHandler } = require('../utils/response');

function signAdminToken(admin) {
  return jwt.sign({ id: String(admin._id), role: 'admin' }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

const adminCache = new Map();
const ADMIN_CACHE_TTL_MS = 60000;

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

  const cacheKey = String(decoded.id);
  const cached = adminCache.get(cacheKey);
  let admin = cached && Date.now() - cached.ts < ADMIN_CACHE_TTL_MS ? cached.admin : null;

  if (!admin) {
    admin = await Admin.findById(decoded.id).select('-password').lean();
    if (!admin) {
      throw new AppError('Admin account not found', 401);
    }
    adminCache.set(cacheKey, { ts: Date.now(), admin });
  }

  req.admin = admin;
  return next();
});

module.exports = { signAdminToken, protectAdmin };
