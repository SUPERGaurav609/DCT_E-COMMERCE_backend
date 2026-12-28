const express = require('express');
const OrvexaShippingSettings = require('../../models/OrvexaShippingSettings');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { sendSuccess, asyncHandler } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

async function getOrCreateShipping() {
  let doc = await OrvexaShippingSettings.findOne({});
  if (!doc) doc = await OrvexaShippingSettings.create({});
  return doc;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const shipping = await getOrCreateShipping();
    return sendSuccess(res, { message: 'Shipping configuration fetched', data: { shipping } });
  })
);

router.patch(
  '/',
  asyncHandler(async (req, res) => {
    const shipping = await getOrCreateShipping();
    Object.assign(shipping, req.body);
    await shipping.save();
    return sendSuccess(res, { message: 'Shipping configuration updated', data: { shipping } });
  })
);

module.exports = router;
