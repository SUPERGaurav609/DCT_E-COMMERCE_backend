const mongoose = require('mongoose');

const orvexaProductSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, index: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'OrvexaCategory', default: null, index: true },
    subcategory: { type: mongoose.Schema.Types.ObjectId, ref: 'OrvexaCategory', default: null },
    shortDescription: { type: String, trim: true, default: '' },
    fullDescription: { type: String, trim: true, default: '' },
    regularPrice: { type: Number, required: true, min: 0 },
    sellingPrice: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    taxRate: { type: Number, default: 0, min: 0 },
    sku: { type: String, trim: true, default: '', index: true },
    stockQuantity: { type: Number, default: 0, min: 0 },
    lowStockThreshold: { type: Number, default: 5, min: 0 },
    stockStatus: {
      type: String,
      enum: ['in_stock', 'low_stock', 'out_of_stock'],
      default: 'in_stock',
      index: true,
    },
    images: { type: [String], default: [] },
    highlights: { type: [String], default: [] },
    specifications: {
      type: [
        {
          group: { type: String, trim: true, default: 'General' },
          key: { type: String, trim: true, required: true },
          value: { type: String, trim: true, required: true },
        },
      ],
      default: [],
    },
    videoUrl: { type: String, trim: true, default: '' },
    weight: { type: String, trim: true, default: '' },
    dimensions: { type: String, trim: true, default: '' },
    hasVariants: { type: Boolean, default: false },
    isFeatured: { type: Boolean, default: false, index: true },
    soldCount: { type: Number, default: 0, min: 0 },
    seoTitle: { type: String, trim: true, default: '' },
    seoDescription: { type: String, trim: true, default: '' },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
  },
  { timestamps: true, collection: 'orvexa_products' }
);

orvexaProductSchema.pre('save', function syncStockStatus() {
  if (this.stockQuantity <= 0) this.stockStatus = 'out_of_stock';
  else if (this.stockQuantity <= this.lowStockThreshold) this.stockStatus = 'low_stock';
  else this.stockStatus = 'in_stock';
});

module.exports = mongoose.model('OrvexaProduct', orvexaProductSchema);
