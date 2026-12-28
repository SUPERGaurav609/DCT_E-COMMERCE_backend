const Coupon = require('../models/Coupon');
const OrvexaCoupon = require('../src/models/OrvexaCoupon');
const { normalizeText } = require('./helpers');

/**
 * Validates a coupon code against order lines and returns discount details.
 * Checks OrvexaCoupon (Admin Panel) first, then falls back to legacy Coupon.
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

  let isOrvexa = true;
  let coupon = await OrvexaCoupon.findOne({ code });
  if (!coupon) {
    isOrvexa = false;
    coupon = await Coupon.findOne({ code });
  }
  if (!coupon) {
    const err = new Error('Invalid coupon code');
    err.status = 404;
    throw err;
  }

  const isActive = isOrvexa ? coupon.status === 'active' : coupon.isActive && coupon.status === 'active';
  if (!isActive) {
    const err = new Error('This coupon is currently inactive');
    err.status = 400;
    throw err;
  }

  const now = new Date();
  if (coupon.startsAt && coupon.startsAt > now) {
    const err = new Error('This coupon is not active yet');
    err.status = 400;
    throw err;
  }

  if (coupon.expiresAt && coupon.expiresAt <= now) {
    if (isOrvexa) {
      await OrvexaCoupon.updateOne({ _id: coupon._id }, { $set: { status: 'inactive' } });
    } else {
      await Coupon.updateOne({ _id: coupon._id }, { $set: { isActive: false, status: 'inactive' } });
    }
    const err = new Error('This coupon has expired');
    err.status = 400;
    throw err;
  }

  if (coupon.usageLimit !== null && coupon.usageLimit !== undefined && coupon.usedCount >= coupon.usageLimit) {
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
      const err = new Error('This coupon is only valid for specific product(s)');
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

  const maxCap = coupon.maxDiscountAmount ?? coupon.maxDiscount;
  let rawDiscount = 0;
  if (coupon.discountType === 'percentage') {
    rawDiscount = (eligibleAmount * coupon.discountValue) / 100;
    if (maxCap !== null && maxCap !== undefined) {
      rawDiscount = Math.min(rawDiscount, maxCap);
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
    isOrvexa,
    couponCode: coupon.code,
    couponDiscount,
    originalAmount: orderTotal,
    finalAmount,
  };
}

module.exports = {
  evaluateCoupon,
};
