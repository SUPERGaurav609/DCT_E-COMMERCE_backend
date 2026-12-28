const express = require('express');
const jwt = require('jsonwebtoken');
const SupportTicket = require('../models/SupportTicket');
const User = require('../models/User');
const { protectUser, requireDatabase } = require('../middleware/auth');
const { asyncHandler, normalizeText } = require('../utils/helpers');
const { notifyAdminPanel } = require('../services/notificationService');

const router = express.Router();
router.use(requireDatabase);

async function resolveOptionalUser(req) {
  try {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) return null;
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const id = decoded?.id || decoded?._id || decoded?.userId;
    if (!id) return null;
    return await User.findById(id).select('_id name mobile email').lean();
  } catch {
    return null;
  }
}

// POST /api/support/tickets
router.post(
  '/tickets',
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const message = normalizeText(body.message);
    if (!message || message.length < 3) {
      return res.status(400).json({
        status: 'error',
        message: 'Please describe your issue (at least 3 characters).',
      });
    }

    const user = await resolveOptionalUser(req);
    const ticket = await SupportTicket.create({
      user: user?._id || null,
      name: normalizeText(body.name) || user?.name || 'ORVEXA Customer',
      phone: normalizeText(body.phone) || user?.mobile || '',
      email: normalizeText(body.email) || user?.email || '',
      subject: normalizeText(body.subject) || 'Customer Support Request',
      message,
    });

    notifyAdminPanel({
      title: `Support Ticket #${ticket.ticketId}`,
      body: `${ticket.name}: ${message.slice(0, 100)}`,
      type: 'support_ticket',
      data: { ticketId: String(ticket._id), ticketNumber: ticket.ticketId },
    }).catch(() => {});

    return res.status(201).json({
      status: 'ok',
      message: `Support ticket #${ticket.ticketId} submitted! Our team will contact you shortly.`,
      ticket,
    });
  })
);

// GET /api/support/my-tickets
router.get(
  '/my-tickets',
  protectUser,
  asyncHandler(async (req, res) => {
    const raw = await SupportTicket.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    const tickets = raw.map((t) => ({
      ...t,
      ticketId: t.ticketId || `TKT-${String(t._id).slice(-6).toUpperCase()}`,
    }));
    return res.json({
      status: 'ok',
      tickets,
    });
  })
);

module.exports = router;
