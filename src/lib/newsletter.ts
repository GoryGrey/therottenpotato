import type { D1Database } from './d1';
import { tablesExist } from './db';
import { all, audit, exec, nowIso, one } from './db';
import { markdown, type RawHtml } from './html';
import { DIVISIONS, formatDate, type DivisionKey } from './format';
import { verdictFor } from './brand';

/**
 * Get the Dirt. — the newsletter foundation.
 *
 * The list, the consent record, the unsubscribe path and the weekly issue
 * composer exist. Delivery does not: there is no email provider and no send
 * path in this module. Nothing here can send a message, and there are no open,
 * click or delivery figures because none exist.
 *
 * A subscription is an explicit consent record, not a promise that an email
 * will arrive. Every public surface says so.
 */

export const NEWSLETTER = {
  name: 'Get the Dirt.',
  slug: 'get-the-dirt',
  tagline:
    'Interesting tech, questionable corporate decisions and cool shit from the depths of GitHub. Straight to your inbox.',
  description:
    'The Get the Dirt. newsletter from The Rotten Potato: a weekly roundup of published stories, new review evidence and scores that moved. No paid placement, no invented exclusives.',
  /** Stored with every consent record so a later change to the wording is traceable. */
  consentVersion: 'newsletter-consent-1.0.0',
  consentText:
    'I agree that The Rotten Potato may store my email address and send me the Get the Dirt. newsletter. I understand that no issue is being sent yet, and that I can unsubscribe at any time.',
  frequency: 'Weekly, when there is something real to say.',
  deliveryStatus: 'blocked',
  deliveryNote:
    'Delivery is not active yet. There is no email provider connected, so no message can be sent and none will be. Your address and consent are stored so the list is ready when delivery is approved.',
} as const;

export type SubscriberStatus = 'subscribed' | 'unsubscribed';
export type IssueStatus = 'draft' | 'ready' | 'published';

