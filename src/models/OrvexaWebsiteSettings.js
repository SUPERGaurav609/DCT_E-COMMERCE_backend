const mongoose = require('mongoose');

const homepageSectionSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    title: { type: String, required: true },
    subtitle: { type: String, default: '' },
    type: {
      type: String,
      enum: [
        'hero_banner',
        'promotional_banners',
        'featured_categories',
        'featured_products',
        'best_selling',
        'new_arrivals',
        'custom_promo',
      ],
      required: true,
    },
    isEnabled: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
    config: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { _id: true }
);

const cmsPageSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true, lowercase: true },
    content: { type: String, default: '' },
    showInHeader: { type: Boolean, default: false },
    showInFooter: { type: Boolean, default: true },
    status: { type: String, enum: ['published', 'draft'], default: 'published' },
  },
  { _id: true }
);

const orvexaWebsiteSettingsSchema = new mongoose.Schema(
  {
    websiteLogo: { type: String, default: '' },
    favicon: { type: String, default: '' },
    announcementBar: {
      enabled: { type: Boolean, default: true },
      text: { type: String, default: 'Free shipping on orders above ₹499!' },
      link: { type: String, default: '/offers' },
    },
    heroBanner: {
      enabled: { type: Boolean, default: true },
      title: { type: String, default: 'Upgrade Your Lifestyle with ORVEXA' },
      subtitle: { type: String, default: 'Discover curated electronics, fashion, and home essentials.' },
      buttonText: { type: String, default: 'Shop Now' },
      buttonLink: { type: String, default: '/products' },
      image: { type: String, default: '' },
    },
    homepageSections: { type: [homepageSectionSchema], default: [] },
    cmsPages: { type: [cmsPageSchema], default: [] },
    storeName: { type: String, default: 'ORVEXA Store' },
    storeEmail: { type: String, default: 'support@orvexa.com' },
    storePhone: { type: String, default: '+919999999999' },
    storeAddress: { type: String, default: '' },
    aboutUs: { type: String, default: '' },
    footerText: { type: String, default: 'All rights reserved.' },
    socialLinks: {
      facebook: { type: String, default: '' },
      instagram: { type: String, default: '' },
      twitter: { type: String, default: '' },
      youtube: { type: String, default: '' },
    },
  },
  { timestamps: true, collection: 'orvexa_website_settings' }
);

module.exports = mongoose.model('OrvexaWebsiteSettings', orvexaWebsiteSettingsSchema);
