import type { D1Database } from './d1';
import { all, exec, nowIso, one, scalar } from './db';

/**
 * Product media provenance.
 *
 * Every image that could represent a product lives here with its source and
 * permission. A row is not public until an editor approves it, and approval
 * fails closed when the record cannot be checked. Discovery never publishes
 * anything: it adds candidates for a human to review.
 */

export const MEDIA_KINDS = [
  'product_photo',
  'logo',
  'screenshot',
  'diagram',
  'editorial_illustration',
  'placeholder',
] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const MEDIA_STATUSES = ['candidate', 'approved', 'rejected'] as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[number];

export const MEDIA_KIND_LABELS: Record<MediaKind, string> = {
  product_photo: 'Product photograph',
  logo: 'Manufacturer logo',
  screenshot: 'Software screenshot',
  diagram: 'Technical diagram',
  editorial_illustration: 'Editorial illustration',
  placeholder: 'Branded placeholder',
};

export interface ProductMediaRow {
  id: string;
  product_id: string;
  kind: string;
  source_url: string | null;
  source_org: string | null;
  source_title: string | null;
  license_name: string | null;
  license_url: string | null;
  attribution: string | null;
  acquired_at: string | null;
  verified_at: string | null;
  verified_by: string | null;
  verification_status: string;
  verification_note: string | null;
  storage_key: string | null;
  external_url: string | null;
  width: number | null;
  height: number | null;
  format: string | null;
  bytes: number | null;
  content_hash: string | null;
  is_primary: number;
  created_at: string;
  updated_at: string;
}

export interface ProductMediaJoined extends ProductMediaRow {
  product_name: string;
  product_slug: string;
  company_name: string | null;
  company_slug: string | null;
}

export interface MediaFilters {
  status?: MediaStatus | 'all';
  kind?: MediaKind | 'all';
  productId?: string;
  q?: string;
  limit?: number;
}

export interface MediaStats {
  total: number;
  candidate: number;
  approved: number;
  rejected: number;
  approvedBytes: number;
  products: number;
  productsWithApproved: number;
  productsWithoutApproved: number;
}

export interface ProductAwaitingMedia {
  id: string;
  slug: string;
  name: string;
  company_name: string | null;
  is_demo: number;
}

export interface MediaDuplicateGroup {
  content_hash: string;
  count: number;
  rows: ProductMediaJoined[];
}

export class MediaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaError';
  }
}

const SELECT_JOINED = `SELECT m.*, p.name AS product_name, p.slug AS product_slug,
    c.name AS company_name, c.slug AS company_slug
  FROM product_media m
  JOIN products p ON p.id = m.product_id
  LEFT JOIN companies c ON c.id = p.company_id`;

export function isMediaKind(value: string): value is MediaKind {
  return (MEDIA_KINDS as readonly string[]).includes(value);
}

export function isMediaStatus(value: string): value is MediaStatus {
  return (MEDIA_STATUSES as readonly string[]).includes(value);
}

/** A storage key must be a same-origin path under public/, never a traversal. */
export function normaliseStorageKey(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith('/')) return null;
  if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('//') || trimmed.includes('%')) return null;
  if (!/^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]+$/.test(trimmed)) return null;
  return trimmed;
}

function safeUrl(value: string | null | undefined, label: string): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('scheme');
    return url.toString().slice(0, 800);
  } catch {
    throw new MediaError(`${label} must be a full web address starting with https://`);
  }
}

