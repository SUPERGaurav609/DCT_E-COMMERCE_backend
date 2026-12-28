const mongoose = require('mongoose');
const Wishlist = require('../models/Wishlist');
const Product = require('../models/Product');
const OrvexaProduct = require('../src/models/OrvexaProduct');
const { asyncHandler, findByIdOrFail } = require('../utils/helpers');

const PRODUCT_POPULATE_FIELDS =
  'name description price discountPrice stock images category coupons status isActive';

async function validateWishlistProduct(productId, res) {
  if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
    res.status(400).json({ status: 'error', message: 'Valid productId is required' });
    return null;
  }

  const legacy = await Product.findById(productId);
  if (legacy && legacy.isActive) return legacy;

  const orvexa = await OrvexaProduct.findById(productId);
  if (orvexa && orvexa.status === 'active') return orvexa;

  res.status(404).json({
    status: 'error',
    message: 'Product not found or currently unavailable',
  });
  return null;
}

/**
 * POST /api/wishlist (and /api/wishlist/add)
 * Adds a product to the authenticated user's wishlist.
 */
const addToWishlist = asyncHandler(async (req, res) => {
  const productId = req.body?.productId || req.body?.product;
  const product = await validateWishlistProduct(productId, res);
  if (!product) return;

  const existing = await Wishlist.findOne({
    user: req.user._id,
    product: product._id,
  });

  if (existing) {
    const populated = await Wishlist.findById(existing._id).populate(
      'product',
      PRODUCT_POPULATE_FIELDS
    );
    return res.json({
      status: 'ok',
      isWishlisted: true,
      message: 'Product is already in your wishlist',
      item: populated,
    });
  }

  const created = await Wishlist.create({
    user: req.user._id,
    product: product._id,
  });

  const populated = await Wishlist.findById(created._id).populate(
    'product',
    PRODUCT_POPULATE_FIELDS
  );

  return res.status(201).json({
    status: 'ok',
    isWishlisted: true,
    message: 'Product added to wishlist',
    item: populated,
  });
});

/**
 * POST /api/wishlist/toggle
 * Toggles a product in/out of the authenticated user's wishlist.
 */
const toggleWishlist = asyncHandler(async (req, res) => {
  const productId = req.body?.productId || req.body?.product;
  if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
    return res.status(400).json({ status: 'error', message: 'Valid productId is required' });
  }

  const existing = await Wishlist.findOne({
    user: req.user._id,
    product: productId,
  });

  if (existing) {
    await existing.deleteOne();
    return res.json({
      status: 'ok',
      isWishlisted: false,
      message: 'Product removed from wishlist',
    });
  }

  const product = await validateWishlistProduct(productId, res);
  if (!product) return;

  const created = await Wishlist.create({
    user: req.user._id,
    product: product._id,
  });

  const populated = await Wishlist.findById(created._id).populate(
    'product',
    PRODUCT_POPULATE_FIELDS
  );

  return res.status(201).json({
    status: 'ok',
    isWishlisted: true,
    message: 'Product added to wishlist',
    item: populated,
  });
});

/**
 * GET /api/wishlist
 * Returns all products wishlisted by the authenticated user.
 */
const getMyWishlist = asyncHandler(async (req, res) => {
  const entries = await Wishlist.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .lean();

  const productIds = entries.map((e) => e.product);
  const [legacyProds, orvexaProds] = await Promise.all([
    Product.find({ _id: { $in: productIds } })
      .populate('category', 'name image status')
      .lean(),
    OrvexaProduct.find({ _id: { $in: productIds } })
      .select({ images: { $slice: 1 }, fullDescription: 0, specifications: 0 })
      .populate('category', 'name slug')
      .populate('subcategory', 'name slug')
      .lean(),
  ]);

  const prodMap = new Map();
  for (const p of legacyProds) prodMap.set(String(p._id), p);
  for (const p of orvexaProds) {
    if (!prodMap.has(String(p._id))) prodMap.set(String(p._id), p);
  }

  const validEntries = entries
    .map((entry) => ({
      ...entry,
      product: prodMap.get(String(entry.product)) || null,
    }))
    .filter((entry) => entry.product);

  return res.json({
    status: 'ok',
    count: validEntries.length,
    wishlist: validEntries,
    products: validEntries.map((entry) => entry.product),
  });
});

/**
 * DELETE /api/wishlist/:productId
 * Removes a product from the authenticated user's wishlist.
 */
const removeFromWishlist = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(productId)) {
    return res.status(400).json({ status: 'error', message: 'Invalid product ID' });
  }

  const deleted = await Wishlist.findOneAndDelete({
    user: req.user._id,
    product: productId,
  });

  if (!deleted) {
    return res.status(404).json({
      status: 'error',
      message: 'Product not found in your wishlist',
    });
  }

  return res.json({
    status: 'ok',
    isWishlisted: false,
    message: 'Product removed from wishlist',
  });
});

