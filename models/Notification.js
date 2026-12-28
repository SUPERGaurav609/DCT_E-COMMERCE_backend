const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    recipientType: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Notification title is required'],
      trim: true,
    },
    body: {
      type: String,
      required: [true, 'Notification body is required'],
      trim: true,
    },
    type: {
      type: String,
      enum: [
        'admin_broadcast',
        'admin_direct',
        'product_added',
        'product_status',
        'cart_added',
        'order_placed',
        'order_status',
        'order_cancelled',
        'coupon_added',
        'new_order_admin',
        'cart_added_admin',
      ],
      default: 'admin_direct',
    },
    data: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    fcmSent: {
      type: Boolean,
      default: false,
    },
    fcmSuccessCount: {
      type: Number,
      default: 0,
    },
    fcmFailureCount: {
      type: Number,
      default: 0,
    },
    sentBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Notification', notificationSchema);
