const crypto = require('crypto');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const OrvexaOrder = require('../src/models/OrvexaOrder');
const OrvexaPayment = require('../src/models/OrvexaPayment');
const OrvexaBusinessSettings = require('../src/models/OrvexaBusinessSettings');
const OrvexaShippingSettings = require('../src/models/OrvexaShippingSettings');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const OrvexaProduct = require('../src/models/OrvexaProduct');
const Address = require('../models/Address');
const Coupon = require('../models/Coupon');
const OrvexaCoupon = require('../src/models/OrvexaCoupon');
const getRazorpayClient = require('../config/razorpay');
const { asyncHandler, normalizeText, findByIdOrFail } = require('../utils/helpers');
const { getEffectiveUnitPrice } = require('../utils/pricing');
const { evaluateCoupon } = require('../utils/couponHelper');
const { notifyUser, notifyAdminPanel } = require('../services/notificationService');

const VALID_PAYMENT_METHODS = new Set(['cod', 'online']);
const VALID_ORDER_STATUSES = new Set([
  'pending',
  'placed',
  'confirmed',
  'shipped',
  'delivered',
  'cancelled',
]);

/**
 * Resolves the delivery address snapshot from addressId, inline shippingAddress, or default saved Address.
 */
async function resolveShippingAddress(user, body) {
  if (body.addressId) {
    if (!mongoose.Types.ObjectId.isValid(body.addressId)) {
      const err = new Error('Invalid addressId');
      err.status = 400;
      throw err;
    }
    const saved = await Address.findOne({ _id: body.addressId, user: user._id });
    if (!saved) {
      const err = new Error('Saved address not found');
      err.status = 404;
      throw err;
    }
    return {
      fullName: saved.fullName || user.name || '',
      mobile: saved.mobile || user.mobile || '',
      addressLine1: saved.addressLine1,
      addressLine2: saved.addressLine2,
      landmark: saved.landmark,
      city: saved.city,
      state: saved.state,
      pincode: saved.pincode,
      country: saved.country,
      addressType: saved.addressType,
    };
  }

  if (body.shippingAddress && typeof body.shippingAddress === 'object') {
    const s = body.shippingAddress;
    const addressLine1 = normalizeText(s.addressLine1 || s.address || s.street);
    const city = normalizeText(s.city);
    const state = normalizeText(s.state);
    const pincode = normalizeText(String(s.pincode ?? s.postalCode ?? ''));

    if (!addressLine1 || !city || !state || !pincode) {
      const err = new Error(
        'shippingAddress requires addressLine1 (or address), city, state, and pincode'
      );
      err.status = 400;
      throw err;
    }

    return {
      fullName: normalizeText(s.fullName || s.name) || user.name || '',
      mobile: normalizeText(s.mobile) || user.mobile || '',
      addressLine1,
      addressLine2: normalizeText(s.addressLine2),
      landmark: normalizeText(s.landmark),
      city,
      state,
      pincode,
      country: normalizeText(s.country) || 'India',
      addressType: normalizeText(s.addressType) || 'home',
    };
  }

  const defaultAddress =
    (await Address.findOne({ user: user._id, isDefault: true })) ||
    (await Address.findOne({ user: user._id }).sort({ createdAt: -1 }));

  if (!defaultAddress) {
    const err = new Error('Please add or select a delivery address before placing an order');
    err.status = 400;
    throw err;
  }

  return {
    fullName: defaultAddress.fullName || user.name || '',
    mobile: defaultAddress.mobile || user.mobile || '',
    addressLine1: defaultAddress.addressLine1,
    addressLine2: defaultAddress.addressLine2,
    landmark: defaultAddress.landmark,
    city: defaultAddress.city,
    state: defaultAddress.state,
    pincode: defaultAddress.pincode,
    country: defaultAddress.country,
    addressType: defaultAddress.addressType,
  };
}

/**
 * Finds an active product in either legacy Product or OrvexaProduct.
 */
async function findAnyActiveProduct(productId) {
  const legacy = await Product.findById(productId);
  if (legacy && legacy.isActive) return legacy;

  const orvexa = await OrvexaProduct.findById(productId);
  if (orvexa && orvexa.status === 'active') {
    return {
      _id: orvexa._id,
      name: orvexa.name,
      images: orvexa.images || [],
      price: orvexa.regularPrice,
      discountPrice: orvexa.sellingPrice,
      stock: orvexa.stockQuantity,
      isActive: true,
      isOrvexa: true,
    };
  }
  return null;
}

async function reserveStock(orderItems) {
  const reserved = [];
  try {
    for (const line of orderItems) {
      let updated = await Product.findOneAndUpdate(
        {
          _id: line.product,
          isActive: true,
          stock: { $gte: line.quantity },
        },
        { $inc: { stock: -line.quantity } },
        { new: true }
      );
      let isOrvexa = false;

      if (!updated) {
        updated = await OrvexaProduct.findOneAndUpdate(
          {
            _id: line.product,
            status: 'active',
            stockQuantity: { $gte: line.quantity },
          },
          { $inc: { stockQuantity: -line.quantity, soldCount: line.quantity } },
          { new: true }
        );
        isOrvexa = Boolean(updated);
      }

      if (!updated) {
        const err = new Error(`Insufficient stock or unavailable product: ${line.name}`);
        err.status = 400;
        throw err;
      }

      reserved.push({ product: line.product, quantity: line.quantity, isOrvexa });
    }
  } catch (err) {
    for (const item of reserved) {
      if (item.isOrvexa) {
        await OrvexaProduct.updateOne(
          { _id: item.product },
          { $inc: { stockQuantity: item.quantity, soldCount: -item.quantity } }
        );
      } else {
        await Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity } });
      }
    }
    throw err;
  }
}