/**
 * DELETE /api/wishlist
 * Clears the authenticated user's entire wishlist.
 */
const clearMyWishlist = asyncHandler(async (req, res) => {
  await Wishlist.deleteMany({ user: req.user._id });
  return res.json({
    status: 'ok',
    message: 'Wishlist cleared successfully',
  });
});

/**
 * GET /api/wishlist/admin/products
 * Admin view: Groups wishlists by product so Admin can see each product's wishlist count and users.
 */
const getAdminWishlistByProducts = asyncHandler(async (req, res) => {
  const summary = await Wishlist.aggregate([
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: '$product',
        wishlistCount: { $sum: 1 },
        userEntries: {
          $push: {
            user: '$user',
            wishlistedAt: '$createdAt',
          },
        },
      },
    },
    {
      $lookup: {
        from: 'products',
        localField: '_id',
        foreignField: '_id',
        as: 'product',
      },
    },
    { $unwind: '$product' },
    {
      $lookup: {
        from: 'users',
        localField: 'userEntries.user',
        foreignField: '_id',
        as: 'userDocs',
      },
    },
    {
      $project: {
        _id: 0,
        product: {
          _id: '$product._id',
          name: '$product.name',
          price: '$product.price',
          discountPrice: '$product.discountPrice',
          images: '$product.images',
          stock: '$product.stock',
          status: '$product.status',
        },
        wishlistCount: 1,
        users: {
          $map: {
            input: '$userEntries',
            as: 'entry',
            in: {
              $let: {
                vars: {
                  matchedUser: {
                    $arrayElemAt: [
                      {
                        $filter: {
                          input: '$userDocs',
                          as: 'u',
                          cond: { $eq: ['$$u._id', '$$entry.user'] },
                        },
                      },
                      0,
                    ],
                  },
                },
                in: {
                  _id: '$$matchedUser._id',
                  name: '$$matchedUser.name',
                  email: '$$matchedUser.email',
                  mobile: '$$matchedUser.mobile',
                  photo: '$$matchedUser.photo',
                  wishlistedAt: '$$entry.wishlistedAt',
                },
              },
            },
          },
        },
      },
    },
    { $sort: { wishlistCount: -1 } },
  ]);

  return res.json({
    status: 'ok',
    count: summary.length,
    products: summary,
  });
});

/**
 * GET /api/wishlist/admin/product/:productId
 * Admin view: Shows which users wishlisted a specific product.
 */
const getAdminWishlistForProduct = asyncHandler(async (req, res) => {
  const product = await findByIdOrFail(Product, req.params.productId, res, 'Product');
  if (!product) return;

  const entries = await Wishlist.find({ product: product._id })
    .populate('user', 'name email mobile photo')
    .sort({ createdAt: -1 });

  const users = entries
    .filter((entry) => entry.user)
    .map((entry) => ({
      _id: entry.user._id,
      name: entry.user.name,
      email: entry.user.email,
      mobile: entry.user.mobile,
      photo: entry.user.photo,
      wishlistedAt: entry.createdAt,
    }));

  return res.json({
    status: 'ok',
    product: {
      _id: product._id,
      name: product.name,
      price: product.price,
      discountPrice: product.discountPrice,
      images: product.images,
      stock: product.stock,
      status: product.status,
    },
    wishlistCount: users.length,
    users,
  });
});

/**
 * GET /api/wishlist/admin/all
 * Admin view: Lists all wishlist entries with populated user and product.
 * Optional query filters: ?productId=<id>&userId=<id>
 */
const getAllWishlistsAdmin = asyncHandler(async (req, res) => {
  const query = req.query || {};
  const filter = {};

  if (query.productId) {
    if (!mongoose.Types.ObjectId.isValid(query.productId)) {
      return res.status(400).json({ status: 'error', message: 'Invalid productId filter' });
    }
    filter.product = query.productId;
  }

  if (query.userId) {
    if (!mongoose.Types.ObjectId.isValid(query.userId)) {
      return res.status(400).json({ status: 'error', message: 'Invalid userId filter' });
    }
    filter.user = query.userId;
  }

  const entries = await Wishlist.find(filter)
    .populate('user', 'name email mobile photo')
    .populate('product', 'name price discountPrice images stock status')
    .sort({ createdAt: -1 });

  const valid = entries.filter((entry) => entry.user && entry.product);

  return res.json({
    status: 'ok',
    count: valid.length,
    wishlists: valid,
  });
});

module.exports = {
  addToWishlist,
  toggleWishlist,
  getMyWishlist,
  removeFromWishlist,
  clearMyWishlist,
  getAdminWishlistByProducts,
  getAdminWishlistForProduct,
  getAllWishlistsAdmin,
};
