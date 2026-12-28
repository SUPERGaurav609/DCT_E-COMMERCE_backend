const mongoose = require('mongoose');

const orvexaStockHistorySchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'OrvexaProduct', required: true, index: true },
    variant: { type: mongoose.Schema.Types.ObjectId, ref: 'OrvexaProductVariant', default: null },
    previousStock: { type: Number, required: true },
    change: { type: Number, required: true },
    newStock: { type: Number, required: true },
    reason: { type: String, trim: true, default: 'Manual adjustment' },
    referenceOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'OrvexaOrder', default: null },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true, collection: 'orvexa_stock_history' }
);

module.exports = mongoose.model('OrvexaStockHistory', orvexaStockHistorySchema);
