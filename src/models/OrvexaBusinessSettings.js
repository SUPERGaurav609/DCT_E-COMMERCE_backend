const mongoose = require('mongoose');

const orvexaBusinessSettingsSchema = new mongoose.Schema(
  {
    businessType: { type: String, default: 'Electronics' },
    businessName: { type: String, default: 'ORVEXA Store' },
    businessLogo: { type: String, default: '' },
    contactEmail: { type: String, default: 'admin@orvexa.com' },
    contactPhone: { type: String, default: '+919999999999' },
    address: { type: String, default: '' },
    currency: { type: String, default: 'INR' },
    tax: {
      gstNumber: { type: String, default: '' },
      defaultTaxRate: { type: Number, default: 18 },
      taxInclusive: { type: Boolean, default: true },
    },
    orderRules: {
      orderPrefix: { type: String, default: 'ORD-' },
      allowCancellation: { type: Boolean, default: true },
      cancellationWindowHours: { type: Number, default: 24 },
    },
    paymentConfig: {
      codEnabled: { type: Boolean, default: true },
      onlineEnabled: { type: Boolean, default: true },
      razorpayEnabled: { type: Boolean, default: false },
    },
    notifications: {
      emailEnabled: { type: Boolean, default: true },
      smsEnabled: { type: Boolean, default: false },
      orderAlerts: { type: Boolean, default: true },
    },
    policies: {
      privacyPolicy: { type: String, default: '' },
      termsAndConditions: { type: String, default: '' },
      returnPolicy: { type: String, default: '' },
      refundPolicy: { type: String, default: '' },
      shippingPolicy: { type: String, default: '' },
    },
  },
  { timestamps: true, collection: 'orvexa_business_settings' }
);

module.exports = mongoose.model('OrvexaBusinessSettings', orvexaBusinessSettingsSchema);
