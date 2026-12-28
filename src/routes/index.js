const express = require('express');
const authRoutes = require('../modules/auth/auth.routes');
const dashboardRoutes = require('../modules/dashboard/dashboard.routes');
const categoryRoutes = require('../modules/categories/category.routes');
const productRoutes = require('../modules/products/product.routes');
const inventoryRoutes = require('../modules/inventory/inventory.routes');
const orderRoutes = require('../modules/orders/order.routes');
const customerRoutes = require('../modules/customers/customer.routes');
const couponRoutes = require('../modules/coupons/coupon.routes');
const offerRoutes = require('../modules/offers/offer.routes');
const bannerRoutes = require('../modules/banners/banner.routes');
const websiteRoutes = require('../modules/website/website.routes');
const mobileAppRoutes = require('../modules/mobile-app/mobileApp.routes');
const paymentRoutes = require('../modules/payments/payment.routes');
const shippingRoutes = require('../modules/shipping/shipping.routes');
const reportRoutes = require('../modules/reports/report.routes');
const settingsRoutes = require('../modules/settings/settings.routes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/categories', categoryRoutes);
router.use('/products', productRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/orders', orderRoutes);
router.use('/customers', customerRoutes);
router.use('/coupons', couponRoutes);
router.use('/offers', offerRoutes);
router.use('/banners', bannerRoutes);
router.use('/website', websiteRoutes);
router.use('/mobile-app', mobileAppRoutes);
router.use('/payments', paymentRoutes);
router.use('/shipping', shippingRoutes);
router.use('/reports', reportRoutes);
router.use('/settings', settingsRoutes);

module.exports = router;
