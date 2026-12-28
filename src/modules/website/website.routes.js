const express = require('express');
const OrvexaWebsiteSettings = require('../../models/OrvexaWebsiteSettings');
const { protectAdmin } = require('../../middlewares/auth.middleware');
const { sendSuccess, asyncHandler } = require('../../utils/response');

const router = express.Router();
router.use(protectAdmin);

const DEFAULT_SECTIONS = [
  { key: 'hero_banner', title: 'Hero Banner', subtitle: 'Top storefront showcase', type: 'hero_banner', isEnabled: true, sortOrder: 1 },
  { key: 'featured_categories', title: 'Shop by Category', subtitle: 'Top product categories', type: 'featured_categories', isEnabled: true, sortOrder: 2 },
  { key: 'featured_products', title: 'Featured Products', subtitle: 'Handpicked bestsellers', type: 'featured_products', isEnabled: true, sortOrder: 3 },
  { key: 'best_selling', title: 'Best Selling Products', subtitle: 'Most popular items', type: 'best_selling', isEnabled: true, sortOrder: 4 },
  { key: 'new_arrivals', title: 'New Arrivals', subtitle: 'Freshly added catalog', type: 'new_arrivals', isEnabled: true, sortOrder: 5 },
];

const DEFAULT_CMS_PAGES = [
  { title: 'About Us', slug: 'about-us', content: 'Welcome to ORVEXA Store. We deliver quality products across India.', showInHeader: true, showInFooter: true, status: 'published' },
  { title: 'Contact Us', slug: 'contact-us', content: 'Reach our support team anytime at support@orvexa.com.', showInHeader: true, showInFooter: true, status: 'published' },
  { title: 'FAQs', slug: 'faqs', content: 'Frequently asked questions about orders, shipping, and returns.', showInHeader: false, showInFooter: true, status: 'published' },
];

async function getOrCreateWebsiteSettings() {
  let doc = await OrvexaWebsiteSettings.findOne({});
  if (!doc) {
    doc = await OrvexaWebsiteSettings.create({
      homepageSections: DEFAULT_SECTIONS,
      cmsPages: DEFAULT_CMS_PAGES,
    });
  } else {
    let dirty = false;
    if (!doc.homepageSections || doc.homepageSections.length === 0) {
      doc.homepageSections = DEFAULT_SECTIONS;
      dirty = true;
    }
    if (!doc.cmsPages || doc.cmsPages.length === 0) {
      doc.cmsPages = DEFAULT_CMS_PAGES;
      dirty = true;
    }
    if (dirty) await doc.save();
  }
  return doc;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const settings = await getOrCreateWebsiteSettings();
    return sendSuccess(res, { message: 'Website CMS fetched', data: { settings } });
  })
);

router.patch(
  '/',
  asyncHandler(async (req, res) => {
    const settings = await getOrCreateWebsiteSettings();
    Object.assign(settings, req.body);
    await settings.save();
    return sendSuccess(res, { message: 'Website CMS updated', data: { settings } });
  })
);

module.exports = router;
