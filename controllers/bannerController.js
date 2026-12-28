const Banner = require('../models/Banner');
const { getUploadedPhotoUrl, deleteLocalUpload } = require('../middleware/upload');
const {
  asyncHandler,
  normalizeText,
  parseStatusInput,
  findByIdOrFail,
} = require('../utils/helpers');

/**
 * POST /api/banners
 * Creates a new banner (Admin only). Supports multipart image upload or JSON image URL.
 */
const createBanner = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const title = normalizeText(body.title);
  const subtitle = normalizeText(body.subtitle);
  const link = normalizeText(body.link);
  const image =
    getUploadedPhotoUrl(req) || normalizeText(body.image) || normalizeText(body.photo);

  if (!title && !image) {
    return res.status(400).json({
      status: 'error',
      message: 'Please provide at least a banner image or title',
    });
  }

  const parsedStatus = parseStatusInput(body, true);
  const parsedOrder = body.order !== undefined ? Number(body.order) : 0;

  if (Number.isNaN(parsedOrder)) {
    return res.status(400).json({
      status: 'error',
      message: 'order must be a valid number',
    });
  }

  const banner = await Banner.create({
    title,
    subtitle,
    link,
    image,
    order: parsedOrder,
    isActive: parsedStatus.isActive,
    status: parsedStatus.status,
    createdBy: req.admin._id,
  });

  return res.status(201).json({
    status: 'ok',
    message: 'Banner created successfully',
    banner,
  });
});

/**
 * GET /api/banners
 * Lists all banners. Optional query: ?status=active|inactive or ?isActive=true|false
 */
const getBanners = asyncHandler(async (req, res) => {
  const filter = {};
  const parsed = parseStatusInput(req.query || {}, true);
  if (parsed.provided) {
    filter.isActive = parsed.isActive;
  }

  const banners = await Banner.find(filter).sort({ order: 1, createdAt: -1 });

  return res.json({
    status: 'ok',
    count: banners.length,
    banners,
  });
});

/**
 * GET /api/banners/:id
 * Fetches a single banner by ID.
 */
const getBannerById = asyncHandler(async (req, res) => {
  const banner = await findByIdOrFail(Banner, req.params.id, res, 'Banner');
  if (!banner) return;

  return res.json({
    status: 'ok',
    banner,
  });
});

/**
 * PUT/PATCH /api/banners/:id
 * Updates banner details, image, and/or status (Admin only).
 */
const updateBanner = asyncHandler(async (req, res) => {
  const banner = await findByIdOrFail(Banner, req.params.id, res, 'Banner');
  if (!banner) return;

  const body = req.body || {};
  const uploadedImage = getUploadedPhotoUrl(req);

  if (body.title !== undefined) banner.title = normalizeText(body.title);
  if (body.subtitle !== undefined) banner.subtitle = normalizeText(body.subtitle);
  if (body.link !== undefined) banner.link = normalizeText(body.link);

  if (body.order !== undefined) {
    const parsedOrder = Number(body.order);
    if (Number.isNaN(parsedOrder)) {
      return res.status(400).json({
        status: 'error',
        message: 'order must be a valid number',
      });
    }
    banner.order = parsedOrder;
  }

  if (uploadedImage) {
    deleteLocalUpload(banner.image);
    banner.image = uploadedImage;
  } else if (typeof body.image === 'string') {
    banner.image = body.image.trim();
  } else if (typeof body.photo === 'string') {
    banner.image = body.photo.trim();
  }

  const parsedStatus = parseStatusInput(body, banner.isActive);
  if (parsedStatus.provided) {
    banner.isActive = parsedStatus.isActive;
    banner.status = parsedStatus.status;
  }

  await banner.save();

  return res.json({
    status: 'ok',
    message: 'Banner updated successfully',
    banner,
  });
});

/**
 * PATCH/PUT /api/banners/:id/status
 * Changes or toggles a banner's active/inactive status (Admin only).
 */
const updateBannerStatus = asyncHandler(async (req, res) => {
  const banner = await findByIdOrFail(Banner, req.params.id, res, 'Banner');
  if (!banner) return;

  const body = req.body || {};
  const parsedStatus = parseStatusInput(body, banner.isActive);

  // If no explicit status was passed in the body, toggle the current status.
  const nextIsActive = parsedStatus.provided ? parsedStatus.isActive : !banner.isActive;
  banner.isActive = nextIsActive;
  banner.status = nextIsActive ? 'active' : 'inactive';

  await banner.save();

  return res.json({
    status: 'ok',
    message: `Banner status changed to ${banner.status}`,
    banner,
  });
});

/**
 * DELETE /api/banners/:id
 * Deletes a banner and cleans up its local uploaded image if present (Admin only).
 */
const deleteBanner = asyncHandler(async (req, res) => {
  const banner = await findByIdOrFail(Banner, req.params.id, res, 'Banner');
  if (!banner) return;

  deleteLocalUpload(banner.image);
  await banner.deleteOne();

  return res.json({
    status: 'ok',
    message: 'Banner deleted successfully',
    banner,
  });
});

module.exports = {
  createBanner,
  getBanners,
  getBannerById,
  updateBanner,
  updateBannerStatus,
  deleteBanner,
};
