const mongoose = require('mongoose');
const env = require('../config/env');
const Admin = require('../../models/Admin');
const OrvexaCategory = require('../models/OrvexaCategory');
const OrvexaProduct = require('../models/OrvexaProduct');
const OrvexaProductVariant = require('../models/OrvexaProductVariant');
const OrvexaCustomer = require('../models/OrvexaCustomer');
const OrvexaOrder = require('../models/OrvexaOrder');
const OrvexaPayment = require('../models/OrvexaPayment');
const OrvexaCoupon = require('../models/OrvexaCoupon');
const OrvexaOffer = require('../models/OrvexaOffer');
const OrvexaBanner = require('../models/OrvexaBanner');
const OrvexaStockHistory = require('../models/OrvexaStockHistory');
const OrvexaWebsiteSettings = require('../models/OrvexaWebsiteSettings');
const OrvexaAppSettings = require('../models/OrvexaAppSettings');
const OrvexaShippingSettings = require('../models/OrvexaShippingSettings');
const OrvexaBusinessSettings = require('../models/OrvexaBusinessSettings');

function makeBase64Image(title, subtitle, bg1 = '#0866F5', bg2 = '#101B35', w = 400, h = 400) {
  const safeTitle = String(title).replace(/[<>&"]/g, '');
  const safeSub = String(subtitle || '').replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="${w}" height="${h}" rx="24" fill="url(#g)"/>
    <circle cx="${Math.round(w * 0.85)}" cy="${Math.round(h * 0.2)}" r="${Math.round(h * 0.18)}" fill="rgba(255,255,255,0.12)"/>
    <circle cx="${Math.round(w * 0.15)}" cy="${Math.round(h * 0.82)}" r="${Math.round(h * 0.14)}" fill="rgba(255,255,255,0.08)"/>
    <text x="50%" y="48%" dominant-baseline="middle" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-size="${Math.round(h * 0.095)}" font-weight="700">${safeTitle}</text>
    <text x="50%" y="62%" dominant-baseline="middle" text-anchor="middle" fill="rgba(255,255,255,0.85)" font-family="Inter,Arial,sans-serif" font-size="${Math.round(h * 0.05)}">${safeSub}</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

async function seedFullData() {
  const admin = await Admin.findOne({ email: env.seedAdminEmail.toLowerCase() });
  if (!admin) {
    await Admin.create({
      name: env.seedAdminName,
      email: env.seedAdminEmail.toLowerCase(),
      password: env.seedAdminPassword,
      mobile: env.seedAdminMobile,
    });
  }

  // 1. 10 Categories with Base64 images
  const categorySpecs = [
    { name: 'Electronics', slug: 'electronics', description: 'Laptops, audio & smart electronics', c1: '#0866F5', c2: '#101B35' },
    { name: 'Fashion', slug: 'fashion', description: 'Men & women trendy apparel', c1: '#7C3AED', c2: '#312E81' },
    { name: 'Footwear', slug: 'footwear', description: 'Running shoes, sneakers & boots', c1: '#10B981', c2: '#064E3B' },
    { name: 'Beauty & Cosmetics', slug: 'beauty-cosmetics', description: 'Skincare, serums & makeup', c1: '#EC4899', c2: '#831843' },
    { name: 'Mobiles & Gadgets', slug: 'mobiles-gadgets', description: 'Smartphones, watches & earbuds', c1: '#0EA5E9', c2: '#0C4A6E' },
    { name: 'Furniture', slug: 'furniture', description: 'Modern home & office furniture', c1: '#D97706', c2: '#78350F' },
    { name: 'Home & Kitchen', slug: 'home-kitchen', description: 'Appliances, cookware & decor', c1: '#14B8A6', c2: '#134E4A' },
    { name: 'Sports & Fitness', slug: 'sports-fitness', description: 'Gym gear, yoga mats & cycles', c1: '#EF4444', c2: '#7F1D1D' },
    { name: 'Grocery', slug: 'grocery', description: 'Organic staples & gourmet foods', c1: '#22C55E', c2: '#14532D' },
    { name: 'Watches & Accessories', slug: 'watches-accessories', description: 'Analog, smartwatches & bags', c1: '#6366F1', c2: '#1E1B4B' },
  ];

  const catMap = {};
  for (let i = 0; i < categorySpecs.length; i++) {
    const c = categorySpecs[i];
    const doc = await OrvexaCategory.findOneAndUpdate(
      { slug: c.slug },
      {
        $set: {
          name: c.name,
          image: makeBase64Image(c.name, 'ORVEXA Category', c.c1, c.c2),
          index: i + 1,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    catMap[c.slug] = doc._id;
  }

  // 2. 10 Products with Base64 images
  const productSpecs = [
    {
      name: 'Sony WH-1000XM5 Wireless Headphones',
      slug: 'sony-wh-1000xm5-wireless-headphones',
      category: catMap.electronics,
      shortDescription: 'Industry-leading noise cancelling Bluetooth headphones',
      regularPrice: 34990,
      sellingPrice: 27990,
      taxRate: 18,
      sku: 'ORV-ELEC-001',
      stockQuantity: 42,
      lowStockThreshold: 5,
      isFeatured: true,
      soldCount: 245,
      c1: '#0866F5',
      c2: '#101B35',
    },
    {
      name: 'Apple iPhone 15 Pro (256GB)',
      slug: 'apple-iphone-15-pro-256gb',
      category: catMap['mobiles-gadgets'],
      shortDescription: 'Titanium design with A17 Pro chip and 48MP camera',
      regularPrice: 134900,
      sellingPrice: 124900,
      taxRate: 18,
      sku: 'ORV-MOB-002',
      stockQuantity: 18,
      lowStockThreshold: 5,
      isFeatured: true,
      soldCount: 198,
      c1: '#1E293B',
      c2: '#0F172A',
    },
    {
      name: 'Nike Air Zoom Pegasus Running Shoes',
      slug: 'nike-air-zoom-pegasus-shoes',
      category: catMap.footwear,
      shortDescription: 'Responsive cushioning for daily road running',
      regularPrice: 11495,
      sellingPrice: 8995,
      taxRate: 12,
      sku: 'ORV-FTW-003',
      stockQuantity: 4,
      lowStockThreshold: 5,
      isFeatured: true,
      soldCount: 142,
      c1: '#EA580C',
      c2: '#7C2D12',
    },
    {
      name: 'Zara Classic Oversized Cotton T-Shirt',
      slug: 'zara-classic-oversized-tshirt',
      category: catMap.fashion,
      shortDescription: '100% organic combed cotton everyday crew neck tee',
      regularPrice: 1990,
      sellingPrice: 1490,
      taxRate: 5,
      sku: 'ORV-FSH-004',
      stockQuantity: 85,
      lowStockThreshold: 10,
      isFeatured: false,
      soldCount: 186,
      c1: '#7C3AED',
      c2: '#312E81',
    },
    {
      name: 'Samsung Galaxy Watch 6 Classic',
      slug: 'samsung-galaxy-watch-6-classic',
      category: catMap['watches-accessories'],
      shortDescription: 'Rotating bezel smartwatch with AMOLED display',
      regularPrice: 36999,
      sellingPrice: 29999,
      taxRate: 18,
      sku: 'ORV-WTC-005',
      stockQuantity: 27,
      lowStockThreshold: 5,
      isFeatured: true,
      soldCount: 112,
      c1: '#0EA5E9',
      c2: '#0C4A6E',
    },
    {
      name: 'Lakme Absolute Vitamin C Serum',
      slug: 'lakme-absolute-vitamin-c-serum',
      category: catMap['beauty-cosmetics'],
      shortDescription: 'Brightening facial serum with Kakadu Plum extract',
      regularPrice: 899,
      sellingPrice: 699,
      taxRate: 18,
      sku: 'ORV-BTY-006',
      stockQuantity: 64,
      lowStockThreshold: 10,
      isFeatured: false,
      soldCount: 95,
      c1: '#EC4899',
      c2: '#831843',
    },
    {
      name: 'IKEA Markus Ergonomic Office Chair',
      slug: 'ikea-markus-ergonomic-office-chair',
      category: catMap.furniture,
      shortDescription: 'High-back mesh lumbar support office chair',
      regularPrice: 16990,
      sellingPrice: 14490,
      taxRate: 18,
      sku: 'ORV-FRN-007',
      stockQuantity: 3,
      lowStockThreshold: 5,
      isFeatured: false,
      soldCount: 54,
      c1: '#D97706',
      c2: '#78350F',
    },
    {
      name: 'Philips Digital Air Fryer 4.1L',
      slug: 'philips-digital-air-fryer-41l',
      category: catMap['home-kitchen'],
      shortDescription: 'Rapid Air technology for healthy low-oil cooking',
      regularPrice: 10995,
      sellingPrice: 8495,
      taxRate: 18,
      sku: 'ORV-HOM-008',
      stockQuantity: 31,
      lowStockThreshold: 5,
      isFeatured: true,
      soldCount: 78,
      c1: '#14B8A6',
      c2: '#134E4A',
    },
    {
      name: 'Puma Pro Training Yoga & Gym Mat',
      slug: 'puma-pro-training-yoga-mat',
      category: catMap['sports-fitness'],
      shortDescription: '6mm anti-slip high-density exercise mat',
      regularPrice: 2499,
      sellingPrice: 1799,
      taxRate: 12,
      sku: 'ORV-SPT-009',
      stockQuantity: 52,
      lowStockThreshold: 8,
      isFeatured: false,
      soldCount: 63,
      c1: '#059669',
      c2: '#064E3B',
    },
    {
      name: 'boAt Stone 1200 Portable Bluetooth Speaker',
      slug: 'boat-stone-1200-bluetooth-speaker',
      category: catMap.electronics,
      shortDescription: '14W RMS stereo sound with IPX7 water resistance',
      regularPrice: 6990,
      sellingPrice: 3999,
      taxRate: 18,
      sku: 'ORV-ELEC-010',
      stockQuantity: 39,
      lowStockThreshold: 5,
      isFeatured: false,
      soldCount: 121,
      c1: '#DC2626',
      c2: '#7F1D1D',
    },
  ];

  const products = [];
  for (const p of productSpecs) {
    const shortTitle = p.name.split(' ').slice(0, 2).join(' ');
    const img1 = makeBase64Image(shortTitle, `₹${p.sellingPrice.toLocaleString('en-IN')} • Front View`, p.c1, p.c2);
    const img2 = makeBase64Image(shortTitle, 'Side Profile View', '#1E293B', p.c1);
    const img3 = makeBase64Image(shortTitle, 'Key Feature View', p.c2, '#0F172A');
    const img4 = makeBase64Image(shortTitle, 'In The Box', '#0866F5', p.c2);
    const highlights = [
      p.shortDescription,
      `Genuine ${p.sku} certified quality product`,
      '7 Days Easy Replacement & Return Policy',
      `GST Invoice Included (${p.taxRate}% Tax)`,
    ];
    const specifications = [
      { group: 'General', key: 'Model SKU', value: p.sku },
      { group: 'General', key: 'In The Box', value: `${p.name}, User Manual, Warranty Card` },
      { group: 'Pricing & Tax', key: 'MRP', value: `₹${p.regularPrice.toLocaleString('en-IN')}` },
      { group: 'Pricing & Tax', key: 'GST Rate', value: `${p.taxRate}%` },
    ];
    const doc = await OrvexaProduct.findOneAndUpdate(
      { slug: p.slug },
      {
        $set: {
          name: p.name,
          category: p.category,
          shortDescription: p.shortDescription,
          fullDescription: `${p.shortDescription}. Authentic quality product curated for the ORVEXA Universal Store.`,
          regularPrice: p.regularPrice,
          sellingPrice: p.sellingPrice,
          taxRate: p.taxRate,
          sku: p.sku,
          stockQuantity: p.stockQuantity,
          lowStockThreshold: p.lowStockThreshold,
          stockStatus: p.stockQuantity <= 0 ? 'out_of_stock' : p.stockQuantity <= p.lowStockThreshold ? 'low_stock' : 'in_stock',
          images: [img1, img2, img3, img4],
          highlights,
          specifications,
          hasVariants: true,
          isFeatured: p.isFeatured,
          soldCount: p.soldCount,
          seoTitle: p.name,
          seoDescription: p.shortDescription,
          status: 'active',
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    products.push(doc);
  }

  // 5. 10 Product Variants
  const variantSpecs = [
    { product: products[0], sku: 'ORV-ELEC-001-BLK', price: 27990, stock: 22, options: { Color: 'Black' } },
    { product: products[0], sku: 'ORV-ELEC-001-SLV', price: 28490, stock: 20, options: { Color: 'Silver' } },
    { product: products[1], sku: 'ORV-MOB-002-256', price: 124900, stock: 10, options: { Storage: '256GB' } },
    { product: products[1], sku: 'ORV-MOB-002-512', price: 144900, stock: 8, options: { Storage: '512GB' } },
    { product: products[2], sku: 'ORV-FTW-003-UK8', price: 8995, stock: 2, options: { 'Shoe Size': 'UK 8' } },
    { product: products[2], sku: 'ORV-FTW-003-UK9', price: 8995, stock: 2, options: { 'Shoe Size': 'UK 9' } },
    { product: products[3], sku: 'ORV-FSH-004-M', price: 1490, stock: 30, options: { Size: 'M' } },
    { product: products[3], sku: 'ORV-FSH-004-L', price: 1490, stock: 35, options: { Size: 'L' } },
    { product: products[4], sku: 'ORV-WTC-005-43MM', price: 29999, stock: 15, options: { Size: '43mm' } },
    { product: products[9], sku: 'ORV-ELEC-010-RED', price: 3999, stock: 19, options: { Color: 'Red' } },
  ];

  for (const v of variantSpecs) {
    await OrvexaProductVariant.findOneAndUpdate(
      { sku: v.sku },
      {
        $set: {
          product: v.product._id,
          price: v.price,
          stock: v.stock,
          options: v.options,
          status: 'active',
        },
      },
      { upsert: true }
    );
  }

  // 6. 10 Customers
  const customerSpecs = [
    { name: 'Aarav Sharma', email: 'aarav.sharma@example.com', phone: '+919811001001', city: 'New Delhi', state: 'Delhi', pincode: '110001' },
    { name: 'Priya Verma', email: 'priya.verma@example.com', phone: '+919811001002', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
    { name: 'Rohan Patel', email: 'rohan.patel@example.com', phone: '+919811001003', city: 'Ahmedabad', state: 'Gujarat', pincode: '380001' },
    { name: 'Ananya Gupta', email: 'ananya.gupta@example.com', phone: '+919811001004', city: 'Bengaluru', state: 'Karnataka', pincode: '560001' },
    { name: 'Vikram Singh', email: 'vikram.singh@example.com', phone: '+919811001005', city: 'Jaipur', state: 'Rajasthan', pincode: '302001' },
    { name: 'Neha Nair', email: 'neha.nair@example.com', phone: '+919811001006', city: 'Kochi', state: 'Kerala', pincode: '682001' },
    { name: 'Karan Mehta', email: 'karan.mehta@example.com', phone: '+919811001007', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
    { name: 'Sneha Reddy', email: 'sneha.reddy@example.com', phone: '+919811001008', city: 'Hyderabad', state: 'Telangana', pincode: '500001' },
    { name: 'Aditya Joshi', email: 'aditya.joshi@example.com', phone: '+919811001009', city: 'Lucknow', state: 'Uttar Pradesh', pincode: '226001' },
    { name: 'Meera Kapoor', email: 'meera.kapoor@example.com', phone: '+919811001010', city: 'Chandigarh', state: 'Punjab', pincode: '160001' },
  ];

  const customers = [];
  for (let i = 0; i < customerSpecs.length; i++) {
    const c = customerSpecs[i];
    const doc = await OrvexaCustomer.findOneAndUpdate(
      { phone: c.phone },
      {
        $set: {
          name: c.name,
          email: c.email,
          addresses: [
            {
              fullName: c.name,
              phone: c.phone,
              addressLine1: `${101 + i} MG Road`,
              city: c.city,
              state: c.state,
              pincode: c.pincode,
              country: 'India',
              isDefault: true,
            },
          ],
          totalOrders: 1,
          totalSpent: products[i].sellingPrice,
          status: i === 9 ? 'inactive' : 'active',
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    customers.push(doc);
  }

  // 7. 10 Orders + 10 Payments spread over last 24 days
  const statuses = ['delivered', 'delivered', 'shipped', 'delivered', 'processing', 'confirmed', 'delivered', 'pending', 'returned', 'refunded'];
  for (let i = 0; i < 10; i++) {
    const orderNum = `ORD-${1001 + i}`;
    const prod = products[i];
    const cust = customers[i];
    const qty = i % 2 === 0 ? 2 : 1;
    const subtotal = prod.sellingPrice * qty;
    const orderStatus = statuses[i];
    const paymentStatus = orderStatus === 'refunded' ? 'refunded' : orderStatus === 'pending' ? 'pending' : 'paid';
    const orderDate = new Date(Date.now() - (9 - i) * 2.5 * 24 * 60 * 60 * 1000);

    const orderDoc = await OrvexaOrder.findOneAndUpdate(
      { orderNumber: orderNum },
      {
        $set: {
          customer: cust._id,
          customerName: cust.name,
          customerEmail: cust.email,
          customerPhone: cust.phone,
          items: [
            {
              product: prod._id,
              name: prod.name,
              sku: prod.sku,
              image: prod.images[0] || '',
              price: prod.sellingPrice,
              quantity: qty,
              total: subtotal,
            },
          ],
          deliveryAddress: cust.addresses[0],
          subtotal,
          discount: 0,
          tax: 0,
          shippingCharges: 0,
          totalAmount: subtotal,
          paymentMethod: i % 3 === 0 ? 'cod' : 'online',
          paymentStatus,
          orderStatus,
          stockDeducted: ['confirmed', 'processing', 'shipped', 'delivered'].includes(orderStatus),
          refundAmount: orderStatus === 'refunded' ? subtotal : 0,
          timeline: [
            { status: 'pending', note: 'Order placed by customer', timestamp: orderDate },
            { status: orderStatus, note: `Order marked ${orderStatus}`, timestamp: new Date(orderDate.getTime() + 3600000) },
          ],
          createdAt: orderDate,
          updatedAt: orderDate,
        },
      },
      { upsert: true, returnDocument: 'after', timestamps: false }
    );

    await OrvexaPayment.findOneAndUpdate(
      { transactionId: `TXN-ORV-${5001 + i}` },
      {
        $set: {
          order: orderDoc._id,
          gateway: i % 3 === 0 ? 'cod' : 'razorpay',
          paymentMethod: i % 3 === 0 ? 'cod' : 'upi',
          amount: subtotal,
          currency: 'INR',
          status: paymentStatus,
          refundedAmount: paymentStatus === 'refunded' ? subtotal : 0,
          paidAt: paymentStatus === 'paid' ? orderDate : null,
        },
      },
      { upsert: true }
    );
  }

  // 8. 10 Coupons
  const couponSpecs = [
    { code: 'WELCOME10', discountType: 'percentage', discountValue: 10, minOrderAmount: 500, maxDiscount: 1000, usageLimit: 500 },
    { code: 'ORVEXA20', discountType: 'percentage', discountValue: 20, minOrderAmount: 2000, maxDiscount: 2500, usageLimit: 200 },
    { code: 'FLAT250', discountType: 'fixed', discountValue: 250, minOrderAmount: 1499, maxDiscount: 250, usageLimit: 300 },
    { code: 'MEGA500', discountType: 'fixed', discountValue: 500, minOrderAmount: 4999, maxDiscount: 500, usageLimit: 150 },
    { code: 'TECH15', discountType: 'percentage', discountValue: 15, minOrderAmount: 5000, maxDiscount: 3000, usageLimit: 100 },
    { code: 'FASHION25', discountType: 'percentage', discountValue: 25, minOrderAmount: 999, maxDiscount: 1500, usageLimit: 250 },
    { code: 'SAVE100', discountType: 'fixed', discountValue: 100, minOrderAmount: 799, maxDiscount: 100, usageLimit: 1000 },
    { code: 'VIP30', discountType: 'percentage', discountValue: 30, minOrderAmount: 9999, maxDiscount: 5000, usageLimit: 50 },
    { code: 'FREESHIP50', discountType: 'fixed', discountValue: 50, minOrderAmount: 399, maxDiscount: 50, usageLimit: 500 },
    { code: 'WINTER12', discountType: 'percentage', discountValue: 12, minOrderAmount: 1200, maxDiscount: 1200, usageLimit: 200, status: 'inactive' },
  ];

  for (const c of couponSpecs) {
    await OrvexaCoupon.findOneAndUpdate(
      { code: c.code },
      {
        $set: {
          ...c,
          expiresAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
          status: c.status || 'active',
        },
      },
      { upsert: true }
    );
  }

  // 9. 10 Offers
  const offerTitles = [
    'Festive Mega Electronics Sale',
    'Weekend Fashion Flash Deal',
    'Footwear Fiesta Flat 20% Off',
    'Glow & Skincare Combo Offer',
    'Smartphone Upgrade Bonanza',
    'Home & Kitchen Essentials Deal',
    'Work From Home Furniture Sale',
    'Fitness & Yoga New Year Offer',
    'Audio & Smartwatches Super Saver',
    'Clearance Season Finale',
  ];
  for (let i = 0; i < offerTitles.length; i++) {
    await OrvexaOffer.findOneAndUpdate(
      { title: offerTitles[i] },
      {
        $set: {
          description: `Special promotional campaign: ${offerTitles[i]}`,
          discountType: i % 2 === 0 ? 'percentage' : 'fixed',
          discountValue: i % 2 === 0 ? 10 + (i % 4) * 5 : 200 + i * 50,
          startDate: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
          endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          status: i === 9 ? 'inactive' : 'active',
        },
      },
      { upsert: true }
    );
  }

  // 10. 10 Banners with Base64 images
  const bannerColors = ['#0866F5', '#7C3AED', '#10B981', '#0EA5E9', '#EA580C', '#EC4899', '#4F46E5', '#14B8A6', '#D97706', '#DC2626'];
  for (let i = 0; i < 10; i++) {
    const title = `ORVEXA Campaign Banner ${i + 1}`;
    await OrvexaBanner.findOneAndUpdate(
      { title },
      {
        $set: {
          image: makeBase64Image(categorySpecs[i].name, `Up to ${20 + i * 3}% OFF`, bannerColors[i], '#101B35', 800, 320),
          redirectLink: `/category/${categorySpecs[i].slug}`,
          sortOrder: i + 1,
          status: 'active',
        },
      },
      { upsert: true }
    );
  }

  // 11. 10 Stock History records
  for (let i = 0; i < 10; i++) {
    const p = products[i];
    await OrvexaStockHistory.findOneAndUpdate(
      { product: p._id, reason: `Initial inventory restock #${i + 1}` },
      {
        $set: {
          change: p.stockQuantity,
          previousStock: 0,
          newStock: p.stockQuantity,
          performedBy: admin?._id || null,
        },
      },
      { upsert: true }
    );
  }

  // 12. Default Website, Mobile App, Shipping & Business Settings
  await OrvexaWebsiteSettings.findOneAndUpdate({}, { $setOnInsert: { storeInfo: { storeName: 'ORVEXA Store', storeEmail: 'support@orvexa.com' } } }, { upsert: true });
  await OrvexaAppSettings.findOneAndUpdate({}, { $setOnInsert: { appName: 'ORVEXA', contactEmail: 'support@orvexa.com' } }, { upsert: true });
  await OrvexaShippingSettings.findOneAndUpdate({}, { $setOnInsert: { defaultCharge: 50, freeShippingThreshold: 499 } }, { upsert: true });
  await OrvexaBusinessSettings.findOneAndUpdate({}, { $setOnInsert: { general: { businessName: 'ORVEXA Universal Store', contactEmail: 'support@orvexa.com' } } }, { upsert: true });

  console.log('Seeded 10+ dynamic records with Base64 images across all ORVEXA modules.');
}

if (require.main === module) {
  mongoose
    .connect(env.mongoUri)
    .then(() => seedFullData())
    .then(() => mongoose.disconnect())
    .catch((err) => {
      console.error('Full seed failed:', err);
      process.exit(1);
    });
}

module.exports = seedFullData;
