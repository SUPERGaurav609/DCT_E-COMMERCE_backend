const mongoose = require('mongoose');

const orvexaOfferSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: '' },
    discountType: { type: String, enum: ['percentage', 'fixed'], default: 'percentage' },
    discountValue: { type: Number, required: true, min: 0 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    applicableCategories: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'OrvexaCategory' }], default: [] },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
  },
  { timestamps: true, collection: 'orvexa_offers' }
);

module.exports = mongoose.model('OrvexaOffer', orvexaOfferSchema);
