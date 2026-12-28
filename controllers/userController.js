const User = require('../models/User');
const Otp = require('../models/Otp');
const { generateToken } = require('../middleware/auth');
const { getUploadedPhotoUrl } = require('../middleware/upload');
const {
  asyncHandler,
  normalizeText,
  normalizeEmail,
  isValidEmail,
  registerAccountFcmToken,
  unregisterAccountFcmToken,
} = require('../utils/helpers');

const OTP_EXPIRY_MS = 5 * 60 * 1000;
const FIXED_OTP = '123456';

/**
 * POST /api/user/send-otp
 * Generates and stores a 6-digit OTP for the given mobile number.
 */
const sendOtp = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const mobile = normalizeText(body.mobile);

  if (!mobile) {
    return res.status(400).json({
      status: 'error',
      message: 'Mobile number is required',
    });
  }

  const otp = FIXED_OTP;
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS);

  await Otp.deleteMany({ mobile });
  await Otp.create({ mobile, otp, expiresAt });

  const responsePayload = {
    status: 'ok',
    message: 'OTP sent successfully',
    mobile,
  };

  // Expose OTP in non-production environments so local testing works without an SMS gateway.
  if (process.env.NODE_ENV !== 'production') {
    responsePayload.otp = otp;
  }

  return res.json(responsePayload);
});

/**
 * POST /api/user/verify-otp
 * Verifies OTP. Logs in existing completed users, or instructs new/incomplete users to complete their profile.
 */
const verifyOtp = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const mobile = normalizeText(body.mobile);
  const otp = normalizeText(String(body.otp ?? ''));

  if (!mobile || !otp) {
    return res.status(400).json({
      status: 'error',
      message: 'Mobile number and OTP are required',
    });
  }

  const otpRecord = await Otp.findOne({ mobile }).sort({ createdAt: -1 });

  if (!otpRecord || otpRecord.otp !== otp || otpRecord.expiresAt <= new Date()) {
    return res.status(400).json({
      status: 'error',
      message: 'Invalid or expired OTP',
    });
  }

  await Otp.deleteMany({ mobile });

  const incomingFcmToken = normalizeText(
    body.fcmToken || body.deviceToken || req.headers['x-fcm-token']
  );

  let user = await User.findOne({ mobile });

  if (user && user.isProfileCompleted) {
    if (incomingFcmToken && !user.fcmTokens.includes(incomingFcmToken)) {
      user.fcmTokens.push(incomingFcmToken);
      await user.save();
    }
    const token = generateToken(user._id, 'user');
    return res.json({
      status: 'ok',
      isRegistered: true,
      isProfileCompleted: true,
      message: 'Login successful',
      token,
      user,
    });
  }

  if (!user) {
    user = await User.create({
      mobile,
      isProfileCompleted: false,
      ...(incomingFcmToken ? { fcmTokens: [incomingFcmToken] } : {}),
    });
  } else if (incomingFcmToken && !user.fcmTokens.includes(incomingFcmToken)) {
    user.fcmTokens.push(incomingFcmToken);
    await user.save();
  }

  const token = generateToken(user._id, 'user');

  return res.json({
    status: 'ok',
    isRegistered: false,
    isProfileCompleted: false,
    message: 'Please complete your profile',
    token,
    user,
  });
});

/**
 * POST /api/user/complete-profile (and /api/user/register)
 * Completes user registration after OTP verification with name, email, optional photo, and optional address.
 */
const completeUserProfile = asyncHandler(async (req, res) => {
  const user = req.user;
  const body = req.body || {};
  const name = normalizeText(body.name);
  const email = normalizeEmail(body.email);
  const uploadedPhoto = getUploadedPhotoUrl(req);

  if (!name || !email) {
    return res.status(400).json({
      status: 'error',
      message: 'name and email are required to complete profile',
    });
  }

  if (!isValidEmail(email)) {
    return res.status(400).json({
      status: 'error',
      message: 'Invalid email format',
    });
  }

  const duplicateEmail = await User.findOne({
    _id: { $ne: user._id },
    email,
  });

  if (duplicateEmail) {
    return res.status(409).json({
      status: 'error',
      message: 'Email is already registered with another user',
    });
  }

  user.name = name;
  user.email = email;

  if (uploadedPhoto) {
    user.photo = uploadedPhoto;
  } else if (typeof body.photo === 'string') {
    user.photo = body.photo.trim();
  }

  if (body.address !== undefined) {
    user.address = typeof body.address === 'string' ? body.address.trim() : body.address;
  }

  const incomingFcmToken = normalizeText(
    body.fcmToken || body.deviceToken || req.headers['x-fcm-token']
  );
  if (incomingFcmToken && !user.fcmTokens.includes(incomingFcmToken)) {
    user.fcmTokens.push(incomingFcmToken);
  }

  user.isProfileCompleted = true;
  await user.save();

  return res.json({
    status: 'ok',
    message: 'User profile completed successfully',
    user,
  });
});

/**
 * GET /api/user/profile
 * Returns the authenticated user's profile.
 */
const getUserProfile = asyncHandler(async (req, res) => {
  return res.json({
    status: 'ok',
    user: req.user,
  });
});

/**
 * PUT/PATCH /api/user/profile
 * Updates user profile fields (name, email, optional photo, optional address).
 */
const editUserProfile = asyncHandler(async (req, res) => {
  const user = req.user;
  const body = req.body || {};
  const name = normalizeText(body.name);
  const email = normalizeEmail(body.email);
  const uploadedPhoto = getUploadedPhotoUrl(req);

  if (email && !isValidEmail(email)) {
    return res.status(400).json({
      status: 'error',
      message: 'Invalid email format',
    });
  }

  if (email) {
    const duplicate = await User.findOne({
      _id: { $ne: user._id },
      email,
    });

    if (duplicate) {
      return res.status(409).json({
        status: 'error',
        message: 'Email is already registered with another user',
      });
    }
    user.email = email;
  }

  if (name) user.name = name;

  if (uploadedPhoto) {
    user.photo = uploadedPhoto;
  } else if (typeof body.photo === 'string') {
    user.photo = body.photo.trim();
  }

  if (body.address !== undefined) {
    user.address = typeof body.address === 'string' ? body.address.trim() : body.address;
  }

  if (user.name && user.email) {
    user.isProfileCompleted = true;
  }

  await user.save();

  return res.json({
    status: 'ok',
    message: 'User profile updated successfully',
    user,
  });
});

/**
 * POST /api/user/fcm-token
 * Saves an FCM device token for push notifications.
 */
const saveUserFcmToken = asyncHandler(async (req, res) => {
  const token = await registerAccountFcmToken(
    User,
    req.user._id,
    req.body?.fcmToken || req.body?.token
  );
  if (!token) {
    return res.status(400).json({ status: 'error', message: 'fcmToken is required' });
  }
  return res.json({ status: 'ok', message: 'FCM token saved successfully' });
});

/**
 * DELETE /api/user/fcm-token
 * Removes an FCM device token on logout.
 */
const removeUserFcmToken = asyncHandler(async (req, res) => {
  const token = await unregisterAccountFcmToken(
    User,
    req.user._id,
    req.body?.fcmToken || req.body?.token
  );
  if (!token) {
    return res.status(400).json({ status: 'error', message: 'fcmToken is required' });
  }
  return res.json({ status: 'ok', message: 'FCM token removed successfully' });
});

module.exports = {
  sendOtp,
  verifyOtp,
  completeUserProfile,
  getUserProfile,
  editUserProfile,
  saveUserFcmToken,
  removeUserFcmToken,
};
