const express = require('express');
const Joi = require('joi');
const User = require('../../../models/User');
const Address = require('../../../models/Address');
const Order = require('../../../models/Order');
const validate = require('../../middlewares/validate.middleware');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { parsePagination, buildPagination } = require('../../utils/pagination');
const { sendSuccess, asyncHandler, AppError } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

function mapUserToCustomer(u, stats = {}) {
  return {
    _id: u._id,
    name: u.name || '',
    email: u.email || '',
    phone: u.mobile || '',
    photo: u.photo || '',
    status: u.status || 'active',
    totalOrders: stats.totalOrders || 0,
    totalSpent: stats.totalSpent || 0,
    createdAt: u.createdAt,
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, sort } = parsePagination(req.query, { defaultLimit: 10 });
    const filter = { isProfileCompleted: true };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.search) {
      const regex = new RegExp(req.query.search.trim(), 'i');
      filter.$or = [{ name: regex }, { email: regex }, { mobile: regex }];
    }

    const [users, total] = await Promise.all([
      User.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      User.countDocuments(filter),
    ]);

    const userIds = users.map((u) => u._id);
    const orderStats =
      userIds.length > 0
        ? await Order.aggregate([
            { $match: { user: { $in: userIds } } },
            {
              $group: {
                _id: '$user',
                totalOrders: { $sum: 1 },
                totalSpent: { $sum: '$totalAmount' },
              },
            },
          ])
        : [];

    const statsMap = new Map(orderStats.map((s) => [String(s._id), s]));
    const customers = users.map((u) => mapUserToCustomer(u, statsMap.get(String(u._id))));

    return sendSuccess(res, {
      message: 'Customers fetched',
      data: { customers },
      pagination: buildPagination(total, page, limit),
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const user = await User.findOne({ _id: req.params.id, isProfileCompleted: true }).lean();
    if (!user) throw new AppError('Customer not found', 404);

    const [savedAddresses, rawOrders] = await Promise.all([
      Address.find({ user: user._id }).sort({ isDefault: -1, createdAt: -1 }).lean(),
      Order.find({ user: user._id }).sort({ createdAt: -1 }).lean(),
    ]);

    const addresses = [...savedAddresses];
    if (addresses.length === 0 && user.address) {
      if (typeof user.address === 'string' && user.address.trim()) {
        addresses.push({ fullName: user.name, phone: user.mobile, addressLine1: user.address.trim() });
      } else if (typeof user.address === 'object') {
        addresses.push(user.address);
      }
    }

    const totalOrders = rawOrders.length;
    const totalSpent = rawOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);

    const customer = {
      ...mapUserToCustomer(user, { totalOrders, totalSpent }),
      addresses,
    };

    const orders = rawOrders.map((o) => ({
      _id: o._id,
      orderNumber: String(o._id).slice(-8).toUpperCase(),
      orderStatus: o.orderStatus,
      paymentStatus: o.paymentStatus,
      totalAmount: o.totalAmount,
      createdAt: o.createdAt,
    }));

    return sendSuccess(res, { message: 'Customer details fetched', data: { customer, orders } });
  })
);

router.patch(
  '/:id/status',
  validate({ body: Joi.object({ status: Joi.string().valid('active', 'inactive', 'blocked').required() }) }),
  asyncHandler(async (req, res) => {
    const user = await User.findOneAndUpdate(
      { _id: req.params.id, isProfileCompleted: true },
      { status: req.body.status },
      { returnDocument: 'after' }
    ).lean();
    if (!user) throw new AppError('Customer not found', 404);
    return sendSuccess(res, {
      message: 'Customer status updated',
      data: { customer: mapUserToCustomer(user) },
    });
  })
);

module.exports = router;
