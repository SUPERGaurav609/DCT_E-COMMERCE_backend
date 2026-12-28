const express = require('express');
const OrvexaBusinessSettings = require('../../models/OrvexaBusinessSettings');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { sendSuccess, asyncHandler } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

async function getOrCreateSettings() {
  let doc = await OrvexaBusinessSettings.findOne({});
  if (!doc) doc = await OrvexaBusinessSettings.create({});
  return doc;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const settings = await getOrCreateSettings();
    return sendSuccess(res, { message: 'Business settings fetched', data: { settings } });
  })
);

router.patch(
  '/',
  asyncHandler(async (req, res) => {
    const settings = await getOrCreateSettings();
    Object.assign(settings, req.body);
    await settings.save();
    return sendSuccess(res, { message: 'Business settings updated', data: { settings } });
  })
);

module.exports = router;