async function syncOrderToAdminPanel(order, user, note = '') {
  try {
    const orderNumber = `ORD-${String(order._id).slice(-6).toUpperCase()}`;
    const mappedStatus =
      order.orderStatus === 'placed' ? 'confirmed' : (order.orderStatus || 'pending');
    const addr = order.shippingAddress || {};

    await OrvexaOrder.findOneAndUpdate(
      { _id: order._id },
      {
        $set: {
          orderNumber,
          customerName: user?.name || addr.fullName || 'ORVEXA Customer',
          customerEmail: user?.email || '',
          customerPhone: user?.mobile || addr.mobile || '',
          items: (order.items || []).map((i) => ({
            product: i.product,
            name: i.name,
            image: i.image || '',
            price: i.unitPrice ?? i.price ?? 0,
            quantity: i.quantity ?? 1,
            total: i.itemTotal ?? ((i.unitPrice ?? i.price ?? 0) * (i.quantity ?? 1)),
          })),
          deliveryAddress: {
            fullName: addr.fullName || user?.name || '',
            phone: addr.mobile || user?.mobile || '',
            addressLine1: addr.addressLine1 || '',
            addressLine2: addr.addressLine2 || '',
            city: addr.city || '',
            state: addr.state || '',
            pincode: addr.pincode || '',
            country: addr.country || 'India',
          },
          subtotal: order.subtotal ?? order.totalAmount ?? 0,
          discount: order.totalDiscount ?? 0,
          totalAmount: order.totalAmount ?? 0,
          paymentMethod: order.paymentMethod || 'cod',
          paymentStatus: order.paymentStatus || 'pending',
          orderStatus: mappedStatus,
          stockDeducted: mappedStatus !== 'pending' && mappedStatus !== 'cancelled',
        },
        $push: {
          timeline: {
            status: mappedStatus,
            note: note || `Order ${mappedStatus}`,
          },
        },
      },
      { upsert: true, new: true }
    );

    const txnId =
      order.razorpayPaymentId ||
      order.razorpayOrderId ||
      `COD-${String(order._id).slice(-6).toUpperCase()}`;

    await OrvexaPayment.findOneAndUpdate(
      { order: order._id },
      {
        $set: {
          order: order._id,
          transactionId: txnId,
          gateway: order.paymentMethod === 'online' ? 'razorpay' : 'cod',
          paymentMethod: order.paymentMethod || 'cod',
          amount: order.totalAmount ?? 0,
          currency: 'INR',
          status: order.paymentStatus || 'pending',
          paidAt: order.paidAt || null,
        },
      },
      { upsert: true, new: true }
    );
  } catch (err) {
    console.error('syncOrderToAdminPanel warning:', err.message);
  }
}

async function restoreStock(orderItems) {
  for (const item of orderItems) {
    const res = await Product.updateOne({ _id: item.product }, { $inc: { stock: item.quantity } });
    if (res.matchedCount === 0) {
      await OrvexaProduct.updateOne(
        { _id: item.product },
        { $inc: { stockQuantity: item.quantity, soldCount: -item.quantity } }
      );
    }
  }
}

/**
 * POST /api/orders/buy (also /api/orders/buy-now & /api/orders)
 * Supports two payment methods:
 * - "cod": Reserves stock immediately, places order, and clears cart.
 * - "online": Creates a Razorpay order and returns key + order details for Checkout.
 *             Stock & cart are finalized after /api/orders/verify-payment succeeds.
 */
