const express = require('express');
const OrvexaOrder = require('../../models/OrvexaOrder');
const OrvexaProduct = require('../../models/OrvexaProduct');
const User = require('../../../models/User');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { resolveDateRange } = require('../../utils/dateRange');
const { sendSuccess, asyncHandler } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

// Short-lived in-memory cache so duplicate mounts / rapid range switches return in <5ms
const dashboardCache = new Map();
const CACHE_TTL_MS = 15000;

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const cacheKey = `${req.query.range || '30d'}|${req.query.startDate || ''}|${req.query.endDate || ''}`;
    const cached = dashboardCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
      return sendSuccess(res, {
        message: 'Dashboard analytics fetched',
        data: cached.data,
      });
    }

    const window = resolveDateRange({
      range: req.query.range || '30d',
      startDate: req.query.startDate,
      endDate: req.query.endDate,
    });
    const orderFilter = window ? { createdAt: { $gte: window.start, $lte: window.end } } : {};

    const [
      salesAgg,
      totalOrders,
      totalCustomers,
      totalProducts,
      lowStockCount,
      salesSeriesAgg,
      recentOrders,
      topSellingProducts,
      categoryPerfAgg,
    ] = await Promise.all([
      OrvexaOrder.aggregate([
        { $match: { ...orderFilter, orderStatus: { $nin: ['cancelled', 'refunded'] } } },
        { $group: { _id: null, totalSales: { $sum: '$totalAmount' } } },
      ]),
      OrvexaOrder.countDocuments(orderFilter),
      User.countDocuments({ isProfileCompleted: true }),
      OrvexaProduct.countDocuments({}),
      OrvexaProduct.countDocuments({ stockStatus: { $in: ['low_stock', 'out_of_stock'] } }),
      OrvexaOrder.aggregate([
        { $match: { ...orderFilter, orderStatus: { $nin: ['cancelled', 'refunded'] } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            sales: { $sum: '$totalAmount' },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      OrvexaOrder.find(orderFilter)
        .select('orderNumber customerName totalAmount orderStatus paymentStatus createdAt')
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
      OrvexaProduct.find({ status: 'active' })
        .select({ name: 1, sellingPrice: 1, soldCount: 1, stockQuantity: 1, images: { $slice: 1 } })
        .sort({ soldCount: -1, createdAt: -1 })
        .limit(5)
        .lean(),
      OrvexaProduct.aggregate([
        {
          $lookup: {
            from: 'orvexa_categories',
            localField: 'category',
            foreignField: '_id',
            as: 'cat',
          },
        },
        { $unwind: { path: '$cat', preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: { $ifNull: ['$cat.name', 'Uncategorized'] },
            products: { $sum: 1 },
            sold: { $sum: '$soldCount' },
          },
        },
        { $sort: { sold: -1, products: -1 } },
        { $limit: 5 },
      ]),
    ]);

    const payload = {
      stats: {
        totalSales: salesAgg[0]?.totalSales || 0,
        totalOrders,
        totalCustomers,
        totalProducts,
        lowStockCount,
      },
      salesOverview: salesSeriesAgg.map((s) => ({
        date: s._id,
        sales: s.sales,
        orders: s.orders,
      })),
      recentOrders,
      topSellingProducts,
      categoryPerformance: categoryPerfAgg.map((c) => ({
        name: c._id,
        products: c.products,
        sold: c.sold,
      })),
    };

    dashboardCache.set(cacheKey, { ts: Date.now(), data: payload });

    return sendSuccess(res, {
      message: 'Dashboard analytics fetched',
      data: payload,
    });
  })
);

module.exports = router;
