const fs = require('fs');
const path = require('path');

const API_BASE = process.env.API_BASE || 'https://dct-e-commerce-backend.onrender.com/api/v1/admin';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@gmail.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const ASSETS_DIR = path.resolve(__dirname, '../../../app/assets');

const MIME_MAP = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

function fileToDataUri(filename) {
  const fullPath = path.join(ASSETS_DIR, filename);
  const ext = path.extname(filename).toLowerCase();
  const mime = MIME_MAP[ext] || 'image/jpeg';
  const buf = fs.readFileSync(fullPath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

async function api(pathUrl, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${pathUrl}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(`${method} ${pathUrl} failed (${res.status}): ${json.message || JSON.stringify(json)}`);
  }
  return json;
}

async function ensureCategory(token, existingMap, { name, imageFile, index }) {
  const image = fileToDataUri(imageFile);
  const key = name.trim().toLowerCase();
  if (existingMap.has(key)) {
    const existing = existingMap.get(key);
    const updated = await api(`/categories/${existing._id}`, {
      method: 'PATCH',
      token,
      body: { name, image, index },
    });
    return updated.data.category;
  }
  const created = await api('/categories', {
    method: 'POST',
    token,
    body: { name, image, index },
  });
  existingMap.set(key, created.data.category);
  return created.data.category;
}

async function main() {
  console.log('Logging into Admin Panel:', API_BASE);
  const loginRes = await api('/auth/login', {
    method: 'POST',
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  const token = loginRes.data.token;

  // 1. Fetch existing categories & products
  const catsRes = await api('/categories?limit=100', { token });
  const catMap = new Map();
  for (const c of catsRes.data.categories || []) {
    catMap.set(String(c.name).trim().toLowerCase(), c);
  }

  const prodsRes = await api('/products?limit=100', { token });
  const prodMap = new Map();
  for (const p of prodsRes.data.products || []) {
    prodMap.set(String(p.name).trim().toLowerCase(), p);
  }

  // 2. Ensure main Categories + Subcategories with real app images
  const catSpecs = [
    { name: 'Mobiles', imageFile: 'p13.webp', index: 0 },
    { name: 'Laptops', imageFile: 'p6.jpg', index: 1 },
    { name: 'Fashion', imageFile: 'p9.jpg', index: 2 },
    { name: 'Electronics', imageFile: 'p4.jpg', index: 3 },
    // Subcategories
    { name: 'Flagship Smartphones', imageFile: 'p1.jpeg', index: 10 },
    { name: 'Audio & Earbuds', imageFile: 'p2.jfif', index: 11 },
    { name: 'Smartwatches', imageFile: 'p7.jfif', index: 12 },
    { name: 'Bluetooth Speakers', imageFile: 'p11.jpg', index: 13 },
    { name: 'Ultrabooks', imageFile: 'p6.jpg', index: 14 },
    { name: 'Gaming Laptops', imageFile: 'p10.jfif', index: 15 },
    { name: 'Outerwear & Jackets', imageFile: 'p8.avif', index: 16 },
    { name: 'Running Footwear', imageFile: 'p9.jpg', index: 17 },
    { name: 'Bags & Totes', imageFile: 'p12.jpg', index: 18 },
  ];

  const categories = {};
  for (const spec of catSpecs) {
    const cat = await ensureCategory(token, catMap, spec);
    categories[spec.name] = cat;
    console.log('Synced category:', cat.name, cat._id);
  }

  // 3. Import all 12 products from app/lib/data/store_catalog.dart with full details, highlights, specs & real images
  const productSpecs = [
    {
      name: 'iPhone 16 Pro',
      category: categories['Mobiles']._id,
      subcategory: categories['Flagship Smartphones']._id,
      imageFile: 'p1.jpeg',
      regularPrice: 99999,
      sellingPrice: 74999,
      discount: 25,
      stockQuantity: 35,
      sku: 'ORV-IP16PRO-01',
      isFeatured: true,
      shortDescription: 'Titanium flagship smartphone with A18 Pro chip and ProMotion 120Hz display.',
      fullDescription: 'Experience next-generation mobile performance with iPhone 16 Pro featuring aerospace-grade titanium design, 48MP Fusion camera system, 5x optical telephoto zoom, and all-day battery life.',
      highlights: [
        '6.3-inch Super Retina XDR ProMotion 120Hz Display',
        'A18 Pro Chip with 6-Core GPU & Hardware Ray Tracing',
        '48MP Pro Camera System with 4K 120fps Dolby Vision',
        'Aerospace-Grade Titanium Body with Ceramic Shield',
      ],
      specifications: [
        { group: 'General', key: 'Brand', value: 'Apple' },
        { group: 'Display', key: 'Screen Size', value: '6.3 inch OLED' },
        { group: 'Performance', key: 'Processor', value: 'A18 Pro Bionic' },
        { group: 'Storage', key: 'Internal Storage', value: '128 GB' },
        { group: 'Warranty', key: 'Warranty', value: '1 Year Manufacturer Warranty' },
      ],
    },
    {
      name: 'AirPods Pro',
      category: categories['Electronics']._id,
      subcategory: categories['Audio & Earbuds']._id,
      imageFile: 'p2.jfif',
      regularPrice: 35999,
      sellingPrice: 24999,
      discount: 32,
      stockQuantity: 60,
      sku: 'ORV-APP2-02',
      isFeatured: true,
      shortDescription: 'Active Noise Cancellation earbuds with Adaptive Audio & MagSafe USB-C case.',
      fullDescription: 'AirPods Pro (2nd Gen) deliver up to 2x more Active Noise Cancellation, Personalized Spatial Audio, and a MagSafe Charging Case with Precision Finding.',
      highlights: [
        'H2 Apple Silicon Chip for Studio-Quality Sound',
        'Up to 2x Active Noise Cancellation & Transparency Mode',
        'Up to 30 Hours Total Listening Time with Case',
        'IP54 Dust, Sweat, and Water Resistant',
      ],
      specifications: [
        { group: 'General', key: 'Brand', value: 'Apple' },
        { group: 'Audio', key: 'Noise Cancellation', value: 'Active Noise Cancellation' },
        { group: 'Connectivity', key: 'Bluetooth', value: 'Bluetooth 5.3' },
        { group: 'Battery', key: 'Playback Time', value: '30 Hours (with Case)' },
      ],
    },
    {
      name: 'Galaxy S25 Ultra',
      category: categories['Mobiles']._id,
      subcategory: categories['Flagship Smartphones']._id,
      imageFile: 'p3.avif',
      regularPrice: 119999,
      sellingPrice: 89999,
      discount: 25,
      stockQuantity: 28,
      sku: 'ORV-S25U-03',
      isFeatured: true,
      shortDescription: '200MP ProVisual AI camera, built-in S Pen, and Snapdragon flagship power.',
      fullDescription: 'Galaxy S25 Ultra combines a 6.9-inch QHD+ Dynamic AMOLED 2X display, 200MP quad-telephoto camera, Titanium frame, and Galaxy AI productivity tools.',
      highlights: [
        '6.9-inch Dynamic AMOLED 2X 120Hz Anti-Reflective Display',
        '200MP Main + 50MP Periscope Quad Camera System',
        'Built-in S Pen with Galaxy AI Notes & Sketch',
        '5000mAh Battery with 45W Super Fast Charging',
      ],
      specifications: [
        { group: 'General', key: 'Brand', value: 'Samsung' },
        { group: 'Display', key: 'Resolution', value: 'QHD+ 120Hz' },
        { group: 'Camera', key: 'Rear Camera', value: '200MP + 50MP + 50MP + 10MP' },
        { group: 'Storage', key: 'RAM / Storage', value: '12 GB / 256 GB' },
      ],
    },
    {
      name: 'Sony XM5 Headphones',
      category: categories['Electronics']._id,
      subcategory: categories['Audio & Earbuds']._id,
      imageFile: 'p4.jpg',
      regularPrice: 34990,
      sellingPrice: 27990,
      discount: 20,
      stockQuantity: 42,
      sku: 'ORV-XM5-04',
      isFeatured: true,
      shortDescription: 'Industry-leading noise cancelling over-ear wireless headphones with 30h battery.',
      fullDescription: 'Sony WH-1000XM5 features 8 microphones for unmatched noise cancellation, crystal-clear hands-free calling, multipoint Bluetooth connection, and ultra-comfortable soft-fit leather.',
      highlights: [
        'Dual Processor V1 + QN1 Industry-Leading ANC',
        '30 Hours Battery Life + 3-Min Quick Charge for 3 Hours',
        'Multipoint Connection for Two Devices Simultaneously',
        'LDAC Hi-Res Audio Wireless Support',
      ],
      specifications: [
        { group: 'General', key: 'Brand', value: 'Sony' },
        { group: 'Design', key: 'Form Factor', value: 'Over-Ear Wireless' },
        { group: 'Battery', key: 'Battery Life', value: '30 Hours' },
        { group: 'Warranty', key: 'Warranty', value: '1 Year Sony India Warranty' },
      ],
    },
    {
      name: 'MacBook Air M3',
      category: categories['Laptops']._id,
      subcategory: categories['Ultrabooks']._id,
      imageFile: 'p6.jpg',
      regularPrice: 114900,
      sellingPrice: 94990,
      discount: 17,
      stockQuantity: 22,
      sku: 'ORV-MBAM3-06',
      isFeatured: true,
      shortDescription: 'Supercharged 13.6-inch Liquid Retina laptop with Apple M3 chip and 18h battery.',
      fullDescription: 'Ultra-thin, fanless aluminum MacBook Air powered by the Apple M3 chip with 8-core CPU, 10-core GPU, MagSafe 3 charging, and 1080p FaceTime HD camera.',
      highlights: [
        'Apple M3 Chip with 8-Core CPU & Hardware Ray Tracing',
        '13.6-inch Liquid Retina Display with 500 nits Brightness',
        'Up to 18 Hours of Battery Life',
        'Silent Fanless Design at Just 1.24 kg',
      ],
      specifications: [
        { group: 'General', key: 'Brand', value: 'Apple' },
        { group: 'Performance', key: 'Processor', value: 'Apple M3' },
        { group: 'Memory', key: 'Unified Memory', value: '16 GB' },
        { group: 'Storage', key: 'SSD', value: '256 GB NVMe' },
      ],
    },
    {
      name: 'Smart Watch Ultra',
      category: categories['Electronics']._id,
      subcategory: categories['Smartwatches']._id,
      imageFile: 'p7.jfif',
      regularPrice: 21999,
      sellingPrice: 14999,
      discount: 32,
      stockQuantity: 50,
      sku: 'ORV-SWU-07',
      isFeatured: true,
      shortDescription: 'Rugged titanium AMOLED smartwatch with dual-band GPS and 7-day battery.',
      fullDescription: 'Built for endurance and everyday wellness, Smart Watch Ultra offers 2000-nit AMOLED display, 24/7 SpO2 & heart-rate monitoring, Bluetooth calling, and 5ATM water resistance.',
      highlights: [
        '1.96-inch Always-On AMOLED Display (2000 nits)',
        'Dual-Frequency GPS & 100+ Sports Modes',
        'Bluetooth Calling with AI Noise Reduction',
        '5ATM Water Resistance & 7-Day Battery Life',
      ],
      specifications: [
        { group: 'General', key: 'Brand', value: 'ORVEXA' },
        { group: 'Display', key: 'Panel', value: 'AMOLED Touchscreen' },
        { group: 'Battery', key: 'Backup', value: 'Up to 7 Days' },
        { group: 'Sensors', key: 'Health', value: 'Heart Rate, SpO2, Sleep' },
      ],
    },
    {
      name: 'Premium Leather Jacket',
      category: categories['Fashion']._id,
      subcategory: categories['Outerwear & Jackets']._id,
      imageFile: 'p8.avif',
      regularPrice: 7999,
      sellingPrice: 4999,
      discount: 38,
      stockQuantity: 45,
      sku: 'ORV-PLJ-08',
      isFeatured: false,
      shortDescription: 'Tailored matte-finish biker jacket with breathable satin inner lining.',
      fullDescription: 'Crafted for timeless street style, this Premium Leather Jacket features heavy-duty YKK metal zippers, twin side pockets, structured collar, and comfortable slim-regular fit.',
      highlights: [
        'Supple Matte-Finish Faux Leather Exterior',
        'Breathable Soft Satin Quilted Lining',
        'Heavy-Duty YKK Metal Zippers & Snap Collar',
        'All-Season Wind-Resistant Outer Layer',
      ],
      specifications: [
        { group: 'General', key: 'Brand', value: 'ORVEXA Atelier' },
        { group: 'Fabric', key: 'Material', value: 'Premium PU Leather' },
        { group: 'Fit', key: 'Fit Type', value: 'Regular Tailored Fit' },
        { group: 'Care', key: 'Care', value: 'Dry Clean / Wipe Clean' },
      ],
    },
    {
      name: 'Classic Running Sneakers',
      category: categories['Fashion']._id,
      subcategory: categories['Running Footwear']._id,
      imageFile: 'p9.jpg',
      regularPrice: 5999,
      sellingPrice: 3999,
      discount: 33,
      stockQuantity: 70,
      sku: 'ORV-CRS-09',
      isFeatured: false,
      shortDescription: 'Featherlight breathable mesh running shoes with responsive EVA cushion sole.',
      fullDescription: 'Engineered for daily runs and all-day comfort, Classic Running Sneakers pair an engineered knit upper with high-rebound cushioning and high-traction rubber outsole.',
      highlights: [
        'Breathable Engineered Knit Mesh Upper',
        'High-Rebound EVA Shock-Absorbing Midsole',
        'Anti-Skid High-Traction Rubber Outsole',
        'Memory Foam Cushioned Insole',
      ],
      specifications: [
        { group: 'General', key: 'Brand', value: 'ORVEXA Sport' },
        { group: 'Material', key: 'Upper', value: 'Breathable Mesh' },
        { group: 'Sole', key: 'Sole Material', value: 'EVA + Rubber' },
        { group: 'Occasion', key: 'Ideal For', value: 'Running & Casual' },
      ],
    },
    {
      name: 'Gaming Laptop RTX',
      category: categories['Laptops']._id,
      subcategory: categories['Gaming Laptops']._id,
      imageFile: 'p10.jfif',
      regularPrice: 109990,
      sellingPrice: 82990,
      discount: 25,
      stockQuantity: 18,
      sku: 'ORV-GLRTX-10',
      isFeatured: true,
      shortDescription: '144Hz FHD gaming powerhouse with RTX graphics, 16GB DDR5 RAM & RGB keyboard.',
      fullDescription: 'Dominate AAA titles and creator workflows with 13th Gen Intel Core i7 processor, NVIDIA GeForce RTX 4060 8GB GPU, dual-fan thermal cooling, and 144Hz anti-glare display.',
      highlights: [
        'NVIDIA GeForce RTX 4060 8GB GDDR6 Graphics',
        '15.6-inch FHD 144Hz IPS Anti-Glare Display',
        '16GB DDR5 RAM + 1TB PCIe Gen4 NVMe SSD',
        '4-Zone RGB Backlit Keyboard & Dual-Fan Cooling',
      ],
      specifications: [
        { group: 'General', key: 'Brand', value: 'ORVEXA Pro' },
        { group: 'Graphics', key: 'GPU', value: 'RTX 4060 8GB' },
        { group: 'Display', key: 'Refresh Rate', value: '144 Hz' },
        { group: 'Memory', key: 'RAM / SSD', value: '16 GB / 1 TB' },
      ],
    },
    {
      name: 'Wireless Bass Speaker',
      category: categories['Electronics']._id,
      subcategory: categories['Bluetooth Speakers']._id,
      imageFile: 'p11.jpg',
      regularPrice: 5999,
      sellingPrice: 3499,
      discount: 42,
      stockQuantity: 65,
      sku: 'ORV-WBS-11',
      isFeatured: false,
      shortDescription: '30W stereo Bluetooth 5.3 party speaker with deep bass radiators & IPX7 waterproof.',
      fullDescription: 'Bring room-filling punchy bass anywhere with dual passive radiators, 18-hour playtime, TWS stereo pairing, USB-C fast charging, and IPX7 waterproof protection.',
      highlights: [
        '30W RMS Stereo Output with Dual Bass Radiators',
        'Up to 18 Hours Playtime on a Single Charge',
        'IPX7 Waterproof for Pool & Outdoor Parties',
        'TWS Pairing + Built-in Mic for Hands-Free Calls',
      ],
      specifications: [
        { group: 'General', key: 'Brand', value: 'ORVEXA Sound' },
        { group: 'Audio', key: 'Output Power', value: '30W RMS' },
        { group: 'Connectivity', key: 'Bluetooth', value: 'v5.3 + AUX' },
        { group: 'Protection', key: 'Waterproof', value: 'IPX7 Rated' },
      ],
    },
    {
      name: 'Minimalist Tote Bag',
      category: categories['Fashion']._id,
      subcategory: categories['Bags & Totes']._id,
      imageFile: 'p12.jpg',
      regularPrice: 3999,
      sellingPrice: 2499,
      discount: 38,
      stockQuantity: 55,
      sku: 'ORV-MTB-12',
      isFeatured: false,
      shortDescription: 'Structured everyday vegan leather tote with padded 15-inch laptop sleeve.',
      fullDescription: 'Designed for work and weekend travel, the Minimalist Tote Bag features water-resistant pebbled vegan leather, zippered main compartment, padded laptop sleeve, and reinforced shoulder straps.',
      highlights: [
        'Fits up to 15.6-inch Laptop in Padded Sleeve',
        'Water-Resistant Pebbled Vegan Leather',
        'Zippered Top Closure + Inner Organizer Pockets',
        'Reinforced Comfort Shoulder Straps',
      ],
      specifications: [
        { group: 'General', key: 'Brand', value: 'ORVEXA Studio' },
        { group: 'Material', key: 'Exterior', value: 'Pebbled Vegan Leather' },
        { group: 'Capacity', key: 'Laptop Fit', value: 'Up to 15.6 inch' },
        { group: 'Closure', key: 'Type', value: 'Top Zip Closure' },
      ],
    },
    {
      name: 'Flagship 5G Smartphone',
      category: categories['Mobiles']._id,
      subcategory: categories['Flagship Smartphones']._id,
      imageFile: 'p13.webp',
      regularPrice: 69999,
      sellingPrice: 54999,
      discount: 21,
      stockQuantity: 40,
      sku: 'ORV-F5G-13',
      isFeatured: true,
      shortDescription: 'LTPO AMOLED 120Hz 5G flagship with 100W SuperVOOC charging & Hasselblad camera.',
      fullDescription: 'Sleek flagship 5G smartphone featuring 50MP OIS triple camera, Snapdragon flagship chipset, 12GB LPDDR5X RAM, 5400mAh battery, and 100W ultra-fast charging (0-100% in 26 mins).',
      highlights: [
        '6.78-inch 120Hz LTPO ProXDR AMOLED Display',
        '50MP Sony OIS Triple Camera with 3x Telephoto',
        '5400mAh Battery + 100W SuperVOOC Fast Charger Included',
        '12GB RAM + 256GB UFS 4.0 Storage',
      ],
      specifications: [
        { group: 'General', key: 'Brand', value: 'ORVEXA Mobile' },
        { group: 'Display', key: 'Screen', value: '6.78 inch 120Hz LTPO' },
        { group: 'Battery', key: 'Charging', value: '100W Fast Charge' },
        { group: 'Network', key: 'Connectivity', value: 'Dual 5G + Wi-Fi 7' },
      ],
    },
  ];

  const createdProductIds = [];
  for (const spec of productSpecs) {
    const img = fileToDataUri(spec.imageFile);
    const payload = {
      name: spec.name,
      category: spec.category,
      subcategory: spec.subcategory,
      shortDescription: spec.shortDescription,
      fullDescription: spec.fullDescription,
      regularPrice: spec.regularPrice,
      sellingPrice: spec.sellingPrice,
      discount: spec.discount,
      taxRate: 18,
      sku: spec.sku,
      stockQuantity: spec.stockQuantity,
      lowStockThreshold: 5,
      images: [img],
      highlights: spec.highlights,
      specifications: spec.specifications,
      isFeatured: spec.isFeatured,
      status: 'active',
    };

    const existing = prodMap.get(spec.name.toLowerCase());
    if (existing) {
      const updated = await api(`/products/${existing._id}`, {
        method: 'PATCH',
        token,
        body: payload,
      });
      createdProductIds.push(updated.data.product._id);
      console.log('Updated product:', spec.name);
    } else {
      const created = await api('/products', {
        method: 'POST',
        token,
        body: payload,
      });
      createdProductIds.push(created.data.product._id);
      console.log('Created product:', spec.name);
    }
  }

  // 4. Sync Mobile App CMS featured categories & featured products
  await api('/mobile-app', {
    method: 'PATCH',
    token,
    body: {
      appName: 'ORVEXA Shop',
      appTagline: 'Curated luxury & everyday essentials, delivered fast.',
      homeWelcomeTitle: 'Big Savings',
      searchPlaceholder: 'Search products...',
      featuredCategories: [
        categories['Mobiles']._id,
        categories['Laptops']._id,
        categories['Fashion']._id,
        categories['Electronics']._id,
      ],
      featuredProducts: createdProductIds.slice(0, 6),
    },
  });
  console.log('Synced Mobile App CMS settings!');
  console.log('DONE! Total synced products:', createdProductIds.length);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