const buyOrder = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const user = req.user;

  const paymentMethod = body.paymentMethod
    ? String(body.paymentMethod).trim().toLowerCase()
    : 'cod';
  if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
    return res.status(400).json({
      status: 'error',
      message: 'paymentMethod must be cod or online',
    });
  }

  const shippingAddress = await resolveShippingAddress(user, body);

  let rawLines = [];
  let boughtFrom = 'cart';
  let userCart = null;

  const directProductId = body.productId || body.product;
  if (directProductId) {
    boughtFrom = 'buy-now';
    if (!mongoose.Types.ObjectId.isValid(directProductId)) {
      return res.status(400).json({ status: 'error', message: 'Invalid productId' });
    }
    const quantity = body.quantity !== undefined ? Number(body.quantity) : 1;
    if (!Number.isInteger(quantity) || quantity < 1) {
      return res.status(400).json({
        status: 'error',
        message: 'quantity must be a whole number of at least 1',
      });
    }

    const product = await findAnyActiveProduct(directProductId);
    if (!product) {
      return res.status(404).json({
        status: 'error',
        message: 'Product not found or currently unavailable',
      });
    }
    rawLines = [{ product, quantity }];
  } else if (Array.isArray(body.items) && body.items.length > 0) {
    boughtFrom = 'cart';
    for (const entry of body.items) {
      const pid = entry?.productId || entry?.product || entry?._id;
      const qty = Number(entry?.quantity ?? 1);
      if (!pid || !mongoose.Types.ObjectId.isValid(pid)) {
        return res.status(400).json({ status: 'error', message: 'Invalid productId in items' });
      }
      if (!Number.isInteger(qty) || qty < 1) {
        return res.status(400).json({ status: 'error', message: 'Invalid quantity in items' });
      }
      const product = await findAnyActiveProduct(pid);
      if (!product) {
        return res.status(404).json({
          status: 'error',
          message: 'One or more products were not found or are unavailable',
        });
      }
      rawLines.push({ product, quantity: qty });
    }
  } else {
    userCart = await Cart.findOne({ user: user._id }).populate('items.product');
    const validCartItems = (userCart?.items || []).filter((item) => item.product);

    if (validCartItems.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Your cart is empty. Add products to cart or pass productId to buy',
      });
    }
    rawLines = validCartItems;
  }

  let totalItems = 0;
  let subtotal = 0;
  let itemsPayableTotal = 0;

  const evalLines = [];
  const orderItems = rawLines.map(({ product, quantity }) => {
    if (!product.isActive) {
      const err = new Error(`Product is currently unavailable: ${product.name}`);
      err.status = 400;
      throw err;
    }
    if (product.stock < quantity) {
      const err = new Error(`Insufficient stock for ${product.name}. Available: ${product.stock}`);
      err.status = 400;
      throw err;
    }

    const unitPrice = getEffectiveUnitPrice(product);
    const mrpTotal = product.price * quantity;
    const itemTotal = unitPrice * quantity;

    totalItems += quantity;
    subtotal += mrpTotal;
    itemsPayableTotal += itemTotal;
    evalLines.push({ product, quantity, itemTotal });

    return {
      product: product._id,
      name: product.name,
      image: product.images?.[0] || '',
      price: product.price,
      discountPrice: product.discountPrice,
      unitPrice,
      quantity,
      itemTotal,
    };
  });

  const productDiscount = Math.max(0, subtotal - itemsPayableTotal);

  let appliedCoupon = null;
  let couponCode = '';
  let couponDiscount = 0;
  let totalAmount = itemsPayableTotal;

  const rawCouponCode = normalizeText(body.couponCode || body.coupon);
  if (rawCouponCode) {
    const evaluated = await evaluateCoupon(rawCouponCode, evalLines);
    appliedCoupon = evaluated.coupon;
    couponCode = evaluated.couponCode;
    couponDiscount = evaluated.couponDiscount;
    totalAmount = evaluated.finalAmount;
  }

  const totalDiscount = productDiscount + couponDiscount;

  // Compute dynamic shipping charge from OrvexaShippingSettings
  let shippingCharge = 0;
  const shipCfg = await OrvexaShippingSettings.findOne({}).lean().catch(() => null);
  if (shipCfg && shipCfg.shippingStatus !== 'inactive' && shipCfg.shippingMethod !== 'free') {
    const threshold = Number(shipCfg.freeShippingThreshold) || 0;
    if (threshold <= 0 || totalAmount < threshold) {
      let zoneCharge = null;
      const addrState = (shippingAddress?.state || '').trim().toLowerCase();
      if (addrState && Array.isArray(shipCfg.deliveryZones)) {
        const matchedZone = shipCfg.deliveryZones.find(
          (z) =>
            z.status !== 'inactive' &&
            Array.isArray(z.states) &&
            z.states.some((s) => String(s).trim().toLowerCase() === addrState)
        );
        if (matchedZone) zoneCharge = Number(matchedZone.charge) || 0;
      }
      shippingCharge = zoneCharge !== null ? zoneCharge : Number(shipCfg.defaultShippingCharge) || 0;
    }
  }
  totalAmount += shippingCharge;

  if (paymentMethod === 'online') {
    const amountInPaise = Math.round(totalAmount * 100);
    if (amountInPaise < 100) {
      return res.status(400).json({
        status: 'error',
        message: 'Online payment requires a minimum payable amount of INR 1',
      });
    }

    const razorpay = getRazorpayClient();
    const receipt = `rcpt_${Date.now()}_${String(user._id).slice(-6)}`;
    const rzpOrder = await razorpay.orders.create({
      amount: amountInPaise,
      currency: 'INR',
      receipt,
      notes: {
        userId: String(user._id),
        boughtFrom,
        ...(couponCode ? { couponCode } : {}),
      },
    });

    const order = await Order.create({
      user: user._id,
      items: orderItems,
      shippingAddress,
      totalItems,
      subtotal,
      totalDiscount,
      coupon: appliedCoupon?._id,
      couponCode,
      couponDiscount,
      totalAmount,
      paymentMethod: 'online',
      paymentStatus: 'pending',
      orderStatus: 'pending',
      boughtFrom,
      razorpayOrderId: rzpOrder.id,
    });

    await syncOrderToAdminPanel(order, user, 'Awaiting Razorpay payment');

    return res.status(201).json({
      status: 'ok',
      requiresPayment: true,
      message: 'Razorpay order created. Complete payment and verify.',
      razorpayKeyId: process.env.RAZORPAY_KEY_ID,
      razorpayOrder: rzpOrder,
      order,
    });
  }

  // Cash on Delivery flow
  await reserveStock(orderItems);

  let order;
  try {
    order = await Order.create({
      user: user._id,
      items: orderItems,
      shippingAddress,
      totalItems,
      subtotal,
      totalDiscount,
      coupon: appliedCoupon?._id,
      couponCode,
      couponDiscount,
      totalAmount,
      paymentMethod: 'cod',
      paymentStatus: 'pending',
      orderStatus: 'placed',
      boughtFrom,
    });
  } catch (err) {
    await restoreStock(orderItems);
    throw err;
  }

  if (appliedCoupon) {
    await Promise.all([
      Coupon.updateOne({ _id: appliedCoupon._id }, { $inc: { usedCount: 1 } }),
      OrvexaCoupon.updateOne({ _id: appliedCoupon._id }, { $inc: { usedCount: 1 } }),
    ]);
  }

  if (boughtFrom === 'cart' && userCart) {
    userCart.items = [];
    await userCart.save();
  }

  await syncOrderToAdminPanel(order, user, 'COD order placed');

  await notifyUser({
    userId: user._id,
    title: 'Order Placed!',
    body: `Your COD order of INR ${totalAmount} (${totalItems} item(s)) has been placed.`,
    type: 'order_placed',
    data: { orderId: String(order._id), paymentMethod: 'cod', totalAmount },
  });

  await notifyAdminPanel({
    title: 'New Order Received!',
    body: `COD order #${order._id} of INR ${totalAmount} placed by ${user.name || user.mobile}.`,
    type: 'new_order_admin',
    data: {
      orderId: String(order._id),
      userId: String(user._id),
      paymentMethod: 'cod',
      totalAmount,
    },
  });

  return res.status(201).json({
    status: 'ok',
    requiresPayment: false,
    message: 'Order placed successfully (Cash on Delivery)',
    order,
  });
});

