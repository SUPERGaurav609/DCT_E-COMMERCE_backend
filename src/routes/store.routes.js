const express = require('express');
const mongoose = require('mongoose');
const OrvexaAppSettings = require('../models/OrvexaAppSettings');
const OrvexaBanner = require('../models/OrvexaBanner');
const OrvexaCategory = require('../models/OrvexaCategory');
const OrvexaProduct = require('../models/OrvexaProduct');
const OrvexaProductVariant = require('../models/OrvexaProductVariant');
const OrvexaShippingSettings = require('../models/OrvexaShippingSettings');
const OrvexaBusinessSettings = require('../models/OrvexaBusinessSettings');
const Review = require('../../models/Review');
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

function toMediaUrl(type, id, img, idx = 0) {
  if (!img || typeof img !== 'string') return '';
  if (img.startsWith('data:image/svg')) return '';
  if (img.startsWith('data:image')) {
    return idx > 0
      ? `/api/v1/store/media/${type}/${id}?idx=${idx}`
      : `/api/v1/store/media/${type}/${id}`;
  }
  return img;
}

function formatProductSummary(p) {
  const thumb = Array.isArray(p.images) && p.images.length > 0 ? p.images[0] : '';
  const mediaUrl = toMediaUrl('product', p._id, thumb, 0);
  return {
    ...p,
    images: mediaUrl ? [mediaUrl] : [],
    discountPercent: computeDiscountPercent(p),
  };
}

function formatCategorySummary(c) {
  return {
    ...c,
    image: toMediaUrl('category', c._id, c.image),
  };
}

function formatBannerSummary(b) {
  return {
    ...b,
    image: toMediaUrl('banner', b._id, b.image),
  };
}

/**
 * GET /api/v1/store/media/:type/:id
 * Serves decoded binary image from MongoDB base64 with 24h HTTP caching.
 */
router.get(
  '/media/:type/:id',
  asyncHandler(async (req, res) => {
    const { type, id } = req.params;
    const idx = Math.max(0, Number(req.query.idx) || 0);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).send('Invalid media id');
    }

    let dataUri = '';
    if (type === 'product') {
      const p = await OrvexaProduct.findById(id).select('images').lean();
      dataUri = Array.isArray(p?.images) ? (p.images[idx] || p.images[0] || '') : '';
    } else if (type === 'category') {
      const c = await OrvexaCategory.findById(id).select('image').lean();
      dataUri = c?.image || '';
    } else if (type === 'banner') {
      const b = await OrvexaBanner.findById(id).select('image').lean();
      dataUri = b?.image || '';
    } else {
      return res.status(404).send('Unknown media type');
    }

    if (!dataUri || !dataUri.startsWith('data:image')) {
      return res.status(404).send('Image not found');
    }

    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s.exec(dataUri);
    if (!match) {
      return res.status(404).send('Invalid image data');
    }

    const mime = match[1];
    const buf = Buffer.from(match[2], 'base64');
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(buf);
  })
);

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
    const cleanCategories = categories.map(formatCategorySummary);
    const cleanBanners = banners.map(formatBannerSummary);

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
      banners: cleanBanners,
      categories: cleanCategories,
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
    const categories = (await OrvexaCategory.find({})
      .sort({ index: 1, createdAt: 1 })
      .lean()).map(formatCategorySummary);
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
    const [variants, reviewStats] = await Promise.all([
      OrvexaProductVariant.find({ product: product._id }).lean(),
      Review.aggregate([
        { $match: { product: product._id, status: 'active' } },
        { $group: { _id: '$product', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
      ]),
    ]);
    const stats = reviewStats[0] || { avg: 0, count: 0 };
    const gallery = Array.isArray(product.images)
      ? product.images
          .map((img, i) => toMediaUrl('product', product._id, img, i))
          .filter(Boolean)
      : [];
    return sendSuccess(res, {
      message: 'Store product details fetched',
      data: {
        product: {
          ...product,
          images: gallery,
          discountPercent: computeDiscountPercent(product),
          rating: stats.count > 0 ? Math.round(stats.avg * 10) / 10 : (product.rating || 0),
          reviewCount: stats.count,
        },
        variants,
      },
    });
  })
);

/**
 * GET /api/v1/store/config
 * Public shipping, store contact & policy configuration for mobile/web storefront.
 */
router.get(
  '/config',
  asyncHandler(async (req, res) => {
    const [shipping, business, appSettings] = await Promise.all([
      OrvexaShippingSettings.findOne({}).lean(),
      OrvexaBusinessSettings.findOne({}).lean(),
      OrvexaAppSettings.findOne({}).lean(),
    ]);
    return sendSuccess(res, {
      message: 'Store configuration fetched',
      data: {
        shipping: shipping || {
          defaultShippingCharge: 49,
          freeShippingThreshold: 999,
          estimatedDeliveryTime: '3-5 business days',
          shippingMethod: 'standard',
          shippingStatus: 'active',
          deliveryZones: [],
        },
        store: {
          businessName: business?.businessName || appSettings?.appName || 'ORVEXA',
          businessType: business?.businessType || 'E-Commerce',
          contactEmail: appSettings?.supportEmail || business?.contactEmail || 'support@orvexa.com',
          contactPhone: appSettings?.supportPhone || business?.contactPhone || '+91 99999 99999',
          address: business?.address || '',
          policies: business?.policies || {},
          orderRules: business?.orderRules || {},
        },
      },
    });
  })
);

module.exports = router;
