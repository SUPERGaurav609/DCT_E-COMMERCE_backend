const Category = require('../models/Category');
const { getUploadedPhotoUrl, deleteLocalUpload } = require('../middleware/upload');
const {
  asyncHandler,
  normalizeText,
  parseStatusInput,
  findByIdOrFail,
} = require('../utils/helpers');

/**
 * POST /api/categories
 * Creates a category (Admin only). Category expects an uploaded image (or image URL) and optional name.
 */
const createCategory = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const name = normalizeText(body.name);
  const image =
    getUploadedPhotoUrl(req) || normalizeText(body.image) || normalizeText(body.photo);

  if (!image) {
    return res.status(400).json({
      status: 'error',
      message: 'Category image is required',
    });
  }

  if (name) {
    const existing = await Category.findOne({ name });
    if (existing) {
      deleteLocalUpload(image);
      return res.status(409).json({
        status: 'error',
        message: 'Category with this name already exists',
      });
    }
  }

  const parsedStatus = parseStatusInput(body, true);

  const payload = {
    image,
    isActive: parsedStatus.isActive,
    status: parsedStatus.status,
    createdBy: req.admin._id,
  };
  if (name) payload.name = name;

  const category = await Category.create(payload);

  return res.status(201).json({
    status: 'ok',
    message: 'Category created successfully',
    category,
  });
});

/**
 * GET /api/categories
 * Lists all categories. Optional query: ?status=active|inactive or ?isActive=true|false
 */
const getCategories = asyncHandler(async (req, res) => {
  const filter = {};
  const parsed = parseStatusInput(req.query || {}, true);
  if (parsed.provided) {
    filter.isActive = parsed.isActive;
  }

  const categories = await Category.find(filter).sort({ createdAt: -1 });

  return res.json({
    status: 'ok',
    count: categories.length,
    categories,
  });
});

/**
 * GET /api/categories/:id
 * Fetches a single category by ID.
 */
const getCategoryById = asyncHandler(async (req, res) => {
  const category = await findByIdOrFail(Category, req.params.id, res, 'Category');
  if (!category) return;

  return res.json({
    status: 'ok',
    category,
  });
});

/**
 * PUT/PATCH /api/categories/:id
 * Updates a category's image, optional name, and/or status (Admin only).
 */
const updateCategory = asyncHandler(async (req, res) => {
  const category = await findByIdOrFail(Category, req.params.id, res, 'Category');
  if (!category) return;

  const body = req.body || {};
  const uploadedImage = getUploadedPhotoUrl(req);
  const name = body.name !== undefined ? normalizeText(body.name) : undefined;

  if (name) {
    const duplicate = await Category.findOne({
      _id: { $ne: category._id },
      name,
    });
    if (duplicate) {
      if (uploadedImage) deleteLocalUpload(uploadedImage);
      return res.status(409).json({
        status: 'error',
        message: 'Category with this name already exists',
      });
    }
    category.name = name;
  } else if (name === '') {
    category.name = undefined;
  }

  if (uploadedImage) {
    deleteLocalUpload(category.image);
    category.image = uploadedImage;
  } else if (typeof body.image === 'string' && body.image.trim()) {
    category.image = body.image.trim();
  } else if (typeof body.photo === 'string' && body.photo.trim()) {
    category.image = body.photo.trim();
  }

  const parsedStatus = parseStatusInput(body, category.isActive);
  if (parsedStatus.provided) {
    category.isActive = parsedStatus.isActive;
    category.status = parsedStatus.status;
  }

  await category.save();

  return res.json({
    status: 'ok',
    message: 'Category updated successfully',
    category,
  });
});

/**
 * PATCH/PUT /api/categories/:id/status
 * Changes or toggles category status (Admin only).
 */
const updateCategoryStatus = asyncHandler(async (req, res) => {
  const category = await findByIdOrFail(Category, req.params.id, res, 'Category');
  if (!category) return;

  const parsedStatus = parseStatusInput(req.body || {}, category.isActive);
  const nextIsActive = parsedStatus.provided ? parsedStatus.isActive : !category.isActive;

  category.isActive = nextIsActive;
  category.status = nextIsActive ? 'active' : 'inactive';
  await category.save();

  return res.json({
    status: 'ok',
    message: `Category status changed to ${category.status}`,
    category,
  });
});

/**
 * DELETE /api/categories/:id
 * Deletes a category and cleans up its local uploaded image (Admin only).
 */
const deleteCategory = asyncHandler(async (req, res) => {
  const category = await findByIdOrFail(Category, req.params.id, res, 'Category');
  if (!category) return;

  deleteLocalUpload(category.image);
  await category.deleteOne();

  return res.json({
    status: 'ok',
    message: 'Category deleted successfully',
    category,
  });
});

module.exports = {
  createCategory,
  getCategories,
  getCategoryById,
  updateCategory,
  updateCategoryStatus,
  deleteCategory,
};
