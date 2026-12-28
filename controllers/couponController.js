const mongoose = require('mongoose');
const Coupon = require('../models/Coupon');
const OrvexaCoupon = require('../src/models/OrvexaCoupon');
const Product = require('../models/Product');
const OrvexaProduct = require('../src/models/OrvexaProduct');
const Cart = require('../models/Cart');
const {
  asyncHandler,
  normalizeText,
  parseStatusInput,
  findByIdOrFail,
} = require('../utils/helpers');
const { getEffectiveUnitPrice } = require('../utils/pricing');
const { evaluateCoupon } = require('../utils/couponHelper');
const { notifyUsers } = require('../services/notificationService');

function parseProductIdsInput(body) {
  const raw =
    body.applicableProducts !== undefined ? body.applicableProducts : body.productId;
  if (raw === undefined) return undefined;

  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        list = Array.isArray(parsed) ? parsed : [trimmed];
      } catch {
        list = [trimmed];
      }
    } else {
      list = trimmed.split(',').map((item) => item.trim());
    }
  }

  const uniqueIds = [...new Set(list.map((id) => String(id).trim()).filter(Boolean))];
  for (const id of uniqueIds) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      const err = new Error(`Invalid product ID in applicableProducts: ${id}`);
      err.status = 400;
      throw err;
    }
  }
  return uniqueIds;
}

function validateDiscountFields(discountType, discountValue) {
  if (discountType !== 'percentage' && discountType !== 'flat') {
    const err = new Error('discountType must be percentage or flat');
    err.status = 400;
    throw err;
  }
  const value = Number(discountValue);
  if (Number.isNaN(value) || value < 0) {
    const err = new Error('discountValue must be a non-negative number');
    err.status = 400;
    throw err;
  }
  if (discountType === 'percentage' && value > 100) {
    const err = new Error('Percentage discountValue cannot exceed 100');
    err.status = 400;
    throw err;
  }
  return value;
}

/**
 * POST /api/coupons
 * Creates a new coupon code (Admin only) and optionally links it to specific products.
 */
const createCoupon = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const code = normalizeText(body.code).toUpperCase();
  const description = normalizeText(body.description);
  const discountType = normalizeText(body.discountType).toLowerCase();

  if (!code || !discountType || body.discountValue === undefined || body.discountValue === '') {
    return res.status(400).json({
      status: 'error',
      message: 'code, discountType (percentage/flat), and discountValue are required',
    });
  }

  const discountValue = validateDiscountFields(discountType, body.discountValue);

  const existing = await Coupon.findOne({ code });
  if (existing) {
    return res.status(409).json({
      status: 'error',
      message: 'Coupon code already exists',
    });
  }

  const applicableProducts = parseProductIdsInput(body) || [];
  if (applicableProducts.length > 0) {
    const count = await Product.countDocuments({ _id: { $in: applicableProducts } });
    if (count !== applicableProducts.length) {
      return res.status(404).json({
        status: 'error',
        message: 'One or more applicableProducts were not found',
      });
    }
  }

  const parsedStatus = parseStatusInput(body, true);

  const payload = {
    code,
    description,
    discountType,
    discountValue,
    applicableProducts,
    isActive: parsedStatus.isActive,
    status: parsedStatus.status,
    createdBy: req.admin._id,
  };

  if (body.maxDiscountAmount !== undefined && body.maxDiscountAmount !== '') {
    const maxDisc = Number(body.maxDiscountAmount);
    if (Number.isNaN(maxDisc) || maxDisc < 0) {
      return res.status(400).json({
        status: 'error',
        message: 'maxDiscountAmount must be a non-negative number',
      });
    }
    payload.maxDiscountAmount = maxDisc;
  }

  if (body.minOrderAmount !== undefined && body.minOrderAmount !== '') {
    const minAmt = Number(body.minOrderAmount);
    if (Number.isNaN(minAmt) || minAmt < 0) {
      return res.status(400).json({
        status: 'error',
        message: 'minOrderAmount must be a non-negative number',
      });
    }
    payload.minOrderAmount = minAmt;
  }

  if (body.usageLimit !== undefined && body.usageLimit !== '') {
    const limit = Number(body.usageLimit);
    if (!Number.isInteger(limit) || limit < 1) {
      return res.status(400).json({
        status: 'error',
        message: 'usageLimit must be an integer of at least 1',
      });
    }
    payload.usageLimit = limit;
  }

  if (body.expiresAt !== undefined && body.expiresAt !== '') {
    const exp = new Date(body.expiresAt);
    if (Number.isNaN(exp.getTime())) {
      return res.status(400).json({ status: 'error', message: 'Invalid expiresAt date' });
    }
    payload.expiresAt = exp;
  }

  const coupon = await Coupon.create(payload);

  if (applicableProducts.length > 0) {
    await Product.updateMany(
      { _id: { $in: applicableProducts } },
      { $addToSet: { coupons: coupon._id } }
    );
  }

  const populated = await Coupon.findById(coupon._id).populate(
    'applicableProducts',
    'name price discountPrice images'
  );

  if (coupon.isActive) {
    const discountText =
      coupon.discountType === 'percentage'
        ? `${coupon.discountValue}% OFF`
        : `INR ${coupon.discountValue} OFF`;
    await notifyUsers({
      sendToAll: true,
      title: 'New Coupon Offer!',
      body: `Use code ${coupon.code} to get ${discountText}.`,
      type: 'coupon_added',
      data: { couponId: String(coupon._id), code: coupon.code },
      sentBy: req.admin._id,
    });
  }

  return res.status(201).json({
    status: 'ok',
    message: 'Coupon created successfully',
    coupon: populated,
  });
});

