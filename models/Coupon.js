const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, 'Coupon code is required'],
      unique: true,
      uppercase: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    discountType: {
      type: String,
      enum: ['percentage', 'flat'],
      required: [true, 'discountType (percentage or flat) is required'],
    },
    discountValue: {
      type: Number,
      required: [true, 'discountValue is required'],
      min: [0, 'discountValue cannot be negative'],
    },
    maxDiscountAmount: {
      type: Number,
      min: [0, 'maxDiscountAmount cannot be negative'],
    },
    minOrderAmount: {
      type: Number,
      default: 0,
      min: [0, 'minOrderAmount cannot be negative'],
    },
    applicableProducts: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
      default: [],
    },
    expiresAt: {
      type: Date,
    },
    usageLimit: {
      type: Number,
      min: [1, 'usageLimit must be at least 1'],
    },
    usedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Coupon', couponSchema);
