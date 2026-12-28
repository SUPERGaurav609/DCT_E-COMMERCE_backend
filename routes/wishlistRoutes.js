const express = require('express');
const {
  addToWishlist,
  toggleWishlist,
  getMyWishlist,
  removeFromWishlist,
  clearMyWishlist,
  getAdminWishlistByProducts,
  getAdminWishlistForProduct,
  getAllWishlistsAdmin,
} = require('../controllers/wishlistController');
const { protectUser, protectAdmin, requireDatabase } = require('../middleware/auth');

const router = express.Router();

router.use(requireDatabase);

// Admin wishlist insights (declared before /:productId)
router.get('/admin/products', protectAdmin, getAdminWishlistByProducts);
router.get('/admin/product/:productId', protectAdmin, getAdminWishlistForProduct);
router.get('/admin/all', protectAdmin, getAllWishlistsAdmin);

// User wishlist endpoints
router.post('/', protectUser, addToWishlist);
router.post('/add', protectUser, addToWishlist);
router.post('/toggle', protectUser, toggleWishlist);
router.get('/', protectUser, getMyWishlist);
router.delete('/item/:productId', protectUser, removeFromWishlist);
router.delete('/:productId', protectUser, removeFromWishlist);
router.delete('/', protectUser, clearMyWishlist);

module.exports = router;