/**
 * GET /api/coupons
 * Lists coupons from OrvexaCoupon (Admin Panel). Optional filter: ?status=active|inactive or ?productId=<id>
 */
const getCoupons = asyncHandler(async (req, res) => {
  const query = req.query || {};
  const now = new Date();

  // Auto-expire coupons past expiresAt
  await OrvexaCoupon.updateMany(
    { expiresAt: { $ne: null, $lte: now }, status: 'active' },
    { $set: { status: 'inactive' } }
  );

  const andClauses = [];
  const parsedStatus = parseStatusInput(query, true);
  if (parsedStatus.provided) {
    andClauses.push({ status: parsedStatus.isActive ? 'active' : 'inactive' });
    if (parsedStatus.isActive) {
      andClauses.push({
        $or: [{ startsAt: null }, { startsAt: { $exists: false } }, { startsAt: { $lte: now } }],
      });
      andClauses.push({
        $or: [{ expiresAt: null }, { expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }],
      });
    }
  }

  if (query.productId) {
    if (!mongoose.Types.ObjectId.isValid(query.productId)) {
      return res.status(400).json({ status: 'error', message: 'Invalid productId filter' });
    }
    andClauses.push({
      $or: [
        { applicableProducts: { $size: 0 } },
        { applicableProducts: { $exists: false } },
        { applicableProducts: query.productId },
      ],
    });
  }

  const filter = andClauses.length > 0 ? { $and: andClauses } : {};
  const rawCoupons = await OrvexaCoupon.find(filter)
    .populate('applicableProducts', 'name regularPrice sellingPrice')
    .sort({ createdAt: -1 })
    .lean();

  const coupons = rawCoupons.map((c) => ({
    ...c,
    isActive: c.status === 'active',
    maxDiscountAmount: c.maxDiscount ?? null,
    applicableProducts: Array.isArray(c.applicableProducts)
      ? c.applicableProducts.map((p) => ({
          ...p,
          images: [`/api/v1/store/media/product/${p._id}/0`],
        }))
      : [],
  }));

  return res.json({
    status: 'ok',
    count: coupons.length,
    coupons,
  });
});

/**
 * GET /api/coupons/:id
 * Fetches a single coupon by ID.
 */
const getCouponById = asyncHandler(async (req, res) => {
  const coupon = await findByIdOrFail(Coupon, req.params.id, res, 'Coupon', {
    path: 'applicableProducts',
    select: 'name price discountPrice images',
  });
  if (!coupon) return;

  return res.json({
    status: 'ok',
    coupon,
  });
});

/**
 * PUT/PATCH /api/coupons/:id
 * Updates coupon fields and syncs applicable products (Admin only).
 */
