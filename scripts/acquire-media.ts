/**
 * Authentic product media acquisition.
 *
 *   bun run scripts/acquire-media.ts                    dry run, print candidates
 *   bun run scripts/acquire-media.ts --live             download and record candidates
 *   bun run scripts/acquire-media.ts --live --only raspberry-pi-5-8gb
 *   bun run scripts/acquire-media.ts --json
 *
 * Source policy
 * -------------
 * Only openly licensed media with machine-readable provenance is used
 * automatically. The source is the Openverse API (api.openverse.org), which
 * indexes Creative Commons works and returns, for every result, the licence,
 * its version, the creator, the landing page and a direct file URL. Most results
 * resolve to Wikimedia Commons or Flickr originals.
 *
 * Rules enforced here:
 *   - licence must be CC0, public domain, CC BY or CC BY-SA. No NC, no ND.
 *   - the file title must name this exact model, and must not name a different
 *     variant (Ti, laptop, Pro), a group of models, or a video frame.
 *   - only hardware records are attempted. Software and services need an
 *     official screenshot or press image uploaded by the owner, because no
 *     openly licensed photograph of the product exists.
 *
 * Company press kits are not scraped. raspberrypi.com answers this machine with
 * HTTP 403 and manufacturer media libraries forbid automated retrieval, so those
 * assets stay placeholders until the owner uploads them through /admin/media.
 *
 * Nothing is public. Every accepted file becomes a `candidate` row in
 * product_media with its source page, licence, attribution, dimensions, hash and
 * an optimised local WebP. An editor must still approve it.
 */

import { mkdir, rm } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { all, ensureSchema } from '../src/lib/db';
import { ensureMediaSchema } from '../src/lib/schema';
import { createCandidate, type NewMediaInput } from '../src/lib/media';
import { createLocalD1 } from './d1-shim';

const args = process.argv.slice(2);
const live = args.includes('--live');
const json = args.includes('--json');
const onlyIndex = args.indexOf('--only');
const only = onlyIndex >= 0 ? args[onlyIndex + 1] : undefined;
const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';

const API = 'https://api.openverse.org/v1/images/';
const UA = 'TheRottenPotatoMediaBot/1.0 (local editorial research; editorial@therottenpotato.test)';
/**
 * Bun does not always inherit the interactive shell's PATH (the ffmpeg winget
 * package lives outside it), so fall back to asking the shell, then to a plain
 * name.
 */
