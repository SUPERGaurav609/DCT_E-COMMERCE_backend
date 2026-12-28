const express = require('express');
const {
  createBanner,
  getBanners,
  getBannerById,
  updateBanner,
  updateBannerStatus,
  deleteBanner,
} = require('../controllers/bannerController');
const { protectAdmin, requireDatabase } = require('../middleware/auth');
const { uploadPhoto } = require('../middleware/upload');

const router = express.Router();

router.use(requireDatabase);

router.get('/', getBanners);
router.get('/:id', getBannerById);

router.post('/', protectAdmin, uploadPhoto, createBanner);
router.put('/:id', protectAdmin, uploadPhoto, updateBanner);
router.patch('/:id', protectAdmin, uploadPhoto, updateBanner);
router.patch('/:id/status', protectAdmin, updateBannerStatus);
router.put('/:id/status', protectAdmin, updateBannerStatus);
router.delete('/:id', protectAdmin, deleteBanner);

module.exports = router;