/**
 * POST /api/orders/verify-payment
 * Verifies Razorpay payment signature on the backend and finalizes the order.
 */
const verifyRazorpayPayment = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const razorpayOrderId = normalizeText(body.razorpay_order_id || body.razorpayOrderId);
  const razorpayPaymentId = normalizeText(body.razorpay_payment_id || body.razorpayPaymentId);
  const razorpaySignature = normalizeText(body.razorpay_signature || body.razorpaySignature);

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return res.status(400).json({
      status: 'error',
      verified: false,
      message: 'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required',
    });
  }

  const order = await Order.findOne({
    razorpayOrderId,
    user: req.user._id,
  });

  if (!order) {
    return res.status(404).json({
      status: 'error',
      verified: false,
      message: 'Order not found for this Razorpay order ID',
    });
  }

  if (order.paymentStatus === 'paid') {
    return res.json({
      status: 'ok',
      verified: true,
      message: 'Payment already verified',
      order,
    });
  }

  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    return res.status(500).json({
      status: 'error',
      verified: false,
      message: 'RAZORPAY_KEY_SECRET is not configured on the server',
    });
  }

  const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  const receivedBuf = Buffer.from(razorpaySignature, 'utf8');
  const isSignatureValid =
    expectedBuf.length === receivedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, receivedBuf);

  if (!isSignatureValid) {
    order.paymentStatus = 'failed';
    await order.save();
    return res.status(400).json({
      status: 'error',
      verified: false,
      message: 'Payment verification failed: invalid Razorpay signature',
    });
  }

  await reserveStock(order.items);

  try {
    order.paymentStatus = 'paid';
    order.orderStatus = 'placed';
    order.razorpayPaymentId = razorpayPaymentId;
    order.razorpaySignature = razorpaySignature;
    order.paidAt = new Date();
    await order.save();
  } catch (err) {
    await restoreStock(order.items);
    throw err;
  }

  if (order.boughtFrom === 'cart') {
    await Cart.findOneAndUpdate({ user: req.user._id }, { items: [] });
  }

  if (order.coupon) {
    await Promise.all([
      Coupon.updateOne({ _id: order.coupon }, { $inc: { usedCount: 1 } }),
      OrvexaCoupon.updateOne({ _id: order.coupon }, { $inc: { usedCount: 1 } }),
    ]);
  }

  await syncOrderToAdminPanel(order, req.user, `Razorpay payment verified (${razorpayPaymentId})`);

  await notifyUser({
    userId: req.user._id,
    title: 'Payment Verified & Order Placed!',
    body: `Payment of INR ${order.totalAmount} received. Your order has been placed.`,
    type: 'order_placed',
    data: { orderId: String(order._id), paymentMethod: 'online', totalAmount: order.totalAmount },
  });

  await notifyAdminPanel({
    title: 'New Paid Order Received!',
    body: `Online order #${order._id} of INR ${order.totalAmount} placed by ${req.user.name || req.user.mobile}.`,
    type: 'new_order_admin',
    data: {
      orderId: String(order._id),
      userId: String(req.user._id),
      paymentMethod: 'online',
      totalAmount: order.totalAmount,
    },
  });

  return res.json({
    status: 'ok',
    verified: true,
    message: 'Payment verified and order placed successfully',
    order,
  });
});

