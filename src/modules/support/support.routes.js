const express = require('express');
const Joi = require('joi');
const SupportTicket = require('../../../models/SupportTicket');
const validate = require('../../middlewares/validate.middleware');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { parsePagination, buildPagination } = require('../../utils/pagination');
const { sendSuccess, asyncHandler, AppError } = require('../../utils/response');
const { notifyUser } = require('../../../services/notificationService');

const router = express.Router();
router.use(protectAdmin);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10 });
    const filter = {};
    if (req.query.status && ['open', 'in_progress', 'resolved'].includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.search && String(req.query.search).trim()) {
      const q = new RegExp(String(req.query.search).trim(), 'i');
      filter.$or = [{ ticketId: q }, { name: q }, { phone: q }, { email: q }, { subject: q }, { message: q }];
    }

    const [rawTickets, total] = await Promise.all([
      SupportTicket.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      SupportTicket.countDocuments(filter),
    ]);

    const tickets = rawTickets.map((t) => ({
      ...t,
      ticketId: t.ticketId || `TKT-${String(t._id).slice(-6).toUpperCase()}`,
    }));

    return sendSuccess(res, {
      message: 'Support tickets fetched',
      data: { tickets },
      pagination: buildPagination(total, page, limit),
    });
  })
);

router.patch(
  '/:id',
  validate({
    body: Joi.object({
      status: Joi.string().valid('open', 'in_progress', 'resolved').optional(),
      adminReply: Joi.string().trim().allow('').optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const ticket = await SupportTicket.findById(req.params.id);
    if (!ticket) throw new AppError('Support ticket not found', 404);

    if (req.body.status) ticket.status = req.body.status;
    if (req.body.adminReply !== undefined) ticket.adminReply = req.body.adminReply;
    await ticket.save();

    if (ticket.user && (req.body.adminReply || req.body.status === 'resolved')) {
      const tCode = ticket.ticketId || `TKT-${String(ticket._id).slice(-6).toUpperCase()}`;
      notifyUser({
        userId: ticket.user,
        title: `Support Ticket #${tCode}`,
        body: ticket.adminReply
          ? ticket.adminReply
          : `Your support ticket #${tCode} status is now ${ticket.status}.`,
        type: 'support_reply',
        data: { ticketId: String(ticket._id), ticketNumber: tCode, status: ticket.status },
        sentBy: req.admin._id,
      }).catch(() => {});
    }

    return sendSuccess(res, {
      message: 'Support ticket updated',
      data: { ticket },
    });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const deleted = await SupportTicket.findByIdAndDelete(req.params.id);
    if (!deleted) throw new AppError('Support ticket not found', 404);
    return sendSuccess(res, { message: 'Support ticket deleted', data: { id: deleted._id } });
  })
);

module.exports = router;
