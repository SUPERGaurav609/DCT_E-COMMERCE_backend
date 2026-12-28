const mongoose = require('mongoose');

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Wraps an async Express handler and forwards rejected promises to Express error middleware.
 */
function asyncHandler(fn) {
  return function wrappedHandler(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeEmail(value) {
  return normalizeText(value).toLowerCase();
}

function isValidEmail(value) {
  return emailRegex.test(value);
}

/**
 * Returns a plain admin object without the password field.
 */
function sanitizeAdmin(adminDoc) {
  const obj = adminDoc.toObject ? adminDoc.toObject() : { ...adminDoc };
  delete obj.password;
  return obj;
}

/**
 * Normalizes boolean/string status inputs into synchronized { isActive, status } values.
 */
function parseStatusInput(body = {}, currentIsActive = true) {
  const raw = body.isActive !== undefined ? body.isActive : body.status;
  if (raw === undefined) {
    return {
      provided: false,
      isActive: currentIsActive,
      status: currentIsActive ? 'active' : 'inactive',
    };
  }

  if (typeof raw === 'boolean') {
    return { provided: true, isActive: raw, status: raw ? 'active' : 'inactive' };
  }

  const normalized = String(raw).trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'active') {
    return { provided: true, isActive: true, status: 'active' };
  }
  if (normalized === 'false' || normalized === '0' || normalized === 'inactive') {
    return { provided: true, isActive: false, status: 'inactive' };
  }

  const err = new Error('Invalid status. Use active/inactive or true/false');
  err.status = 400;
  throw err;
}

/**
 * Finds a Mongoose document by ID after validating ObjectId format.
 */
async function findByIdOrFail(Model, id, res, label = 'Record', populate = null) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({ status: 'error', message: `Invalid ${label.toLowerCase()} ID` });
    return null;
  }

  let query = Model.findById(id);
  if (Array.isArray(populate)) {
    for (const pop of populate) {
      query = query.populate(pop.path, pop.select);
    }
  } else if (populate) {
    query = query.populate(populate.path, populate.select);
  }

  const doc = await query;
  if (!doc) {
    res.status(404).json({ status: 'error', message: `${label} not found` });
    return null;
  }

  return doc;
}

/**
 * Adds an FCM device token to an Account model without duplicates.
 */
async function registerAccountFcmToken(Model, accountId, rawToken) {
  const token = normalizeText(rawToken);
  if (!token) return null;
  await Model.updateOne({ _id: accountId }, { $addToSet: { fcmTokens: token } });
  return token;
}

/**
 * Removes an FCM device token from an Account model.
 */
async function unregisterAccountFcmToken(Model, accountId, rawToken) {
  const token = normalizeText(rawToken);
  if (!token) return null;
  await Model.updateOne({ _id: accountId }, { $pull: { fcmTokens: token } });
  return token;
}

module.exports = {
  asyncHandler,
  normalizeText,
  normalizeEmail,
  isValidEmail,
  sanitizeAdmin,
  parseStatusInput,
  findByIdOrFail,
  registerAccountFcmToken,
  unregisterAccountFcmToken,
};
