const mongoose = require('mongoose');

const orvexaProductVariantSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'OrvexaProduct', required: true, index: true },
    sku: { type: String, required: true, trim: true },
    options: { type: mongoose.Schema.Types.Mixed, default: {} }, // e.g. { Size: 'L', Color: 'Black' }
    price: { type: Number, required: true, min: 0 },
    stock: { type: Number, default: 0, min: 0 },
    images: { type: [String], default: [] },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  },
  { timestamps: true, collection: 'orvexa_product_variants' }
);

orvexaProductVariantSchema.index({ product: 1, sku: 1 }, { unique: true });

module.exports = mongoose.model('OrvexaProductVariant', orvexaProductVariantSchema);
