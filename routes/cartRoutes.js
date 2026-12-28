const express = require('express');
const {
  addToCart,
  getCart,
  updateCartItem,
  removeCartItem,
  clearCart,
} = require('../controllers/cartController');
const { protectUser, requireDatabase } = require('../middleware/auth');

const router = express.Router();

router.use(requireDatabase, protectUser);

router.post('/', addToCart);
router.post('/add', addToCart);
router.get('/', getCart);
router.put('/item/:productId', updateCartItem);
router.patch('/item/:productId', updateCartItem);
router.put('/:productId', updateCartItem);
router.patch('/:productId', updateCartItem);
router.delete('/item/:productId', removeCartItem);
router.delete('/:productId', removeCartItem);
router.delete('/', clearCart);

module.exports = router;
