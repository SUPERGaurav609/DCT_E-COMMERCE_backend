const mongoose = require('mongoose');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Coupon = require('../models/Coupon');
const Wishlist = require('../models/Wishlist');
const { getUploadedImageUrls, deleteLocalUpload } = require('../middleware/upload');
const {
  asyncHandler,
  normalizeText,
  parseStatusInput,
  findByIdOrFail,
} = require('../utils/helpers');
const { getEffectiveUnitPrice } = require('../utils/pricing');
const { notifyUsers } = require('../services/notificationService');

const PRODUCT_POPULATES = [
  { path: 'category', select: 'name image status' },
  {
    path: 'coupons',
    select:
      'code description discountType discountValue maxDiscountAmount minOrderAmount expiresAt status isActive',
  },
];

/**
 * Parses image URLs from JSON body (array, JSON-encoded string, or single string).
 */
function parseBodyImages(body) {
  if (Array.isArray(body.images)) {
    return body.images.map((item) => normalizeText(item)).filter(Boolean);
  }
  if (typeof body.images === 'string' && body.images.trim()) {
    const trimmed = body.images.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((item) => normalizeText(item)).filter(Boolean);
        }
      } catch {
        // Fallback to single value below if not valid JSON array.
      }
    }
    return [trimmed];
  }
  const single = normalizeText(body.image) || normalizeText(body.photo);
  return single ? [single] : [];
}

/**
 * Parses a non-negative numeric field or throws a 400 validation error.
 */
function parseNonNegativeNumber(value, fieldName) {
  const num = Number(value);
  if (Number.isNaN(num) || num < 0) {
    const err = new Error(`${fieldName} must be a non-negative number`);
    err.status = 400;
    throw err;
  }
  return num;
}

/**
 * Validates that a category ID exists in MongoDB.
 */
async function validateCategoryRef(categoryId) {
  if (!mongoose.Types.ObjectId.isValid(categoryId)) {
    const err = new Error('Invalid category ID');
    err.status = 400;
    throw err;
  }
  const category = await Category.findById(categoryId);
  if (!category) {
    const err = new Error('Category not found');
    err.status = 404;
    throw err;
  }
  return category._id;
}

/**
 * Resolves coupon IDs or coupon codes passed on product create/update into Coupon ObjectIds.
 */
async function resolveCouponRefs(body) {
  const raw =
    body.coupons !== undefined
      ? body.coupons
      : body.couponCode !== undefined
        ? body.couponCode
        : body.coupon;

  if (raw === undefined) return undefined;

  let tokens = [];
  if (Array.isArray(raw)) {
    tokens = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        tokens = Array.isArray(parsed) ? parsed : [trimmed];
      } catch {
        tokens = [trimmed];
      }
    } else {
      tokens = trimmed.split(',').map((t) => t.trim());
    }
  }

  const cleaned = [...new Set(tokens.map((t) => String(t).trim()).filter(Boolean))];
  if (cleaned.length === 0) return [];

  const objectIds = cleaned.filter((t) => mongoose.Types.ObjectId.isValid(t));
  const codes = cleaned
    .filter((t) => !mongoose.Types.ObjectId.isValid(t))
    .map((c) => c.toUpperCase());

  const orQuery = [];
  if (objectIds.length > 0) orQuery.push({ _id: { $in: objectIds } });
  if (codes.length > 0) orQuery.push({ code: { $in: codes } });

  const foundCoupons = await Coupon.find({ $or: orQuery });
  if (foundCoupons.length !== cleaned.length) {
    const err = new Error('One or more coupon codes/IDs were not found');
    err.status = 404;
    throw err;
  }

  return foundCoupons.map((c) => c._id);
}

function populateProductQuery(query) {
  for (const pop of PRODUCT_POPULATES) {
    query = query.populate(pop.path, pop.select);
  }
  return query;
}

/**
 * POST /api/products
 * Creates a new product (Admin only). Supports multiple image uploads, image URLs, and linked coupons.
 */
