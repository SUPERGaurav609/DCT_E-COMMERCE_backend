const express = require('express');
const Joi = require('joi');
const OrvexaOrder = require('../../models/OrvexaOrder');
const Order = require('../../../models/Order');
const { notifyUser } = require('../../../services/notificationService');
// Ensure OrvexaCustomer schema is registered for .populate('customer')
require('../../models/OrvexaCustomer');
const OrvexaProduct = require('../../models/OrvexaProduct');
const OrvexaStockHistory = require('../../models/OrvexaStockHistory');
const OrvexaBusinessSettings = require('../../models/OrvexaBusinessSettings');
const OrvexaPayment = require('../../models/OrvexaPayment');
const validate = require('../../middlewares/validate.middleware');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { parsePagination, buildPagination } = require('../../utils/pagination');
const { sendSuccess, asyncHandler, AppError } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

const DEDUCT_STATUSES = new Set(['confirmed', 'processing', 'shipped', 'delivered']);
const RESTORE_STATUSES = new Set(['cancelled', 'returned', 'refunded']);

async function syncOrderStock(order, newStatus, adminId) {
  if (DEDUCT_STATUSES.has(newStatus) && !order.stockDeducted) {
    for (const item of order.items) {
      const prod = await OrvexaProduct.findById(item.product);
      if (!prod) continue;
      if (prod.stockQuantity < item.quantity) {
        throw new AppError(`Insufficient stock for ${prod.name}`, 400);
      }
    }
    for (const item of order.items) {
      const prod = await OrvexaProduct.findById(item.product);
      if (!prod) continue;
      const prev = prod.stockQuantity;
      prod.stockQuantity = Math.max(0, prev - item.quantity);
      prod.soldCount += item.quantity;
      await prod.save();
      await OrvexaStockHistory.create({
        product: prod._id,
        previousStock: prev,
        change: -item.quantity,
        newStock: prod.stockQuantity,
        reason: `Order ${order.orderNumber} (${newStatus})`,
        referenceOrderId: order._id,
        performedBy: adminId,
      });
    }
    order.stockDeducted = true;
  } else if (RESTORE_STATUSES.has(newStatus) && order.stockDeducted) {
    for (const item of order.items) {
      const prod = await OrvexaProduct.findById(item.product);
      if (!prod) continue;
      const prev = prod.stockQuantity;
      prod.stockQuantity = prev + item.quantity;
      prod.soldCount = Math.max(0, prod.soldCount - item.quantity);
      await prod.save();
      await OrvexaStockHistory.create({
        product: prod._id,
        previousStock: prev,
        change: item.quantity,
        newStock: prod.stockQuantity,
        reason: `Order ${order.orderNumber} restored (${newStatus})`,
        referenceOrderId: order._id,
        performedBy: adminId,
      });
    }
    order.stockDeducted = false;
  }
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip, sort } = parsePagination(req.query, { defaultLimit: 20 });
    const filter = {};
    if (req.query.status) filter.orderStatus = req.query.status;
    if (req.query.paymentStatus) filter.paymentStatus = req.query.paymentStatus;
    if (req.query.search) {
      const regex = new RegExp(req.query.search.trim(), 'i');
      filter.$or = [{ orderNumber: regex }, { customerName: regex }, { customerPhone: regex }];
    }

    const [orders, total] = await Promise.all([
      OrvexaOrder.find(filter)
        .select('-items.image')
        .populate('customer', 'name email phone')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean(),
      OrvexaOrder.countDocuments(filter),
    ]);

    return sendSuccess(res, {
      message: 'Orders fetched',
      data: { orders },
      pagination: buildPagination(total, page, limit),
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const [order, payment] = await Promise.all([
      OrvexaOrder.findById(req.params.id)
        .populate('customer', 'name email phone')
        .populate({
          path: 'items.product',
          select: 'name sku images category subcategory',
          populate: [
            { path: 'category', select: 'name' },
            { path: 'subcategory', select: 'name' },
          ],
        })
        .lean(),
      OrvexaPayment.findOne({ order: req.params.id }).lean(),
    ]);
    if (!order) throw new AppError('Order not found', 404);
    if (payment) order.payment = payment;
    return sendSuccess(res, { message: 'Order details fetched', data: { order } });
  })
);

