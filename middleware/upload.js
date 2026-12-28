const fs = require('fs');
const path = require('path');
const multer = require('multer');

const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
    cb(null, uniqueName);
  },
});

const allowedMimeTypes = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function fileFilter(req, file, cb) {
  if (allowedMimeTypes.has(file.mimetype)) {
    return cb(null, true);
  }
  const err = new Error('Only image files (jpeg, jpg, png, webp, gif) are allowed');
  err.status = 400;
  return cb(err);
}

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
});

/**
 * Accepts optional single file under either "photo" or "image" field name.
 */
const uploadPhoto = upload.fields([
  { name: 'photo', maxCount: 1 },
  { name: 'image', maxCount: 1 },
  { name: 'banner', maxCount: 1 },
  { name: 'category', maxCount: 1 },
]);

const uploadProductImages = upload.fields([
  { name: 'images', maxCount: 10 },
  { name: 'image', maxCount: 5 },
  { name: 'photo', maxCount: 5 },
]);

/**
 * Extracts public relative URL for a single uploaded photo/image if present.
 */
function getUploadedPhotoUrl(req) {
  const file =
    req.files?.photo?.[0] ||
    req.files?.image?.[0] ||
    req.files?.banner?.[0] ||
    req.files?.category?.[0] ||
    req.file;
  return file ? `/uploads/${file.filename}` : null;
}

/**
 * Extracts public relative URLs for one or more uploaded product images.
 */
function getUploadedImageUrls(req) {
  const files = [
    ...(req.files?.images || []),
    ...(req.files?.image || []),
    ...(req.files?.photo || []),
  ];
  if (req.file) files.push(req.file);
  return files.map((file) => `/uploads/${file.filename}`);
}

/**
 * Safely deletes a local file in /uploads if the given URL points to one.
 */
function deleteLocalUpload(fileUrl) {
  if (typeof fileUrl !== 'string' || !fileUrl.startsWith('/uploads/')) return;
  const filename = path.basename(fileUrl);
  const fullPath = path.join(uploadsDir, filename);
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
}

module.exports = {
  uploadPhoto,
  uploadProductImages,
  getUploadedPhotoUrl,
  getUploadedImageUrls,
  deleteLocalUpload,
};
