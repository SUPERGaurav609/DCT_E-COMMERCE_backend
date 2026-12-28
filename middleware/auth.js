const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Admin = require('../models/Admin');
const User = require('../models/User');

function getJwtSecret() {
  return process.env.JWT_SECRET || 'dev_jwt_secret_change_in_production';
}

/**
 * Generates a signed JWT for an admin or user account.
 */
function generateToken(id, role) {
  return jwt.sign({ id, role }, getJwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

/**
 * Rejects requests cleanly if MongoDB is not connected yet.
 */
function requireDatabase(req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      status: 'error',
      message: 'Database is not connected. Please start MongoDB or check MONGO_URI in backend/.env',
    });
  }
  return next();
}

const authAccountCache = new Map();
const AUTH_CACHE_TTL_MS = 60000;

/**
 * Creates a Bearer JWT authentication middleware bound to a specific model & role.
 */
function createAuthMiddleware(Model, expectedRole) {
  return async function authMiddleware(req, res, next) {
    try {
      const authHeader = req.headers.authorization || '';
      if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
          status: 'error',
          message: 'Authorization token missing',
        });
      }

      const token = authHeader.slice(7).trim();
      const decoded = jwt.verify(token, getJwtSecret());

      if (decoded.role !== expectedRole) {
        return res.status(403).json({
          status: 'error',
          message: 'Access denied for this token role',
        });
      }

      const cacheKey = `${expectedRole}:${decoded.id}`;
      const cached = authAccountCache.get(cacheKey);
      let account =
        cached && Date.now() - cached.ts < AUTH_CACHE_TTL_MS
          ? cached.account
          : null;

      if (!account) {
        account = await Model.findById(decoded.id).select('-password -otp').lean();
        if (!account) {
          return res.status(401).json({
            status: 'error',
            message: 'Account not found or token invalid',
          });
        }
        authAccountCache.set(cacheKey, { ts: Date.now(), account });
      }

      req[expectedRole] = account;
      return next();
    } catch (error) {
      return res.status(401).json({
        status: 'error',
        message: 'Invalid or expired token',
      });
    }
  };
}

module.exports = {
  generateToken,
  requireDatabase,
  protectAdmin: createAuthMiddleware(Admin, 'admin'),
  protectUser: createAuthMiddleware(User, 'user'),
};
