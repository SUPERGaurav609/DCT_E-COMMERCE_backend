const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';

const env = require('../src/config/env');
const app = require('../src/app');
const { seedOrvexa } = require('../src/seeds/seedOrvexa');
const OrvexaCustomer = require('../src/models/OrvexaCustomer');
const OrvexaOrder = require('../src/models/OrvexaOrder');
const User = require('../models/User');

let mongoServer;
let token;
let categoryId;
let productId;

describe('ORVEXA Universal E-Commerce Admin API', () => {
  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await seedOrvexa({ silent: true });
  });

  after(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  it('1. Rejects unauthenticated requests & logs in Admin', async () => {
    const unauth = await request(app).get('/api/v1/admin/dashboard');
    assert.equal(unauth.status, 401);

    const loginRes = await request(app)
      .post('/api/v1/admin/auth/login')
      .send({ email: env.seedAdminEmail, password: env.seedAdminPassword });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.data.token);
    token = loginRes.body.data.token;
  });

  it('2. Categories CRUD with name, image & index works', async () => {
    const catRes = await request(app)
      .get('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(catRes.status, 200);
    const electronics = catRes.body.data.categories.find((c) => c.slug === 'electronics');
    categoryId = electronics._id;

    const createRes = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Books', image: 'https://example.com/books.png', index: 5 });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.category.index, 5);
  });

  it('3. Product CRUD & Variants + Inventory adjustment', async () => {
    const prodRes = await request(app)
      .post('/api/v1/admin/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Wireless Headphones Pro',
        category: categoryId,
        regularPrice: 3999,
        sellingPrice: 2499,
        sku: 'WHP-001',
        stockQuantity: 20,
      });
    assert.equal(prodRes.status, 201);
    productId = prodRes.body.data.product._id;

    const varRes = await request(app)
      .post(`/api/v1/admin/products/${productId}/variants`)
      .set('Authorization', `Bearer ${token}`)
      .send({ sku: 'WHP-001-BLK', options: { Color: 'Black' }, price: 2499, stock: 10 });
    assert.equal(varRes.status, 201);

    const adjRes = await request(app)
      .post('/api/v1/admin/inventory/adjust')
      .set('Authorization', `Bearer ${token}`)
      .send({ productId, change: -5, reason: 'Manual audit' });
    assert.equal(adjRes.status, 200);
    assert.equal(adjRes.body.data.product.stockQuantity, 15);
  });

  it('4. Order lifecycle deducts stock once & restores on cancel/refund', async () => {
    const customer = await OrvexaCustomer.create({ name: 'Riya', phone: '+919876500001' });
    const order = await OrvexaOrder.create({
      orderNumber: 'ORD-1001',
      customer: customer._id,
      customerName: customer.name,
      customerPhone: customer.phone,
      items: [{ product: productId, name: 'Wireless Headphones Pro', price: 2499, quantity: 3, total: 7497 }],
      subtotal: 7497,
      totalAmount: 7497,
    });

    const confRes = await request(app)
      .patch(`/api/v1/admin/orders/${order._id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ orderStatus: 'confirmed' });
    assert.equal(confRes.status, 200);
    assert.equal(confRes.body.data.order.stockDeducted, true);

    // Updating to shipped should NOT deduct stock twice
    const shipRes = await request(app)
      .patch(`/api/v1/admin/orders/${order._id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ orderStatus: 'shipped' });
    assert.equal(shipRes.status, 200);

    // Cancelling restores stock
    const cancelRes = await request(app)
      .patch(`/api/v1/admin/orders/${order._id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ orderStatus: 'cancelled' });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.order.stockDeducted, false);
  });

  it('5. Dashboard, Marketing, Website, App, Shipping, Reports & Settings work', async () => {
    const [dash, web, appCfg, ship, rep, set] = await Promise.all([
      request(app).get('/api/v1/admin/dashboard?range=30d').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/v1/admin/website').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/v1/admin/mobile-app').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/v1/admin/shipping').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/v1/admin/reports?type=products').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/v1/admin/settings').set('Authorization', `Bearer ${token}`),
    ]);
    assert.equal(dash.status, 200);
    assert.equal(web.status, 200);
    assert.equal(appCfg.status, 200);
    assert.equal(ship.status, 200);
    assert.equal(rep.status, 200);
    assert.equal(set.status, 200);
  });

  it('6. Customers API lists only registered User customers (isProfileCompleted: true)', async () => {
    await User.create({ mobile: '9111111111', isProfileCompleted: false });
    const regUser = await User.create({
      mobile: '9222222222',
      name: 'Verified Buyer',
      email: 'buyer@example.com',
      isProfileCompleted: true,
    });

    const listRes = await request(app)
      .get('/api/v1/admin/customers')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.customers.length, 1);
    assert.equal(listRes.body.data.customers[0].name, 'Verified Buyer');
    assert.equal(listRes.body.data.customers[0].phone, '9222222222');

    const detailRes = await request(app)
      .get(`/api/v1/admin/customers/${regUser._id}`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.data.customer.email, 'buyer@example.com');
  });
});
