const express = require('express');
const Joi = require('joi');
const OrvexaProduct = require('../../models/OrvexaProduct');
const OrvexaStockHistory = require('../../models/OrvexaStockHistory');
const validate = require('../../middlewares/validate.middleware');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { parsePagination, buildPagination } = require('../../utils/pagination');
const { sendSuccess, asyncHandler, AppError } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 25 });
    const filter = {};
    if (req.query.stockStatus) filter.stockStatus = req.query.stockStatus;
    if (req.query.search) {
      const regex = new RegExp(req.query.search.trim(), 'i');
      filter.$or = [{ name: regex }, { sku: regex }];
    }

    const [items, total] = await Promise.all([
      OrvexaProduct.find(filter)
        .select('name sku stockQuantity lowStockThreshold stockStatus sellingPrice images')
        .populate('category', 'name')
        .sort({ stockQuantity: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      OrvexaProduct.countDocuments(filter),
    ]);

    return sendSuccess(res, {
      message: 'Inventory fetched',
      data: { items },
      pagination: buildPagination(total, page, limit),
    });
  })
);

router.get(
  '/low-stock',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10 });
    const filter = {
      stockStatus: { $in: ['low_stock', 'out_of_stock'] },
    };
    const [items, total] = await Promise.all([
      OrvexaProduct.find(filter)
        .select('name sku stockQuantity lowStockThreshold stockStatus images')
        .sort({ stockQuantity: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      OrvexaProduct.countDocuments(filter),
    ]);
    return sendSuccess(res, {
      message: 'Low stock items fetched',
      data: { items },
      pagination: buildPagination(total, page, limit),
    });
  })
);

router.post(
  '/adjust',
  validate({
    body: Joi.object({
      productId: Joi.string().required(),
      change: Joi.number().integer().invalid(0).required(),
      reason: Joi.string().trim().min(2).required(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const product = await OrvexaProduct.findById(req.body.productId);
    if (!product) throw new AppError('Product not found', 404);

    const previousStock = product.stockQuantity;
    const newStock = Math.max(0, previousStock + req.body.change);
    product.stockQuantity = newStock;
    await product.save();

    const entry = await OrvexaStockHistory.create({
      product: product._id,
      previousStock,
      change: newStock - previousStock,
      newStock,
      reason: req.body.reason,
      performedBy: req.admin._id,
    });

    return sendSuccess(res, { message: 'Stock adjusted', data: { product, history: entry } });
  })
);

router.get(
  '/history',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 30 });
    const filter = req.query.productId ? { product: req.query.productId } : {};

    const [history, total] = await Promise.all([
      OrvexaStockHistory.find(filter)
        .populate('product', 'name sku')
        .populate('performedBy', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      OrvexaStockHistory.countDocuments(filter),
    ]);

    return sendSuccess(res, {
      message: 'Stock history fetched',
      data: { history },
      pagination: buildPagination(total, page, limit),
    });
  })
);

module.exports = router;
