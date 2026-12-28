const express = require('express');
const mongoose = require('mongoose');
const Review = require('../models/Review');
const Order = require('../models/Order');
const { protectUser, requireDatabase } = require('../middleware/auth');
const { asyncHandler, normalizeText } = require('../utils/helpers');
const { notifyAdminPanel } = require('../services/notificationService');

const router = express.Router();
router.use(requireDatabase);

// GET /api/reviews/product/:productId
router.get(
  '/product/:productId',
  asyncHandler(async (req, res) => {
    const { productId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ status: 'error', message: 'Invalid productId' });
    }

    const reviews = await Review.find({ product: productId, status: 'active' })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    const totalReviews = reviews.length;
    const sum = reviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0);
    const averageRating =
      totalReviews > 0 ? Math.round((sum / totalReviews) * 10) / 10 : 0;

    return res.json({
      status: 'ok',
      averageRating,
      totalReviews,
      reviews,
    });
  })
);

// POST /api/reviews
router.post(
  '/',
  protectUser,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const productId = normalizeText(body.productId);
    const rating = Number(body.rating);
    const title = normalizeText(body.title);
    const comment = normalizeText(body.comment);

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ status: 'error', message: 'Valid productId is required' });
    }
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ status: 'error', message: 'Rating must be between 1 and 5' });
    }

    const deliveredOrder = await Order.findOne({
      user: req.user._id,
      orderStatus: 'delivered',
      'items.product': productId,
    })
      .select('_id')
      .lean();

    const review = await Review.findOneAndUpdate(
      { product: productId, user: req.user._id },
      {
        $set: {
          userName: req.user.name || 'ORVEXA Customer',
          rating: Math.round(rating),
          title,
          comment,
          isVerifiedPurchase: Boolean(deliveredOrder),
          status: 'active',
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

    notifyAdminPanel({
      title: `New ${Math.round(rating)}★ Product Review`,
      body: `${req.user.name || 'Customer'}: ${comment || title || 'Rated a product'}`,
      type: 'new_review',
      data: { productId: String(productId), reviewId: String(review._id) },
    }).catch(() => {});

    return res.status(201).json({
      status: 'ok',
      message: 'Thank you! Your review has been submitted.',
      review,
    });
  })
);

module.exports = router;