const createProduct = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const name = normalizeText(body.name);
  const description = normalizeText(body.description);
  const uploadedImages = getUploadedImageUrls(req);
  const images = uploadedImages.length > 0 ? uploadedImages : parseBodyImages(body);

  if (!name || body.price === undefined || body.price === '') {
    uploadedImages.forEach(deleteLocalUpload);
    return res.status(400).json({
      status: 'error',
      message: 'Product name and price are required',
    });
  }

  let price;
  let discountPrice;
  let stock = 0;
  let categoryId;
  let couponIds;

  try {
    price = parseNonNegativeNumber(body.price, 'price');
    if (body.discountPrice !== undefined && body.discountPrice !== '') {
      discountPrice = parseNonNegativeNumber(body.discountPrice, 'discountPrice');
    }
    if (body.stock !== undefined && body.stock !== '') {
      stock = parseNonNegativeNumber(body.stock, 'stock');
    }
    if (body.category !== undefined && body.category !== '') {
      categoryId = await validateCategoryRef(body.category);
    }
    couponIds = await resolveCouponRefs(body);
  } catch (err) {
    uploadedImages.forEach(deleteLocalUpload);
    throw err;
  }

  const parsedStatus = parseStatusInput(body, true);

  const productData = {
    name,
    description,
    price,
    stock,
    images,
    coupons: couponIds || [],
    isActive: parsedStatus.isActive,
    status: parsedStatus.status,
    createdBy: req.admin._id,
  };

  if (discountPrice !== undefined) productData.discountPrice = discountPrice;
  if (categoryId) productData.category = categoryId;

  const created = await Product.create(productData);

  if (couponIds && couponIds.length > 0) {
    await Coupon.updateMany(
      { _id: { $in: couponIds } },
      { $addToSet: { applicableProducts: created._id } }
    );
  }

  const product = await populateProductQuery(Product.findById(created._id));

  if (product.isActive) {
    const effectivePrice = getEffectiveUnitPrice(product);
    await notifyUsers({
      sendToAll: true,
      title: 'New Product Added!',
      body: `${product.name} is now available for INR ${effectivePrice}`,
      type: 'product_added',
      data: { productId: String(product._id), price: effectivePrice },
      sentBy: req.admin._id,
    });
  }

  return res.status(201).json({
    status: 'ok',
    message: 'Product created successfully',
    product,
  });
});

/**
 * GET /api/products
 * Lists products with optional filters: ?category=<id>, ?status=active|inactive, ?search=<text>
 */
const getProducts = asyncHandler(async (req, res) => {
  const query = req.query || {};
  const filter = {};

  const parsedStatus = parseStatusInput(query, true);
  if (parsedStatus.provided) {
    filter.isActive = parsedStatus.isActive;
  }

  if (query.category) {
    if (!mongoose.Types.ObjectId.isValid(query.category)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid category filter ID',
      });
    }
    filter.category = query.category;
  }

  if (typeof query.search === 'string' && query.search.trim()) {
    const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ name: regex }, { description: regex }];
  }

  const products = await populateProductQuery(Product.find(filter)).sort({ createdAt: -1 });

  return res.json({
    status: 'ok',
    count: products.length,
    products,
  });
});

/**
 * GET /api/products/:id
 * Fetches a single product by ID along with category and linked coupons.
 */
const getProductById = asyncHandler(async (req, res) => {
  const product = await findByIdOrFail(Product, req.params.id, res, 'Product', PRODUCT_POPULATES);
  if (!product) return;

  return res.json({
    status: 'ok',
    product,
  });
});

/**
 * PUT/PATCH /api/products/:id
 * Updates a product (Admin only).
 */
