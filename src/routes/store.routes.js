const express = require('express');
const mongoose = require('mongoose');
const OrvexaAppSettings = require('../models/OrvexaAppSettings');
const OrvexaBanner = require('../models/OrvexaBanner');
const OrvexaCategory = require('../models/OrvexaCategory');
const OrvexaProduct = require('../models/OrvexaProduct');
const OrvexaProductVariant = require('../models/OrvexaProductVariant');
const { sendSuccess, asyncHandler, AppError } = require('../utils/response');

const router = express.Router();

const storeCache = new Map();
const STORE_CACHE_TTL_MS = 30000;

function getStoreCache(key) {
  const entry = storeCache.get(key);
  if (entry && Date.now() - entry.ts < STORE_CACHE_TTL_MS) {
    return entry.data;
  }
  return null;
}

function setStoreCache(key, data) {
  if (storeCache.size > 50) {
    storeCache.delete(storeCache.keys().next().value);
  }
  storeCache.set(key, { ts: Date.now(), data });
}

function computeDiscountPercent(p) {
  if (p.discount && p.discount > 0) return Math.round(p.discount);
  const reg = Number(p.regularPrice) || 0;
  const sell = Number(p.sellingPrice) || 0;
  if (reg > sell && reg > 0) {
    return Math.round(((reg - sell) / reg) * 100);
  }
  return 0;
}

function formatProductSummary(p) {
  return {
    ...p,
    images: Array.isArray(p.images) && p.images.length > 0 ? [p.images[0]] : [],
    discountPercent: computeDiscountPercent(p),
  };
}

/**
 * GET /api/v1/store/home
 * Public mobile/web storefront payload driven by Admin Panel CMS, Categories, Banners & Products.
 * Returns products once and section ID lists to keep payload fast and lightweight.
 */
router.get(
  '/home',
  asyncHandler(async (req, res) => {
    const cached = getStoreCache('home');
    if (cached) {
      return sendSuccess(res, { message: 'Storefront home data fetched', data: cached });
    }

    const [appSettings, banners, categories, rawProducts] = await Promise.all([
      OrvexaAppSettings.findOne({})
        .select('appName appTagline homeWelcomeTitle searchPlaceholder featuredCategories featuredProducts')
        .lean(),
      OrvexaBanner.find({ status: 'active' })
        .sort({ sortOrder: 1, createdAt: -1 })
        .limit(5)
        .lean(),
      OrvexaCategory.find({})
        .sort({ index: 1, createdAt: 1 })
        .lean(),
      OrvexaProduct.find({ status: 'active' })
        .populate('category', 'name slug')
        .populate('subcategory', 'name slug')
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const products = rawProducts.map(formatProductSummary);

    const bestDeals = [...products]
      .sort((a, b) => (b.discountPercent || 0) - (a.discountPercent || 0))
      .slice(0, 8)
      .map((p) => String(p._id));

    const featured = products.filter((p) => p.isFeatured);
    const trending = (featured.length > 0 ? featured : products)
      .slice(0, 8)
      .map((p) => String(p._id));

    const bestSellers = [...products]
      .sort((a, b) => (b.soldCount || 0) - (a.soldCount || 0))
      .slice(0, 8)
      .map((p) => String(p._id));

    const newArrivals = products.slice(0, 8).map((p) => String(p._id));

    const homeData = {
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
    };
    setStoreCache('home', homeData);

    return sendSuccess(res, {
      message: 'Storefront home data fetched',
      data: homeData,
    });
  })
);

/**
 * GET /api/v1/store/categories
 */
router.get(
  '/categories',
  asyncHandler(async (req, res) => {
    const cached = getStoreCache('categories');
    if (cached) {
      return sendSuccess(res, { message: 'Store categories fetched', data: { categories: cached } });
    }
    const categories = await OrvexaCategory.find({})
      .sort({ index: 1, createdAt: 1 })
      .lean();
    setStoreCache('categories', categories);
    return sendSuccess(res, {
      message: 'Store categories fetched',
      data: { categories },
    });
  })
);

/**
 * GET /api/v1/store/products
 * Supports ?category=<id|name|slug>, ?subcategory=<id>, ?search=, ?minPrice=, ?maxPrice=, ?sort=
 */
router.get(
  '/products',
  asyncHandler(async (req, res) => {
    const filter = { status: 'active' };
    const andFilters = [];

    if (req.query.category && String(req.query.category).toLowerCase() !== 'all') {
      const catParam = String(req.query.category).trim();
      if (mongoose.Types.ObjectId.isValid(catParam)) {
        andFilters.push({ $or: [{ category: catParam }, { subcategory: catParam }] });
      } else {
        const regex = new RegExp(`^${catParam.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
        const matchedCats = await OrvexaCategory.find({
          $or: [{ name: regex }, { slug: regex }],
        })
          .select('_id')
          .lean();
        const catIds = matchedCats.map((c) => c._id);
        if (catIds.length > 0) {
          andFilters.push({
            $or: [{ category: { $in: catIds } }, { subcategory: { $in: catIds } }],
          });
        } else {
          return sendSuccess(res, {
            message: 'Store products fetched',
            data: { products: [] },
          });
        }
      }
    }

    if (req.query.subcategory) {
      filter.subcategory = req.query.subcategory;
    }

    if (req.query.minPrice || req.query.maxPrice) {
      filter.sellingPrice = {};
      if (req.query.minPrice) filter.sellingPrice.$gte = Number(req.query.minPrice) || 0;
      if (req.query.maxPrice) filter.sellingPrice.$lte = Number(req.query.maxPrice);
    }

    if (req.query.search) {
      const regex = new RegExp(String(req.query.search).trim(), 'i');
      andFilters.push({ $or: [{ name: regex }, { shortDescription: regex }, { sku: regex }] });
    }

    if (andFilters.length > 0) {
      filter.$and = andFilters;
    }

    let sortObj = { createdAt: -1 };
    if (req.query.sort === 'price_asc') sortObj = { sellingPrice: 1 };
    else if (req.query.sort === 'price_desc') sortObj = { sellingPrice: -1 };
    else if (req.query.sort === 'popular') sortObj = { soldCount: -1, createdAt: -1 };

    const rawProducts = await OrvexaProduct.find(filter)
      .populate('category', 'name slug')
      .populate('subcategory', 'name slug')
      .sort(sortObj)
      .lean();

    let products = rawProducts.map(formatProductSummary);
    if (req.query.sort === 'discount') {
      products = products.sort((a, b) => (b.discountPercent || 0) - (a.discountPercent || 0));
    }

    return sendSuccess(res, {
      message: 'Store products fetched',
      data: { products },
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
      .populate('category', 'name slug')
      .populate('subcategory', 'name slug')
      .lean();
    if (!product) throw new AppError('Product not found', 404);
    const variants = await OrvexaProductVariant.find({ product: product._id }).lean();
    return sendSuccess(res, {
      message: 'Store product details fetched',
      data: {
        product: { ...product, discountPercent: computeDiscountPercent(product) },
        variants,
      },
    });
  })
);

module.exports = router;
