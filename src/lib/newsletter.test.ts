import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import { createLocalD1 } from '../../scripts/d1-shim';
import { all, ensureSchema, exec } from './db';
import {
  NEWSLETTER,
  composeWeeklyIssue,
  ensureNewsletterSchema,
  getIssue,
  getSubscriberByEmail,
  isValidEmail,
  listIssues,
  listPublicIssues,
  listSubscribers,
  maskEmail,
  newsletterStatus,
  previousCompleteWeek,
  setIssueStatus,
  subscribe,
  subscriberCounts,
  unsubscribeByEmail,
  unsubscribeByToken,
} from './newsletter';

const paths: string[] = [];

async function freshDb() {
  mkdirSync('.data', { recursive: true });
  const path = `.data/test-newsletter-${Date.now()}-${Math.floor(Math.random() * 10_000)}.db`;
  paths.push(path);
  const db = createLocalD1(path);
  await ensureSchema(db);
  await ensureNewsletterSchema(db);
  return db;
}

afterAll(() => {
  for (const path of paths) {
    for (const suffix of ['', '-shm', '-wal']) {
      try {
        rmSync(path + suffix, { force: true });
      } catch {
        /* best effort */
      }
    }
  }
});

describe('email validation and consent', () => {
  test('accepts normal addresses and rejects junk', () => {
    expect(isValidEmail('reader@example.com')).toBe(true);
    expect(isValidEmail(' Reader+tag@Example.COM ')).toBe(true);
    expect(isValidEmail('no-at-sign')).toBe(false);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail('two@@example.com')).toBe(false);
    expect(isValidEmail('line\nbreak@example.com')).toBe(false);
    expect(isValidEmail('')).toBe(false);
  });

  test('refuses a subscription without explicit consent', async () => {
    const db = await freshDb();
    const result = await subscribe(db, { email: 'reader@example.com', consent: false });
    expect(result.ok).toBe(false);
    expect(await subscriberCounts(db)).toEqual({ subscribed: 0, unsubscribed: 0, total: 0 });
  });

  test('records the consent wording, version and time', async () => {
    const db = await freshDb();
    const result = await subscribe(db, { email: 'Reader@Example.com', consent: true, source: '/newsletter' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.isNew).toBe(true);
    expect(result.subscriber.consent_version).toBe(NEWSLETTER.consentVersion);
    expect(result.subscriber.consent_at).toBeTruthy();
    const row = await getSubscriberByEmail(db, 'reader@example.com');
    expect(row).not.toBeNull();
    expect(row?.email).toBe('reader@example.com');
    expect(row?.status).toBe('subscribed');
    expect(row?.consent_text).toBe(NEWSLETTER.consentText);
    expect(row?.token.length).toBeGreaterThanOrEqual(32);
    // The public shape must not carry the email or the token out to templates.
    expect('email' in result.subscriber).toBe(false);
    expect('token' in result.subscriber).toBe(false);
  });

  test('submitting the same address twice does not create a second row', async () => {
    const db = await freshDb();
    await subscribe(db, { email: 'reader@example.com', consent: true });
    const second = await subscribe(db, { email: 'READER@example.com', consent: true });
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.isNew).toBe(false);
    expect((await subscriberCounts(db)).subscribed).toBe(1);
    const rows = await listSubscribers(db);
    expect(rows.length).toBe(1);
  });

  test('rejects an invalid address without writing', async () => {
    const db = await freshDb();
    const result = await subscribe(db, { email: 'not-an-email', consent: true });
    expect(result.ok).toBe(false);
    expect((await subscriberCounts(db)).total).toBe(0);
  });

  test('an unsubscribed address needs fresh explicit consent to return', async () => {
    const db = await freshDb();
    const first = await subscribe(db, { email: 'reader@example.com', consent: true });
    if (!first.ok) throw new Error('setup failed');
    const row = await getSubscriberByEmail(db, 'reader@example.com');
    if (!row) throw new Error('setup failed');
    await unsubscribeByToken(db, row.token);
    const back = await subscribe(db, { email: 'reader@example.com', consent: true });
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.reconsented).toBe(true);
    const after = await getSubscriberByEmail(db, 'reader@example.com');
    expect(after?.status).toBe('subscribed');
    expect(after?.token).not.toBe(row.token);
    expect((await subscriberCounts(db)).total).toBe(1);
  });
});

