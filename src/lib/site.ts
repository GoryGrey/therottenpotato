/**
 * Brand configuration. The name, domain and tagline are pending legal clearance,
 * so they live here (and can be overridden by rows in the settings table) rather
 * than being scattered across templates.
 */

export const BRAND = {
  name: 'The Rotten Potato',
  shortName: 'Rotten Potato',
  tagline: 'Digging beneath the hype.',
  domain: 'therottenpotato.com',
  description:
    'Independent technology intelligence: evidence-backed ratings, reproducible testing and investigations into what products actually deliver.',
  founded: '2026',
  mascotAlt: 'The Rotten Potato mascot: a grumpy potato wearing baby-blue headphones',
} as const;

export const NAV = [
  { href: '/products', label: 'Products' },
  { href: '/categories', label: 'Categories' },
  { href: '/labs', label: 'Potato Labs' },
  { href: '/daily-rot', label: 'The Daily Rot' },
  { href: '/deep-fried', label: 'Deep Fried' },
  { href: '/fresh-spuds', label: 'Fresh Spuds' },
  { href: '/rot-index', label: 'The Rot Index' },
] as const;

export const FOOTER_LINKS = {
  Platform: [
    { href: '/products', label: 'All products' },
    { href: '/categories', label: 'Categories' },
    { href: '/compare', label: 'Compare' },
    { href: '/search', label: 'Search' },
  ],
  Divisions: [
    { href: '/labs', label: 'Potato Labs' },
    { href: '/daily-rot', label: 'The Daily Rot' },
    { href: '/deep-fried', label: 'Deep Fried' },
    { href: '/fresh-spuds', label: 'Fresh Spuds' },
    { href: '/rot-index', label: 'The Rot Index' },
    { href: '/couch-potatoes', label: 'The Couch Potatoes' },
  ],
  'How we work': [
    { href: '/methodology', label: 'SpudScore methodology' },
    { href: '/hype', label: 'Hype analysis' },
    { href: '/editorial-policy', label: 'Editorial policy' },
    { href: '/corrections', label: 'Corrections' },
    { href: '/data-sources', label: 'Data sources' },
  ],
  Company: [
    { href: '/about', label: 'About' },
    { href: '/contact', label: 'Contact' },
    { href: '/manufacturers', label: 'For manufacturers' },
    { href: '/media-kit', label: 'Media kit' },
    { href: '/advertise', label: 'Advertise' },
  ],
} as const;

export const LEGAL_LINKS = [
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
  { href: '/accessibility', label: 'Accessibility' },
] as const;
