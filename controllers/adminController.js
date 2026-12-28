const Admin = require('../models/Admin');
const { generateToken } = require('../middleware/auth');
const { getUploadedPhotoUrl } = require('../middleware/upload');
const {
  asyncHandler,
  normalizeText,
  normalizeEmail,
  isValidEmail,
  sanitizeAdmin,
} = require('../utils/helpers');

/**
 * POST /api/admin/register
 * Registers a new admin with name, email, password, mobile, and optional photo upload.
 */
const registerAdmin = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const name = normalizeText(body.name);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  const mobile = normalizeText(body.mobile);
  const photo = getUploadedPhotoUrl(req) || normalizeText(body.photo);

  if (!name || !email || !password || !mobile) {
    return res.status(400).json({
      status: 'error',
      message: 'name, email, password, and mobile are required',
    });
  }

  if (!isValidEmail(email)) {
    return res.status(400).json({
      status: 'error',
      message: 'Invalid email format',
    });
  }

  if (password.length < 6) {
    return res.status(400).json({
      status: 'error',
      message: 'Password must be at least 6 characters',
    });
  }

  const existingAdmin = await Admin.findOne({
    $or: [{ email }, { mobile }],
  });

  if (existingAdmin) {
    return res.status(409).json({
      status: 'error',
      message: 'Admin already exists with this email or mobile number',
    });
  }

  const admin = await Admin.create({
    name,
    email,
    password,
    mobile,
    photo,
  });

  const token = generateToken(admin._id, 'admin');

  return res.status(201).json({
    status: 'ok',
    message: 'Admin registered successfully',
    token,
    admin: sanitizeAdmin(admin),
  });
});

/**
 * POST /api/admin/login
 * Authenticates an admin via email (or mobile) and password.
 */
const loginAdmin = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const email = normalizeEmail(body.email);
  const mobile = normalizeText(body.mobile);
  const password = typeof body.password === 'string' ? body.password : '';

  if ((!email && !mobile) || !password) {
    return res.status(400).json({
      status: 'error',
      message: 'email (or mobile) and password are required',
    });
  }

  const query = email ? { email } : { mobile };
  const admin = await Admin.findOne(query).select('+password');

  if (!admin || !(await admin.comparePassword(password))) {
    return res.status(401).json({
      status: 'error',
      message: 'Invalid credentials',
    });
  }

  const token = generateToken(admin._id, 'admin');

  return res.json({
    status: 'ok',
    message: 'Admin login successful',
    token,
    admin: sanitizeAdmin(admin),
  });
});

/**
 * GET /api/admin/profile
 * Returns the authenticated admin's profile.
 */
const getAdminProfile = asyncHandler(async (req, res) => {
  return res.json({
    status: 'ok',
    admin: sanitizeAdmin(req.admin),
  });
});

/**
 * PUT/PATCH /api/admin/profile
 * Updates the authenticated admin's profile (name, email, mobile, password, photo).
 */
const editAdminProfile = asyncHandler(async (req, res) => {
  const admin = req.admin;
  const body = req.body || {};
  const name = normalizeText(body.name);
  const email = normalizeEmail(body.email);
  const mobile = normalizeText(body.mobile);
  const password = typeof body.password === 'string' ? body.password : '';
  const uploadedPhoto = getUploadedPhotoUrl(req);

  if (email && !isValidEmail(email)) {
    return res.status(400).json({
      status: 'error',
      message: 'Invalid email format',
    });
  }

  if (password && password.length < 6) {
    return res.status(400).json({
      status: 'error',
      message: 'Password must be at least 6 characters',
    });
  }

  if (email || mobile) {
    const conflicts = [];
    if (email) conflicts.push({ email });
    if (mobile) conflicts.push({ mobile });

    const duplicate = await Admin.findOne({
      _id: { $ne: admin._id },
      $or: conflicts,
    });

    if (duplicate) {
      return res.status(409).json({
        status: 'error',
        message: 'Another admin already uses this email or mobile number',
      });
    }
  }

  if (name) admin.name = name;
  if (email) admin.email = email;
  if (mobile) admin.mobile = mobile;
  if (password) admin.password = password;
  if (uploadedPhoto) {
    admin.photo = uploadedPhoto;
  } else if (typeof body.photo === 'string') {
    admin.photo = body.photo.trim();
  }

  await admin.save();

  return res.json({
    status: 'ok',
    message: 'Admin profile updated successfully',
    admin: sanitizeAdmin(admin),
  });
});

module.exports = {
  registerAdmin,
  loginAdmin,
  getAdminProfile,
  editAdminProfile,
};
