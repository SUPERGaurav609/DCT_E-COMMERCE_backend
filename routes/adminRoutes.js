const express = require('express');
const {
  registerAdmin,
  loginAdmin,
  getAdminProfile,
  editAdminProfile,
} = require('../controllers/adminController');
const { protectAdmin, requireDatabase } = require('../middleware/auth');
const { uploadPhoto } = require('../middleware/upload');

const router = express.Router();

router.use(requireDatabase);

router.post('/register', uploadPhoto, registerAdmin);
router.post('/login', loginAdmin);
router.get('/profile', protectAdmin, getAdminProfile);
router.put('/profile', protectAdmin, uploadPhoto, editAdminProfile);
router.patch('/profile', protectAdmin, uploadPhoto, editAdminProfile);

module.exports = router;
