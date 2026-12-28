const mongoose = require('mongoose');
const Address = require('../models/Address');
const { asyncHandler, normalizeText } = require('../utils/helpers');

const VALID_ADDRESS_TYPES = new Set(['home', 'work', 'other']);

/**
 * Finds an address belonging to the authenticated user after validating ObjectId.
 */
async function findUserAddressOrFail(userId, addressId, res) {
  if (!mongoose.Types.ObjectId.isValid(addressId)) {
    res.status(400).json({ status: 'error', message: 'Invalid address ID' });
    return null;
  }

  const address = await Address.findOne({ _id: addressId, user: userId });
  if (!address) {
    res.status(404).json({ status: 'error', message: 'Address not found' });
    return null;
  }

  return address;
}

function parseAddressType(rawType) {
  if (rawType === undefined || rawType === '') return 'home';
  const normalized = String(rawType).trim().toLowerCase();
  if (!VALID_ADDRESS_TYPES.has(normalized)) {
    const err = new Error('addressType must be home, work, or other');
    err.status = 400;
    throw err;
  }
  return normalized;
}

/**
 * POST /api/user/address (or /api/user/addresses)
 * Saves a new delivery address for the authenticated user.
 */
const addAddress = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const userId = req.user._id;

  const fullName = normalizeText(body.fullName || body.name) || req.user.name || '';
  const mobile = normalizeText(body.mobile) || req.user.mobile || '';
  const addressLine1 = normalizeText(body.addressLine1 || body.address || body.street);
  const addressLine2 = normalizeText(body.addressLine2);
  const landmark = normalizeText(body.landmark);
  const city = normalizeText(body.city);
  const state = normalizeText(body.state);
  const pincode = normalizeText(
    body.pincode !== undefined
      ? String(body.pincode)
      : body.postalCode !== undefined
        ? String(body.postalCode)
        : ''
  );
  const country = normalizeText(body.country) || 'India';
  const addressType = parseAddressType(body.addressType);

  if (!addressLine1 || !city || !state || !pincode) {
    return res.status(400).json({
      status: 'error',
      message: 'addressLine1 (or address), city, state, and pincode are required',
    });
  }

  const existingCount = await Address.countDocuments({ user: userId });
  const shouldBeDefault =
    existingCount === 0 || body.isDefault === true || body.isDefault === 'true';

  if (shouldBeDefault) {
    await Address.updateMany({ user: userId, isDefault: true }, { isDefault: false });
  }

  const savedAddress = await Address.create({
    user: userId,
    fullName,
    mobile,
    addressLine1,
    addressLine2,
    landmark,
    city,
    state,
    pincode,
    country,
    addressType,
    isDefault: shouldBeDefault,
  });

  return res.status(201).json({
    status: 'ok',
    message: 'Address saved successfully',
    address: savedAddress,
  });
});

/**
 * GET /api/user/address (or /api/user/addresses)
 * Returns all saved addresses of the authenticated user.
 */
const getAddresses = asyncHandler(async (req, res) => {
  const addresses = await Address.find({ user: req.user._id }).sort({
    isDefault: -1,
    createdAt: -1,
  });

  return res.json({
    status: 'ok',
    count: addresses.length,
    addresses,
  });
});

/**
 * GET /api/user/address/:id
 * Returns a single saved address belonging to the authenticated user.
 */
const getAddressById = asyncHandler(async (req, res) => {
  const address = await findUserAddressOrFail(req.user._id, req.params.id, res);
  if (!address) return;

  return res.json({
    status: 'ok',
    address,
  });
});

/**
 * PUT/PATCH /api/user/address/:id
 * Updates an existing saved address belonging to the authenticated user.
 */
const updateAddress = asyncHandler(async (req, res) => {
  const address = await findUserAddressOrFail(req.user._id, req.params.id, res);
  if (!address) return;

  const body = req.body || {};

  if (body.fullName !== undefined || body.name !== undefined) {
    address.fullName = normalizeText(body.fullName || body.name);
  }
  if (body.mobile !== undefined) address.mobile = normalizeText(body.mobile);
  if (body.addressLine1 !== undefined || body.address !== undefined || body.street !== undefined) {
    const line1 = normalizeText(body.addressLine1 || body.address || body.street);
    if (!line1) {
      return res.status(400).json({ status: 'error', message: 'addressLine1 cannot be empty' });
    }
    address.addressLine1 = line1;
  }
  if (body.addressLine2 !== undefined) address.addressLine2 = normalizeText(body.addressLine2);
  if (body.landmark !== undefined) address.landmark = normalizeText(body.landmark);
  if (body.city !== undefined) {
    const city = normalizeText(body.city);
    if (!city) {
      return res.status(400).json({ status: 'error', message: 'city cannot be empty' });
    }
    address.city = city;
  }
  if (body.state !== undefined) {
    const state = normalizeText(body.state);
    if (!state) {
      return res.status(400).json({ status: 'error', message: 'state cannot be empty' });
    }
    address.state = state;
  }
  if (body.pincode !== undefined || body.postalCode !== undefined) {
    const pincode = normalizeText(String(body.pincode ?? body.postalCode ?? ''));
    if (!pincode) {
      return res.status(400).json({ status: 'error', message: 'pincode cannot be empty' });
    }
    address.pincode = pincode;
  }
  if (body.country !== undefined) {
    address.country = normalizeText(body.country) || 'India';
  }
  if (body.addressType !== undefined) {
    address.addressType = parseAddressType(body.addressType);
  }

  if (body.isDefault === true || body.isDefault === 'true') {
    await Address.updateMany(
      { user: req.user._id, _id: { $ne: address._id }, isDefault: true },
      { isDefault: false }
    );
    address.isDefault = true;
  } else if (body.isDefault === false || body.isDefault === 'false') {
    address.isDefault = false;
  }

  await address.save();

  return res.json({
    status: 'ok',
    message: 'Address updated successfully',
    address,
  });
});

/**
 * PATCH/PUT /api/user/address/:id/default
 * Sets the selected address as the user's default address.
 */
const setDefaultAddress = asyncHandler(async (req, res) => {
  const address = await findUserAddressOrFail(req.user._id, req.params.id, res);
  if (!address) return;

  await Address.updateMany(
    { user: req.user._id, _id: { $ne: address._id }, isDefault: true },
    { isDefault: false }
  );
  address.isDefault = true;
  await address.save();

  return res.json({
    status: 'ok',
    message: 'Default address updated successfully',
    address,
  });
});

/**
 * DELETE /api/user/address/:id
 * Deletes a saved address belonging to the authenticated user.
 */
const deleteAddress = asyncHandler(async (req, res) => {
  const address = await findUserAddressOrFail(req.user._id, req.params.id, res);
  if (!address) return;

  const wasDefault = address.isDefault;
  await address.deleteOne();

  if (wasDefault) {
    const nextAddress = await Address.findOne({ user: req.user._id }).sort({ createdAt: -1 });
    if (nextAddress) {
      nextAddress.isDefault = true;
      await nextAddress.save();
    }
  }

  return res.json({
    status: 'ok',
    message: 'Address deleted successfully',
    address,
  });
});

module.exports = {
  addAddress,
  getAddresses,
  getAddressById,
  updateAddress,
  setDefaultAddress,
  deleteAddress,
};
