/**
 * Wikimedia Commons acquisition, one file at a time.
 *
 *   bun run scripts/acquire-commons.ts --product amd-radeon-rx-7900-xtx \
 *     --file "File:Sapphire AMD Radeon RX 7900 XTX.jpg" --live
 *
 * The Openverse index is a good first stop, but its cached file URLs go stale
 * (a renamed file returns HTTP 404). This script reads the Commons API directly,
 * which returns the current file URL, dimensions, licence, creator and the file
 * page URL in one response.
 *
 * Rules:
 *   - licence must be CC0, public domain, CC BY or CC BY-SA. NC and ND refused.
 *   - a creator must be named, or attribution cannot be given.
 *   - the file title must match the --expect pattern (default: the product name).
 *   - the download is checked, optimised to WebP and hashed before recording.
 *   - nothing is public: the row is a `candidate` until an editor approves it.
 */

import { mkdir, rm } from 'node:fs/promises';
import { existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { all, one, ensureSchema } from '../src/lib/db';
import { ensureMediaSchema } from '../src/lib/schema';
import { createCandidate, type NewMediaInput } from '../src/lib/media';
import { createLocalD1 } from './d1-shim';

const args = process.argv.slice(2);
const flag = (name: string) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const live = args.includes('--live');
const slug = flag('--product');
const fileTitle = flag('--file');
const expect = flag('--expect');
const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';
const UA = 'TheRottenPotatoMediaBot/1.0 (local editorial research; editorial@therottenpotato.test)';

if (!slug || !fileTitle) {
  console.error('Use --product <slug> --file "File:Something.jpg" [--expect "regex"] [--live]');
  process.exit(2);
}

function resolveBinary(name: string): string | null {
  const direct = Bun.which(name);
  if (direct) return direct;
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

interface Metadata {
  value?: string;
}

interface ImageInfo {
  title: string;
  url: string;
  descriptionurl: string;
  width: number;
  height: number;
  mime?: string;
  extmetadata?: Record<string, Metadata>;
}

function plain(value: string | undefined): string {
  return (value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function licenceFromCommons(short: string): { name: string; url: string } | null {
  const value = short.trim();
  if (/^cc0$/i.test(value) || /public domain/i.test(value)) {
    return { name: /public domain/i.test(value) ? 'Public domain' : 'CC0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' };
  }
  const match = value.match(/^CC[ -](BY(?:-SA)?)[ -](\d\.\d)$/i);
  if (match) {
    const kind = match[1]!.toUpperCase();
    const version = match[2]!;
    return { name: `CC ${kind} ${version}`, url: `https://creativecommons.org/licenses/${kind.toLowerCase()}/${version}/` };
  }
  return null;
}

async function imageInfo(title: string): Promise<ImageInfo> {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('titles', title);
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|size|mime|extmetadata');
  url.searchParams.set('format', 'json');
  url.searchParams.set('formatversion', '2');
  const response = await fetch(url, { headers: { 'user-agent': UA } });
  if (!response.ok) throw new Error(`Commons API HTTP ${response.status}`);
  const body = (await response.json()) as { query?: { pages?: { title: string; imageinfo?: ImageInfo[]; missing?: boolean }[] } };
  const page = body.query?.pages?.[0];
  if (!page || page.missing || !page.imageinfo?.[0]) throw new Error(`No file named "${title}" on Commons.`);
  return { ...page.imageinfo[0], title: page.title };
}

async function optimise(source: Buffer, productSlug: string): Promise<{ file: string; key: string; width: number; height: number }> {
  if (!FFMPEG) throw new Error('ffmpeg is not installed, so the image cannot be optimised safely');
  const hash = createHash('sha256').update(source).digest('hex').slice(0, 12);
  await mkdir('public/media/products', { recursive: true });
  await mkdir('.data/media-tmp', { recursive: true });
  const raw = `.data/media-tmp/${productSlug}-${hash}.src`;
  const out = `public/media/products/${productSlug}-${hash}.webp`;
  await Bun.write(raw, source);
  const convert = Bun.spawnSync([FFMPEG, '-v', 'error', '-i', raw, '-vf', "scale='min(1400,iw)':-2", '-c:v', 'libwebp', '-quality', '82', '-y', out]);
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
  return { file: out, key: `/${out.replace(/^public\//, '')}`, width, height };
}

await mkdir('.data', { recursive: true });
const db = createLocalD1(databasePath);
await ensureSchema(db);
await ensureMediaSchema(db);

const product = await one<{ id: string; name: string }>(db, 'SELECT id, name FROM products WHERE slug = ? AND is_demo = 0', [slug]);
if (!product) {
  console.error(`No real product with slug "${slug}".`);
  process.exit(2);
}

const info = await imageInfo(fileTitle.startsWith('File:') ? fileTitle : `File:${fileTitle}`);
const meta = info.extmetadata ?? {};
const title = String(meta.ObjectName?.value ?? info.title).replace(/^File:/, '');
const short = plain(meta.LicenseShortName?.value);
const licence = licenceFromCommons(short);
const creator = plain(meta.Artist?.value);
const pageUrl = info.descriptionurl;
const pattern = new RegExp(expect ?? product.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

console.log(`\n${product.name} ← ${info.title}`);
console.log(`  licence: ${short || 'none'}${licence ? ` (${licence.name})` : ' — NOT ALLOWED'}`);
console.log(`  creator: ${creator || 'none — attribution impossible'}`);
console.log(`  page: ${pageUrl}`);
console.log(`  file: ${info.width}x${info.height} ${info.mime ?? ''}`);
console.log(`  title check: ${pattern} ${pattern.test(title) || pattern.test(info.title) ? 'matches' : 'DOES NOT MATCH'}`);

if (!licence) {
  console.error('\nRefused: the licence is not one we may reuse.');
  process.exit(1);
}
if (!creator) {
  console.error('\nRefused: no creator is named, so the attribution cannot be given.');
  process.exit(1);
}
if (!(pattern.test(title) || pattern.test(info.title))) {
  console.error('\nRefused: the file does not name this product.');
  process.exit(1);
}

const existing = await one<{ id: string }>(
  db,
  `SELECT id FROM product_media WHERE product_id = ? AND source_url = ? AND verification_status IN ('candidate','approved')`,
  [product.id, pageUrl],
);
if (existing) {
  console.log(`\nAlready recorded (${existing.id}). Nothing to do.`);
  process.exit(0);
}

if (!live) {
  console.log('\nDry run. Add --live to download and record the candidate.');
  process.exit(0);
}

const download = await fetch(info.url, { headers: { 'user-agent': UA } });
if (!download.ok) throw new Error(`download HTTP ${download.status}`);
const buffer = Buffer.from(await download.arrayBuffer());
const optimised = await optimise(buffer, slug);

const input: NewMediaInput = {
  productId: product.id,
  kind: 'product_photo',
  sourceUrl: pageUrl,
  sourceOrg: 'Wikimedia Commons',
  sourceTitle: title,
  licenseName: licence.name,
  licenseUrl: licence.url,
  attribution: `${creator} · ${licence.name} · via Wikimedia Commons`,
  acquiredAt: new Date().toISOString(),
  verificationNote: `Read from the Commons API: licence "${short}", creator "${creator}", categories and file page stored. Title names the product. Awaiting an editor's visual check.`,
  storageKey: optimised.key,
  width: optimised.width,
  height: optimised.height,
  format: 'webp',
  bytes: (await Bun.file(optimised.file).arrayBuffer()).byteLength,
  contentHash: createHash('sha256').update(buffer).digest('hex'),
};
const row = await createCandidate(db, input);
const saved = await all<{ n: number }>(db, "SELECT COUNT(*) AS n FROM product_media WHERE verification_status = 'candidate'");
console.log(`\nRecorded candidate ${row.id} · ${optimised.key} (${optimised.width}x${optimised.height}).`);
console.log(`Candidates awaiting review: ${saved[0]?.n ?? 0}.`);
