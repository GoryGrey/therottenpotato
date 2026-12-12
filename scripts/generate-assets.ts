/**
 * Brand asset generator and structural validator.
 *
 *   bun run scripts/generate-assets.ts          # write icons + rating plates, then validate
 *   bun run scripts/generate-assets.ts --check  # validate only
 *
 * The icon set and rating plates are generated so their geometry stays
 * consistent and reproducible. Logos, mascot lockups, social templates and
 * textures are hand-authored SVG files.
 *
 * The validator is a structural check, not a full XML parser: it catches
 * missing viewBox, unclosed/mismatched tags, unbalanced attributes, raw
 * ampersands, embedded scripts and external references. It reports rather
 * than throws so one bad file does not hide the rest.
 */

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

const ROOT = 'public/img';
const ASSET_DIRS = ['brand', 'icons', 'social', 'rating', 'editorial'];

type Icon = { title: string; body: string };

const ICONS: Record<string, Icon> = {
  hardware: {
    title: 'Hardware',
    body: `<rect x="7" y="7" width="10" height="10" rx="1.5"/>
  <rect x="10.5" y="10.5" width="3" height="3" rx="0.5"/>
  <path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>`,
  },
  labs: {
    title: 'Labs',
    body: `<path d="M9 3h6"/>
  <path d="M10 3v5.4L5.6 17.1c-.8 1.5.3 3.4 2 3.4h8.8c1.7 0 2.8-1.9 2-3.4L14 8.4V3"/>
  <path d="M7.4 14.4h9.2"/>`,
  },
  research: {
    title: 'Research',
    body: `<rect x="5" y="3" width="14" height="18" rx="1.5"/>
  <path d="M8.5 7.5h7M8.5 11h3"/>
  <path d="M9 18v-3M12 18v-5M15 18v-2"/>`,
  },
  reviews: {
    title: 'Reviews',
    body: `<path d="M20.5 14.5a2 2 0 0 1-2 2H8l-4.5 3.5V5.5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2z"/>
  <path d="M7.5 8.5h9M7.5 11.5h5.5"/>`,
  },
  metrics: {
    title: 'Metrics',
    body: `<path d="M3.5 20.5h17"/>
  <path d="M7 20.5V12M12 20.5V5M17 20.5v-6"/>
  <path d="M5.5 8.5 11 4l3 2.5 4.5-3"/>`,
  },
  community: {
    title: 'Community',
    body: `<circle cx="9" cy="8" r="3.2"/>
  <path d="M3 20.5c0-3.4 2.7-6.1 6-6.1s6 2.7 6 6.1"/>
  <circle cx="17.4" cy="9.4" r="2.4"/>
  <path d="M16.4 14.6c2.8.4 4.6 2.7 4.6 5.9"/>`,
  },
  comparison: {
    title: 'Comparison',
    body: `<rect x="3" y="4.5" width="7.5" height="15" rx="1"/>
  <rect x="13.5" y="9" width="7.5" height="10.5" rx="1"/>
  <path d="M5.5 8h2.5M5.5 11.5h2.5M16 12.5h2.5M16 16h2.5"/>`,
  },
  news: {
    title: 'News',
    body: `<rect x="3.5" y="5" width="17" height="14" rx="1.5"/>
  <path d="M6.5 9h11M6.5 12.5h5M6.5 16h5M14 12.5h3.5M14 16h3.5"/>`,
  },
  investigation: {
    title: 'Investigation',
    body: `<circle cx="10.5" cy="10.5" r="6.5"/>
  <path d="M15.5 15.5 21 21"/>
  <path d="M10.5 7.2v4.4"/>
  <circle cx="10.5" cy="14.2" r="0.7" fill="currentColor" stroke="none"/>`,
  },
  freshness: {
    title: 'Fresh Spuds',
    body: `<path d="M12 21v-9"/>
  <path d="M12 12.5c0-4.2 3-6.8 7.5-6.8 0 4.2-3 6.8-7.5 6.8z"/>
  <path d="M12 15.5c0-3.2-2.3-5.2-5.8-5.2 0 3.2 2.3 5.2 5.8 5.2z"/>`,
  },
  accountability: {
    title: 'Accountability',
    body: `<path d="M12 3v18M6.5 21h11"/>
  <path d="M3 7h18"/>
  <path d="M3 7 0.8 12.6h4.4L3 7zM21 7l-2.2 5.6h4.4L21 7z"/>`,
  },
  search: {
    title: 'Search',
    body: `<circle cx="10.5" cy="10.5" r="6.5"/>
  <path d="M15.5 15.5 21 21"/>`,
  },
  filter: {
    title: 'Filter',
    body: `<path d="M3 5h18l-7 8.2V19l-4 2v-7.8L3 5z"/>`,
  },
  save: {
    title: 'Save',
    body: `<path d="M6 3.5h12V21l-6-4.2L6 21V3.5z"/>`,
  },
  'external-link': {
    title: 'External link',
    body: `<path d="M14 4h6v6"/>
  <path d="M20 4l-8.5 8.5"/>
  <path d="M18 14v5.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 19.5v-11A1.5 1.5 0 0 1 5.5 7H11"/>`,
  },
};