export interface NewsletterSubscriber {
  id: string;
  email: string;
  status: SubscriberStatus;
  consent_text: string;
  consent_version: string;
  consent_at: string;
  source: string | null;
  token: string;
  confirmed_at: string | null;
  unsubscribed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** A subscriber shaped for anything that is not the owner's admin screen. */
export interface PublicSubscriber {
  id: string;
  status: SubscriberStatus;
  consent_version: string;
  consent_at: string;
  source: string | null;
  created_at: string;
}

export interface NewsletterIssue {
  id: string;
  title: string;
  slug: string;
  status: IssueStatus;
  subject: string | null;
  preheader: string | null;
  body_md: string;
  week_start: string | null;
  week_end: string | null;
  prepared_by: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriberCounts {
  subscribed: number;
  unsubscribed: number;
  total: number;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS newsletter_subscribers (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK (status IN ('subscribed', 'unsubscribed')),
    consent_text TEXT NOT NULL,
    consent_version TEXT NOT NULL,
    consent_at TEXT NOT NULL,
    source TEXT,
    token TEXT NOT NULL UNIQUE,
    confirmed_at TEXT,
    unsubscribed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_status ON newsletter_subscribers (status)`,
  `CREATE TABLE IF NOT EXISTS newsletter_issues (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'published')),
    subject TEXT,
    preheader TEXT,
    body_md TEXT NOT NULL,
    week_start TEXT,
    week_end TEXT,
    prepared_by TEXT,
    note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
];

const ready = new WeakMap<object, Promise<void>>();

/** Create the newsletter tables on first use. Idempotent, like ensureSchema(). */
export function ensureNewsletterSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = ready.get(key);
  if (existing) return existing;
  const promise = (async () => {
    // Fast path: both tables already exist, so skip the DDL statements.
    if (await tablesExist(db, ['newsletter_subscribers', 'newsletter_issues'])) return;
    for (const statement of SCHEMA_STATEMENTS) {
      await db.prepare(statement).run();
    }
  })().catch((error) => {
    ready.delete(key);
    throw error;
  });
  ready.set(key, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// Validation and small helpers
// ---------------------------------------------------------------------------

export function normaliseEmail(input: string): string {
  return input.trim().toLowerCase().slice(0, 254);
}

/** Matches the site's own email check in auth.ts. Not a full RFC parser. */
export function isValidEmail(input: string): boolean {
  const email = normaliseEmail(input);
  if (email.length < 5 || email.length > 254) return false;
  if (/[\r\n\t]/.test(email)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function newToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function cleanSource(input: string | undefined): string {
  const value = (input ?? '').trim();
  if (!value.startsWith('/') || value.startsWith('//')) return '/newsletter';
  return value.replace(/[\r\n\t]/g, '').slice(0, 120);
}

/** Partly hidden address for pages that must not show the full one. */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  if (!domain || local.length === 0) return '***';
  if (local.length === 1) return `*@${domain}`;
  const head = local.slice(0, 1);
  return `${head}${'*'.repeat(Math.max(1, Math.min(6, local.length - 1)))}@${domain}`;
}

export function unsubscribePath(token: string, origin = ''): string {
  const base = origin.replace(/\/+$/, '');
  return `${base}/newsletter/unsubscribe?token=${encodeURIComponent(token)}`;
}

function publicSubscriber(row: NewsletterSubscriber): PublicSubscriber {
  return {
    id: row.id,
    status: row.status,
    consent_version: row.consent_version,
    consent_at: row.consent_at,
    source: row.source,
    created_at: row.created_at,
  };
}

// ---------------------------------------------------------------------------
// Subscribers
// ---------------------------------------------------------------------------

export type SubscribeResult =
  | { ok: true; subscriber: PublicSubscriber; isNew: boolean; reconsented: boolean }
  | { ok: false; error: string };

/**
 * Record an explicit subscription. Consent is required every time: without
 * `consent: true` nothing is written. Submitting the same address twice does
 * not create a second row. An unsubscribed address can return only with a new
 * explicit consent, which updates the consent record and rotates the token.
 */
export async function subscribe(
  db: D1Database,
  input: { email: string; consent: boolean; consentText?: string; source?: string },
): Promise<SubscribeResult> {
  await ensureNewsletterSchema(db);
  if (!input.consent) {
    return { ok: false, error: 'We need your explicit consent before we can store your address.' };
  }
  const email = normaliseEmail(input.email);
  if (!isValidEmail(email)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  const consentText = (input.consentText ?? NEWSLETTER.consentText).trim().slice(0, 1000);
  if (consentText.length < 20) {
    return { ok: false, error: 'The consent wording could not be recorded. Reload the page and try again.' };
  }
  const source = cleanSource(input.source);
  const now = nowIso();

  const existing = await one<NewsletterSubscriber>(db, 'SELECT * FROM newsletter_subscribers WHERE email = ?', [email]);
  if (existing) {
    if (existing.status === 'subscribed') {
      return { ok: true, subscriber: publicSubscriber(existing), isNew: false, reconsented: false };
    }
    // Re-consent after an earlier unsubscribe. Keep the row, record fresh consent, rotate the token.
    const token = newToken();
    await exec(
      db,
      `UPDATE newsletter_subscribers
          SET status = 'subscribed', consent_text = ?, consent_version = ?, consent_at = ?, source = ?,
              token = ?, unsubscribed_at = NULL, updated_at = ?
        WHERE id = ?`,
      [consentText, NEWSLETTER.consentVersion, now, source, token, now, existing.id],
    );
    await audit(db, { label: 'newsletter' }, 'newsletter.resubscribe', 'newsletter_subscribers', existing.id, `consent ${NEWSLETTER.consentVersion}`);
    const updated = await getSubscriberById(db, existing.id);
    return {
      ok: true,
      subscriber: publicSubscriber(updated ?? { ...existing, status: 'subscribed', consent_at: now }),
      isNew: false,
      reconsented: true,
    };
  }

  const id = crypto.randomUUID();
  const token = newToken();
  await exec(
    db,
    `INSERT INTO newsletter_subscribers
       (id, email, status, consent_text, consent_version, consent_at, source, token, created_at, updated_at)
     VALUES (?, ?, 'subscribed', ?, ?, ?, ?, ?, ?, ?)`,
    [id, email, consentText, NEWSLETTER.consentVersion, now, source, token, now, now],
  );
  await audit(db, { label: 'newsletter' }, 'newsletter.subscribe', 'newsletter_subscribers', id, `consent ${NEWSLETTER.consentVersion}`);
  const created = await getSubscriberById(db, id);
  if (!created) return { ok: false, error: 'The subscription could not be saved. Try again.' };
  return { ok: true, subscriber: publicSubscriber(created), isNew: true, reconsented: false };
}

export async function getSubscriberById(db: D1Database, id: string): Promise<NewsletterSubscriber | null> {
  await ensureNewsletterSchema(db);
  return one<NewsletterSubscriber>(db, 'SELECT * FROM newsletter_subscribers WHERE id = ?', [id]);
}

export async function getSubscriberByToken(db: D1Database, token: string): Promise<NewsletterSubscriber | null> {
  await ensureNewsletterSchema(db);
  const clean = token.trim();
  if (!/^[a-f0-9]{16,64}$/.test(clean)) return null;
  return one<NewsletterSubscriber>(db, 'SELECT * FROM newsletter_subscribers WHERE token = ?', [clean]);
}

export async function getSubscriberByEmail(db: D1Database, email: string): Promise<NewsletterSubscriber | null> {
  await ensureNewsletterSchema(db);
  return one<NewsletterSubscriber>(db, 'SELECT * FROM newsletter_subscribers WHERE email = ?', [normaliseEmail(email)]);
}

export interface SubscriberListOptions {
  status?: SubscriberStatus | 'all';
  query?: string;
  limit?: number;
}

/** Owner-facing list. Emails appear here and nowhere public. */
export async function listSubscribers(
  db: D1Database,
  options: SubscriberListOptions = {},
): Promise<NewsletterSubscriber[]> {
  await ensureNewsletterSchema(db);
  const where: string[] = [];
  const params: unknown[] = [];
  const status = options.status ?? 'all';
  if (status === 'subscribed' || status === 'unsubscribed') {
    where.push('status = ?');
    params.push(status);
  }
  const q = (options.query ?? '').trim().toLowerCase().slice(0, 100);
  if (q) {
    where.push('email LIKE ?');
    params.push(`%${q}%`);
  }
  const limit = Math.max(1, Math.min(options.limit ?? 200, 1000));
  params.push(limit);
  return all<NewsletterSubscriber>(
    db,
    `SELECT * FROM newsletter_subscribers ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY COALESCE(unsubscribed_at, consent_at) DESC LIMIT ?`,
    params,
  );
}

export async function subscriberCounts(db: D1Database): Promise<SubscriberCounts> {
  await ensureNewsletterSchema(db);
  const rows = await all<{ status: string; n: number }>(
    db,
    'SELECT status, COUNT(*) AS n FROM newsletter_subscribers GROUP BY status',
  );
  let subscribed = 0;
  let unsubscribed = 0;
  for (const row of rows) {
    if (row.status === 'subscribed') subscribed = Number(row.n);
    if (row.status === 'unsubscribed') unsubscribed = Number(row.n);
  }
  return { subscribed, unsubscribed, total: subscribed + unsubscribed };
}

export type UnsubscribeResult =
  | { ok: true; already: boolean; subscriber: NewsletterSubscriber }
  | { ok: false; error: string };

/** Unsubscribe with the per-subscriber token from the link. Idempotent. */
export async function unsubscribeByToken(db: D1Database, token: string): Promise<UnsubscribeResult> {
  await ensureNewsletterSchema(db);
  const subscriber = await getSubscriberByToken(db, token);
  if (!subscriber) {
    return { ok: false, error: 'That unsubscribe link is not valid. Check that you copied the whole link.' };
  }
  if (subscriber.status === 'unsubscribed') {
    return { ok: true, already: true, subscriber };
  }
  const now = nowIso();
  await exec(
    db,
    "UPDATE newsletter_subscribers SET status = 'unsubscribed', unsubscribed_at = ?, updated_at = ? WHERE id = ?",
    [now, now, subscriber.id],
  );
  await audit(db, { label: 'newsletter' }, 'newsletter.unsubscribe', 'newsletter_subscribers', subscriber.id, 'token link');
  const updated = await getSubscriberById(db, subscriber.id);
  return { ok: true, already: false, subscriber: updated ?? subscriber };
}

/** Operator unsubscribe by email address (support request, CLI). */
export async function unsubscribeByEmail(db: D1Database, email: string): Promise<UnsubscribeResult> {
  await ensureNewsletterSchema(db);
  const subscriber = await getSubscriberByEmail(db, email);
  if (!subscriber) return { ok: false, error: 'No subscriber with that address.' };
  if (subscriber.status === 'unsubscribed') return { ok: true, already: true, subscriber };
  const now = nowIso();
  await exec(
    db,
    "UPDATE newsletter_subscribers SET status = 'unsubscribed', unsubscribed_at = ?, updated_at = ? WHERE id = ?",
    [now, now, subscriber.id],
  );
  await audit(db, { label: 'newsletter' }, 'newsletter.unsubscribe', 'newsletter_subscribers', subscriber.id, 'operator action');
  const updated = await getSubscriberById(db, subscriber.id);
  return { ok: true, already: false, subscriber: updated ?? subscriber };
}

/** Remove a subscriber record completely (deletion request). */
export async function deleteSubscriber(db: D1Database, id: string): Promise<boolean> {
  await ensureNewsletterSchema(db);
  const existing = await getSubscriberById(db, id);
  if (!existing) return false;
  await exec(db, 'DELETE FROM newsletter_subscribers WHERE id = ?', [id]);
  await audit(db, { label: 'newsletter' }, 'newsletter.delete', 'newsletter_subscribers', id, 'record deleted');
  return true;
}

// ---------------------------------------------------------------------------
// Weekly composition
// ---------------------------------------------------------------------------

function parseDateOnly(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * The most recent complete Monday–Sunday week, in UTC. A roundup is written
 * after the week has ended so it can describe what actually happened.
 */
export function previousCompleteWeek(now = new Date()): { weekStart: string; weekEnd: string } {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = today.getUTCDay(); // 0 = Sunday, 1 = Monday ...
  const daysSinceMonday = (day + 6) % 7;
  const thisMonday = new Date(today.getTime() - daysSinceMonday * 86_400_000);
  const start = new Date(thisMonday.getTime() - 7 * 86_400_000);
  const end = new Date(thisMonday.getTime() - 86_400_000);
  return { weekStart: dateOnly(start), weekEnd: dateOnly(end) };
}

export function formatWeekRange(weekStart: string, weekEnd: string): string {
  const start = parseDateOnly(weekStart);
  const end = parseDateOnly(weekEnd);
  if (!start || !end) return `${weekStart} to ${weekEnd}`;
  return formatDate(weekStart) + ' to ' + formatDate(weekEnd);
}

interface ArticleRef {
  slug: string;
  title: string;
  dek: string | null;
  division: string;
  published_at: string | null;
  created_at: string;
  body_md: string;
}

interface ReviewRef {
  publisher: string;
  title: string;
  score_pct: number | null;
  url: string;
  published_at: string | null;
  product_name: string;
  product_slug: string;
}

interface ProductRef {
  slug: string;
  name: string;
  spudscore: number | null;
  score_status: string;
  score_updated_at: string | null;
}

function link(path: string, origin: string): string {
  const base = origin.replace(/\/+$/, '');
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${base}${clean}`;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Source links already present in an article body, deduplicated, max 3. */
export function sourceLinks(body: string, max = 3): string[] {
  const found = body.match(/https:\/\/[^\s)\]>"]+/g) ?? [];
  const clean = found.map((url) => url.replace(/[.,;:]+$/, ''));
  return [...new Set(clean)].slice(0, max);
}

export interface ComposeResult {
  issue: NewsletterIssue;
  created: boolean;
  updated: boolean;
  skippedReason?: string;
  counts: { articles: number; reviews: number; scores: number };
}

export interface ComposeOptions {
  weekStart: string;
  weekEnd: string;
  demo?: boolean;
  preparedBy?: string;
  origin?: string;
  now?: string;
  /** Build the issue without writing anything. Used by CLI dry runs. */
  dryRun?: boolean;
}

/**
 * Build a weekly roundup from what was actually published in the window.
 * Only published, non-demo articles, accepted non-demo review evidence and
 * non-demo score updates are used. If nothing qualifies, the issue says so
 * instead of padding the page.
 */
export async function composeWeeklyIssue(db: D1Database, options: ComposeOptions): Promise<ComposeResult> {
  await ensureNewsletterSchema(db);
  const { weekStart, weekEnd } = options;
  const start = parseDateOnly(weekStart);
  const end = parseDateOnly(weekEnd);
  if (!start || !end) throw new Error('weekStart and weekEnd must use YYYY-MM-DD.');
  if (end.getTime() < start.getTime()) throw new Error('weekEnd must not be before weekStart.');
  if (end.getTime() - start.getTime() > 14 * 86_400_000) throw new Error('A roundup covers at most 15 days.');
  const from = start.toISOString();
  const to = new Date(end.getTime() + 86_400_000).toISOString(); // exclusive
  const demo = options.demo === true;
  const origin = (options.origin ?? '').replace(/\/+$/, '');
  const now = options.now ?? nowIso();

  const articles = await all<ArticleRef>(
    db,
    `SELECT slug, title, dek, division, published_at, created_at, body_md
       FROM articles
      WHERE status = 'published' AND (? = 1 OR is_demo = 0)
        AND COALESCE(published_at, created_at) >= ? AND COALESCE(published_at, created_at) < ?
      ORDER BY COALESCE(published_at, created_at) DESC
      LIMIT 40`,
    [demo ? 1 : 0, from, to],
  );

  const reviews = await all<ReviewRef>(
    db,
    `SELECT r.publisher, r.title, r.score_pct, r.url, r.published_at,
            p.name AS product_name, p.slug AS product_slug
       FROM reviews r
       JOIN products p ON p.id = r.product_id
      WHERE r.status = 'accepted' AND r.is_demo = 0 AND p.is_demo = 0
        AND COALESCE(r.published_at, r.created_at) >= ? AND COALESCE(r.published_at, r.created_at) < ?
      ORDER BY COALESCE(r.published_at, r.created_at) DESC
      LIMIT 25`,
    [from, to],
  );

  const products = await all<ProductRef>(
    db,
    `SELECT slug, name, spudscore, score_status, score_updated_at
       FROM products
      WHERE is_demo = 0 AND spudscore IS NOT NULL
        AND score_updated_at >= ? AND score_updated_at < ?
      ORDER BY spudscore DESC
      LIMIT 20`,
    [from, to],
  );

  const range = formatWeekRange(weekStart, weekEnd);
  const title = `Get the Dirt. — ${range}`;
  const slug = `get-the-dirt-${weekEnd}`;
  const subject = `Get the Dirt. — ${range}`;
  const preheader = NEWSLETTER.tagline;

  const lines: string[] = [];
  lines.push(`# Get the Dirt.`);
  lines.push('');
  lines.push(`_${range}. ${NEWSLETTER.tagline}_`);
  lines.push('');
  lines.push('This issue collects only what The Rotten Potato actually published in this window. Every item links out. Nothing is sponsored.');
  lines.push('');

  if (articles.length === 0 && reviews.length === 0 && products.length === 0) {
    lines.push('## Nothing passed an editor this week');
    lines.push('');
    lines.push('No story, review or score change went out in this window. We are not filling an issue to meet a schedule. The next one will exist when there is something worth your time.');
    lines.push('');
  }

  if (articles.length > 0) {
    lines.push('## Stories');
    lines.push('');
    for (const article of articles) {
      const division = DIVISIONS[article.division as DivisionKey]?.name ?? article.division.replace('_', ' ');
      lines.push(`### [${article.title}](${link(`/article/${article.slug}`, origin)})`);
      lines.push('');
      if (article.dek) lines.push(article.dek);
      lines.push('');
      const when = formatDate(article.published_at ?? article.created_at);
      lines.push(`${division} · ${when}`);
      const sources = sourceLinks(article.body_md);
      if (sources.length > 0) {
        lines.push('');
        lines.push(`Sources: ${sources.map((url) => `[${hostOf(url)}](${url})`).join(', ')}`);
      }
      lines.push('');
    }
  }

  if (reviews.length > 0) {
    lines.push('## New review evidence');
    lines.push('');
    for (const review of reviews) {
      const score = review.score_pct == null ? 'no numeric score' : `${Math.round(review.score_pct)}/100`;
      const date = review.published_at ? ` · ${formatDate(review.published_at)}` : '';
      lines.push(
        `- **${review.product_name}** — [${review.title}](${review.url}) (${review.publisher}, ${score}${date}). [Product record](${link(`/product/${review.product_slug}`, origin)})`,
      );
    }
    lines.push('');
  }

  if (products.length > 0) {
    lines.push('## Scores that moved');
    lines.push('');
    for (const product of products) {
      if (product.spudscore == null) continue;
      const verdict = verdictFor(product.spudscore, product.score_status === 'provisional' ? 'provisional' : 'rated');
      const label = product.score_status === 'provisional' ? `${verdict.label}, provisional` : verdict.label;
      lines.push(
        `- [${product.name}](${link(`/product/${product.slug}`, origin)}) — **${product.spudscore.toFixed(1)}**, ${label}.`,
      );
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('');
  lines.push(`You are reading Get the Dirt. by The Rotten Potato. The list is handled with the consent recorded at signup. Unsubscribe with the link in this message, or reply and ask.`);
  lines.push('');
  lines.push(`Every factual item links to its source. SpudScores are calculated from published evidence, not from advertising. [How we score](${link('/methodology', origin)})`);

  const body_md = lines.join('\n').trim() + '\n';
  const counts = { articles: articles.length, reviews: reviews.length, scores: products.length };
  const prepared_by = options.preparedBy ?? 'The Rotten Potato Editorial Desk';
  const note = `Composed from ${articles.length} published article(s), ${reviews.length} accepted review(s) and ${products.length} score update(s) between ${from} and ${to}.`;

  const existing = await one<NewsletterIssue>(db, 'SELECT * FROM newsletter_issues WHERE slug = ?', [slug]);
  if (options.dryRun) {
    const id = existing?.id ?? 'dry-run';
    if (existing && existing.status !== 'draft') {
      return {
        issue: existing,
        created: false,
        updated: false,
        skippedReason: `Issue ${slug} is already marked ${existing.status}; it was not overwritten.`,
        counts,
      };
    }
    return {
      issue: {
        id,
        title,
        slug,
        status: 'draft',
        subject,
        preheader,
        body_md,
        week_start: weekStart,
        week_end: weekEnd,
        prepared_by,
        note,
        created_at: existing?.created_at ?? now,
        updated_at: now,
      },
      created: !existing,
      updated: Boolean(existing),
      counts,
    };
  }
  if (existing) {
    if (existing.status !== 'draft') {
      return {
        issue: existing,
        created: false,
        updated: false,
        skippedReason: `Issue ${slug} is already marked ${existing.status}; it was not overwritten.`,
        counts,
      };
    }
    await exec(
      db,
      `UPDATE newsletter_issues
          SET title = ?, subject = ?, preheader = ?, body_md = ?, week_start = ?, week_end = ?,
              prepared_by = ?, note = ?, updated_at = ?
        WHERE id = ?`,
      [title, subject, preheader, body_md, weekStart, weekEnd, prepared_by, note, now, existing.id],
    );
    const updated = await getIssue(db, existing.id);
    return { issue: updated ?? existing, created: false, updated: true, counts };
  }

  const id = crypto.randomUUID();
  await exec(
    db,
    `INSERT INTO newsletter_issues (id, title, slug, status, subject, preheader, body_md, week_start, week_end, prepared_by, note, created_at, updated_at)
     VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, title, slug, subject, preheader, body_md, weekStart, weekEnd, prepared_by, note, now, now],
  );
  await audit(db, { label: 'newsletter' }, 'newsletter.issue.compose', 'newsletter_issues', id, `${slug} · draft`);
  const issue = await getIssue(db, id);
  if (!issue) throw new Error('The issue could not be saved.');
  return { issue, created: true, updated: false, counts };
}

// ---------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------

export async function getIssue(db: D1Database, id: string): Promise<NewsletterIssue | null> {
  await ensureNewsletterSchema(db);
  return one<NewsletterIssue>(db, 'SELECT * FROM newsletter_issues WHERE id = ?', [id]);
}

export async function listIssues(db: D1Database, status?: IssueStatus): Promise<NewsletterIssue[]> {
  await ensureNewsletterSchema(db);
  if (status) {
    return all<NewsletterIssue>(
      db,
      'SELECT * FROM newsletter_issues WHERE status = ? ORDER BY COALESCE(week_end, created_at) DESC LIMIT 100',
      [status],
    );
  }
  return all<NewsletterIssue>(
    db,
    'SELECT * FROM newsletter_issues ORDER BY COALESCE(week_end, created_at) DESC LIMIT 100',
  );
}

export async function updateIssue(
  db: D1Database,
  id: string,
  patch: { subject?: string | null; preheader?: string | null; body_md?: string; note?: string | null },
): Promise<NewsletterIssue | null> {
  await ensureNewsletterSchema(db);
  const existing = await getIssue(db, id);
  if (!existing) return null;
  const subject = patch.subject === undefined ? existing.subject : patch.subject?.slice(0, 300) ?? null;
  const preheader = patch.preheader === undefined ? existing.preheader : patch.preheader?.slice(0, 300) ?? null;
  const body_md = patch.body_md === undefined ? existing.body_md : patch.body_md;
  const note = patch.note === undefined ? existing.note : patch.note?.slice(0, 600) ?? null;
  if (body_md.trim().length === 0) throw new Error('An issue needs a body.');
  await exec(
    db,
    'UPDATE newsletter_issues SET subject = ?, preheader = ?, body_md = ?, note = ?, updated_at = ? WHERE id = ?',
    [subject, preheader, body_md, note, nowIso(), id],
  );
  return getIssue(db, id);
}

/**
 * Draft ↔ ready. 'published' is reserved for a future delivery integration and
 * is never set here: with no email provider, nothing has been sent.
 */
export async function setIssueStatus(
  db: D1Database,
  id: string,
  status: 'draft' | 'ready',
): Promise<NewsletterIssue | null> {
  await ensureNewsletterSchema(db);
  const existing = await getIssue(db, id);
  if (!existing) return null;
  if (existing.status === 'published') return existing;
  await exec(db, 'UPDATE newsletter_issues SET status = ?, updated_at = ? WHERE id = ?', [status, nowIso(), id]);
  await audit(db, { label: 'newsletter' }, 'newsletter.issue.status', 'newsletter_issues', id, `${existing.status} -> ${status}`);
  return getIssue(db, id);
}

/** Rendered preview. Escapes through the site's markdown renderer. */
export function renderIssueHtml(issue: Pick<NewsletterIssue, 'body_md'>): RawHtml {
  return markdown(issue.body_md);
}

/** Public archive rows: only issues explicitly marked published. None can be sent yet. */
export async function listPublicIssues(db: D1Database): Promise<NewsletterIssue[]> {
  await ensureNewsletterSchema(db);
  return all<NewsletterIssue>(
    db,
    "SELECT * FROM newsletter_issues WHERE status = 'published' ORDER BY COALESCE(week_end, created_at) DESC LIMIT 50",
  );
}

export async function getPublicIssueBySlug(db: D1Database, slug: string): Promise<NewsletterIssue | null> {
  await ensureNewsletterSchema(db);
  return one<NewsletterIssue>(db, "SELECT * FROM newsletter_issues WHERE slug = ? AND status = 'published'", [slug]);
}

/** Honest status line for admin and docs. No invented rates. */
export async function newsletterStatus(db: D1Database): Promise<{
  counts: SubscriberCounts;
  issues: Record<IssueStatus, number>;
  delivery: 'blocked';
  sent: 0;
}> {
  const counts = await subscriberCounts(db);
  const rows = await all<{ status: string; n: number }>(db, 'SELECT status, COUNT(*) AS n FROM newsletter_issues GROUP BY status');
  const issues: Record<IssueStatus, number> = { draft: 0, ready: 0, published: 0 };
  for (const row of rows) {
    if (row.status === 'draft' || row.status === 'ready' || row.status === 'published') issues[row.status] = Number(row.n);
  }
  // Nothing has ever been sent: there is no provider. The count stays 0.
  return { counts, issues, delivery: 'blocked', sent: 0 };
}
