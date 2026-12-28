const express = require('express');
const OrvexaAppSettings = require('../../models/OrvexaAppSettings');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { sendSuccess, asyncHandler } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

const DEFAULT_SLIDES = [
  { title: 'Welcome to ORVEXA', subtitle: 'Shop electronics, fashion, footwear & more in one app.' },
  { title: 'Fast & Reliable Delivery', subtitle: 'Track your orders live from checkout to doorstep.' },
];

async function getOrCreateAppSettings() {
  let doc = await OrvexaAppSettings.findOne({});
  if (!doc) {
    doc = await OrvexaAppSettings.create({ onboardingSlides: DEFAULT_SLIDES });
  } else if (!doc.onboardingSlides || doc.onboardingSlides.length === 0) {
    doc.onboardingSlides = DEFAULT_SLIDES;
    await doc.save();
  }
  return doc;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const settings = await getOrCreateAppSettings();
    return sendSuccess(res, { message: 'Mobile app CMS fetched', data: { settings } });
  })
);

router.patch(
  '/',
  asyncHandler(async (req, res) => {
    const settings = await getOrCreateAppSettings();
    Object.assign(settings, req.body);
    await settings.save();
    return sendSuccess(res, { message: 'Mobile app CMS updated', data: { settings } });
  })
);

module.exports = router;
