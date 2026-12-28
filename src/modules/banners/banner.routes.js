const express = require('express');
const Joi = require('joi');
const OrvexaBanner = require('../../models/OrvexaBanner');
const validate = require('../../middlewares/validate.middleware');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { parsePagination, buildPagination } = require('../../utils/pagination');
const { sendSuccess, asyncHandler, AppError } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 100 });
    const [banners, total] = await Promise.all([
      OrvexaBanner.find({}).sort({ sortOrder: 1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      OrvexaBanner.countDocuments({}),
    ]);
    return sendSuccess(res, {
      message: 'Banners fetched',
      data: { banners },
      pagination: buildPagination(total, page, limit),
    });
  })
);

router.post(
  '/',
  validate({
    body: Joi.object({
      title: Joi.string().trim().min(2).required(),
      image: Joi.string().required(),
      redirectLink: Joi.string().allow('').default(''),
      sortOrder: Joi.number().integer().default(0),
      status: Joi.string().valid('active', 'inactive').default('active'),
    }),
  }),
  asyncHandler(async (req, res) => {
    const banner = await OrvexaBanner.create(req.body);
    return sendSuccess(res, { statusCode: 201, message: 'Banner created', data: { banner } });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const banner = await OrvexaBanner.findByIdAndUpdate(req.params.id, req.body, { returnDocument: 'after' });
    if (!banner) throw new AppError('Banner not found', 404);
    return sendSuccess(res, { message: 'Banner updated', data: { banner } });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const deleted = await OrvexaBanner.findByIdAndDelete(req.params.id);
    if (!deleted) throw new AppError('Banner not found', 404);
    return sendSuccess(res, { message: 'Banner deleted', data: { id: deleted._id } });
  })
);

module.exports = router;