/**
 * POST /api/orders/payment-failed
 * Marks a pending online payment order as failed if Razorpay checkout fails or is dismissed.
 */
const markPaymentFailed = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const razorpayOrderId = normalizeText(body.razorpay_order_id || body.razorpayOrderId);
  const orderId = normalizeText(body.orderId);

  const query = { user: req.user._id };
  if (razorpayOrderId) {
    query.razorpayOrderId = razorpayOrderId;
  } else if (orderId && mongoose.Types.ObjectId.isValid(orderId)) {
    query._id = orderId;
  } else {
    return res.status(400).json({
      status: 'error',
      message: 'razorpay_order_id or valid orderId is required',
    });
  }

  const order = await Order.findOne(query);
  if (!order) {
    return res.status(404).json({ status: 'error', message: 'Order not found' });
  }

  if (order.paymentStatus === 'paid') {
    return res.status(400).json({
      status: 'error',
      message: 'Cannot mark an already paid order as failed',
    });
  }

  order.paymentStatus = 'failed';
  order.orderStatus = 'cancelled';
  await order.save();
  await syncOrderToAdminPanel(order, req.user, 'Cancelled by customer');
  await syncOrderToAdminPanel(order, req.user, 'Online payment failed or cancelled');

  await notifyUser({
    userId: req.user._id,
    title: 'Payment Failed',
    body: `Payment for order #${order._id} failed and the order was cancelled.`,
    type: 'order_cancelled',
    data: { orderId: String(order._id), paymentStatus: 'failed' },
  });

  return res.json({
    status: 'ok',
    message: 'Order marked as payment failed',
    order,
  });
});

/**
 * GET /api/orders/my-orders
 * Lists all orders placed by the authenticated user.
 */
const getMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  const ids = orders.map((o) => o._id);
  const adminOrders = ids.length
    ? await OrvexaOrder.find({ _id: { $in: ids } })
        .select('orderNumber orderStatus paymentStatus timeline')
        .lean()
    : [];
  const adminMap = new Map(adminOrders.map((a) => [String(a._id), a]));

  const merged = orders.map((o) => {
    const a = adminMap.get(String(o._id));
    const slimItems = Array.isArray(o.items)
      ? o.items.map((it) => ({
          ...it,
          image:
            typeof it.image === 'string' && it.image.startsWith('data:image') && it.product
              ? `/api/v1/store/media/product/${it.product}`
              : (it.image || ''),
        }))
      : [];
    return {
      ...o,
      items: slimItems,
      orderNumber: a?.orderNumber || `ORD-${String(o._id).slice(-6).toUpperCase()}`,
      orderStatus: a?.orderStatus || (o.orderStatus === 'placed' ? 'confirmed' : o.orderStatus),
      paymentStatus: a?.paymentStatus || o.paymentStatus,
      timeline: a?.timeline || [],
    };
  });

  return res.json({
    status: 'ok',
    count: merged.length,
    orders: merged,
  });
});

/**
 * GET /api/orders/:id
 * Fetches a single order belonging to the authenticated user.
 */
const getMyOrderById = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ status: 'error', message: 'Invalid order ID' });
  }

  const [order, adminOrder] = await Promise.all([
    Order.findOne({ _id: req.params.id, user: req.user._id }).lean(),
    OrvexaOrder.findById(req.params.id)
      .select('orderNumber orderStatus paymentStatus timeline')
      .lean(),
  ]);
  if (!order) {
    return res.status(404).json({ status: 'error', message: 'Order not found' });
  }

  return res.json({
    status: 'ok',
    order: {
      ...order,
      orderNumber: adminOrder?.orderNumber || `ORD-${String(order._id).slice(-6).toUpperCase()}`,
      orderStatus:
        adminOrder?.orderStatus ||
        (order.orderStatus === 'placed' ? 'confirmed' : order.orderStatus),
      paymentStatus: adminOrder?.paymentStatus || order.paymentStatus,
      timeline: adminOrder?.timeline || [],
    },
  });
});

/**
 * PATCH /api/orders/:id/cancel
 * Cancels a user's order if it has not been shipped/delivered yet and restores reserved stock.
 */
const cancelMyOrder = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ status: 'error', message: 'Invalid order ID' });
  }

  const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
  if (!order) {
    return res.status(404).json({ status: 'error', message: 'Order not found' });
  }

  if (order.orderStatus === 'cancelled') {
    return res.status(400).json({ status: 'error', message: 'Order is already cancelled' });
  }
  if (order.orderStatus === 'shipped' || order.orderStatus === 'delivered') {
    return res.status(400).json({
      status: 'error',
      message: `Cannot cancel order once it is ${order.orderStatus}`,
    });
  }

  // Only restore stock if stock was actually reserved (i.e., not an unpaid "pending" online order).
  if (order.orderStatus !== 'pending') {
    await restoreStock(order.items);
  }

  order.orderStatus = 'cancelled';
  await order.save();
  await syncOrderToAdminPanel(order, req.user, 'Cancelled by customer');

  await notifyUser({
    userId: req.user._id,
    title: 'Order Cancelled',
    body: `Your order #${order._id} has been cancelled.`,
    type: 'order_cancelled',
    data: { orderId: String(order._id) },
  });

  return res.json({
    status: 'ok',
    message: 'Order cancelled successfully',
    order,
  });
});

