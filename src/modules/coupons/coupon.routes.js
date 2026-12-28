const express = require('express');
const Joi = require('joi');
const OrvexaCoupon = require('../../models/OrvexaCoupon');
const validate = require('../../middlewares/validate.middleware');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { parsePagination, buildPagination } = require('../../utils/pagination');
const { sendSuccess, asyncHandler, AppError } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10 });
    const [coupons, total] = await Promise.all([
      OrvexaCoupon.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      OrvexaCoupon.countDocuments({}),
    ]);
    return sendSuccess(res, {
      message: 'Coupons fetched',
      data: { coupons },
      pagination: buildPagination(total, page, limit),
    });
  })
);

router.post(
  '/',
  validate({
    body: Joi.object({
      code: Joi.string().trim().uppercase().required(),
      discountType: Joi.string().valid('percentage', 'fixed').default('percentage'),
      discountValue: Joi.number().min(0).required(),
      minOrderAmount: Joi.number().min(0).default(0),
      maxDiscount: Joi.number().min(0).allow(null).default(null),
      expiresAt: Joi.date().iso().allow(null, '').default(null),
      usageLimit: Joi.number().integer().min(1).allow(null).default(null),
      status: Joi.string().valid('active', 'inactive').default('active'),
    }),
  }),
  asyncHandler(async (req, res) => {
    const coupon = await OrvexaCoupon.create({
      ...req.body,
      expiresAt: req.body.expiresAt || null,
    });
    return sendSuccess(res, { statusCode: 201, message: 'Coupon created', data: { coupon } });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const coupon = await OrvexaCoupon.findByIdAndUpdate(req.params.id, req.body, { returnDocument: 'after' });
    if (!coupon) throw new AppError('Coupon not found', 404);
    return sendSuccess(res, { message: 'Coupon updated', data: { coupon } });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const deleted = await OrvexaCoupon.findByIdAndDelete(req.params.id);
    if (!deleted) throw new AppError('Coupon not found', 404);
    return sendSuccess(res, { message: 'Coupon deleted', data: { id: deleted._id } });
  })
);

module.exports = router;
