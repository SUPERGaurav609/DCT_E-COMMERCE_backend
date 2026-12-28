const mongoose = require('mongoose');

const deliveryZoneSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    states: { type: [String], default: [] },
    charge: { type: Number, required: true, min: 0 },
    estimatedDays: { type: String, default: '3-5 business days' },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  },
  { _id: true }
);

const orvexaShippingSettingsSchema = new mongoose.Schema(
  {
    defaultShippingCharge: { type: Number, default: 49, min: 0 },
    freeShippingThreshold: { type: Number, default: 999, min: 0 },
    estimatedDeliveryTime: { type: String, default: '3-5 business days' },
    shippingMethod: { type: String, enum: ['standard', 'express', 'flat_rate', 'free'], default: 'standard' },
    shippingStatus: { type: String, enum: ['active', 'inactive'], default: 'active' },
    deliveryZones: { type: [deliveryZoneSchema], default: [] },
  },
  { timestamps: true, collection: 'orvexa_shipping_settings' }
);

module.exports = mongoose.model('OrvexaShippingSettings', orvexaShippingSettingsSchema);