function resolveBinary(name: string): string | null {
  const override = process.env[`${name.toUpperCase()}_PATH`];
  if (override) return override;
  const direct = Bun.which(name);
  if (direct) return direct;
  try {
    const found = Bun.spawnSync(['bash', '-c', `command -v ${name}`]);
    const path = found.stdout.toString().trim().split(/\r?\n/)[0];
    if (found.exitCode === 0 && path) return path;
  } catch {
    /* no bash: fall through */
  }
  // Windows: winget installs ffmpeg outside the inherited PATH.
  const roots = [
    process.env.LOCALAPPDATA ? `${process.env.LOCALAPPDATA}\\Microsoft\\WinGet\\Packages` : null,
    process.env.HOME ? `${process.env.HOME}\\AppData\\Local\\Microsoft\\WinGet\\Packages` : null,
  ].filter((root): root is string => Boolean(root));
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for (const pkg of readdirSync(root)) {
      if (!/ffmpeg/i.test(pkg)) continue;
      const base = `${root}\\${pkg}`;
      for (const sub of readdirSync(base)) {
        const candidate = `${base}\\${sub}\\bin\\${name}.exe`;
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return null;
}

const FFMPEG = resolveBinary('ffmpeg');
const FFPROBE = resolveBinary('ffprobe');
const CACHE_DIR = '.data/media-cache';

interface DbProduct {
  id: string;
  slug: string;
  name: string;
  company_name: string | null;
  category_slug: string;
}

interface Candidate {
  product: DbProduct;
  title: string;
  landingUrl: string;
  downloadUrl: string;
  licenseName: string;
  licenseUrl: string;
  creator: string;
  source: string;
  width: number;
  height: number;
  matchReason: string;
}

/**
 * One exact rule per hardware record. A generic token match lets a family group
 * photograph stand in for a specific model, which is the mistake this pipeline
 * exists to prevent.
 */
const MATCH_RULES: Record<
  string,
  { queries: string[]; match: RegExp; reject?: RegExp; label: string }
> = {
  'amd-radeon-rx-7600': { queries: ['Radeon RX 7600 graphics card'], match: /\brx ?7600\b/i, reject: /\bxt\b|\bgre\b/i, label: 'RX 7600' },
  'amd-radeon-rx-7900-xtx': { queries: ['Radeon RX 7900 XTX graphics card'], match: /\brx ?7900 ?xtx\b/i, label: 'RX 7900 XTX' },
  'apple-mac-mini-m4': { queries: ['Mac mini M4', 'Mac mini 2024'], match: /\bmac ?mini\b/i, reject: /\bm1\b|\bm2\b|\bm3\b|\bstudio\b/i, label: 'Mac mini' },
  'beelink-ser8': { queries: ['Beelink SER8 mini PC'], match: /\bser ?8\b/i, label: 'SER8' },
  'intel-arc-b580': { queries: ['Intel Arc Battlemage B580', 'Arc B580 graphics card'], match: /\barc\b.*\bb580\b|\bb580\b.*\barc\b/i, label: 'Arc B580' },
  'minisforum-um790-pro': { queries: ['MINISFORUM UM790 Pro'], match: /\bum790\b/i, label: 'UM790 Pro' },
  'nvidia-geforce-rtx-4060': { queries: ['GeForce RTX 4060 graphics card', 'RTX 4060 GPU'], match: /\brtx ?4060\b/i, reject: /\bti\b|\bsuper\b/i, label: 'RTX 4060' },
  'nvidia-geforce-rtx-4070-super': { queries: ['GeForce RTX 4070 Super graphics card'], match: /\brtx ?4070 ?super\b/i, label: 'RTX 4070 Super' },
  'nvidia-geforce-rtx-4090': { queries: ['Asus Strix RTX 4090', 'GeForce RTX 4090 graphics card'], match: /\brtx ?4090\b/i, reject: /\bd\b|\blaptop\b|\bmobile\b/i, label: 'RTX 4090' },
  'nvidia-geforce-rtx-5070': { queries: ['GeForce RTX 5070 graphics card'], match: /\brtx ?5070\b/i, reject: /\bti\b|\blaptop\b/i, label: 'RTX 5070' },
  'orange-pi-5': { queries: ['Orange Pi 5 single board computer'], match: /\borange pi 5\b/i, label: 'Orange Pi 5' },
  'raspberry-pi-5-8gb': { queries: ['Raspberry Pi 5', 'Raspberry Pi 5 8GB'], match: /\braspberry pi 5\b|\bpi 5\b/i, label: 'Raspberry Pi 5' },
  'raspberry-pi-zero-2-w': { queries: ['Raspberry Pi Zero 2 W'], match: /\bzero 2\b/i, label: 'Pi Zero 2' },
  'nvidia-geforce-rtx-5090': { queries: ['GeForce RTX 5090 graphics card', 'RTX 5090 Founders Edition'], match: /\brtx ?5090\b/i, reject: /\blaptop\b|\bmobile\b/i, label: 'RTX 5090' },
  'amd-radeon-rx-9070-xt': { queries: ['Sapphire Pulse Radeon RX 9070 XT', 'Radeon RX 9070 XT graphics card'], match: /\brx ?9070 ?xt\b/i, label: 'RX 9070 XT' },
  'intel-arc-b570': { queries: ['Intel Arc B570 graphics card', 'Arc B570'], match: /\bb570\b/i, label: 'Arc B570' },
  'amd-ryzen-7-9800x3d': { queries: ['AMD Ryzen 7 9800X3D processor'], match: /\b9800x3d\b/i, label: 'Ryzen 7 9800X3D' },
  'amd-ryzen-5-7600': { queries: ['AMD Ryzen 5 7600 processor'], match: /\bryzen 5 7600\b/i, reject: /\bx3d\b|\b7600x\b/i, label: 'Ryzen 5 7600' },
  'samsung-990-pro-2tb': { queries: ['Samsung 990 PRO 2TB SSD', 'Samsung 990 PRO NVMe'], match: /\b990 ?pro\b/i, reject: /\bevo\b|\bheatsink\b/i, label: 'Samsung 990 PRO' },
  'synology-diskstation-ds923-plus': { queries: ['Synology DiskStation DS923+'], match: /\bds923\+?\b/i, label: 'DS923+' },
  'ubiquiti-unifi-u6-pro': { queries: ['UniFi U6 Pro access point', 'Ubiquiti U6 Pro'], match: /\bu6 ?pro\b/i, label: 'UniFi U6 Pro' },
  'raspberry-pi-4-model-b': { queries: ['Raspberry Pi 4 Model B'], match: /\braspberry pi 4\b/i, reject: /\b400\b|\bzero\b/i, label: 'Pi 4 Model B' },
  'raspberry-pi-pico-2': { queries: ['Raspberry Pi Pico 2'], match: /\bpico 2\b/i, reject: /\bpico 2 w\b|\bpico w\b/i, label: 'Pico 2' },
  'nvidia-jetson-orin-nano-super-developer-kit': { queries: ['Jetson Orin Nano Developer Kit'], match: /\bjetson orin nano\b/i, label: 'Jetson Orin Nano' },
  'framework-laptop-13': { queries: ['Framework Laptop 13'], match: /\bframework laptop 13\b/i, reject: /\b16\b|\b12\b|ryzen|core ultra/i, label: 'Framework Laptop 13' },
};

/** Licence families we may reuse, and the URL that documents each one. */
function licenceFromOpenverse(license: string, version: string): { name: string; url: string } | null {
  const value = String(license ?? '').toLowerCase().replace(/_/g, '-');
  if (value === 'cc0' || value === 'pdm' || value === 'public-domain') {
    return { name: value === 'pdm' ? 'Public domain' : 'CC0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' };
  }
  if (value === 'by' || value === 'by-sa') {
    const upper = value.toUpperCase();
    return { name: `CC ${upper} ${version}`, url: `https://creativecommons.org/licenses/${value}/${version}/` };
  }
  return null;
}

const REJECT_TITLE =
  /评测|视频|首发|开箱|vergleich|analyse|analysis|benchmark|chart|diagram|keynote|computex|logo|icon|render|screenshot|teardown|box art|packag|\bvideo\b|\bpc with\b|next to|blog|news/i;

/** A photo that shows several models is not a photo of one product. */
function groupPhotograph(titleLower: string): boolean {
  const models = titleLower.match(/\bpi (1|2|3|4|5|400|zero)\b/g) ?? [];
  return new Set(models).size > 1 || /collection|line-?up|family photo/i.test(titleLower);
}

function evaluate(product: DbProduct, item: Record<string, unknown>): Candidate | string {
  const rule = MATCH_RULES[product.slug];
  if (!rule) return 'not a hardware record';
  const title = String(item.title ?? '');
  const titleLower = title.toLowerCase().replace(/[_-]/g, ' ');
  if (!rule.match.test(titleLower)) return `title does not name ${rule.label} (${title || 'untitled'})`;
  if (rule.reject?.test(titleLower)) return `title names a different variant (${title})`;
  if (REJECT_TITLE.test(title)) return `not a product photograph (${title})`;
  if (groupPhotograph(titleLower)) return `the photograph shows several models (${title})`;

  const licence = licenceFromOpenverse(String(item.license ?? ''), String(item.license_version ?? ''));
  if (!licence) return `licence not allowed (${String(item.license ?? 'unknown')})`;
  const creator = String(item.creator ?? '').trim();
  if (!creator) return 'no creator recorded, so attribution cannot be given';
  const downloadUrl = String(item.url ?? '');
  const landingUrl = String(item.foreign_landing_url ?? '');
  if (!downloadUrl.startsWith('https://') || !landingUrl.startsWith('https://')) return 'no usable https file or landing URL';
  const width = Number(item.width ?? 0);
  const height = Number(item.height ?? 0);
  if (!width || !height) return 'image dimensions not reported';

  return {
    product,
    title,
    landingUrl,
    downloadUrl,
    licenseName: licence.name,
    licenseUrl: licence.url,
    creator,
    source: String(item.source ?? 'Openverse'),
    width,
    height,
    matchReason: rule.label,
  };
}

let lastCall = 0;
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Serialised, cached, retried JSON request. */
async function api(url: URL): Promise<Record<string, unknown>> {
  const key = createHash('sha256').update(url.toString()).digest('hex');
  const cacheFile = `${CACHE_DIR}/${key}.json`;
  const cached = Bun.file(cacheFile);
  if (await cached.exists()) return (await cached.json()) as Record<string, unknown>;

  let lastError = '';
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = Math.max(0, 1000 - (Date.now() - lastCall));
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const response = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
    if (response.ok) {
      const body = (await response.json()) as Record<string, unknown>;
      await mkdir(CACHE_DIR, { recursive: true });
      await Bun.write(cacheFile, JSON.stringify(body));
      return body;
    }
    lastError = `HTTP ${response.status} from ${url.host}`;
    if (response.status === 429 || response.status >= 500) {
      const retryAfter = Number(response.headers.get('retry-after') ?? 0);
      await sleep(Math.max(retryAfter * 1000, 3000 * (attempt + 1)));
      continue;
    }
    throw new Error(lastError);
  }
  throw new Error(`${lastError} (gave up after retries)`);
}

async function fromOpenverse(product: DbProduct): Promise<{ candidate?: Candidate; note: string }> {
  const rule = MATCH_RULES[product.slug];
  if (!rule) return { note: 'not a hardware record' };
  const notes: string[] = [];
  for (const query of rule.queries) {
    const url = new URL(API);
    url.searchParams.set('q', query);
    url.searchParams.set('page_size', '20');
    url.searchParams.set('license_type', 'all-cc');
    const body = await api(url);
    const results = (body.results ?? []) as Record<string, unknown>[];
    // Prefer a Wikimedia original with the shortest title: fewer words usually
    // means a straight product photograph rather than a composite.
    const ranked = [...results].sort((a, b) => {
      const wiki = (item: Record<string, unknown>) => (String(item.source) === 'wikimedia' ? 0 : 1);
      return wiki(a) - wiki(b) || String(a.title).length - String(b.title).length;
    });
    for (const item of ranked) {
      const verdict = evaluate(product, item);
      if (typeof verdict === 'string') {
        notes.push(verdict);
        continue;
      }
      return { candidate: verdict, note: `Openverse search: ${query}` };
    }
    notes.push(`no usable result for “${query}”`);
  }
  return { note: notes.slice(0, 3).join('; ') };
}

async function optimise(source: Buffer, slug: string): Promise<{ file: string; key: string; width: number; height: number }> {
  if (!FFMPEG) throw new Error('ffmpeg is not installed, so the image cannot be optimised safely');
  const hash = createHash('sha256').update(source).digest('hex').slice(0, 12);
  await mkdir('public/media/products', { recursive: true });
  await mkdir('.data/media-tmp', { recursive: true });
  const raw = `.data/media-tmp/${slug}-${hash}.src`;
  const out = `public/media/products/${slug}-${hash}.webp`;
  await Bun.write(raw, source);
  const convert = Bun.spawnSync([
    FFMPEG, '-v', 'error', '-i', raw, '-vf', "scale='min(1400,iw)':-2", '-c:v', 'libwebp', '-quality', '82', '-y', out,
  ]);
  if (convert.exitCode !== 0) {
    await rm(raw, { force: true });
    throw new Error(convert.stderr.toString().slice(0, 300) || 'ffmpeg failed');
  }
  let width = 0;
  let height = 0;
  if (FFPROBE) {
    const size = Bun.spawnSync([
      FFPROBE, '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
      '-of', 'default=noprint_wrappers=1:nokey=1', out,
    ]);
    const lines = size.stdout.toString().trim().split(/\r?\n/).map(Number);
    [width, height] = [lines[0] ?? 0, lines[1] ?? 0];
  }
  if (!width || !height) throw new Error('the optimised file has no readable dimensions');
  await rm(raw, { force: true });
  return { file: out, key: `/${out.replace(/^public\//, '')}`, width: width || 0, height: height || 0 };
}

// ---------------------------------------------------------------------------

await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);
await ensureSchema(db);
await ensureMediaSchema(db);

