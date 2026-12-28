const fs = require('fs');
const path = require('path');

const API_BASE = 'https://dct-e-commerce-backend.onrender.com/api/v1/admin';
const ASSETS_DIR = path.resolve(__dirname, '../../../app/assets');

const MIME_MAP = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function fileToDataUri(filename) {
  const fullPath = path.join(ASSETS_DIR, filename);
  const ext = path.extname(filename).toLowerCase();
  const mime = MIME_MAP[ext] || 'image/jpeg';
  const buf = fs.readFileSync(fullPath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

async function api(url, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${url}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status}: ${json.message}`);
  return json;
}

async function main() {
  const login = await api('/auth/login', {
    method: 'POST',
    body: { email: 'admin@gmail.com', password: 'admin123' },
  });
  const token = login.data.token;

  // 1. Replace any SVG category images with real raster images from app/assets
  const catImages = {
    'footwear': 'p9.jpg',
    'beauty & cosmetics': 'p12.jpg',
    'mobiles & gadgets': 'p13.webp',
    'furniture': 'p6.jpg',
    'home & kitchen': 'p11.jpg',
    'sports & fitness': 'p9.jpg',
    'watches & accessories': 'p7.jfif',
    'grocery': 'p12.jpg',
    'shirt': 'p9.jpg',
    'fashion': 'p9.jpg',
  };

  const catsRes = await api('/categories?limit=100', { token });
  for (const c of catsRes.data.categories || []) {
    const key = String(c.name || '').trim().toLowerCase();
    const isSvg = String(c.image || '').startsWith('data:image/svg');
    if (isSvg || !c.image) {
      const file = catImages[key] || 'p1.jpeg';
      await api(`/categories/${c._id}`, {
        method: 'PATCH',
        token,
        body: { image: fileToDataUri(file) },
      });
      console.log('Updated SVG category -> raster:', c.name, file);
    }
  }

  // 2. Replace top 4 SVG banners with real raster images & titles
  const bannerSpecs = [
    { title: 'Flagship 5G Smartphones — Up to 25% OFF', file: 'p1.jpeg' },
    { title: 'MacBook & RTX Gaming Laptops', file: 'p6.jpg' },
    { title: 'Studio Audio & Smartwatches', file: 'p4.jpg' },
    { title: 'Luxury Fashion & Footwear', file: 'p9.jpg' },
  ];

  const bansRes = await api('/banners?limit=20', { token });
  const existingBanners = bansRes.data.banners || [];
  for (let i = 0; i < existingBanners.length; i++) {
    const b = existingBanners[i];
    if (i < bannerSpecs.length) {
      const spec = bannerSpecs[i];
      await api(`/banners/${b._id}`, {
        method: 'PATCH',
        token,
        body: {
          title: spec.title,
          image: fileToDataUri(spec.file),
          sortOrder: i,
          status: 'active',
        },
      });
      console.log('Updated banner:', spec.title);
    } else if (String(b.image || '').startsWith('data:image/svg')) {
      await api(`/banners/${b._id}`, {
        method: 'PATCH',
        token,
        body: { status: 'inactive' },
      });
    }
  }
  console.log('DONE syncing categories & banners!');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