/**
 * POST /api/orders/:id/return
 * Customer requests return/refund for a delivered order.
 */
const requestReturnMyOrder = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ status: 'error', message: 'Invalid order ID' });
  }

  const reason = normalizeText(req.body?.reason) || 'Customer requested return';
  const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
  if (!order) {
    return res.status(404).json({ status: 'error', message: 'Order not found' });
  }

  if (order.orderStatus !== 'delivered') {
    return res.status(400).json({
      status: 'error',
      message: 'Return request is only available after the order is delivered',
    });
  }

  order.orderStatus = 'returned';
  await order.save();

  await OrvexaOrder.findOneAndUpdate(
    { _id: order._id },
    {
      $set: { orderStatus: 'returned', returnReason: reason },
      $push: { timeline: { status: 'returned', note: reason } },
    }
  ).catch(() => {});

  await notifyAdminPanel({
    title: `Return Requested: #${String(order._id).slice(-6).toUpperCase()}`,
    body: `${req.user?.name || 'Customer'} requested return — ${reason}`,
    type: 'order_return_admin',
    data: { orderId: String(order._id), reason },
  });

  return res.json({
    status: 'ok',
    message: 'Return request submitted successfully',
    order,
  });
});

/**
 * GET /api/orders/admin/all
 * Lists all orders for Admin. Optional filter: ?orderStatus=pending|placed|confirmed|shipped|delivered|cancelled
 */
const getAllOrdersAdmin = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query?.orderStatus) {
    const status = String(req.query.orderStatus).trim().toLowerCase();
    if (!VALID_ORDER_STATUSES.has(status)) {
      return res.status(400).json({ status: 'error', message: 'Invalid orderStatus filter' });
    }
    filter.orderStatus = status;
  }

  const orders = await Order.find(filter)
    .populate('user', 'name email mobile')
    .sort({ createdAt: -1 });

  return res.json({
    status: 'ok',
    count: orders.length,
    orders,
  });
});

/**
 * PATCH /api/orders/admin/:id/status
 * Updates an order's status (Admin only). Restores stock if a placed/confirmed order is cancelled.
 */
const updateOrderStatusAdmin = asyncHandler(async (req, res) => {
  const order = await findByIdOrFail(Order, req.params.id, res, 'Order');
  if (!order) return;

  const nextStatus = normalizeText(req.body?.orderStatus || req.body?.status).toLowerCase();
  if (!VALID_ORDER_STATUSES.has(nextStatus)) {
    return res.status(400).json({
      status: 'error',
      message: 'orderStatus must be pending, placed, confirmed, shipped, delivered, or cancelled',
    });
  }

  if (
    nextStatus === 'cancelled' &&
    order.orderStatus !== 'cancelled' &&
    order.orderStatus !== 'pending'
  ) {
    await restoreStock(order.items);
  }

  order.orderStatus = nextStatus;
  if (nextStatus === 'delivered' && order.paymentStatus === 'pending') {
    order.paymentStatus = 'paid';
  }
  await order.save();

  await notifyUser({
    userId: order.user,
    title: 'Order Status Updated',
    body: `Your order #${order._id} status is now ${order.orderStatus.toUpperCase()}.`,
    type: 'order_status',
    data: { orderId: String(order._id), orderStatus: order.orderStatus },
    sentBy: req.admin._id,
  });

  return res.json({
    status: 'ok',
    message: `Order status changed to ${order.orderStatus}`,
    order,
  });
});

/**
 * GET /api/orders/razorpay-checkout?orderId=...
 * Serves official Razorpay Checkout HTML page for mobile browser / WebView payment.
 */
