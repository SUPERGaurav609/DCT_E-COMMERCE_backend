const express = require('express');
const Notification = require('../../../models/Notification');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { sendSuccess, asyncHandler, AppError } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { recipientType: 'admin', admin: req.admin._id };
    const [notifications, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(30).lean(),
      Notification.countDocuments({ ...filter, isRead: false }),
    ]);
    return sendSuccess(res, {
      message: 'Admin notifications fetched',
      data: { notifications, unreadCount },
    });
  })
);

router.patch(
  '/read-all',
  asyncHandler(async (req, res) => {
    await Notification.updateMany(
      { recipientType: 'admin', admin: req.admin._id, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    return sendSuccess(res, { message: 'All notifications marked as read' });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const doc = await Notification.findOneAndUpdate(
      { _id: req.params.id, recipientType: 'admin', admin: req.admin._id },
      { $set: { isRead: true, readAt: new Date() } },
      { returnDocument: 'after' }
    ).lean();
    if (!doc) throw new AppError('Notification not found', 404);
    return sendSuccess(res, { message: 'Notification marked as read', data: { notification: doc } });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const deleted = await Notification.findOneAndDelete({
      _id: req.params.id,
      recipientType: 'admin',
      admin: req.admin._id,
    });
    if (!deleted) throw new AppError('Notification not found', 404);
    return sendSuccess(res, { message: 'Notification deleted' });
  })
);

module.exports = router;
