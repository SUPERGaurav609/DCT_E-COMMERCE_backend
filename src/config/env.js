const dotenv = require('dotenv');

dotenv.config();

module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/ecommerce',
  jwtSecret: process.env.JWT_SECRET || 'dev_orvexa_jwt_secret_change_in_production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigins: process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
    : ['*'],
  seedAdminName: process.env.ADMIN_NAME || 'Shiva Vishwakarma',
  seedAdminEmail: process.env.ADMIN_EMAIL || 'admin@orvexa.com',
  seedAdminPassword: process.env.ADMIN_PASSWORD || 'Admin@123',
  seedAdminMobile: process.env.ADMIN_MOBILE || '+919999999999',
};
