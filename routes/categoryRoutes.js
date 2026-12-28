const express = require('express');
const {
  createCategory,
  getCategories,
  getCategoryById,
  updateCategory,
  updateCategoryStatus,
  deleteCategory,
} = require('../controllers/categoryController');
const { protectAdmin, requireDatabase } = require('../middleware/auth');
const { uploadPhoto } = require('../middleware/upload');

const router = express.Router();

router.use(requireDatabase);

router.get('/', getCategories);
router.get('/:id', getCategoryById);

router.post('/', protectAdmin, uploadPhoto, createCategory);
router.put('/:id', protectAdmin, uploadPhoto, updateCategory);
router.patch('/:id', protectAdmin, uploadPhoto, updateCategory);
router.patch('/:id/status', protectAdmin, updateCategoryStatus);
router.put('/:id/status', protectAdmin, updateCategoryStatus);
router.delete('/:id', protectAdmin, deleteCategory);

module.exports = router;
