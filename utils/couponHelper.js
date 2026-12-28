const Coupon = require('../models/Coupon');
const { normalizeText } = require('./helpers');

/**
 * Validates a coupon code against order lines and returns discount details.
 * @param {string} rawCode
 * @param {Array<{ product: Object, quantity: number, itemTotal: number }>} orderLines
 */
async function evaluateCoupon(rawCode, orderLines) {
  const code = normalizeText(rawCode).toUpperCase();
  if (!code) {
    const err = new Error('Coupon code is required');
    err.status = 400;
    throw err;
  }

  const coupon = await Coupon.findOne({ code });
  if (!coupon) {
    const err = new Error('Invalid coupon code');
    err.status = 404;
    throw err;
  }

  if (!coupon.isActive || coupon.status !== 'active') {
    const err = new Error('This coupon is currently inactive');
    err.status = 400;
    throw err;
  }

  if (coupon.expiresAt && coupon.expiresAt <= new Date()) {
    const err = new Error('This coupon has expired');
    err.status = 400;
    throw err;
  }

  if (coupon.usageLimit !== undefined && coupon.usedCount >= coupon.usageLimit) {
    const err = new Error('Coupon usage limit has been reached');
    err.status = 400;
    throw err;
  }

  const orderTotal = orderLines.reduce((sum, line) => sum + line.itemTotal, 0);
  const couponIdStr = String(coupon._id);
  const hasProductRestriction =
    Array.isArray(coupon.applicableProducts) && coupon.applicableProducts.length > 0;

  let eligibleAmount = orderTotal;

  if (hasProductRestriction) {
    const allowedIds = new Set(coupon.applicableProducts.map((id) => String(id)));
    const eligibleLines = orderLines.filter((line) => {
      const prodIdStr = String(line.product._id);
      const prodCoupons = Array.isArray(line.product.coupons)
        ? line.product.coupons.map((c) => String(c._id || c))
        : [];
      return allowedIds.has(prodIdStr) || prodCoupons.includes(couponIdStr);
    });

    if (eligibleLines.length === 0) {
      const err = new Error('This coupon is not applicable to the selected product(s)');
      err.status = 400;
      throw err;
    }

    eligibleAmount = eligibleLines.reduce((sum, line) => sum + line.itemTotal, 0);
  }

  if (coupon.minOrderAmount && orderTotal < coupon.minOrderAmount) {
    const err = new Error(
      `Minimum order amount of INR ${coupon.minOrderAmount} required for this coupon`
    );
    err.status = 400;
    throw err;
  }

  let rawDiscount = 0;
  if (coupon.discountType === 'percentage') {
    rawDiscount = (eligibleAmount * coupon.discountValue) / 100;
    if (coupon.maxDiscountAmount !== undefined) {
      rawDiscount = Math.min(rawDiscount, coupon.maxDiscountAmount);
    }
  } else {
    rawDiscount = coupon.discountValue;
  }

  const couponDiscount = Math.min(
    eligibleAmount,
    Math.max(0, Math.round(rawDiscount * 100) / 100)
  );
  const finalAmount = Math.max(0, Math.round((orderTotal - couponDiscount) * 100) / 100);

  return {
    coupon,
    couponCode: coupon.code,
    couponDiscount,
    originalAmount: orderTotal,
    finalAmount,
  };
}

module.exports = {
  evaluateCoupon,
};
