const express = require('express');
const Joi = require('joi');
const OrvexaProduct = require('../../models/OrvexaProduct');
const OrvexaProductVariant = require('../../models/OrvexaProductVariant');
const OrvexaStockHistory = require('../../models/OrvexaStockHistory');
const validate = require('../../middlewares/validate.middleware');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { slugify } = require('../../utils/slug');
const { parsePagination, buildPagination } = require('../../utils/pagination');
const { sendSuccess, asyncHandler, AppError } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, sort } = parsePagination(req.query, { defaultLimit: 20 });
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.category) filter.category = req.query.category;
    if (req.query.stockStatus) filter.stockStatus = req.query.stockStatus;
    if (req.query.isFeatured !== undefined) filter.isFeatured = req.query.isFeatured === 'true';
    if (req.query.search) {
      const regex = new RegExp(req.query.search.trim(), 'i');
      filter.$or = [{ name: regex }, { sku: regex }, { slug: regex }];
    }

    const [products, total] = await Promise.all([
      OrvexaProduct.find(filter)
        .select({ images: { $slice: 1 }, fullDescription: 0, specifications: 0 })
        .populate('category', 'name slug')
        .populate('subcategory', 'name slug')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      OrvexaProduct.countDocuments(filter),
    ]);

    return sendSuccess(res, {
      message: 'Products fetched',
      data: { products },
      pagination: buildPagination(total, page, limit),
    });
  })
);

router.get(
  '/variants/all',
  asyncHandler(async (req, res) => {
    const variants = await OrvexaProductVariant.find({})
      .populate('product', 'name sku sellingPrice')
      .sort({ createdAt: -1 })
      .lean();
    return sendSuccess(res, { message: 'All variants fetched', data: { variants } });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const product = await OrvexaProduct.findById(req.params.id)
      .populate('category', 'name slug')
      .populate('subcategory', 'name slug')
      .lean();
    if (!product) throw new AppError('Product not found', 404);
    const variants = await OrvexaProductVariant.find({ product: product._id }).lean();
    return sendSuccess(res, { message: 'Product details fetched', data: { product, variants } });
  })
);

router.post(
  '/',
  validate({
    body: Joi.object({
      name: Joi.string().trim().min(2).required(),
      slug: Joi.string().trim().allow('').optional(),
      category: Joi.string().allow('', null).default(null),
      subcategory: Joi.string().allow('', null).default(null),
      shortDescription: Joi.string().allow('').default(''),
      fullDescription: Joi.string().allow('').default(''),
      regularPrice: Joi.number().min(0).required(),
      sellingPrice: Joi.number().min(0).required(),
      discount: Joi.number().min(0).default(0),
      taxRate: Joi.number().min(0).default(0),
      sku: Joi.string().allow('').default(''),
      stockQuantity: Joi.number().integer().min(0).default(0),
      lowStockThreshold: Joi.number().integer().min(0).default(5),
      images: Joi.array().items(Joi.string()).default([]),
      highlights: Joi.array().items(Joi.string().allow('')).default([]),
      specifications: Joi.array()
        .items(
          Joi.object({
            group: Joi.string().allow('').default('General'),
            key: Joi.string().required(),
            value: Joi.string().required(),
          })
        )
        .default([]),
      videoUrl: Joi.string().allow('').default(''),
      weight: Joi.string().allow('').default(''),
      dimensions: Joi.string().allow('').default(''),
      hasVariants: Joi.boolean().default(false),
      isFeatured: Joi.boolean().default(false),
      seoTitle: Joi.string().allow('').default(''),
      seoDescription: Joi.string().allow('').default(''),
      status: Joi.string().valid('active', 'inactive').default('active'),
    }),
  }),
  asyncHandler(async (req, res) => {
    const slug = req.body.slug
      ? slugify(req.body.slug)
      : `${slugify(req.body.name)}-${Date.now().toString(36).slice(-4)}`;

    const product = await OrvexaProduct.create({
      ...req.body,
      slug,
      category: req.body.category || null,
      subcategory: req.body.subcategory || null,
    });

    if (product.stockQuantity > 0) {
      await OrvexaStockHistory.create({
        product: product._id,
        previousStock: 0,
        change: product.stockQuantity,
        newStock: product.stockQuantity,
        reason: 'Initial stock on product creation',
        performedBy: req.admin._id,
      });
    }

    return sendSuccess(res, { statusCode: 201, message: 'Product created', data: { product } });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const product = await OrvexaProduct.findById(req.params.id);
    if (!product) throw new AppError('Product not found', 404);

    const prevStock = product.stockQuantity;
    Object.assign(product, {
      ...req.body,
      ...(req.body.category === '' ? { category: null } : {}),
      ...(req.body.subcategory === '' ? { subcategory: null } : {}),
    });
    await product.save();

    if (req.body.stockQuantity !== undefined && product.stockQuantity !== prevStock) {
      await OrvexaStockHistory.create({
        product: product._id,
        previousStock: prevStock,
        change: product.stockQuantity - prevStock,
        newStock: product.stockQuantity,
        reason: 'Product edit stock update',
        performedBy: req.admin._id,
      });
    }

    return sendSuccess(res, { message: 'Product updated', data: { product } });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const product = await OrvexaProduct.findByIdAndDelete(req.params.id);
    if (!product) throw new AppError('Product not found', 404);
    await OrvexaProductVariant.deleteMany({ product: product._id });
    return sendSuccess(res, { message: 'Product deleted', data: { id: product._id } });
  })
);

// Variants for a product
router.post(
  '/:productId/variants',
  validate({
    body: Joi.object({
      sku: Joi.string().trim().required(),
      options: Joi.object().unknown(true).default({}),
      price: Joi.number().min(0).required(),
      stock: Joi.number().integer().min(0).default(0),
      images: Joi.array().items(Joi.string()).default([]),
      status: Joi.string().valid('active', 'inactive').default('active'),
    }),
  }),
  asyncHandler(async (req, res) => {
    const product = await OrvexaProduct.findById(req.params.productId);
    if (!product) throw new AppError('Product not found', 404);

    const variant = await OrvexaProductVariant.create({ ...req.body, product: product._id });
    product.hasVariants = true;
    await product.save();
    return sendSuccess(res, { statusCode: 201, message: 'Variant created', data: { variant } });
  })
);

router.patch(
  '/:productId/variants/:variantId',
  asyncHandler(async (req, res) => {
    const variant = await OrvexaProductVariant.findOneAndUpdate(
      { _id: req.params.variantId, product: req.params.productId },
      req.body,
      { returnDocument: 'after' }
    );
    if (!variant) throw new AppError('Variant not found', 404);
    return sendSuccess(res, { message: 'Variant updated', data: { variant } });
  })
);

router.delete(
  '/:productId/variants/:variantId',
  asyncHandler(async (req, res) => {
    const variant = await OrvexaProductVariant.findOneAndDelete({
      _id: req.params.variantId,
      product: req.params.productId,
    });
    if (!variant) throw new AppError('Variant not found', 404);
    return sendSuccess(res, { message: 'Variant deleted', data: { id: variant._id } });
  })
);

module.exports = router;
