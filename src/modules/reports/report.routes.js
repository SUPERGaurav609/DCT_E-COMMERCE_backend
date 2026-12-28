const express = require('express');
const OrvexaOrder = require('../../models/OrvexaOrder');
const OrvexaProduct = require('../../models/OrvexaProduct');
const User = require('../../../models/User');
const Order = require('../../../models/Order');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { resolveDateRange } = require('../../utils/dateRange');
const { sendSuccess, asyncHandler } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const type = req.query.type || 'sales';
    const window = resolveDateRange({
      range: req.query.range || '30d',
      startDate: req.query.startDate,
      endDate: req.query.endDate,
    });
    const dateFilter = window ? { createdAt: { $gte: window.start, $lte: window.end } } : {};

    let rows = [];
    if (type === 'sales' || type === 'orders') {
      rows = await OrvexaOrder.find(dateFilter)
        .select('orderNumber customerName totalAmount paymentMethod paymentStatus orderStatus createdAt')
        .sort({ createdAt: -1 })
        .lean();
    } else if (type === 'products' || type === 'inventory') {
      rows = await OrvexaProduct.find({})
        .select('name sku regularPrice sellingPrice stockQuantity stockStatus soldCount status')
        .sort({ soldCount: -1 })
        .lean();
    } else if (type === 'customers') {
      const users = await User.find({ isProfileCompleted: true })
        .select('name email mobile status createdAt')
        .sort({ createdAt: -1 })
        .lean();
      const orderStats =
        users.length > 0
          ? await Order.aggregate([
              { $match: { user: { $in: users.map((u) => u._id) } } },
              { $group: { _id: '$user', totalOrders: { $sum: 1 }, totalSpent: { $sum: '$totalAmount' } } },
            ])
          : [];
      const statsMap = new Map(orderStats.map((s) => [String(s._id), s]));
      rows = users
        .map((u) => {
          const st = statsMap.get(String(u._id));
          return {
            _id: u._id,
            name: u.name || '',
            email: u.email || '',
            phone: u.mobile || '',
            totalOrders: st?.totalOrders || 0,
            totalSpent: st?.totalSpent || 0,
            status: u.status || 'active',
            createdAt: u.createdAt,
          };
        })
        .sort((a, b) => b.totalSpent - a.totalSpent);
    }

    if (req.query.format === 'csv') {
      const headers = rows.length > 0 ? Object.keys(rows[0]).filter((k) => k !== '_id') : ['message'];
      const csvLines = [headers.join(',')];
      for (const r of rows) {
        csvLines.push(
          headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')
        );
      }
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="orvexa-${type}-report.csv"`);
      return res.send(csvLines.join('\n'));
    }

    return sendSuccess(res, { message: `${type} report fetched`, data: { type, rows } });
  })
);

module.exports = router;
