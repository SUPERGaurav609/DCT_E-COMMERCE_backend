const express = require('express');
const Joi = require('joi');
const OrvexaCoupon = require('../../models/OrvexaCoupon');
const validate = require('../../middlewares/validate.middleware');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { parsePagination, buildPagination } = require('../../utils/pagination');
const { sendSuccess, asyncHandler, AppError } = require('../../utils/response');
const { notifyUsers } = require('../../../services/notificationService');

const router = express.Router();
router.use(protectAdmin);

function parseStartDate(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return new Date(`${s}T00:00:00.000Z`);
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseExpiryDate(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return new Date(`${s}T23:59:59.999Z`);
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const couponBodySchema = Joi.object({
  code: Joi.string().trim().uppercase().required(),
  description: Joi.string().trim().allow('').default(''),
  discountType: Joi.string().valid('percentage', 'fixed', 'flat').default('percentage'),
  discountValue: Joi.number().min(0).required(),
  minOrderAmount: Joi.number().min(0).default(0),
  maxDiscount: Joi.number().min(0).allow(null).default(null),
  applicableProducts: Joi.array()
    .items(Joi.string().hex().length(24))
    .default([]),
  startsAt: Joi.alternatives().try(Joi.date().iso(), Joi.string().allow('', null)).default(null),
  expiresAt: Joi.alternatives().try(Joi.date().iso(), Joi.string().allow('', null)).default(null),
  usageLimit: Joi.number().integer().min(1).allow(null).default(null),
  status: Joi.string().valid('active', 'inactive').default('active'),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const now = new Date();
    // Auto-expire coupons past their expiry date
    await OrvexaCoupon.updateMany(
      { expiresAt: { $ne: null, $lte: now }, status: 'active' },
      { $set: { status: 'inactive' } }
    );

    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10 });
    const [coupons, total] = await Promise.all([
      OrvexaCoupon.find({})
        .populate('applicableProducts', 'name regularPrice sellingPrice')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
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
  validate({ body: couponBodySchema }),
  asyncHandler(async (req, res) => {
    const startsAt = parseStartDate(req.body.startsAt);
    const expiresAt = parseExpiryDate(req.body.expiresAt);
    if (startsAt && expiresAt && expiresAt <= startsAt) {
      throw new AppError('Expiry date must be after start date', 400);
    }

    const created = await OrvexaCoupon.create({
      ...req.body,
      startsAt,
      expiresAt,
      applicableProducts: Array.isArray(req.body.applicableProducts)
        ? req.body.applicableProducts
        : [],
    });

    const coupon = await OrvexaCoupon.findById(created._id)
      .populate('applicableProducts', 'name regularPrice sellingPrice')
      .lean();

    if (coupon && coupon.status === 'active') {
      const discountText =
        coupon.discountType === 'percentage'
          ? `${coupon.discountValue}% OFF`
          : `INR ${coupon.discountValue} OFF`;
      notifyUsers({
        sendToAll: true,
        title: 'New Coupon Offer!',
        body: `Use code ${coupon.code} to get ${discountText}.`,
        type: 'coupon_added',
        data: { couponId: String(coupon._id), code: coupon.code },
        sentBy: req.admin._id,
      }).catch(() => {});
    }

    return sendSuccess(res, { statusCode: 201, message: 'Coupon created', data: { coupon } });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const updates = { ...req.body };
    if (updates.startsAt !== undefined) {
      updates.startsAt = parseStartDate(updates.startsAt);
    }
    if (updates.expiresAt !== undefined) {
      updates.expiresAt = parseExpiryDate(updates.expiresAt);
    }
    if (updates.startsAt && updates.expiresAt && updates.expiresAt <= updates.startsAt) {
      throw new AppError('Expiry date must be after start date', 400);
    }
    if (updates.applicableProducts !== undefined && !Array.isArray(updates.applicableProducts)) {
      updates.applicableProducts = [];
    }

    const coupon = await OrvexaCoupon.findByIdAndUpdate(req.params.id, updates, {
      returnDocument: 'after',
    })
      .populate('applicableProducts', 'name regularPrice sellingPrice')
      .lean();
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
