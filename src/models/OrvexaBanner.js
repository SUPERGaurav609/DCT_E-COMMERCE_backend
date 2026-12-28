const mongoose = require('mongoose');

const orvexaBannerSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    image: { type: String, required: true },
    redirectLink: { type: String, trim: true, default: '' },
    sortOrder: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
  },
  { timestamps: true, collection: 'orvexa_banners' }
);

module.exports = mongoose.model('OrvexaBanner', orvexaBannerSchema);
