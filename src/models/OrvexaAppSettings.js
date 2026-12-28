const mongoose = require('mongoose');

const onboardingSlideSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, default: '', trim: true },
    image: { type: String, default: '' },
  },
  { _id: true }
);

const orvexaAppSettingsSchema = new mongoose.Schema(
  {
    appName: { type: String, default: 'ORVEXA Shop' },
    appTagline: { type: String, default: 'Everything you need, delivered fast.' },
    appLogo: { type: String, default: '' },
    splashScreenImage: { type: String, default: '' },
    homeWelcomeTitle: { type: String, default: 'Discover Top Deals' },
    searchPlaceholder: { type: String, default: 'Search products, brands & more...' },
    onboardingSlides: { type: [onboardingSlideSchema], default: [] },
    promotionalBanners: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'OrvexaBanner' }], default: [] },
    featuredCategories: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'OrvexaCategory' }], default: [] },
    featuredProducts: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'OrvexaProduct' }], default: [] },
    maintenanceMode: { type: Boolean, default: false },
    maintenanceMessage: { type: String, default: 'We are upgrading our app. Back shortly!' },
    forceUpdate: { type: Boolean, default: false },
    minAppVersion: { type: String, default: '1.0.0' },
    playStoreUrl: { type: String, default: '' },
    appStoreUrl: { type: String, default: '' },
    contactEmail: { type: String, default: 'support@orvexa.com' },
    contactPhone: { type: String, default: '+919999999999' },
    socialLinks: {
      facebook: { type: String, default: '' },
      instagram: { type: String, default: '' },
      whatsapp: { type: String, default: '' },
    },
  },
  { timestamps: true, collection: 'orvexa_app_settings' }
);

module.exports = mongoose.model('OrvexaAppSettings', orvexaAppSettingsSchema);
