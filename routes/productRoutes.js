const express = require('express');
const {
  createProduct,
  getProducts,
  getProductById,
  updateProduct,
  updateProductStatus,
  deleteProduct,
} = require('../controllers/productController');
const { protectAdmin, requireDatabase } = require('../middleware/auth');
const { uploadProductImages } = require('../middleware/upload');

const router = express.Router();

router.use(requireDatabase);

router.get('/', getProducts);
router.get('/:id', getProductById);

router.post('/', protectAdmin, uploadProductImages, createProduct);
router.put('/:id', protectAdmin, uploadProductImages, updateProduct);
router.patch('/:id', protectAdmin, uploadProductImages, updateProduct);
router.patch('/:id/status', protectAdmin, updateProductStatus);
router.put('/:id/status', protectAdmin, updateProductStatus);
router.delete('/:id', protectAdmin, deleteProduct);

module.exports = router;
