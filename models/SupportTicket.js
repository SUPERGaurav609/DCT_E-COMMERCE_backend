const crypto = require('crypto');
const mongoose = require('mongoose');

const supportTicketSchema = new mongoose.Schema(
  {
    ticketId: {
      type: String,
      unique: true,
      index: true,
      trim: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    name: {
      type: String,
      trim: true,
      default: 'Customer',
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    email: {
      type: String,
      trim: true,
      default: '',
    },
    subject: {
      type: String,
      trim: true,
      default: 'General Support',
    },
    message: {
      type: String,
      required: [true, 'Message is required'],
      trim: true,
    },
    status: {
      type: String,
      enum: ['open', 'in_progress', 'resolved'],
      default: 'open',
    },
    adminReply: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true }
);

supportTicketSchema.pre('validate', function generateTicketId() {
  if (!this.ticketId) {
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const stamp = String(Date.now()).slice(-4);
    this.ticketId = `TKT-${stamp}${suffix}`;
  }
});

module.exports = mongoose.model('SupportTicket', supportTicketSchema);