const updateCoupon = asyncHandler(async (req, res) => {
  const coupon = await findByIdOrFail(Coupon, req.params.id, res, 'Coupon');
  if (!coupon) return;

  const body = req.body || {};

  if (body.code !== undefined) {
    const nextCode = normalizeText(body.code).toUpperCase();
    if (!nextCode) {
      return res.status(400).json({ status: 'error', message: 'code cannot be empty' });
    }
    const duplicate = await Coupon.findOne({ _id: { $ne: coupon._id }, code: nextCode });
    if (duplicate) {
      return res.status(409).json({ status: 'error', message: 'Coupon code already exists' });
    }
    coupon.code = nextCode;
  }

  if (body.description !== undefined) coupon.description = normalizeText(body.description);

  const nextType =
    body.discountType !== undefined
      ? normalizeText(body.discountType).toLowerCase()
      : coupon.discountType;
  const nextVal =
    body.discountValue !== undefined ? body.discountValue : coupon.discountValue;
  if (body.discountType !== undefined || body.discountValue !== undefined) {
    coupon.discountType = nextType;
    coupon.discountValue = validateDiscountFields(nextType, nextVal);
  }

  if (body.maxDiscountAmount !== undefined) {
    if (body.maxDiscountAmount === '' || body.maxDiscountAmount === null) {
      coupon.maxDiscountAmount = undefined;
    } else {
      const maxDisc = Number(body.maxDiscountAmount);
      if (Number.isNaN(maxDisc) || maxDisc < 0) {
        return res.status(400).json({
          status: 'error',
          message: 'maxDiscountAmount must be a non-negative number',
        });
      }
      coupon.maxDiscountAmount = maxDisc;
    }
  }

  if (body.minOrderAmount !== undefined && body.minOrderAmount !== '') {
    const minAmt = Number(body.minOrderAmount);
    if (Number.isNaN(minAmt) || minAmt < 0) {
      return res.status(400).json({
        status: 'error',
        message: 'minOrderAmount must be a non-negative number',
      });
    }
    coupon.minOrderAmount = minAmt;
  }

  if (body.usageLimit !== undefined) {
    if (body.usageLimit === '' || body.usageLimit === null) {
      coupon.usageLimit = undefined;
    } else {
      const limit = Number(body.usageLimit);
      if (!Number.isInteger(limit) || limit < 1) {
        return res.status(400).json({
          status: 'error',
          message: 'usageLimit must be an integer of at least 1',
        });
      }
      coupon.usageLimit = limit;
    }
  }

  if (body.expiresAt !== undefined) {
    if (body.expiresAt === '' || body.expiresAt === null) {
      coupon.expiresAt = undefined;
    } else {
      const exp = new Date(body.expiresAt);
      if (Number.isNaN(exp.getTime())) {
        return res.status(400).json({ status: 'error', message: 'Invalid expiresAt date' });
      }
      coupon.expiresAt = exp;
    }
  }

  const nextProductIds = parseProductIdsInput(body);
  if (nextProductIds !== undefined) {
    if (nextProductIds.length > 0) {
      const count = await Product.countDocuments({ _id: { $in: nextProductIds } });
      if (count !== nextProductIds.length) {
        return res.status(404).json({
          status: 'error',
          message: 'One or more applicableProducts were not found',
        });
      }
    }
    await Product.updateMany({ coupons: coupon._id }, { $pull: { coupons: coupon._id } });
    if (nextProductIds.length > 0) {
      await Product.updateMany(
        { _id: { $in: nextProductIds } },
        { $addToSet: { coupons: coupon._id } }
      );
    }
    coupon.applicableProducts = nextProductIds;
  }

  const parsedStatus = parseStatusInput(body, coupon.isActive);
  if (parsedStatus.provided) {
    coupon.isActive = parsedStatus.isActive;
    coupon.status = parsedStatus.status;
  }

  await coupon.save();

  const populated = await Coupon.findById(coupon._id).populate(
    'applicableProducts',
    'name price discountPrice images'
  );

  return res.json({
    status: 'ok',
    message: 'Coupon updated successfully',
    coupon: populated,
  });
});

/**
 * PATCH/PUT /api/coupons/:id/status
 * Toggles or sets coupon active/inactive status (Admin only).
 */
