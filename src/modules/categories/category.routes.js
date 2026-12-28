const express = require('express');
const Joi = require('joi');
const OrvexaCategory = require('../../models/OrvexaCategory');
const OrvexaProduct = require('../../models/OrvexaProduct');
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
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 100 });
    const filter = {};
    if (req.query.search) filter.name = new RegExp(req.query.search.trim(), 'i');

    const sort = req.query.sort ? parsePagination(req.query).sort : { index: 1, createdAt: -1 };

    const [categories, total] = await Promise.all([
      OrvexaCategory.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      OrvexaCategory.countDocuments(filter),
    ]);

    return sendSuccess(res, {
      message: 'Categories fetched',
      data: { categories },
      pagination: buildPagination(total, page, limit),
    });
  })
);

router.post(
  '/',
  validate({
    body: Joi.object({
      name: Joi.string().trim().min(2).required(),
      image: Joi.string().allow('').default(''),
      index: Joi.number().integer().min(0).default(0),
    }),
  }),
  asyncHandler(async (req, res) => {
    const baseSlug = slugify(req.body.name);
    const exists = await OrvexaCategory.exists({ slug: baseSlug });
    const slug = exists ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;

    const category = await OrvexaCategory.create({
      name: req.body.name,
      image: req.body.image,
      index: req.body.index,
      slug,
    });
    return sendSuccess(res, { statusCode: 201, message: 'Category created', data: { category } });
  })
);

router.patch(
  '/:id',
  validate({
    body: Joi.object({
      name: Joi.string().trim().min(2).optional(),
      image: Joi.string().allow('').optional(),
      index: Joi.number().integer().min(0).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const update = { ...req.body };
    if (update.name) {
      const baseSlug = slugify(update.name);
      const exists = await OrvexaCategory.exists({ slug: baseSlug, _id: { $ne: req.params.id } });
      update.slug = exists ? `${baseSlug}-${Date.now().toString(36).slice(-4)}` : baseSlug;
    }

    const category = await OrvexaCategory.findByIdAndUpdate(req.params.id, update, {
      returnDocument: 'after',
    });
    if (!category) throw new AppError('Category not found', 404);
    return sendSuccess(res, { message: 'Category updated', data: { category } });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const prodCount = await OrvexaProduct.countDocuments({
      $or: [{ category: req.params.id }, { subcategory: req.params.id }],
    });
    if (prodCount > 0) throw new AppError('Cannot delete category linked to products', 400);

    const deleted = await OrvexaCategory.findByIdAndDelete(req.params.id);
    if (!deleted) throw new AppError('Category not found', 404);
    return sendSuccess(res, { message: 'Category deleted', data: { id: deleted._id } });
  })
);

module.exports = router;
