const express = require('express');
const crypto = require('crypto');
const Joi = require('joi');
const Admin = require('../../../models/Admin');
const validate = require('../../middlewares/validate.middleware');
const { protectAdmin, signAdminToken } = require('../../middlewares/auth.middleware');
const { sendSuccess, asyncHandler, AppError } = require('../../utils/response');

const resetTokens = new Map();

function sanitizeAdmin(doc) {
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  delete obj.password;
  return obj;
}

const router = express.Router();

router.post(
  '/login',
  validate({
    body: Joi.object({
      email: Joi.string().email().required(),
      password: Joi.string().min(6).required(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const admin = await Admin.findOne({ email: req.body.email.toLowerCase() }).select('+password');
    if (!admin || !(await admin.comparePassword(req.body.password))) {
      throw new AppError('Invalid email or password', 401);
    }
    const token = signAdminToken(admin);
    return sendSuccess(res, {
      message: 'Admin login successful',
      data: { token, admin: sanitizeAdmin(admin) },
    });
  })
);

router.post(
  '/forgot-password',
  validate({ body: Joi.object({ email: Joi.string().email().required() }) }),
  asyncHandler(async (req, res) => {
    const admin = await Admin.findOne({ email: req.body.email.toLowerCase() });
    if (!admin) {
      return sendSuccess(res, { message: 'If this email exists, a reset token has been generated.' });
    }
    const token = crypto.randomBytes(20).toString('hex');
    resetTokens.set(token, { adminId: String(admin._id), expiresAt: Date.now() + 15 * 60 * 1000 });
    return sendSuccess(res, {
      message: 'Password reset token generated.',
      data: process.env.NODE_ENV !== 'production' ? { resetToken: token } : {},
    });
  })
);

router.post(
  '/reset-password',
  validate({
    body: Joi.object({
      token: Joi.string().required(),
      newPassword: Joi.string().min(6).required(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const entry = resetTokens.get(req.body.token);
    if (!entry || entry.expiresAt <= Date.now()) {
      throw new AppError('Invalid or expired reset token', 400);
    }
    const admin = await Admin.findById(entry.adminId).select('+password');
    if (!admin) throw new AppError('Admin not found', 404);
    admin.password = req.body.newPassword;
    await admin.save();
    resetTokens.delete(req.body.token);
    return sendSuccess(res, { message: 'Password reset successful' });
  })
);

router.use(protectAdmin);

router.post('/logout', (req, res) => sendSuccess(res, { message: 'Logged out successfully' }));

router.get('/me', (req, res) =>
  sendSuccess(res, { message: 'Admin profile fetched', data: { admin: sanitizeAdmin(req.admin) } })
);

router.patch(
  '/profile',
  validate({
    body: Joi.object({
      name: Joi.string().trim().min(2).optional(),
      mobile: Joi.string().trim().optional(),
      photo: Joi.string().allow('').optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    Object.assign(req.admin, req.body);
    await req.admin.save();
    return sendSuccess(res, { message: 'Profile updated', data: { admin: sanitizeAdmin(req.admin) } });
  })
);

router.patch(
  '/change-password',
  validate({
    body: Joi.object({
      currentPassword: Joi.string().required(),
      newPassword: Joi.string().min(6).required(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const admin = await Admin.findById(req.admin._id).select('+password');
    if (!(await admin.comparePassword(req.body.currentPassword))) {
      throw new AppError('Current password is incorrect', 400);
    }
    admin.password = req.body.newPassword;
    await admin.save();
    return sendSuccess(res, { message: 'Password changed successfully' });
  })
);

module.exports = router;
