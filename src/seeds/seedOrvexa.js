const mongoose = require('mongoose');
const env = require('../config/env');
const Admin = require('../../models/Admin');
const OrvexaCategory = require('../models/OrvexaCategory');

async function seedOrvexa({ silent = false } = {}) {
  const log = (...a) => !silent && console.log(...a);

  let admin = await Admin.findOne({ email: env.seedAdminEmail.toLowerCase() });
  if (!admin) {
    admin = await Admin.create({
      name: env.seedAdminName,
      email: env.seedAdminEmail.toLowerCase(),
      password: env.seedAdminPassword,
      mobile: env.seedAdminMobile,
    });
    log(`Seeded ORVEXA Admin: ${admin.email}`);
  }

  const categories = [
    { name: 'Electronics', slug: 'electronics', index: 1 },
    { name: 'Fashion', slug: 'fashion', index: 2 },
    { name: 'Footwear', slug: 'footwear', index: 3 },
    { name: 'Beauty & Cosmetics', slug: 'beauty-cosmetics', index: 4 },
  ];

  for (const c of categories) {
    await OrvexaCategory.findOneAndUpdate(
      { slug: c.slug },
      { $setOnInsert: c },
      { upsert: true, returnDocument: 'after' }
    );
  }

  log('Seeded ORVEXA initial categories.');
  return { admin };
}

if (require.main === module) {
  mongoose.connect(env.mongoUri).then(async () => {
    await seedOrvexa();
    await mongoose.disconnect();
    process.exit(0);
  });
}

module.exports = { seedOrvexa };
