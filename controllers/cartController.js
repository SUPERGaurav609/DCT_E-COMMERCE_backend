const mongoose = require('mongoose');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const { asyncHandler } = require('../utils/helpers');
const { summarizeLineItems } = require('../utils/pricing');
const { notifyUser, notifyAdminPanel } = require('../services/notificationService');

const PRODUCT_POPULATE_FIELDS = 'name price discountPrice stock images status isActive';

async function loadPopulatedCart(userId) {
  const cart = await Cart.findOne({ user: userId }).populate(
    'items.product',
    PRODUCT_POPULATE_FIELDS
  );

  if (!cart) {
    return {
      items: [],
      totalItems: 0,
      subtotal: 0,
      totalDiscount: 0,
      totalAmount: 0,
    };
  }

  // Drop stale references if a product was deleted from the catalog.
  const validEntries = cart.items.filter((entry) => entry.product);
  if (validEntries.length !== cart.items.length) {
    cart.items = validEntries.map((entry) => ({
      product: entry.product._id,
      quantity: entry.quantity,
    }));
    await cart.save();
  }

  const summary = summarizeLineItems(validEntries);
  return {
    _id: cart._id,
    user: cart.user,
    ...summary,
  };
}

function parseQuantity(rawQty, defaultQty = 1) {
  if (rawQty === undefined || rawQty === '') return defaultQty;
  const qty = Number(rawQty);
  if (!Number.isInteger(qty) || qty < 1) {
    const err = new Error('quantity must be a whole number of at least 1');
    err.status = 400;
    throw err;
  }
  return qty;
}

/**
 * POST /api/cart (and /api/cart/add)
 * Adds a product to the user's cart or increments its quantity.
 */
const addToCart = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const productId = body.productId || body.product;
  const quantity = parseQuantity(body.quantity, 1);

  if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
    return res.status(400).json({
      status: 'error',
      message: 'Valid productId is required',
    });
  }

  const product = await Product.findById(productId);
  if (!product || !product.isActive) {
    return res.status(404).json({
      status: 'error',
      message: 'Product not found or currently unavailable',
    });
  }

  let cart = await Cart.findOne({ user: req.user._id });
  if (!cart) {
    cart = new Cart({ user: req.user._id, items: [] });
  }

  const existingIndex = cart.items.findIndex(
    (item) => item.product.toString() === product._id.toString()
  );

  const nextQty =
    existingIndex >= 0 ? cart.items[existingIndex].quantity + quantity : quantity;

  if (product.stock < nextQty) {
    return res.status(400).json({
      status: 'error',
      message: `Insufficient stock. Available stock: ${product.stock}`,
    });
  }

  if (existingIndex >= 0) {
    cart.items[existingIndex].quantity = nextQty;
  } else {
    cart.items.push({ product: product._id, quantity });
  }

  await cart.save();
  const populatedCart = await loadPopulatedCart(req.user._id);

  await notifyUser({
    userId: req.user._id,
    title: 'Added to Cart',
    body: `${product.name} (x${quantity}) added to your cart.`,
    type: 'cart_added',
    data: { productId: String(product._id), quantity },
  });

  await notifyAdminPanel({
    title: 'Product Added to Cart',
    body: `${req.user.name || req.user.mobile} added ${product.name} (x${quantity}) to cart.`,
    type: 'cart_added_admin',
    data: {
      productId: String(product._id),
      userId: String(req.user._id),
      quantity,
    },
  });

  return res.status(200).json({
    status: 'ok',
    message: 'Product added to cart',
    cart: populatedCart,
  });
});

/**
 * GET /api/cart
 * Returns the authenticated user's cart with calculated totals.
 */
const getCart = asyncHandler(async (req, res) => {
  const cart = await loadPopulatedCart(req.user._id);
  return res.json({
    status: 'ok',
    cart,
  });
});

/**
 * PUT/PATCH /api/cart/item/:productId (and /api/cart/:productId)
 * Updates quantity of a specific product in the cart (removes if quantity <= 0).
 */
const updateCartItem = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(productId)) {
    return res.status(400).json({ status: 'error', message: 'Invalid product ID' });
  }

  const rawQty = req.body?.quantity;
  if (rawQty === undefined) {
    return res.status(400).json({ status: 'error', message: 'quantity is required' });
  }

  const quantity = Number(rawQty);
  if (!Number.isInteger(quantity)) {
    return res.status(400).json({ status: 'error', message: 'quantity must be an integer' });
  }

  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart) {
    return res.status(404).json({ status: 'error', message: 'Cart is empty' });
  }

  const idx = cart.items.findIndex((item) => item.product.toString() === productId);
  if (idx === -1) {
    return res.status(404).json({ status: 'error', message: 'Product not found in cart' });
  }

  if (quantity <= 0) {
    cart.items.splice(idx, 1);
  } else {
    const product = await Product.findById(productId);
    if (!product || !product.isActive) {
      return res.status(404).json({
        status: 'error',
        message: 'Product not found or currently unavailable',
      });
    }
    if (product.stock < quantity) {
      return res.status(400).json({
        status: 'error',
        message: `Insufficient stock. Available stock: ${product.stock}`,
      });
    }
    cart.items[idx].quantity = quantity;
  }

  await cart.save();
  const populatedCart = await loadPopulatedCart(req.user._id);

  return res.json({
    status: 'ok',
    message: 'Cart updated successfully',
    cart: populatedCart,
  });
});

/**
 * DELETE /api/cart/item/:productId (and /api/cart/:productId)
 * Removes a product from the user's cart.
 */
const removeCartItem = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(productId)) {
    return res.status(400).json({ status: 'error', message: 'Invalid product ID' });
  }

  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart) {
    return res.status(404).json({ status: 'error', message: 'Cart is empty' });
  }

  const before = cart.items.length;
  cart.items = cart.items.filter((item) => item.product.toString() !== productId);
  if (cart.items.length === before) {
    return res.status(404).json({ status: 'error', message: 'Product not found in cart' });
  }

  await cart.save();
  const populatedCart = await loadPopulatedCart(req.user._id);

  return res.json({
    status: 'ok',
    message: 'Product removed from cart',
    cart: populatedCart,
  });
});

/**
 * DELETE /api/cart
 * Clears all items from the user's cart.
 */
const clearCart = asyncHandler(async (req, res) => {
  await Cart.findOneAndUpdate({ user: req.user._id }, { items: [] });
  return res.json({
    status: 'ok',
    message: 'Cart cleared successfully',
    cart: {
      items: [],
      totalItems: 0,
      subtotal: 0,
      totalDiscount: 0,
      totalAmount: 0,
    },
  });
});

module.exports = {
  addToCart,
  getCart,
  updateCartItem,
  removeCartItem,
  clearCart,
};