router.get(
  '/:id/invoice',
  asyncHandler(async (req, res) => {
    const [order, business] = await Promise.all([
      OrvexaOrder.findById(req.params.id).populate('customer', 'name email phone').lean(),
      OrvexaBusinessSettings.findOne({}).lean(),
    ]);
    if (!order) throw new AppError('Order not found', 404);
    return sendSuccess(res, {
      message: 'Invoice generated',
      data: {
        invoiceNumber: `INV-${order.orderNumber}`,
        issuedAt: order.createdAt,
        order,
        business: business || {},
      },
    });
  })
);

router.patch(
  '/:id/status',
  validate({
    body: Joi.object({
      orderStatus: Joi.string()
        .valid('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'returned', 'refunded')
        .required(),
      paymentStatus: Joi.string().valid('pending', 'paid', 'failed', 'refunded').optional(),
      note: Joi.string().allow('').default(''),
    }),
  }),
  asyncHandler(async (req, res) => {
    const order = await OrvexaOrder.findById(req.params.id);
    if (!order) throw new AppError('Order not found', 404);

    await syncOrderStock(order, req.body.orderStatus, req.admin._id);

    order.orderStatus = req.body.orderStatus;
    if (req.body.paymentStatus) order.paymentStatus = req.body.paymentStatus;
    order.timeline.push({
      status: req.body.orderStatus,
      note: req.body.note || `Status changed to ${req.body.orderStatus}`,
    });
    await order.save();

    const updatedAppOrder = await Order.findByIdAndUpdate(
      order._id,
      {
        orderStatus: req.body.orderStatus,
        ...(req.body.paymentStatus ? { paymentStatus: req.body.paymentStatus } : {}),
      },
      { new: true }
    ).catch(() => null);

    let targetUserId = updatedAppOrder?.user;
    if (!targetUserId && order.customer) {
      const OrvexaCustomer = require('../../models/OrvexaCustomer');
      const User = require('../../../models/User');
      const cust = await OrvexaCustomer.findById(order.customer).select('email phone').lean().catch(() => null);
      if (cust) {
        const u = await User.findOne({
          $or: [
            ...(cust.email ? [{ email: cust.email }] : []),
            ...(cust.phone ? [{ mobile: cust.phone }] : []),
          ],
        }).select('_id').lean().catch(() => null);
        if (u) targetUserId = u._id;
      }
    }

    if (targetUserId) {
      await notifyUser({
        userId: targetUserId,
        title: `Order #${order.orderNumber} ${req.body.orderStatus.toUpperCase()}`,
        body: `Your order #${order.orderNumber} is now ${req.body.orderStatus}.`,
        type: 'order_status',
        data: {
          orderId: String(order._id),
          orderNumber: order.orderNumber,
          orderStatus: req.body.orderStatus,
        },
        sentBy: req.admin._id,
      }).catch(() => {});
    }

    return sendSuccess(res, { message: 'Order status updated', data: { order } });
  })
);

router.post(
  '/:id/refund',
  validate({
    body: Joi.object({
      amount: Joi.number().positive().optional(),
      reason: Joi.string().trim().min(2).required(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const order = await OrvexaOrder.findById(req.params.id);
    if (!order) throw new AppError('Order not found', 404);

    await syncOrderStock(order, 'refunded', req.admin._id);
    order.orderStatus = 'refunded';
    order.paymentStatus = 'refunded';
    order.refundAmount = req.body.amount || order.totalAmount;
    order.returnReason = req.body.reason;
    order.timeline.push({ status: 'refunded', note: req.body.reason });
    await order.save();

    await OrvexaPayment.updateMany(
      { order: order._id },
      { $set: { status: 'refunded', refundedAmount: order.refundAmount, refundReason: req.body.reason } }
    );

    const refundedAppOrder = await Order.findByIdAndUpdate(
      order._id,
      { orderStatus: 'refunded', paymentStatus: 'refunded' },
      { new: true }
    ).catch(() => null);

    if (refundedAppOrder?.user) {
      notifyUser({
        userId: refundedAppOrder.user,
        title: `Order #${order.orderNumber} Refunded`,
        body: `Refund of ₹${order.refundAmount} initiated for order #${order.orderNumber}.`,
        type: 'order_status',
        data: {
          orderId: String(order._id),
          orderNumber: order.orderNumber,
          orderStatus: 'refunded',
        },
        sentBy: req.admin._id,
      }).catch(() => {});
    }

    return sendSuccess(res, { message: 'Order refunded', data: { order } });
  })
);

module.exports = router;
