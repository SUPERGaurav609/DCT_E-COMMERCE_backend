const express = require('express');
const {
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
} = require('../controllers/notificationController');
const { protectAdmin, protectUser, requireDatabase } = require('../middleware/auth');

const router = express.Router();

router.use(requireDatabase);

// Admin notification routes (declared before /:id)
router.post('/admin/send', protectAdmin, sendAdminNotification);
router.get('/admin/inbox', protectAdmin, getAdminInboxNotifications);
router.patch('/admin/read-all', protectAdmin, markAllAdminNotificationsRead);
router.put('/admin/read-all', protectAdmin, markAllAdminNotificationsRead);
router.patch('/admin/:id/read', protectAdmin, markAdminNotificationRead);
router.put('/admin/:id/read', protectAdmin, markAdminNotificationRead);
router.delete('/admin/:id', protectAdmin, deleteAdminNotification);
router.get('/admin/all', protectAdmin, getAllNotificationsAdmin);

// User notification routes
router.get('/', protectUser, getMyNotifications);
router.patch('/read-all', protectUser, markAllNotificationsRead);
router.put('/read-all', protectUser, markAllNotificationsRead);
router.patch('/:id/read', protectUser, markNotificationRead);
router.put('/:id/read', protectUser, markNotificationRead);
router.delete('/:id', protectUser, deleteMyNotification);

module.exports = router;
