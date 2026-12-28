const dns = require('dns');
const path = require('path');
const zlib = require('zlib');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const helmet = require('helmet');
const swaggerUi = require('swagger-ui-express');
const connectDB = require('./config/db');
const { requireDatabase } = require('./middleware/auth');
const swaggerSpec = require('./src/config/swagger');
const sanitizeRequest = require('./src/middlewares/sanitize.middleware');
const orvexaAdminRoutes = require('./src/routes');
const orvexaStoreRoutes = require('./src/routes/store.routes');
const { notFoundHandler, errorHandler } = require('./src/middlewares/error.middleware');
const adminRoutes = require('./routes/adminRoutes');
const userRoutes = require('./routes/userRoutes');
const bannerRoutes = require('./routes/bannerRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const productRoutes = require('./routes/productRoutes');
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');
const couponRoutes = require('./routes/couponRoutes');
const wishlistRoutes = require('./routes/wishlistRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const supportRoutes = require('./routes/supportRoutes');

dotenv.config();

// Use public DNS servers for mongodb+srv SRV lookups when local/ISP DNS refuses querySrv
if ((process.env.MONGO_URI || '').startsWith('mongodb+srv://')) {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
}

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(helmet());
app.use(cors());
app.use((req, res, next) => {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!acceptEncoding.includes('gzip')) return next();
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    const jsonStr = JSON.stringify(body);
    if (jsonStr.length < 1024) {
      return originalJson(body);
    }
    zlib.gzip(Buffer.from(jsonStr, 'utf8'), (err, compressed) => {
      if (err) return originalJson(body);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Vary', 'Accept-Encoding');
      return res.send(compressed);
    });
    return res;
  };
  return next();
});
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    message: 'E-Commerce backend server is running',
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  });
});

app.get('/api-docs.json', (req, res) => res.json(swaggerSpec));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.use('/api/v1/admin', requireDatabase, sanitizeRequest, orvexaAdminRoutes);
app.use('/api/v1/store', requireDatabase, sanitizeRequest, orvexaStoreRoutes);

app.use('/api/admin', adminRoutes);
app.use('/api/user', userRoutes);
app.use('/api/banners', bannerRoutes);
app.use('/api/banner', bannerRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/category', categoryRoutes);
app.use('/api/products', productRoutes);
app.use('/api/product', productRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/order', orderRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/coupon', couponRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/wishlists', wishlistRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/notification', notificationRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/support', supportRoutes);

app.use('/api/v1/admin', notFoundHandler);
app.use('/api/v1/admin', errorHandler);

app.use((req, res) => {
  res.status(404).json({
    status: 'error',
    message: 'Route not found',
  });
});

app.use((err, req, res, next) => {
  console.error(err);

  if (err.code === 11000) {
    return res.status(409).json({
      status: 'error',
      message: 'Duplicate value already exists',
    });
  }

  return res.status(err.status || 500).json({
    status: 'error',
    message: err.message || 'Internal server error',
  });
});

async function startServer() {
  await connectDB();
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