const razorpayCheckoutPage = asyncHandler(async (req, res) => {
  const orderId = normalizeText(req.query.orderId);
  if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
    return res.status(400).send('Invalid orderId');
  }
  const order = await Order.findById(orderId).populate('user', 'name email mobile').lean();
  if (!order || !order.razorpayOrderId) {
    return res.status(404).send('Razorpay order not found');
  }
  if (order.paymentStatus === 'paid') {
    return res.send('<html><body style="font-family:sans-serif;text-align:center;padding:40px"><h2>Payment Already Completed</h2><p>You can return to the ORVEXA app.</p></body></html>');
  }

  const keyId = process.env.RAZORPAY_KEY_ID || '';
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.get('host');
  const callbackUrl = `${proto}://${host}/api/orders/razorpay-callback`;
  const amountPaise = Math.round((order.totalAmount || 0) * 100);
  const custName = (order.user?.name || order.shippingAddress?.fullName || 'ORVEXA Customer').replace(/"/g, '');
  const custEmail = (order.user?.email || 'customer@orvexa.com').replace(/"/g, '');
  const custPhone = (order.user?.mobile || order.shippingAddress?.mobile || '').replace(/"/g, '');

  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self' https://*.razorpay.com; script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://*.razorpay.com; frame-src https://*.razorpay.com; style-src 'self' 'unsafe-inline';"
  );
  return res.send(`<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ORVEXA Secure Payment</title>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
</head>
<body style="margin:0;font-family:sans-serif;background:#FAF6F2;display:flex;align-items:center;justify-content:center;min-height:100vh;">
  <div style="background:#fff;padding:28px;border-radius:16px;box-shadow:0 4px 20px rgba(0,0,0,0.08);text-align:center;max-width:360px;width:90%;">
    <h2 style="margin:0 0 8px;color:#141210;">ORVEXA Checkout</h2>
    <p style="margin:0 0 18px;color:#5A5550;font-size:14px;">Payable Amount: <strong>&#8377;${order.totalAmount}</strong></p>
    <button id="payBtn" style="background:#9A5B13;color:#fff;border:none;padding:14px 24px;border-radius:999px;font-size:15px;font-weight:700;cursor:pointer;width:100%;">Pay Now with Razorpay</button>
  </div>
  <script>
    var options = {
      key: "${keyId}",
      amount: "${amountPaise}",
      currency: "INR",
      name: "ORVEXA",
      description: "Order #${String(order._id).slice(-6).toUpperCase()}",
      order_id: "${order.razorpayOrderId}",
      callback_url: "${callbackUrl}",
      redirect: true,
      prefill: { name: "${custName}", email: "${custEmail}", contact: "${custPhone}" },
      modal: {
        ondismiss: function() {
          if (window.OrvexaPay && window.OrvexaPay.onPaymentFailed) {
            window.OrvexaPay.onPaymentFailed();
          }
        }
      },
      theme: { color: "#9A5B13" }
    };
    var rzp = new Razorpay(options);
    document.getElementById('payBtn').onclick = function(e) { rzp.open(); e.preventDefault(); };
    window.onload = function() { rzp.open(); };
  </script>
</body>
</html>`);
});

/**
 * POST /api/orders/razorpay-callback
 * Verifies Razorpay redirect callback signature and finalizes the order.
 */
const razorpayCallback = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const razorpayOrderId = normalizeText(body.razorpay_order_id);
  const razorpayPaymentId = normalizeText(body.razorpay_payment_id);
  const razorpaySignature = normalizeText(body.razorpay_signature);

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return res.status(400).send('<h2>Payment failed or incomplete. Please return to the ORVEXA app.</h2>');
  }

  const order = await Order.findOne({ razorpayOrderId }).populate('user', 'name email mobile');
  if (!order) {
    return res.status(404).send('<h2>Order not found.</h2>');
  }

  const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
  const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  const receivedBuf = Buffer.from(razorpaySignature, 'utf8');
  const valid =
    expectedBuf.length === receivedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, receivedBuf);

  if (!valid) {
    order.paymentStatus = 'failed';
    await order.save();
    await syncOrderToAdminPanel(order, order.user, 'Razorpay callback signature mismatch');
    return res.status(400).send('<h2>Payment verification failed. Please return to ORVEXA app.</h2>');
  }

  if (order.paymentStatus !== 'paid') {
    await reserveStock(order.items);
    order.paymentStatus = 'paid';
    order.orderStatus = 'placed';
    order.razorpayPaymentId = razorpayPaymentId;
    order.razorpaySignature = razorpaySignature;
    order.paidAt = new Date();
    await order.save();

    if (order.boughtFrom === 'cart') {
      await Cart.findOneAndUpdate({ user: order.user?._id || order.user }, { items: [] });
    }
    await syncOrderToAdminPanel(order, order.user, `Razorpay payment verified (${razorpayPaymentId})`);
  }

  return res.send(`<!DOCTYPE html>
<html>
<head><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>Payment Successful</title></head>
<body style="margin:0;font-family:sans-serif;background:#FAF6F2;display:flex;align-items:center;justify-content:center;min-height:100vh;">
  <div style="background:#fff;padding:28px;border-radius:16px;box-shadow:0 4px 20px rgba(0,0,0,0.08);text-align:center;max-width:360px;width:90%;">
    <div style="font-size:46px;margin-bottom:10px;">&#9989;</div>
    <h2 style="margin:0 0 8px;color:#15803D;">Payment Successful!</h2>
    <p style="margin:0 0 10px;color:#5A5550;font-size:14px;">Payment ID: <strong>${razorpayPaymentId}</strong></p>
    <p style="margin:0;color:#141210;font-size:14px;">Returning to <strong>ORVEXA App</strong>...</p>
  </div>
  <script>
    setTimeout(function() {
      if (window.OrvexaPay && window.OrvexaPay.onPaymentSuccess) {
        window.OrvexaPay.onPaymentSuccess();
      }
    }, 600);
  </script>
</body>
</html>`);
});

/**
 * GET /api/orders/:id/invoice
 * Renders a premium printable/downloadable ORVEXA Tax Invoice HTML page.
 */