describe('unsubscribe', () => {
  test('token unsubscribes, is idempotent and leaves an invalid token untouched', async () => {
    const db = await freshDb();
    await subscribe(db, { email: 'reader@example.com', consent: true });
    const row = await getSubscriberByEmail(db, 'reader@example.com');
    if (!row) throw new Error('setup failed');
    const first = await unsubscribeByToken(db, row.token);
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.already).toBe(false);
    const second = await unsubscribeByToken(db, row.token);
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.already).toBe(true);
    const bad = await unsubscribeByToken(db, 'deadbeef');
    expect(bad.ok).toBe(false);
    const stored = await getSubscriberByEmail(db, 'reader@example.com');
    expect(stored?.status).toBe('unsubscribed');
    expect(stored?.unsubscribed_at).toBeTruthy();
  });

  test('operator unsubscribe by email works and counts move', async () => {
    const db = await freshDb();
    await subscribe(db, { email: 'one@example.com', consent: true });
    await subscribe(db, { email: 'two@example.com', consent: true });
    const result = await unsubscribeByEmail(db, 'one@example.com');
    expect(result.ok).toBe(true);
    expect(await subscriberCounts(db)).toEqual({ subscribed: 1, unsubscribed: 1, total: 2 });
    const missing = await unsubscribeByEmail(db, 'nobody@example.com');
    expect(missing.ok).toBe(false);
  });

  test('masks an address for public pages', () => {
    expect(maskEmail('reader@example.com')).toBe('r*****@example.com');
    expect(maskEmail('a@example.com')).toBe('*@example.com');
    expect(maskEmail('broken')).toBe('***');
  });
});

async function seedWeek(db: ReturnType<typeof createLocalD1>) {
  const now = '2026-12-10T10:00:00.000Z';
  await exec(db, "INSERT INTO categories (id, slug, name, scoring_profile, sort_order) VALUES ('cat_gpus', 'gpus', 'Graphics cards', 'gpus', 1)");
  await exec(
    db,
    `INSERT INTO products (id, slug, name, category_slug, summary, price_cents, price_currency, price_kind,
       score_status, spudscore, score_updated_at, evaluation_scope, created_at, updated_at, is_demo)
     VALUES ('p1', 'card-one', 'Card One', 'gpus', 'A test product record.', 49900, 'USD', 'msrp_launch',
       'rated', 82.5, ?, 'not_tested', ?, ?, 0)`,
    [now, now, now],
  );
  await exec(
    db,
    `INSERT INTO products (id, slug, name, category_slug, summary, score_status, evaluation_scope, created_at, updated_at, is_demo)
     VALUES ('p2', 'demo-card', 'Demo Card', 'gpus', 'A demo fixture.', 'unrated', 'not_tested', ?, ?, 1)`,
    [now, now],
  );

  const articles: [string, string, string, string, string, number, string][] = [
    ['a1', 'real-story', 'A real story', 'The Daily Rot', 'daily_rot', 0, '2026-12-09T09:00:00.000Z'],
    ['a2', 'draft-story', 'A draft story', 'The Daily Rot', 'daily_rot', 0, '2026-12-09T09:00:00.000Z'],
    ['a3', 'demo-story', 'A demo story', 'The Daily Rot', 'daily_rot', 1, '2026-12-09T09:00:00.000Z'],
    ['a4', 'old-story', 'An old story', 'The Daily Rot', 'daily_rot', 0, '2026-11-01T09:00:00.000Z'],
  ];
  for (const [id, slug, title, division, divisionKey, demo, publishedAt] of articles) {
    await exec(
      db,
      `INSERT INTO articles (id, slug, title, dek, body_md, division, format, author_name, status, featured, sponsored, ai_assisted, published_at, created_at, updated_at, is_demo)
       VALUES (?, ?, ?, 'One line.', 'Body with a source: https://example.com/report?x=1 and https://example.org/docs', ?, 'news', 'Editorial desk', ?, 0, 0, 0, ?, ?, ?, ?)`,
      [id, slug, title, divisionKey, slug === 'draft-story' ? 'draft' : 'published', publishedAt, publishedAt, publishedAt, demo],
    );
  }

  await exec(
    db,
    `INSERT INTO reviews (id, product_id, publisher, title, url, score_raw, score_scale, score_pct, status, is_demo, published_at, created_at)
     VALUES ('r1', 'p1', 'Example Reviews', 'Card One reviewed', 'https://example.com/review', 8.2, 10, 82, 'accepted', 0, ?, ?)`,
    [now, now],
  );
  await exec(
    db,
    `INSERT INTO reviews (id, product_id, publisher, title, url, score_raw, score_scale, score_pct, status, is_demo, published_at, created_at)
     VALUES ('r2', 'p2', 'Demo Reviews', 'Demo reviewed', 'https://example.com/demo-review', 9, 10, 90, 'accepted', 1, ?, ?)`,
    [now, now],
  );
}

