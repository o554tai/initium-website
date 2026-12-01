// INITIUM Shop product catalog
// Shared between intm-shop.html and product.html

const PRODUCTS = [
  {
    id: 'ignite-cardigan',
    slug: 'ignite-cardigan',
    name: 'INITIUM Ignite Cardigan',
    shortDesc: 'Soft knit cardigan with embroidered INITIUM Ignite logo. Layer up for viewings in style.',
    desc: 'A soft-knit cardigan built for early-morning viewings and late-night closings. Features the INITIUM Ignite emblem embroidered on the chest, a relaxed unisex fit, and ribbed cuffs that keep their shape wash after wash.',
    price: 38,
    originalPrice: 58,
    badge: 'Best Seller',
    emoji: '🦑',
    images: {
      white: 'assets/images/products/cardigan-white-front.png',
      green: 'assets/images/products/cardigan-green-front.png'
    },
    colors: [
      { key: 'white', label: 'Cloud White' },
      { key: 'green', label: 'INITIUM Green' }
    ],
    sizes: ['S', 'M', 'L', 'XL'],
    category: 'Apparel',
    tags: ['apparel', 'layering', 'logo']
  },
  {
    id: 'ignite-tee',
    slug: 'ignite-tee',
    name: 'INITIUM Ignite Tee',
    shortDesc: 'Essential cotton tee with INITIUM Ignite print. Comfortable fit for the daily grind.',
    desc: 'The everyday uniform. Mid-weight 100% cotton with a clean INITIUM Ignite chest print. Tailored for a modern fit that works under a blazer or on its own.',
    price: 15,
    originalPrice: null,
    badge: 'Must Have',
    emoji: '👕',
    images: {},
    colors: [
      { key: 'white', label: 'White' },
      { key: 'black', label: 'Black' }
    ],
    sizes: ['S', 'M', 'L', 'XL', 'XXL'],
    category: 'Apparel',
    tags: ['apparel', 'essentials']
  },
  {
    id: 'ignite-tote',
    slug: 'ignite-tote',
    name: 'INITIUM Ignite Canvas Tote',
    shortDesc: 'Durable canvas tote with INITIUM Ignite branding. Fits documents, laptop, and daily essentials.',
    desc: 'Heavy-duty canvas tote with reinforced handles and an interior pocket. Fits a 15" laptop, A4 folders, and everything else you carry between showings.',
    price: 20,
    originalPrice: 48,
    badge: null,
    emoji: '🛍️',
    images: {
      white: 'assets/images/products/tote.jpg'
    },
    colors: [
      { key: 'white', label: 'Natural Canvas' }
    ],
    sizes: ['One Size'],
    category: 'Accessories',
    tags: ['accessories', 'bag', 'work']
  },
  {
    id: 'ignite-laser',
    slug: 'ignite-laser',
    name: 'INITIUM Ignite Laser Pointer',
    shortDesc: 'Professional laser pointer for property presentations. Sleek metal body, long-range beam.',
    desc: 'A presentation-grade laser pointer with a brushed-metal finish and long-range red beam. USB-C rechargeable. The small detail that makes every floor-plan walkthrough feel sharper.',
    price: 18,
    originalPrice: null,
    badge: 'Must Have',
    emoji: '🔦',
    images: {
      white: 'assets/images/products/laser-pointer.jpg'
    },
    colors: [
      { key: 'white', label: 'Silver' }
    ],
    sizes: ['One Size'],
    category: 'Tools',
    tags: ['tools', 'presentation']
  },
  {
    id: 'ignite-clipboard',
    slug: 'ignite-clipboard',
    name: 'INITIUM Ignite Clipboard',
    shortDesc: 'Metal clipboard with INITIUM Ignite logo. For field notes, contracts, and on-the-go work.',
    desc: 'A slim aluminum clipboard with a low-profile clip and laser-etched INITIUM Ignite logo. Lightweight enough for daily carry, solid enough to write on standing up.',
    price: 8,
    originalPrice: null,
    badge: 'Must Have',
    emoji: '📋',
    images: {
      white: 'assets/images/products/clipboard.jpg'
    },
    colors: [
      { key: 'white', label: 'Silver' }
    ],
    sizes: ['One Size'],
    category: 'Tools',
    tags: ['tools', 'work']
  },
  {
    id: 'ignite-files',
    slug: 'ignite-files',
    name: 'INITIUM Ignite Files (Pack of 5)',
    shortDesc: 'Document file set with INITIUM Ignite branding. Pack of 5. Keep every deal in order.',
    desc: 'A pack of five premium document files with INITIUM Ignite branding. Keeps buyer packages, contracts, and handover checklists organised and presentable.',
    price: 3,
    originalPrice: null,
    badge: 'Must Have',
    emoji: '📂',
    images: {
      white: 'assets/images/products/files.jpg'
    },
    colors: [
      { key: 'white', label: 'White / Green' }
    ],
    sizes: ['Pack of 5'],
    category: 'Tools',
    tags: ['tools', 'work', 'pack']
  },
  {
    id: 'ignite-measure',
    slug: 'ignite-measure',
    name: 'INITIUM Ignite Measuring Device',
    shortDesc: 'Compact laser measuring device for property viewings. Accurate, pocket-sized essential.',
    desc: 'Pocket-sized laser distance measurer with digital display and single-button operation. Accurate to ±2 mm, with metric and imperial units. A must-have for quick room checks.',
    price: 18,
    originalPrice: null,
    badge: null,
    emoji: '📏',
    images: {
      white: 'assets/images/products/measuring-device.jpg'
    },
    colors: [
      { key: 'white', label: 'Black / Yellow' }
    ],
    sizes: ['One Size'],
    category: 'Tools',
    tags: ['tools', 'measurement']
  }
];

// Helpers used on both pages
function getProductById(id) {
  return PRODUCTS.find(p => p.id === id);
}

function getProductImage(product, color) {
  if (!product || !product.images) return null;
  return product.images[color] || product.images[Object.keys(product.images)[0]] || null;
}

function formatPrice(cents) {
  return 'S$' + (Math.round(cents) / 100).toFixed(2);
}
