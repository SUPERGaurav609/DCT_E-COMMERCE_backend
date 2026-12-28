const express = require('express');
const {
  addAddress,
  getAddresses,
  getAddressById,
  updateAddress,
  setDefaultAddress,
  deleteAddress,
} = require('../controllers/addressController');
const { protectUser } = require('../middleware/auth');

const router = express.Router();

router.use(protectUser);

router.post('/', addAddress);
router.get('/', getAddresses);
router.get('/:id', getAddressById);
router.put('/:id', updateAddress);
router.patch('/:id', updateAddress);
router.patch('/:id/default', setDefaultAddress);
router.put('/:id/default', setDefaultAddress);
router.delete('/:id', deleteAddress);

module.exports = router;