const products = await all<DbProduct>(
  db,
  `SELECT p.id, p.slug, p.name, p.category_slug, c.name AS company_name
     FROM products p LEFT JOIN companies c ON c.id = p.company_id
    WHERE p.is_demo = 0 ${only ? 'AND p.slug = ?' : ''}
    ORDER BY p.name`,
  only ? [only] : [],
);
if (products.length === 0) {
  console.error(only ? `No real product with slug "${only}".` : 'No real products in the database.');
  process.exit(2);
}

const alreadyImaged = new Set(
  (await all<{ product_id: string }>(db, "SELECT DISTINCT product_id FROM product_media WHERE verification_status = 'approved'")).map(
    (row) => row.product_id,
  ),
);

const results: { slug: string; name: string; status: 'candidate' | 'skipped' | 'error'; detail: string }[] = [];
let downloadedBytes = 0;

for (const product of products) {
  if (alreadyImaged.has(product.id)) {
    results.push({ slug: product.slug, name: product.name, status: 'skipped', detail: 'already has approved media' });
    continue;
  }
  if (!MATCH_RULES[product.slug]) {
    results.push({
      slug: product.slug,
      name: product.name,
      status: 'skipped',
      detail: 'software or service: needs an owner-uploaded official screenshot or press image',
    });
    continue;
  }
  let found: { candidate?: Candidate; note: string };
  try {
    found = await fromOpenverse(product);
  } catch (error) {
    results.push({ slug: product.slug, name: product.name, status: 'error', detail: String((error as Error).message ?? error) });
    continue;
  }
  const candidate = found.candidate;
  if (!candidate) {
    results.push({ slug: product.slug, name: product.name, status: 'skipped', detail: found.note });
    continue;
  }
  if (!live) {
    results.push({
      slug: product.slug,
      name: product.name,
      status: 'candidate',
      detail: `${candidate.licenseName} · ${candidate.title} · ${candidate.width}x${candidate.height} · ${candidate.creator}`,
    });
    continue;
  }
  try {
    const response = await fetch(candidate.downloadUrl, { headers: { 'user-agent': UA } });
    if (!response.ok) throw new Error(`download HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    downloadedBytes += buffer.length;
    const optimised = await optimise(buffer, product.slug);
    const input: NewMediaInput = {
      productId: product.id,
      kind: 'product_photo',
      sourceUrl: candidate.landingUrl,
      sourceOrg: candidate.source,
      sourceTitle: candidate.title,
      licenseName: candidate.licenseName,
      licenseUrl: candidate.licenseUrl,
      attribution: `${candidate.creator} · ${candidate.licenseName} · via ${candidate.source}`,
      acquiredAt: new Date().toISOString(),
      verificationNote: `Acquired automatically from Openverse (${candidate.source}); the title names ${candidate.matchReason}. Licence and creator read from the API record. Awaiting editor approval.`,
      storageKey: optimised.key,
      width: optimised.width,
      height: optimised.height,
      format: 'webp',
      bytes: (await Bun.file(optimised.file).arrayBuffer()).byteLength,
      contentHash: createHash('sha256').update(buffer).digest('hex'),
    };
    const row = await createCandidate(db, input);
    results.push({ slug: product.slug, name: product.name, status: 'candidate', detail: `${row.id} · ${candidate.licenseName} · ${optimised.key}` });
  } catch (error) {
    results.push({ slug: product.slug, name: product.name, status: 'error', detail: String((error as Error).message ?? error) });
  }
}

const candidates = results.filter((row) => row.status === 'candidate');
if (json) {
  console.log(JSON.stringify({ database: databasePath, live, results, downloadedBytes }, null, 2));
} else {
  console.log(`\nAuthentic media acquisition via Openverse (${databasePath})${live ? '' : ' — dry run, nothing written'}\n`);
  for (const row of results) console.log(`${row.status.toUpperCase().padEnd(9)} ${row.slug.padEnd(34)} ${row.detail}`);
  console.log(
    `\n${products.length} product(s) checked · ${candidates.length} candidate(s) · ${results.filter((r) => r.status === 'skipped').length} without a permitted file · ${results.filter((r) => r.status === 'error').length} error(s)`,
  );
  if (live) console.log(`${(downloadedBytes / 1024).toFixed(0)} KB downloaded. Candidates await visual review and approval in /admin/media.`);
  else console.log('Add --live to download and record candidates. Approval is still manual.');
}
process.exit(results.some((row) => row.status === 'error') ? 1 : 0);
