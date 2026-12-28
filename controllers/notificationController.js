const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { asyncHandler, normalizeText } = require('../utils/helpers');
const { notifyUser, notifyUsers } = require('../services/notificationService');

async function fetchInbox(filter, res) {
  const [notifications, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(100),
    Notification.countDocuments({ ...filter, isRead: false }),
  ]);

  return res.json({
    status: 'ok',
    count: notifications.length,
    unreadCount,
    notifications,
  });
}

async function markOneNotificationRead(filter, id, res) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ status: 'error', message: 'Invalid notification ID' });
  }

  const notification = await Notification.findOneAndUpdate(
    { _id: id, ...filter },
    { isRead: true },
    { new: true }
  );

  if (!notification) {
    return res.status(404).json({ status: 'error', message: 'Notification not found' });
  }

  return res.json({
    status: 'ok',
    message: 'Notification marked as read',
    notification,
  });
}

async function markAllInboxRead(filter, res) {
  await Notification.updateMany({ ...filter, isRead: false }, { isRead: true });
  return res.json({
    status: 'ok',
    message: 'All notifications marked as read',
  });
}

async function deleteInboxNotification(filter, id, res) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ status: 'error', message: 'Invalid notification ID' });
  }

  const deleted = await Notification.findOneAndDelete({ _id: id, ...filter });
  if (!deleted) {
    return res.status(404).json({ status: 'error', message: 'Notification not found' });
  }

  return res.json({
    status: 'ok',
    message: 'Notification deleted successfully',
  });
}

/**
 * POST /api/notifications/admin/send
 * Admin sends a custom FCM + in-app notification to one user, multiple users, or all users.
 */
const sendAdminNotification = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const title = normalizeText(body.title);
  const messageBody = normalizeText(body.body || body.message);
  const data = body.data && typeof body.data === 'object' ? body.data : {};

  if (!title || !messageBody) {
    return res.status(400).json({
      status: 'error',
      message: 'title and body (or message) are required',
    });
  }

  if (body.userId) {
    if (!mongoose.Types.ObjectId.isValid(body.userId)) {
      return res.status(400).json({ status: 'error', message: 'Invalid userId' });
    }
    const userExists = await User.exists({ _id: body.userId });
    if (!userExists) {
      return res.status(404).json({ status: 'error', message: 'User not found' });
    }

    const result = await notifyUser({
      userId: body.userId,
      title,
      body: messageBody,
      type: 'admin_direct',
      data,
      sentBy: req.admin._id,
    });

    return res.status(201).json({
      status: 'ok',
      message: 'Notification sent to user',
      result,
    });
  }

  let targetUserIds = null;
  if (Array.isArray(body.userIds) && body.userIds.length > 0) {
    for (const id of body.userIds) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ status: 'error', message: `Invalid userId: ${id}` });
      }
    }
    targetUserIds = body.userIds;
  }

  const result = await notifyUsers({
    userIds: targetUserIds,
    sendToAll: !targetUserIds,
    title,
    body: messageBody,
    type: targetUserIds ? 'admin_direct' : 'admin_broadcast',
    data,
    sentBy: req.admin._id,
  });

  return res.status(201).json({
    status: 'ok',
    message: targetUserIds
      ? 'Notification sent to selected users'
      : 'Notification broadcasted to all users',
    result,
  });
});

/**
 * GET /api/notifications/admin/inbox
 * Returns in-app notifications for the Admin Panel (new orders & cart additions) + unread count.
 */
const getAdminInboxNotifications = asyncHandler(async (req, res) => {
  return fetchInbox({ recipientType: 'admin', admin: req.admin._id }, res);
});

const markAdminNotificationRead = asyncHandler(async (req, res) => {
  return markOneNotificationRead(
    { recipientType: 'admin', admin: req.admin._id },
    req.params.id,
    res
  );
});

const markAllAdminNotificationsRead = asyncHandler(async (req, res) => {
  return markAllInboxRead({ recipientType: 'admin', admin: req.admin._id }, res);
});

const deleteAdminNotification = asyncHandler(async (req, res) => {
  return deleteInboxNotification(
    { recipientType: 'admin', admin: req.admin._id },
    req.params.id,
    res
  );
});

/**
 * GET /api/notifications/admin/all
 * Lists all notifications history for Admin (optional ?recipientType=user|admin or ?type=...).
 */
const getAllNotificationsAdmin = asyncHandler(async (req, res) => {
  const query = req.query || {};
  const filter = {};
  if (query.recipientType) filter.recipientType = query.recipientType;
  if (query.type) filter.type = query.type;

  const notifications = await Notification.find(filter)
    .populate('user', 'name email mobile')
    .populate('sentBy', 'name email')
    .sort({ createdAt: -1 })
    .limit(100);

  return res.json({
    status: 'ok',
    count: notifications.length,
    notifications,
  });
});

/**
 * GET /api/notifications
 * Lists notifications for the authenticated user along with unread count.
 */
const getMyNotifications = asyncHandler(async (req, res) => {
  return fetchInbox({ recipientType: 'user', user: req.user._id }, res);
});

const markAllNotificationsRead = asyncHandler(async (req, res) => {
  return markAllInboxRead({ recipientType: 'user', user: req.user._id }, res);
});

const markNotificationRead = asyncHandler(async (req, res) => {
  return markOneNotificationRead(
    { recipientType: 'user', user: req.user._id },
    req.params.id,
    res
  );
});

const deleteMyNotification = asyncHandler(async (req, res) => {
  return deleteInboxNotification(
    { recipientType: 'user', user: req.user._id },
    req.params.id,
    res
  );
});

module.exports = {
  sendAdminNotification,
  getAdminInboxNotifications,
  markAdminNotificationRead,
  markAllAdminNotificationsRead,
  deleteAdminNotification,
  getAllNotificationsAdmin,
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  deleteMyNotification,
};
