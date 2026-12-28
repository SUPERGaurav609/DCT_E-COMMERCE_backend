const express = require('express');
const Joi = require('joi');
const OrvexaOffer = require('../../models/OrvexaOffer');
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
    const [offers, total] = await Promise.all([
      OrvexaOffer.find({})
        .populate('applicableCategories', 'name')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      OrvexaOffer.countDocuments({}),
    ]);
    return sendSuccess(res, {
      message: 'Offers fetched',
      data: { offers },
      pagination: buildPagination(total, page, limit),
    });
  })
);

router.post(
  '/',
  validate({
    body: Joi.object({
      title: Joi.string().trim().min(2).required(),
      description: Joi.string().allow('').default(''),
      discountType: Joi.string().valid('percentage', 'fixed').default('percentage'),
      discountValue: Joi.number().min(0).required(),
      startDate: Joi.date().iso().required(),
      endDate: Joi.date().iso().required(),
      applicableCategories: Joi.array().items(Joi.string()).default([]),
      status: Joi.string().valid('active', 'inactive').default('active'),
    }),
  }),
  asyncHandler(async (req, res) => {
    const offer = await OrvexaOffer.create(req.body);
    return sendSuccess(res, { statusCode: 201, message: 'Offer created', data: { offer } });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const offer = await OrvexaOffer.findByIdAndUpdate(req.params.id, req.body, { returnDocument: 'after' });
    if (!offer) throw new AppError('Offer not found', 404);
    return sendSuccess(res, { message: 'Offer updated', data: { offer } });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const deleted = await OrvexaOffer.findByIdAndDelete(req.params.id);
    if (!deleted) throw new AppError('Offer not found', 404);
    return sendSuccess(res, { message: 'Offer deleted', data: { id: deleted._id } });
  })
);

module.exports = router;