const updateProduct = asyncHandler(async (req, res) => {
  const uploadedImages = getUploadedImageUrls(req);
  const product = await findByIdOrFail(Product, req.params.id, res, 'Product');
  if (!product) {
    uploadedImages.forEach(deleteLocalUpload);
    return;
  }

  const wasActive = product.isActive;

  const body = req.body || {};

  try {
    if (body.name !== undefined) {
      const nextName = normalizeText(body.name);
      if (!nextName) {
        const err = new Error('Product name cannot be empty');
        err.status = 400;
        throw err;
      }
      product.name = nextName;
    }

    if (body.description !== undefined) {
      product.description = normalizeText(body.description);
    }
    if (body.price !== undefined && body.price !== '') {
      product.price = parseNonNegativeNumber(body.price, 'price');
    }
    if (body.discountPrice !== undefined && body.discountPrice !== '') {
      product.discountPrice = parseNonNegativeNumber(body.discountPrice, 'discountPrice');
    }
    if (body.stock !== undefined && body.stock !== '') {
      product.stock = parseNonNegativeNumber(body.stock, 'stock');
    }
    if (body.category !== undefined && body.category !== '') {
      product.category = await validateCategoryRef(body.category);
    }

    const couponIds = await resolveCouponRefs(body);
    if (couponIds !== undefined) {
      await Coupon.updateMany(
        { applicableProducts: product._id },
        { $pull: { applicableProducts: product._id } }
      );
      if (couponIds.length > 0) {
        await Coupon.updateMany(
          { _id: { $in: couponIds } },
          { $addToSet: { applicableProducts: product._id } }
        );
      }
      product.coupons = couponIds;
    }

    if (uploadedImages.length > 0) {
      if (body.keepExistingImages === 'true' || body.keepExistingImages === true) {
        product.images = [...product.images, ...uploadedImages];
      } else {
        product.images.forEach(deleteLocalUpload);
        product.images = uploadedImages;
      }
    } else if (body.images !== undefined || body.image !== undefined || body.photo !== undefined) {
      product.images = parseBodyImages(body);
    }

    const parsedStatus = parseStatusInput(body, product.isActive);
    if (parsedStatus.provided) {
      product.isActive = parsedStatus.isActive;
      product.status = parsedStatus.status;
    }

    await product.save();
  } catch (err) {
    uploadedImages.forEach(deleteLocalUpload);
    throw err;
  }

  const updated = await populateProductQuery(Product.findById(product._id));

  if (!wasActive && updated.isActive) {
    await notifyUsers({
      sendToAll: true,
      title: 'Product Back in Store!',
      body: `${updated.name} is now available.`,
      type: 'product_status',
      data: { productId: String(updated._id), status: updated.status },
      sentBy: req.admin._id,
    });
  }

  return res.json({
    status: 'ok',
    message: 'Product updated successfully',
    product: updated,
  });
});

/**
 * PATCH/PUT /api/products/:id/status
 * Changes or toggles product status (Admin only).
 */
const updateProductStatus = asyncHandler(async (req, res) => {
  const product = await findByIdOrFail(Product, req.params.id, res, 'Product');
  if (!product) return;

  const parsedStatus = parseStatusInput(req.body || {}, product.isActive);
  const nextIsActive = parsedStatus.provided ? parsedStatus.isActive : !product.isActive;

  product.isActive = nextIsActive;
  product.status = nextIsActive ? 'active' : 'inactive';
  await product.save();

  if (product.isActive) {
    await notifyUsers({
      sendToAll: true,
      title: 'Product Now Available!',
      body: `${product.name} is now active in store.`,
      type: 'product_status',
      data: { productId: String(product._id), status: product.status },
      sentBy: req.admin._id,
    });
  }

  return res.json({
    status: 'ok',
    message: `Product status changed to ${product.status}`,
    product,
  });
});

/**
 * DELETE /api/products/:id
 * Deletes a product and cleans up its local uploaded images and coupon links (Admin only).
 */
const deleteProduct = asyncHandler(async (req, res) => {
  const product = await findByIdOrFail(Product, req.params.id, res, 'Product');
  if (!product) return;

  product.images.forEach(deleteLocalUpload);
  await Coupon.updateMany(
    { applicableProducts: product._id },
    { $pull: { applicableProducts: product._id } }
  );
  await Wishlist.deleteMany({ product: product._id });
  await product.deleteOne();

  return res.json({
    status: 'ok',
    message: 'Product deleted successfully',
    product,
  });
});

module.exports = {
  createProduct,
  getProducts,
  getProductById,
  updateProduct,
  updateProductStatus,
  deleteProduct,
};
