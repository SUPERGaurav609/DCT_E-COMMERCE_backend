const express = require('express');
const OrvexaPayment = require('../../models/OrvexaPayment');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { parsePagination, buildPagination } = require('../../utils/pagination');
const { sendSuccess, asyncHandler } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20 });
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.gateway) filter.gateway = req.query.gateway;

    const [payments, total] = await Promise.all([
      OrvexaPayment.find(filter)
        .populate('order', 'orderNumber customerName totalAmount')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      OrvexaPayment.countDocuments(filter),
    ]);

    return sendSuccess(res, {
      message: 'Payments fetched',
      data: { payments },
      pagination: buildPagination(total, page, limit),
    });
  })
);

module.exports = router;
