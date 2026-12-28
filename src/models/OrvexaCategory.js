const mongoose = require('mongoose');

const orvexaCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    image: { type: String, default: '' },
    index: { type: Number, default: 0, index: true },
  },
  { timestamps: true, collection: 'orvexa_categories' }
);

module.exports = mongoose.model('OrvexaCategory', orvexaCategorySchema);