export async function listMedia(db: D1Database, filters: MediaFilters = {}): Promise<ProductMediaJoined[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.status && filters.status !== 'all') {
    where.push('m.verification_status = ?');
    params.push(filters.status);
  }
  if (filters.kind && filters.kind !== 'all') {
    where.push('m.kind = ?');
    params.push(filters.kind);
  }
  if (filters.productId) {
    where.push('m.product_id = ?');
    params.push(filters.productId);
  }
  const q = filters.q?.trim();
  if (q) {
    where.push('(p.name LIKE ? OR p.slug LIKE ? OR m.source_org LIKE ? OR m.source_title LIKE ? OR m.source_url LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  const limit = Math.min(Math.max(filters.limit ?? 100, 1), 200);
  params.push(limit);
  const sql = `${SELECT_JOINED}
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY CASE m.verification_status WHEN 'candidate' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
             m.created_at DESC
    LIMIT ?`;
  return all<ProductMediaJoined>(db, sql, params);
}

export async function getMedia(db: D1Database, id: string): Promise<ProductMediaJoined | null> {
  return one<ProductMediaJoined>(db, `${SELECT_JOINED} WHERE m.id = ?`, [id]);
}

export async function getApprovedPrimaryMedia(db: D1Database, productId: string): Promise<ProductMediaRow | null> {
  return one<ProductMediaRow>(
    db,
    `SELECT * FROM product_media
      WHERE product_id = ? AND verification_status = 'approved'
      ORDER BY is_primary DESC, created_at ASC LIMIT 1`,
    [productId],
  );
}

export interface NewMediaInput {
  productId: string;
  kind: MediaKind;
  sourceUrl?: string | null;
  sourceOrg?: string | null;
  sourceTitle?: string | null;
  licenseName?: string | null;
  licenseUrl?: string | null;
  attribution?: string | null;
  acquiredAt?: string | null;
  verificationNote?: string | null;
  storageKey?: string | null;
  externalUrl?: string | null;
  width?: number | null;
  height?: number | null;
  format?: string | null;
  bytes?: number | null;
  contentHash?: string | null;
}

/** Visible for the admin form: validates before the insert. */
export function validateNewMedia(input: NewMediaInput, productExists: boolean): void {
  if (!productExists) throw new MediaError('That product record does not exist.');
  if (!isMediaKind(input.kind)) throw new MediaError('Choose a valid media type.');
  // A source page is always required: it is the provenance an editor checks.
  // An asset URL or local file is a separate requirement, so a record can never
  // be created in a state that approval would refuse.
  if (!input.sourceUrl) throw new MediaError('Record the page the asset came from: a source URL is required.');
  if (!input.storageKey && !input.externalUrl) {
    throw new MediaError('Record the asset itself: a local file path under public/ or an approved external URL is required.');
  }
  if (input.storageKey && !normaliseStorageKey(input.storageKey)) {
    throw new MediaError('The local storage key must be a path under public/, for example img/media/your-file.webp.');
  }
}

export async function createCandidate(db: D1Database, input: NewMediaInput): Promise<ProductMediaRow> {
  const product = await one<{ id: string }>(db, 'SELECT id FROM products WHERE id = ?', [input.productId]);
  validateNewMedia(input, Boolean(product));

  const sourceUrl = safeUrl(input.sourceUrl, 'The source page');
  const externalUrl = safeUrl(input.externalUrl, 'The asset URL');
  const licenseUrl = safeUrl(input.licenseUrl, 'The licence URL');
  const storageKey = normaliseStorageKey(input.storageKey);
  const hash = input.contentHash?.trim().toLowerCase() || null;

  if (hash) {
    const duplicate = await one<{ id: string; product_name: string }>(
      db,
      `SELECT m.id, p.name AS product_name FROM product_media m JOIN products p ON p.id = m.product_id
        WHERE m.content_hash = ? LIMIT 1`,
      [hash],
    );
    if (duplicate) {
      throw new MediaError(`An asset with the same content hash is already recorded (${duplicate.product_name}). Open it before adding a duplicate.`);
    }
  }

  const now = nowIso();
  const id = crypto.randomUUID();
  await exec(
    db,
    `INSERT INTO product_media (
      id, product_id, kind, source_url, source_org, source_title, license_name, license_url,
      attribution, acquired_at, verified_at, verified_by, verification_status, verification_note,
      storage_key, external_url, width, height, format, bytes, content_hash, is_primary, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'candidate', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    [
      id,
      input.productId,
      input.kind,
      sourceUrl,
      input.sourceOrg?.trim() || null,
      input.sourceTitle?.trim() || null,
      input.licenseName?.trim() || null,
      licenseUrl,
      input.attribution?.trim() || null,
      input.acquiredAt || now,
      input.verificationNote?.trim() || null,
      storageKey,
      externalUrl,
      input.width ?? null,
      input.height ?? null,
      input.format?.trim() || null,
      input.bytes ?? null,
      hash,
      now,
      now,
    ],
  );
  const row = await getMedia(db, id);
  if (!row) throw new MediaError('The media record could not be read after saving.');
  return row;
}

function licenseNeedsAttribution(license: string | null): boolean {
  if (!license) return false;
  const value = license.toLowerCase();
  if (value.includes('cc0') || value.includes('public domain') || value.includes('no attribution')) return false;
  return /cc[ -]?by|creative commons|attribution/.test(value);
}

export interface MediaCheck {
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface MediaVerification {
  blockers: string[];
  warnings: string[];
  checks: MediaCheck[];
}

/**
 * Provenance checks. Filename matches never approve an asset on their own: they
 * can only add a warning. Approval is a human decision, and these blockers are
 * the minimum a human has to resolve first.
 */
export function verifyMedia(row: ProductMediaJoined | ProductMediaRow): MediaVerification {
  const joined = row as Partial<ProductMediaJoined>;
  const productName = joined.product_name ?? '';
  const companyName = joined.company_name ?? '';
  const blockers: string[] = [];
  const warnings: string[] = [];
  const checks: MediaCheck[] = [];

  const push = (label: string, status: MediaCheck['status'], detail: string) => {
    checks.push({ label, status, detail });
    if (status === 'fail') blockers.push(detail);
    if (status === 'warn') warnings.push(detail);
  };

  const sourceOk = Boolean(row.source_url && /^https?:\/\//.test(row.source_url));
  push('Source page recorded', sourceOk ? 'pass' : 'fail', sourceOk ? row.source_url ?? '' : 'No source page is recorded.');

  const licenseOk = Boolean(row.license_name);
  push('Licence or permission recorded', licenseOk ? 'pass' : 'fail', licenseOk ? row.license_name ?? '' : 'No licence is recorded.');

  const attributionNeeded = licenseNeedsAttribution(row.license_name);
  const attributionOk = !attributionNeeded || Boolean(row.attribution);
  push(
    'Attribution requirement met',
    attributionOk ? 'pass' : 'fail',
    attributionOk ? (attributionNeeded ? row.attribution ?? '' : 'This licence does not require attribution.') : 'This licence requires an attribution line.',
  );

  const hasFile = Boolean(row.storage_key || row.external_url);
  push(
    'Asset location recorded',
    hasFile ? 'pass' : 'fail',
    hasFile ? row.storage_key ?? row.external_url ?? '' : 'No local file or external asset URL is recorded.',
  );

  if (row.storage_key && !normaliseStorageKey(row.storage_key)) {
    push('Local path is safe', 'fail', 'The local storage key is not a path under public/.');
  }

  if (row.kind === 'product_photo') {
    const orgMatch = Boolean(companyName && row.source_org && companyName.toLowerCase().trim() === row.source_org.toLowerCase().trim());
    const orgClose = Boolean(
      companyName && row.source_org &&
        (companyName.toLowerCase().includes(row.source_org.toLowerCase()) || row.source_org.toLowerCase().includes(companyName.toLowerCase())),
    );
    push(
      'Source organisation matches the maker',
      orgMatch ? 'pass' : orgClose ? 'warn' : 'warn',
      orgMatch
        ? row.source_org ?? ''
        : `Maker is “${companyName || 'not recorded'}”, source is “${row.source_org || 'not recorded'}”. Check the association.`,
    );
  }

  if (row.kind === 'product_photo' || row.kind === 'logo' || row.kind === 'screenshot') {
    const title = `${row.source_title ?? ''} ${row.storage_key ?? ''} ${row.external_url ?? ''}`.toLowerCase();
    const name = productName.toLowerCase();
    const firstToken = name.split(/\s+/).find((token) => token.length >= 4) ?? name;
    const nameSeen = Boolean(name) && (title.includes(name) || (firstToken.length >= 4 && title.includes(firstToken)));
    push(
      'Product name appears in the source record',
      nameSeen ? 'pass' : 'warn',
      nameSeen ? 'The source record names the product.' : 'The product name does not appear in the source title or file name. This is a warning, not proof either way.',
    );
  }

  if (!row.width || !row.height) {
    push('Image dimensions recorded', 'warn', 'Width or height is missing, so the layout cannot reserve space.');
  }
  if (!row.content_hash) {
    push('Content hash recorded', 'warn', 'No hash is recorded, so duplicate detection cannot run for this asset.');
  }

  return { blockers, warnings, checks };
}

export async function approveMedia(
  db: D1Database,
  id: string,
  actor: { id: string; label: string },
  note?: string | null,
): Promise<ProductMediaJoined> {
  const row = await getMedia(db, id);
  if (!row) throw new MediaError('That media record does not exist.');

  if (row.verification_status !== 'approved') {
    const verification = verifyMedia(row);
    if (verification.blockers.length > 0) {
      throw new MediaError(`This asset cannot be approved yet: ${verification.blockers[0]}`);
    }
  }

  const now = nowIso();
  await exec(
    db,
    `UPDATE product_media
        SET verification_status = 'approved', verified_at = ?, verified_by = ?, verification_note = ?, updated_at = ?
      WHERE id = ?`,
    [now, actor.label, note ?? row.verification_note, now, id],
  );

  const primary = await one<{ id: string }>(
    db,
    `SELECT id FROM product_media WHERE product_id = ? AND verification_status = 'approved' AND is_primary = 1 LIMIT 1`,
    [row.product_id],
  );
  if (!primary) {
    await exec(
      db,
      `UPDATE product_media SET is_primary = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE product_id = ?`,
      [id, row.product_id],
    );
  }

  const updated = await getMedia(db, id);
  return updated ?? row;
}

export async function rejectMedia(
  db: D1Database,
  id: string,
  note?: string | null,
): Promise<ProductMediaJoined> {
  const row = await getMedia(db, id);
  if (!row) throw new MediaError('That media record does not exist.');
  const now = nowIso();
  await exec(
    db,
    `UPDATE product_media
        SET verification_status = 'rejected', is_primary = 0, verified_at = ?, verification_note = ?, updated_at = ?
      WHERE id = ?`,
    [now, note ?? row.verification_note, now, id],
  );
  const updated = await getMedia(db, id);
  return updated ?? row;
}

export async function setPrimary(db: D1Database, id: string): Promise<ProductMediaJoined> {
  const row = await getMedia(db, id);
  if (!row) throw new MediaError('That media record does not exist.');
  if (row.verification_status !== 'approved') {
    throw new MediaError('Only an approved asset can be the primary image. Approve it first.');
  }
  const now = nowIso();
  await exec(db, 'UPDATE product_media SET is_primary = 0, updated_at = ? WHERE product_id = ?', [now, row.product_id]);
  await exec(db, 'UPDATE product_media SET is_primary = 1, updated_at = ? WHERE id = ?', [now, id]);
  const updated = await getMedia(db, id);
  return updated ?? row;
}

export async function deleteMedia(db: D1Database, id: string): Promise<ProductMediaJoined> {
  const row = await getMedia(db, id);
  if (!row) throw new MediaError('That media record does not exist.');
  await exec(db, 'DELETE FROM product_media WHERE id = ?', [id]);
  if (row.is_primary) {
    const next = await one<{ id: string }>(
      db,
      `SELECT id FROM product_media WHERE product_id = ? AND verification_status = 'approved' ORDER BY created_at ASC LIMIT 1`,
      [row.product_id],
    );
    if (next) await exec(db, 'UPDATE product_media SET is_primary = 1, updated_at = ? WHERE id = ?', [nowIso(), next.id]);
  }
  return row;
}

export async function mediaStats(db: D1Database): Promise<MediaStats> {
  const rows = await all<{ verification_status: string; c: number }>(
    db,
    'SELECT verification_status, COUNT(*) AS c FROM product_media GROUP BY verification_status',
  );
  const count = (status: string) => Number(rows.find((row) => row.verification_status === status)?.c ?? 0);
  const approvedBytes = await scalar(db, "SELECT COALESCE(SUM(bytes), 0) AS c FROM product_media WHERE verification_status = 'approved'");
  const products = await scalar(db, 'SELECT COUNT(*) AS c FROM products');
  const productsWithApproved = await scalar(
    db,
    "SELECT COUNT(DISTINCT product_id) AS c FROM product_media WHERE verification_status = 'approved'",
  );
  return {
    total: count('candidate') + count('approved') + count('rejected'),
    candidate: count('candidate'),
    approved: count('approved'),
    rejected: count('rejected'),
    approvedBytes,
    products,
    productsWithApproved,
    productsWithoutApproved: Math.max(0, products - productsWithApproved),
  };
}

export async function listProductsAwaitingMedia(db: D1Database, limit = 50): Promise<ProductAwaitingMedia[]> {
  return all<ProductAwaitingMedia>(
    db,
    `SELECT p.id, p.slug, p.name, p.is_demo, c.name AS company_name
       FROM products p
       LEFT JOIN companies c ON c.id = p.company_id
      WHERE NOT EXISTS (
        SELECT 1 FROM product_media m
         WHERE m.product_id = p.id AND m.verification_status = 'approved'
      )
      ORDER BY p.name
      LIMIT ?`,
    [Math.min(Math.max(limit, 1), 200)],
  );
}

export async function findDuplicates(db: D1Database): Promise<MediaDuplicateGroup[]> {
  const groups = await all<{ content_hash: string; c: number }>(
    db,
    `SELECT content_hash, COUNT(*) AS c FROM product_media
      WHERE content_hash IS NOT NULL AND content_hash <> ''
      GROUP BY content_hash HAVING COUNT(*) > 1
      ORDER BY c DESC LIMIT 50`,
  );
  const out: MediaDuplicateGroup[] = [];
  for (const group of groups) {
    const rows = await all<ProductMediaJoined>(db, `${SELECT_JOINED} WHERE m.content_hash = ? ORDER BY m.created_at`, [group.content_hash]);
    out.push({ content_hash: group.content_hash, count: Number(group.c), rows });
  }
  return out;
}

/** Approved rows that claim no file at all, or point at a path outside public/. */
export async function listBrokenMedia(db: D1Database): Promise<ProductMediaJoined[]> {
  const rows = await all<ProductMediaJoined>(
    db,
    `${SELECT_JOINED} WHERE m.verification_status = 'approved' ORDER BY p.name`,
  );
  return rows.filter((row) => {
    const hasStorage = Boolean(row.storage_key);
    const hasExternal = Boolean(row.external_url);
    if (!hasStorage && !hasExternal) return true;
    if (hasStorage && !normaliseStorageKey(row.storage_key)) return true;
    if (hasStorage && normaliseStorageKey(row.storage_key)) {
      const checked = localAssetExistsSync(row.storage_key as string);
      if (checked === false) return true;
    }
    return false;
  });
}

function projectRoot(): string | null {
  try {
    const dir = (import.meta as unknown as { dir?: string }).dir;
    if (!dir) return null;
    return dir.replace(/\\/g, '/').replace(/\/src\/lib$/, '');
  } catch {
    return null;
  }
}

/** True/false when the runtime can inspect public/, null when it cannot. */
export function localAssetExistsSync(storageKey: string): boolean | null {
  if (typeof Bun === 'undefined') return null;
  const key = normaliseStorageKey(storageKey);
  const root = projectRoot();
  if (!key || !root) return null;
  try {
    return Bun.file(`${root}/public${key}`).size > 0;
  } catch {
    return false;
  }
}

/**
 * SHA-256 of a file under public/. Returns null outside Bun (for example in the
 * deployed Worker), where the editor must paste a hash or leave it blank.
 */
export async function hashLocalAsset(storageKey: string | null | undefined): Promise<string | null> {
  if (typeof Bun === 'undefined') return null;
  const key = normaliseStorageKey(storageKey);
  const root = projectRoot();
  if (!key || !root) return null;
  try {
    const file = Bun.file(`${root}/public${key}`);
    if (!(await file.exists())) return null;
    const hasher = new Bun.CryptoHasher('sha256');
    hasher.update(await file.arrayBuffer());
    return hasher.digest('hex');
  } catch {
    return null;
  }
}

export async function countMediaForProduct(db: D1Database, productId: string): Promise<number> {
  return scalar(db, 'SELECT COUNT(*) AS c FROM product_media WHERE product_id = ?', [productId]);
}