const RATING_TONES: { file: string; color: string; label: string; dashed: boolean; tone: string }[] = [
  { file: 'strong.svg', color: '#7CC39A', label: 'RATED', dashed: false, tone: 'strong' },
  { file: 'good.svg', color: '#A9C46C', label: 'RATED', dashed: false, tone: 'good' },
  { file: 'mixed.svg', color: '#CBB268', label: 'RATED', dashed: false, tone: 'mixed' },
  { file: 'weak.svg', color: '#C9796A', label: 'RATED', dashed: false, tone: 'weak' },
  { file: 'unrated.svg', color: '#8794A0', label: 'UNRATED', dashed: false, tone: 'unrated' },
  { file: 'provisional.svg', color: '#CBB268', label: 'PROVISIONAL', dashed: true, tone: 'provisional' },
];

function iconSvg(title: string, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${title} icon">
  <title>${title} icon</title>
  ${body}
</svg>
`;
}

function plateSvg(color: string, label: string, dashed: boolean, tone: string): string {
  const dash = dashed ? ' stroke-dasharray="4 3"' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 48" width="120" height="48" role="img" aria-label="SpudScore plate template, ${tone} tone">
  <title>SpudScore plate template (${tone})</title>
  <desc>Neutral rating asset. The value is a placeholder; production values are rendered from the database.</desc>
  <rect x="0.75" y="0.75" width="118.5" height="46.5" rx="2" fill="none" stroke="${color}" stroke-width="1.5"${dash}/>
  <text x="10" y="32" font-family="JetBrains Mono, ui-monospace, monospace" font-size="20" font-weight="700" fill="${color}">00</text>
  <text x="45" y="21" font-family="JetBrains Mono, ui-monospace, monospace" font-size="7.5" letter-spacing="1.4" fill="${color}">SPUDSCORE</text>
  <text x="45" y="33" font-family="JetBrains Mono, ui-monospace, monospace" font-size="7" letter-spacing="1.1" fill="${color}" opacity="0.8">${label}</text>
</svg>
`;
}

async function writeGenerated(): Promise<string[]> {
  const written: string[] = [];
  await mkdir(join(ROOT, 'icons'), { recursive: true });
  await mkdir(join(ROOT, 'rating'), { recursive: true });
  for (const [name, icon] of Object.entries(ICONS)) {
    const path = join(ROOT, 'icons', `${name}.svg`);
    await writeFile(path, iconSvg(icon.title, icon.body), 'utf8');
    written.push(path);
  }
  for (const plate of RATING_TONES) {
    const path = join(ROOT, 'rating', plate.file);
    await writeFile(path, plateSvg(plate.color, plate.label, plate.dashed, plate.tone), 'utf8');
    written.push(path);
  }
  return written;
}

async function* walk(dir: string): AsyncGenerator<string> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.name.toLowerCase().endsWith('.svg')) yield path;
  }
}

const ENTITY = /&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/;

function validateSvg(text: string): string[] {
  const errors: string[] = [];
  if (!text.trimStart().startsWith('<svg')) errors.push('root element is not <svg>');
  if (!/\sviewBox="[^"]+"/.test(text)) errors.push('missing viewBox');
  if (/<script[\s>]/i.test(text)) errors.push('contains a script element');
  if (/\shref="(?:https?:|\/\/)/i.test(text) || /xlink:href="(?:https?:|\/\/)/i.test(text)) {
    errors.push('external reference');
  }
  if (/\sfilter="/.test(text)) errors.push('contains a filter (rendering cost)');

  const stripped = text.replace(/<!--[\s\S]*?-->/g, '');
  if (ENTITY.test(stripped)) errors.push('unescaped ampersand');

  const tagPattern = /<(\/?)([A-Za-z][\w:.-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  const stack: string[] = [];
  let consumed = 0;
  let tagCount = 0;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(stripped)) !== null) {
    consumed += match[0].length;
    tagCount += 1;
    const [, closing, name, attrs, selfClosing] = match;
    const quotes = (attrs?.match(/"/g) ?? []).length;
    if (quotes % 2 !== 0) errors.push(`unbalanced quotes in <${name}>`);
    if (closing) {
      const open = stack.pop();
      if (open !== name) errors.push(`closing </${name}> does not match <${open ?? 'nothing'}>`);
    } else if (!selfClosing) {
      stack.push(name as string);
    }
  }
  if (stack.length > 0) errors.push(`unclosed element(s): ${stack.join(', ')}`);
  const angleBrackets = (stripped.match(/</g) ?? []).length;
  if (angleBrackets !== tagCount) errors.push(`stray angle bracket: ${angleBrackets} '<' but ${tagCount} tags`);
  if (consumed === 0) errors.push('no elements found');
  return errors;
}

const checkOnly = process.argv.includes('--check');
const written = checkOnly ? [] : await writeGenerated();
if (written.length > 0) {
  console.log(`Wrote ${written.length} generated assets (icons + rating plates).`);
}

let failures = 0;
let checked = 0;
for (const dir of ASSET_DIRS) {
  for await (const path of walk(join(ROOT, dir))) {
    const text = await readFile(path, 'utf8');
    const errors = validateSvg(text);
    checked += 1;
    if (errors.length > 0) {
      failures += 1;
      console.error(`FAIL ${relative('.', path)}`);
      for (const error of errors) console.error(`  - ${error}`);
    }
  }
}

console.log(`Checked ${checked} SVG files in ${ASSET_DIRS.map((d) => `${ROOT}/${d}`).join(', ')}.`);
if (failures > 0) {
  console.error(`${failures} file(s) failed validation.`);
  process.exit(1);
}
console.log('All SVG assets passed the structural check.');