const getMyOrderInvoice = asyncHandler(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).send('Invalid order ID');
  }
  const [order, adminOrder, business] = await Promise.all([
    Order.findOne({ _id: req.params.id, user: req.user._id }).populate('user', 'name email mobile').lean(),
    OrvexaOrder.findById(req.params.id).lean(),
    OrvexaBusinessSettings.findOne({}).lean(),
  ]);
  if (!order) return res.status(404).send('Order not found');

  const orderNo = adminOrder?.orderNumber || `ORD-${String(order._id).slice(-6).toUpperCase()}`;
  const invNo = `INV-${orderNo}`;
  const addr = order.shippingAddress || {};
  const items = order.items || [];
  const rowsHtml = items
    .map(
      (it, i) => `<tr>
        <td style="padding:10px 8px;border-bottom:1px solid #EFECE3;">${i + 1}. ${it.name}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #EFECE3;text-align:center;">${it.quantity}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #EFECE3;text-align:right;">&#8377;${it.unitPrice ?? it.price ?? 0}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #EFECE3;text-align:right;font-weight:700;">&#8377;${it.itemTotal ?? 0}</td>
      </tr>`
    )
    .join('');

  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';"
  );
  return res.send(`<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${invNo} - ORVEXA Invoice</title>
  <style>
    @media print { .no-print { display: none !important; } body { background: #fff !important; } }
  </style>
</head>
<body style="margin:0;padding:16px;font-family:sans-serif;background:#FAF6F2;color:#141210;">
  <div style="max-width:680px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #E5DFCE;">
    <div style="background:#0E0C0A;color:#fff;padding:20px 24px;display:flex;justify-content:space-between;align-items:center;">
      <div>
        <div style="font-size:22px;font-weight:800;letter-spacing:1px;color:#F3CF7A;">${business?.businessName || 'ORVEXA'}</div>
        <div style="font-size:12px;color:#CFC9C0;margin-top:4px;">${business?.email || 'support@orvexa.com'} ${business?.gstNumber ? '• GSTIN: ' + business.gstNumber : ''}</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:11px;letter-spacing:1.2px;color:#F3CF7A;font-weight:700;">TAX INVOICE</div>
        <div style="font-size:16px;font-weight:800;margin-top:2px;">#${invNo}</div>
      </div>
    </div>
    <div style="padding:20px 24px;">
      <div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:18px;font-size:13px;">
        <div>
          <div style="font-size:11px;color:#6B6456;font-weight:700;text-transform:uppercase;">Billed & Shipped To</div>
          <div style="font-weight:700;margin-top:4px;">${addr.fullName || order.user?.name || 'Customer'}</div>
          <div style="color:#5A5550;">${[addr.addressLine1, addr.addressLine2, addr.city, addr.state].filter(Boolean).join(', ')} ${addr.pincode ? '- ' + addr.pincode : ''}</div>
          <div style="color:#5A5550;">Phone: ${addr.mobile || order.user?.mobile || ''}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:11px;color:#6B6456;font-weight:700;text-transform:uppercase;">Order Info</div>
          <div style="margin-top:4px;">Order: <strong>#${orderNo}</strong></div>
          <div>Date: ${new Date(order.createdAt).toLocaleDateString('en-IN')}</div>
          <div>Payment: <strong style="text-transform:uppercase;">${order.paymentMethod} (${adminOrder?.paymentStatus || order.paymentStatus})</strong></div>
        </div>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#FAF8F3;color:#6B6456;text-transform:uppercase;font-size:11px;">
            <th style="padding:10px 8px;text-align:left;">Item</th>
            <th style="padding:10px 8px;text-align:center;">Qty</th>
            <th style="padding:10px 8px;text-align:right;">Price</th>
            <th style="padding:10px 8px;text-align:right;">Total</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div style="margin-top:16px;padding-top:12px;border-top:1px solid #E5DFCE;font-size:13px;">
        <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>Subtotal</span><span>&#8377;${order.subtotal || order.totalAmount}</span></div>
        ${(order.totalDiscount || 0) > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:4px;color:#15803D;"><span>Discount</span><span>-&#8377;${order.totalDiscount}</span></div>` : ''}
        <div style="display:flex;justify-content:space-between;font-size:17px;font-weight:800;margin-top:8px;"><span>Grand Total</span><span>&#8377;${order.totalAmount}</span></div>
      </div>
      <div class="no-print" style="margin-top:20px;text-align:center;">
        <button onclick="window.print()" style="background:#9A5B13;color:#fff;border:none;padding:12px 24px;border-radius:999px;font-size:14px;font-weight:700;cursor:pointer;">Save / Print PDF Invoice</button>
      </div>
    </div>
  </div>
</body>
</html>`);
});

module.exports = {
  buyOrder,
  verifyRazorpayPayment,
  markPaymentFailed,
  razorpayCheckoutPage,
  razorpayCallback,
  getMyOrders,
  getMyOrderById,
  getMyOrderInvoice,
  cancelMyOrder,
  requestReturnMyOrder,
  getAllOrdersAdmin,
  updateOrderStatusAdmin,
};
