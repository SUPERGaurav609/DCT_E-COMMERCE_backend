const express = require('express');
const OrvexaAppSettings = require('../models/OrvexaAppSettings');
const OrvexaBanner = require('../models/OrvexaBanner');
const OrvexaCategory = require('../models/OrvexaCategory');
const OrvexaProduct = require('../models/OrvexaProduct');
const OrvexaProductVariant = require('../models/OrvexaProductVariant');
const { sendSuccess, asyncHandler, AppError } = require('../utils/response');

const router = express.Router();

function computeDiscountPercent(p) {
  if (p.discount && p.discount > 0) return Math.round(p.discount);
  const reg = Number(p.regularPrice) || 0;
  const sell = Number(p.sellingPrice) || 0;
  if (reg > sell && reg > 0) {
    return Math.round(((reg - sell) / reg) * 100);
  }
  return 0;
}

function formatProduct(p) {
  return {
    ...p,
    discountPercent: computeDiscountPercent(p),
  };
}

/**
 * GET /api/v1/store/home
 * Public mobile/web storefront payload driven by Admin Panel CMS, Categories, Banners & Products.
 */
router.get(
  '/home',
  asyncHandler(async (req, res) => {
    const [appSettings, banners, categories, rawProducts] = await Promise.all([
      OrvexaAppSettings.findOne({})
        .populate('promotionalBanners')
        .populate('featuredCategories')
        .populate('featuredProducts')
        .lean(),
      OrvexaBanner.find({ status: 'active' }).sort({ sortOrder: 1, createdAt: -1 }).lean(),
      OrvexaCategory.find({}).sort({ index: 1, createdAt: 1 }).lean(),
      OrvexaProduct.find({ status: 'active' })
        .populate('category', 'name slug image')
        .populate('subcategory', 'name slug image')
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const products = rawProducts.map(formatProduct);

    const bestDeals = [...products]
      .sort((a, b) => (b.discountPercent || 0) - (a.discountPercent || 0))
      .slice(0, 8);

    const trending = products.filter((p) => p.isFeatured).length > 0
      ? products.filter((p) => p.isFeatured).slice(0, 8)
      : products.slice(0, 8);

    const bestSellers = [...products]
      .sort((a, b) => (b.soldCount || 0) - (a.soldCount || 0))
      .slice(0, 8);

    const newArrivals = [...products].slice(0, 8);

    return sendSuccess(res, {
      message: 'Storefront home data fetched',
      data: {
        appSettings: appSettings || {
          appName: 'ORVEXA Shop',
          appTagline: 'Everything you need, delivered fast.',
          homeWelcomeTitle: 'Big Savings',
          searchPlaceholder: 'Search products...',
        },
        banners,
        categories,
        sections: {
          best_deals: bestDeals,
          trending,
          best_sellers: bestSellers,
          new_arrivals: newArrivals,
        },
        products,
      },
    });
  })
);

/**
 * GET /api/v1/store/categories
 */
router.get(
  '/categories',
  asyncHandler(async (req, res) => {
    const categories = await OrvexaCategory.find({})
      .sort({ index: 1, createdAt: 1 })
      .lean();
    return sendSuccess(res, {
      message: 'Store categories fetched',
      data: { categories },
    });
  })
);

/**
 * GET /api/v1/store/products
 */
router.get(
  '/products',
  asyncHandler(async (req, res) => {
    const filter = { status: 'active' };
    if (req.query.category) filter.category = req.query.category;
    if (req.query.subcategory) filter.subcategory = req.query.subcategory;
    if (req.query.search) {
      const regex = new RegExp(String(req.query.search).trim(), 'i');
      filter.$or = [{ name: regex }, { shortDescription: regex }, { sku: regex }];
    }

    const rawProducts = await OrvexaProduct.find(filter)
      .populate('category', 'name slug image')
      .populate('subcategory', 'name slug image')
      .sort({ createdAt: -1 })
      .lean();

    return sendSuccess(res, {
      message: 'Store products fetched',
      data: { products: rawProducts.map(formatProduct) },
    });
  })
);

/**
 * GET /api/v1/store/products/:id
 */
router.get(
  '/products/:id',
  asyncHandler(async (req, res) => {
    const product = await OrvexaProduct.findOne({ _id: req.params.id, status: 'active' })
      .populate('category', 'name slug image')
      .populate('subcategory', 'name slug image')
      .lean();
    if (!product) throw new AppError('Product not found', 404);
    const variants = await OrvexaProductVariant.find({ product: product._id }).lean();
    return sendSuccess(res, {
      message: 'Store product details fetched',
      data: { product: formatProduct(product), variants },
    });
  })
);

module.exports = router;