describe('weekly composition', () => {
  test('uses only published, non-demo material inside the window', async () => {
    const db = await freshDb();
    await seedWeek(db);
    const result = await composeWeeklyIssue(db, { weekStart: '2026-12-07', weekEnd: '2026-12-13' });
    expect(result.created).toBe(true);
    expect(result.counts).toEqual({ articles: 1, reviews: 1, scores: 1 });
    const body = result.issue.body_md;
    expect(body).toContain('A real story');
    expect(body).toContain('/article/real-story');
    expect(body).toContain('Card One');
    expect(body).toContain('https://example.com/review');
    expect(body).not.toContain('draft-story');
    expect(body).not.toContain('demo-story');
    expect(body).not.toContain('old-story');
    expect(body).not.toContain('Demo Card');
    expect(body).not.toContain('Demo Reviews');
    expect(result.issue.status).toBe('draft');
    expect(result.issue.slug).toBe('get-the-dirt-2026-12-13');
    expect(result.issue.week_start).toBe('2026-12-07');
  });

  test('recomposing an empty week says so instead of padding it', async () => {
    const db = await freshDb();
    await seedWeek(db);
    const result = await composeWeeklyIssue(db, { weekStart: '2026-01-05', weekEnd: '2026-01-11' });
    expect(result.counts.articles + result.counts.reviews + result.counts.scores).toBe(0);
    expect(result.issue.body_md).toContain('Nothing passed an editor this week');
    expect(result.issue.body_md).toContain('not filling an issue');
  });

  test('re-running the same week updates the draft instead of duplicating it', async () => {
    const db = await freshDb();
    await seedWeek(db);
    const first = await composeWeeklyIssue(db, { weekStart: '2026-12-07', weekEnd: '2026-12-13' });
    const second = await composeWeeklyIssue(db, { weekStart: '2026-12-07', weekEnd: '2026-12-13' });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.updated).toBe(true);
    expect(second.issue.id).toBe(first.issue.id);
    const rows = await all<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM newsletter_issues');
    expect(Number(rows[0]?.n ?? 0)).toBe(1);
  });

  test('a ready issue is not overwritten by a later compose run', async () => {
    const db = await freshDb();
    await seedWeek(db);
    const first = await composeWeeklyIssue(db, { weekStart: '2026-12-07', weekEnd: '2026-12-13' });
    await setIssueStatus(db, first.issue.id, 'ready');
    const second = await composeWeeklyIssue(db, { weekStart: '2026-12-07', weekEnd: '2026-12-13' });
    expect(second.created).toBe(false);
    expect(second.updated).toBe(false);
    expect(second.skippedReason).toContain('already marked ready');
    const stored = await getIssue(db, first.issue.id);
    expect(stored?.status).toBe('ready');
  });

  test('a dry run builds the preview without writing an issue', async () => {
    const db = await freshDb();
    await seedWeek(db);
    const result = await composeWeeklyIssue(db, { weekStart: '2026-12-07', weekEnd: '2026-12-13', dryRun: true });
    expect(result.created).toBe(true);
    expect(result.issue.body_md).toContain('A real story');
    expect(await listIssues(db)).toEqual([]);
    await composeWeeklyIssue(db, { weekStart: '2026-12-07', weekEnd: '2026-12-13' });
    const again = await composeWeeklyIssue(db, { weekStart: '2026-12-07', weekEnd: '2026-12-13', dryRun: true });
    expect(again.updated).toBe(true);
    expect((await listIssues(db)).length).toBe(1);
  });

  test('rejects bad or oversized ranges', async () => {
    const db = await freshDb();
    await expect(composeWeeklyIssue(db, { weekStart: '2026-12-13', weekEnd: '2026-12-07' })).rejects.toThrow();
    await expect(composeWeeklyIssue(db, { weekStart: 'not-a-date', weekEnd: '2026-12-13' })).rejects.toThrow();
    await expect(composeWeeklyIssue(db, { weekStart: '2026-11-01', weekEnd: '2026-12-13' })).rejects.toThrow();
  });

  test('only published issues are public, and none are published by the studio tools', async () => {
    const db = await freshDb();
    await seedWeek(db);
    const result = await composeWeeklyIssue(db, { weekStart: '2026-12-07', weekEnd: '2026-12-13' });
    expect(await listPublicIssues(db)).toEqual([]);
    await setIssueStatus(db, result.issue.id, 'ready');
    expect(await listPublicIssues(db)).toEqual([]);
    const issues = await listIssues(db);
    expect(issues.length).toBe(1);
    expect(issues[0]?.status).toBe('ready');
  });
});

describe('honest reporting', () => {
  test('previousCompleteWeek returns the last Monday–Sunday week', () => {
    expect(previousCompleteWeek(new Date('2026-12-14T12:00:00Z'))).toEqual({
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
    });
    expect(previousCompleteWeek(new Date('2026-12-16T12:00:00Z'))).toEqual({
      weekStart: '2026-12-07',
      weekEnd: '2026-12-13',
    });
    expect(previousCompleteWeek(new Date('2026-12-13T12:00:00Z'))).toEqual({
      weekStart: '2026-11-30',
      weekEnd: '2026-12-06',
    });
  });

  test('status reports delivery blocked and zero sent', async () => {
    const db = await freshDb();
    await subscribe(db, { email: 'reader@example.com', consent: true });
    const status = await newsletterStatus(db);
    expect(status.delivery).toBe('blocked');
    expect(status.sent).toBe(0);
    expect(status.counts).toEqual({ subscribed: 1, unsubscribed: 0, total: 1 });
    expect(NEWSLETTER.name).toBe('Get the Dirt.');
    expect(NEWSLETTER.tagline).toContain('Straight to your inbox.');
  });
});
