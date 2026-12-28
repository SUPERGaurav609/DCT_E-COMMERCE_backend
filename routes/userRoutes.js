const express = require('express');
const {
  sendOtp,
  verifyOtp,
  completeUserProfile,
  getUserProfile,
  editUserProfile,
  saveUserFcmToken,
  removeUserFcmToken,
} = require('../controllers/userController');
const { protectUser, requireDatabase } = require('../middleware/auth');
const { uploadPhoto } = require('../middleware/upload');
const addressRoutes = require('./addressRoutes');

const router = express.Router();

router.use(requireDatabase);

router.post('/send-otp', sendOtp);
router.post('/verify-otp', verifyOtp);
router.post('/register', protectUser, uploadPhoto, completeUserProfile);
router.post('/complete-profile', protectUser, uploadPhoto, completeUserProfile);
router.get('/profile', protectUser, getUserProfile);
router.put('/profile', protectUser, uploadPhoto, editUserProfile);
router.patch('/profile', protectUser, uploadPhoto, editUserProfile);
router.post('/fcm-token', protectUser, saveUserFcmToken);
router.delete('/fcm-token', protectUser, removeUserFcmToken);

router.use('/address', addressRoutes);
router.use('/addresses', addressRoutes);

module.exports = router;
