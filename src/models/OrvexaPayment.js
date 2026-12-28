const mongoose = require('mongoose');

const orvexaPaymentSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'OrvexaOrder', required: true, index: true },
    transactionId: { type: String, required: true, unique: true, index: true },
    gateway: { type: String, enum: ['cod', 'razorpay', 'manual'], default: 'cod' },
    paymentMethod: { type: String, trim: true, default: 'cod' },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    status: { type: String, enum: ['pending', 'paid', 'failed', 'refunded'], default: 'pending', index: true },
    refundedAmount: { type: Number, default: 0, min: 0 },
    refundReason: { type: String, default: '' },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'orvexa_payments' }
);

module.exports = mongoose.model('OrvexaPayment', orvexaPaymentSchema);
