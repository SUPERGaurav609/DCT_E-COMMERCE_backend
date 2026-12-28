const express = require('express');
const {
  buyOrder,
  verifyRazorpayPayment,
  markPaymentFailed,
  razorpayCheckoutPage,
  razorpayCallback,
  getMyOrders,
  getMyOrderById,
  getMyOrderInvoice,
  cancelMyOrder,
  requestReturnMyOrder,
  getAllOrdersAdmin,
  updateOrderStatusAdmin,
} = require('../controllers/orderController');
const { protectUser, protectAdmin, requireDatabase } = require('../middleware/auth');

const router = express.Router();

router.use(requireDatabase);

// Admin order routes (declared before /:id so "admin" is not treated as an ID)
router.get('/admin/all', protectAdmin, getAllOrdersAdmin);
router.patch('/admin/:id/status', protectAdmin, updateOrderStatusAdmin);
router.put('/admin/:id/status', protectAdmin, updateOrderStatusAdmin);

// Public Razorpay checkout & callback routes (must be declared before /:id)
router.get('/razorpay-checkout', razorpayCheckoutPage);
router.post('/razorpay-callback', razorpayCallback);

// User buy, Razorpay verify, and order routes
router.post('/', protectUser, buyOrder);
router.post('/buy', protectUser, buyOrder);
router.post('/buy-now', protectUser, buyOrder);
router.post('/verify-payment', protectUser, verifyRazorpayPayment);
router.post('/payment-failed', protectUser, markPaymentFailed);
router.get('/my-orders', protectUser, getMyOrders);
router.get('/:id/invoice', protectUser, getMyOrderInvoice);
router.get('/:id', protectUser, getMyOrderById);
router.patch('/:id/cancel', protectUser, cancelMyOrder);
router.put('/:id/cancel', protectUser, cancelMyOrder);
router.post('/:id/return', protectUser, requestReturnMyOrder);

module.exports = router;