const updateCouponStatus = asyncHandler(async (req, res) => {
  const coupon = await findByIdOrFail(Coupon, req.params.id, res, 'Coupon');
  if (!coupon) return;

  const parsedStatus = parseStatusInput(req.body || {}, coupon.isActive);
  const nextIsActive = parsedStatus.provided ? parsedStatus.isActive : !coupon.isActive;

  coupon.isActive = nextIsActive;
  coupon.status = nextIsActive ? 'active' : 'inactive';
  await coupon.save();

  return res.json({
    status: 'ok',
    message: `Coupon status changed to ${coupon.status}`,
    coupon,
  });
});

/**
 * DELETE /api/coupons/:id
 * Deletes a coupon and unlinks it from products (Admin only).
 */
const deleteCoupon = asyncHandler(async (req, res) => {
  const coupon = await findByIdOrFail(Coupon, req.params.id, res, 'Coupon');
  if (!coupon) return;

  await Product.updateMany({ coupons: coupon._id }, { $pull: { coupons: coupon._id } });
  await coupon.deleteOne();

  return res.json({
    status: 'ok',
    message: 'Coupon deleted successfully',
    coupon,
  });
});

/**
 * POST /api/coupons/apply
 * Validates a coupon code against a single product (productId + quantity) or the user's cart.
 */
const applyCoupon = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const code = body.code || body.couponCode;

  let orderLines = [];

  if (body.productId) {
    if (!mongoose.Types.ObjectId.isValid(body.productId)) {
      return res.status(400).json({ status: 'error', message: 'Invalid productId' });
    }
    const quantity = body.quantity !== undefined ? Number(body.quantity) : 1;
    if (!Number.isInteger(quantity) || quantity < 1) {
      return res.status(400).json({
        status: 'error',
        message: 'quantity must be a whole number of at least 1',
      });
    }
    let product = await OrvexaProduct.findById(body.productId);
    if (!product) {
      product = await Product.findById(body.productId);
    }
    const prodActive = product && (product.status === 'active' || product.isActive === true);
    if (!product || !prodActive) {
      return res.status(404).json({ status: 'error', message: 'Product not found or unavailable' });
    }
    const unitPrice =
      Number(product.sellingPrice) > 0
        ? Number(product.sellingPrice)
        : Number(product.regularPrice) > 0
          ? Number(product.regularPrice)
          : getEffectiveUnitPrice(product);
    orderLines = [
      {
        product,
        quantity,
        itemTotal: unitPrice * quantity,
      },
    ];
  } else {
    const cart = await Cart.findOne({ user: req.user._id }).lean();
    const rawItems = cart?.items || [];
    if (rawItems.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Cart is empty. Add products or pass productId to apply coupon',
      });
    }
    const prodIds = rawItems.map((i) => i.product).filter(Boolean);
    const [orvexaProds, legacyProds] = await Promise.all([
      OrvexaProduct.find({ _id: { $in: prodIds } }).lean(),
      Product.find({ _id: { $in: prodIds } }).lean(),
    ]);
    const prodMap = new Map();
    for (const p of legacyProds) prodMap.set(String(p._id), p);
    for (const p of orvexaProds) prodMap.set(String(p._id), p);

    orderLines = rawItems
      .map((item) => {
        const p = prodMap.get(String(item.product));
        if (!p) return null;
        const unitPrice =
          Number(p.sellingPrice) > 0
            ? Number(p.sellingPrice)
            : Number(p.regularPrice) > 0
              ? Number(p.regularPrice)
              : getEffectiveUnitPrice(p);
        return {
          product: p,
          quantity: item.quantity,
          itemTotal: unitPrice * item.quantity,
        };
      })
      .filter(Boolean);

    if (orderLines.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Cart is empty. Add products or pass productId to apply coupon',
      });
    }
  }

  const result = await evaluateCoupon(code, orderLines);

  return res.json({
    status: 'ok',
    valid: true,
    message: `Coupon ${result.couponCode} applied`,
    coupon: {
      _id: result.coupon._id,
      code: result.couponCode,
      discountType: result.coupon.discountType,
      discountValue: result.coupon.discountValue,
      maxDiscountAmount: result.coupon.maxDiscountAmount ?? result.coupon.maxDiscount,
    },
    originalAmount: result.originalAmount,
    couponDiscount: result.couponDiscount,
    finalAmount: result.finalAmount,
  });
});

module.exports = {
  createCoupon,
  getCoupons,
  getCouponById,
  updateCoupon,
  updateCouponStatus,
  deleteCoupon,
  applyCoupon,
};
