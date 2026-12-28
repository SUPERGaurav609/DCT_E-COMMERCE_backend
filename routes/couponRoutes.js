const express = require('express');
const {
  createCoupon,
  getCoupons,
  getCouponById,
  updateCoupon,
  updateCouponStatus,
  deleteCoupon,
  applyCoupon,
} = require('../controllers/couponController');
const { protectAdmin, protectUser, requireDatabase } = require('../middleware/auth');

const router = express.Router();

router.use(requireDatabase);

router.post('/apply', protectUser, applyCoupon);

router.get('/', getCoupons);
router.get('/:id', getCouponById);

router.post('/', protectAdmin, createCoupon);
router.put('/:id', protectAdmin, updateCoupon);
router.patch('/:id', protectAdmin, updateCoupon);
router.patch('/:id/status', protectAdmin, updateCouponStatus);
router.put('/:id/status', protectAdmin, updateCouponStatus);
router.delete('/:id', protectAdmin, deleteCoupon);

module.exports = router;
