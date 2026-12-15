import { describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalD1 } from '../../scripts/d1-shim';
import { exec, one } from './db';
import { buildPublicSeed, scanPublicSeed, PUBLIC_SEED_SCHEMA } from '../../scripts/export-public-seed';
import { importPublicSeed, prepareSchema } from '../../scripts/import-public-seed';

async function count(db: ReturnType<typeof createLocalD1>, sql: string): Promise<number> {
  const row = await one<{ c: number }>(db, sql);
  return Number(row?.c ?? 0);
}

/** Best-effort cleanup: Windows keeps an open SQLite handle until GC. */
function cleanup(dir: string): void {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      rmSync(dir, { recursive: true, force: true });
      return;
    } catch {
      Bun.sleepSync(100);
    }
  }
}

describe('public seed export and import', () => {
  test('round-trip keeps public content, excludes private state and is idempotent', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rp-public-seed-'));
    const sourcePath = join(dir, 'source.db');
    const targetPath = join(dir, 'target.db');
    const seedPath = join(dir, 'seed.json');
    try {
      // ------------------------------------------------------------- source
      const src = createLocalD1(sourcePath);
      await prepareSchema(src);
      const t = '2026-12-15T00:00:00.000Z';
      await exec(src, "INSERT INTO settings (key, value, updated_at) VALUES ('site.name', 'The Rotten Potato', ?)", [t]);
      await exec(src, "INSERT INTO settings (key, value, updated_at) VALUES ('daemon.heartbeat', '{\"pid\":123}', ?)", [t]);
      await exec(src, "INSERT INTO categories (id, slug, name, scoring_profile) VALUES ('cat_fixture', 'fixture', 'Fixture', 'default')");
      await exec(src, "INSERT INTO companies (id, slug, name, is_demo, created_at, updated_at) VALUES ('co_fixture', 'fixture-co', 'Fixture Co', 0, ?, ?)", [t, t]);
      await exec(src, "INSERT INTO sources (id, slug, name, url, created_at) VALUES ('src_fixture', 'fixture-src', 'Fixture Source', 'https://example.org/feed', ?)", [t]);
      await exec(
        src,
        `INSERT INTO products (id, slug, name, company_id, category_slug, summary, pricing_model, evaluation_scope,
           rating_status, spudscore, score_status, score_confidence, is_demo, created_at, updated_at)
         VALUES ('prd_fixture', 'fixture-product', 'Fixture Product', 'co_fixture', 'fixture', 'A test product.',
           'one_off', 'not_tested', 'rated', 88.5, 'rated', 'moderate', 0, ?, ?)`,
        [t, t],
      );
      await exec(src, "INSERT INTO product_specs (id, product_id, spec_key, label, value) VALUES ('spec_1', 'prd_fixture', 'ram', 'RAM', '8GB')");
      await exec(src, "INSERT INTO pricing_history (id, product_id, price_cents, recorded_at) VALUES ('price_1', 'prd_fixture', 9900, ?)", [t]);
      await exec(
        src,
        `INSERT INTO reviews (id, product_id, source_id, publisher, title, url, score_raw, score_scale, score_pct,
           status, is_demo, created_at)
         VALUES ('rev_fixture', 'prd_fixture', 'src_fixture', 'Fixture Review', 'A review', 'https://example.org/review',
           4, 5, 80, 'accepted', 0, ?)`,
        [t],
      );
      await exec(src, "INSERT INTO reviews (id, product_id, publisher, title, url, status, is_demo, created_at) VALUES ('rev_pending', 'prd_fixture', 'X', 'Pending', 'https://example.org/pending', 'pending', 0, ?)", [t]);
      await exec(src, "INSERT INTO claim_checks (id, product_id, claim, is_demo) VALUES ('claim_1', 'prd_fixture', 'Claim', 0)");
      await exec(
        src,
        `INSERT INTO score_snapshots (id, product_id, methodology_version, overall, overall_status, reviewer_status,
           community_status, labs_status, confidence, computed_at, is_demo)
         VALUES ('snap_1', 'prd_fixture', 'spudscore-1.0.0', 88.5, 'rated', 'rated', 'unrated', 'unrated', 'moderate', ?, 0)`,
        [t],
      );
      await exec(src, "INSERT INTO experiments (id, slug, title, status, is_demo, created_at) VALUES ('exp_fixture', 'fixture-exp', 'Fixture experiment', 'complete', 0, ?)", [t]);
      await exec(
        src,
        `INSERT INTO benchmarks (id, product_id, experiment_id, test_key, test_label, value, unit, recorded_at, is_demo)
         VALUES ('bench_1', 'prd_fixture', 'exp_fixture', 'cpu.sha256_single_mb_s', 'SHA-256 single', 275.9, 'MB/s', ?, 0)`,
        [t],
      );
      await exec(
        src,
        `INSERT INTO articles (id, slug, title, dek, body_md, division, author_name, status, angle, voice_status,
           fact_check_status, workflow_stage, ai_assisted, published_at, created_at, updated_at, is_demo)
         VALUES ('art_pub', 'fixture-published', 'A published fixture', 'Standfirst', 'Body text.

## Sources

- https://example.org/review',
           'daily_rot', 'The Rotten Potato Editorial Desk', 'published', 'Why it matters.', 'passed', 'verified',
           'publication', 1, ?, ?, ?, 0)`,
        [t, t, t],
      );
      await exec(
        src,
        `INSERT INTO articles (id, slug, title, body_md, division, author_name, status, created_at, updated_at, is_demo)
         VALUES ('art_draft', 'fixture-draft', 'Draft', 'Not published', 'daily_rot', 'Desk', 'draft', ?, ?, 0)`,
        [t, t],
      );
      await exec(src, "INSERT INTO article_products (article_id, product_id) VALUES ('art_pub', 'prd_fixture')");
      await exec(src, "INSERT INTO article_tags (article_id, tag) VALUES ('art_pub', 'fixture')");
      await exec(src, "INSERT INTO article_revisions (id, article_id, title, body_md, editor, note, created_at) VALUES ('rev_old', 'art_pub', 'Old', 'Old body', 'Newsroom', 'draft', '2026-12-14T00:00:00.000Z')");
      await exec(src, "INSERT INTO article_revisions (id, article_id, title, body_md, editor, note, created_at) VALUES ('rev_new', 'art_pub', 'A published fixture', 'Body text.', 'Editorial Desk', 'reviewed', ?)", [t]);
      const mediaKey = '/media/products/raspberry-pi-5-8gb-77a724485f6b.webp';
      if (existsSync(`public${mediaKey}`)) {
        await exec(
          src,
          `INSERT INTO product_media (id, product_id, kind, source_url, license_name, license_url, attribution,
             verification_status, storage_key, is_primary, created_at, updated_at)
           VALUES ('media_1', 'prd_fixture', 'product_photo', 'https://example.org/photo', 'CC BY 4.0',
             'https://creativecommons.org/licenses/by/4.0/', 'Fixture', 'approved', ?, 1, ?, ?)`,
          [mediaKey, t, t],
        );
      }
      await exec(src, "INSERT INTO corrections (id, summary, created_at) VALUES ('corr_1', 'Fixed a typo', ?)", [t]);
      // Private and operational rows that must never leave the database.
      await exec(src, "INSERT INTO users (id, email, password_hash, display_name, created_at, updated_at) VALUES ('user_1', 'private@person.test', 'hash', 'Owner', ?, ?)", [t, t]);
      await exec(src, "INSERT INTO audit_log (id, actor_label, action, entity, created_at) VALUES ('audit_1', 'owner', 'login', 'users', ?)", [t]);
      await exec(
        src,
        `INSERT INTO newsletter_subscribers (id, email, status, consent_text, consent_version, consent_at, token, created_at, updated_at)
         VALUES ('sub_1', 'subscriber@person.test', 'subscribed', 'I agree', 'newsletter-consent-1.0.0', ?, 'tok_1', ?, ?)`,
        [t, t, t],
      );
      await exec(
        src,
        `INSERT INTO news_items (id, url, canonical_url, title, source_slug, source_name, fetched_at, dedupe_key, title_hash, created_at)
         VALUES ('news_1', 'https://example.org/private', 'https://example.org/private', 'Private lead', 'fixture-src', 'Fixture Source', ?, 'dedupe_1', 'hash_1', ?)`,
        [t, t],
      );

      // ------------------------------------------------------------- export
      const report = buildPublicSeed({ dbPath: sourcePath, outPath: seedPath });
      expect(existsSync(seedPath)).toBe(true);
      expect(report.seed.schema).toBe(PUBLIC_SEED_SCHEMA);
      const serialised = readFileSync(seedPath, 'utf8');
      expect(serialised).not.toContain('private@person.test');
      expect(serialised).not.toContain('subscriber@person.test');
      expect(serialised).not.toContain('daemon.heartbeat');
      expect(serialised).not.toContain('fixture-draft');
      expect(serialised).not.toContain('Private lead');
      expect(report.seed.tables.articles?.rows.length).toBe(1);
      expect(report.seed.tables.reviews?.rows.length).toBe(1);
      expect(report.seed.tables.settings?.rows.length).toBe(1);
      expect(report.seed.tables.article_revisions?.rows.length).toBe(1);
      expect(report.seed.tables.article_revisions?.rows[0]?.id).toBe('rev_new');
      expect(Object.keys(report.seed.tables)).not.toContain('users');
      expect(Object.keys(report.seed.tables)).not.toContain('newsletter_subscribers');
      expect(report.seed.tables.experiments?.rows.length).toBe(1);
      expect(report.seed.tables.benchmarks?.rows.length).toBe(1);

      // ------------------------------------------------------------- import
      const summary = await importPublicSeed({ dbPath: targetPath, file: seedPath });
      expect(summary.tables.products?.inDb).toBe(1);
      expect(summary.tables.reviews?.inDb).toBe(1);
      expect(summary.tables.articles?.inDb).toBe(1);
      expect(summary.tables.benchmarks?.inDb).toBe(1);
      const target = createLocalD1(targetPath);
      expect(await count(target, 'SELECT COUNT(*) AS c FROM products WHERE is_demo = 0')).toBe(1);
      expect(await count(target, "SELECT COUNT(*) AS c FROM articles WHERE status = 'published'")).toBe(1);
      expect(await count(target, "SELECT COUNT(*) AS c FROM reviews WHERE status = 'accepted'")).toBe(1);
      expect(await count(target, 'SELECT COUNT(*) AS c FROM article_products')).toBe(1);
      expect(await count(target, 'SELECT COUNT(*) AS c FROM users')).toBe(0);
      expect(await count(target, 'SELECT COUNT(*) AS c FROM newsletter_subscribers')).toBe(0);
      expect(await count(target, 'SELECT COUNT(*) AS c FROM audit_log')).toBe(0);
      expect(await count(target, 'SELECT COUNT(*) AS c FROM news_items')).toBe(0);
      expect(await count(target, "SELECT COUNT(*) AS c FROM settings WHERE key = 'daemon.heartbeat'")).toBe(0);
      const snap = await target.prepare('SELECT spudscore, score_status FROM products WHERE slug = ?').bind('fixture-product').first<{ spudscore: number; score_status: string }>();
      expect(snap?.spudscore).toBe(88.5);
      expect(snap?.score_status).toBe('rated');

      // Re-import must be idempotent and duplicate no rows.
      await importPublicSeed({ dbPath: targetPath, file: seedPath });
      expect(await count(target, 'SELECT COUNT(*) AS c FROM products')).toBe(1);
      expect(await count(target, 'SELECT COUNT(*) AS c FROM reviews')).toBe(1);
      expect(await count(target, 'SELECT COUNT(*) AS c FROM articles')).toBe(1);
      expect(await count(target, 'SELECT COUNT(*) AS c FROM article_revisions')).toBe(1);
      expect(await count(target, 'SELECT COUNT(*) AS c FROM score_snapshots')).toBe(1);
    } finally {
      cleanup(dir);
    }
  });

  test('rejects a seed that names a private table', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'rp-public-seed-bad-'));
    try {
      const targetPath = join(dir, 'target.db');
      const badSeed = {
        schema: PUBLIC_SEED_SCHEMA,
        description: 'bad',
        excludedTables: [],
        tables: { users: { columns: ['id', 'email'], rows: [{ id: 'u1', email: 'x@y.test' }] } },
      } as unknown as Parameters<typeof importPublicSeed>[0]['seed'];
      await expect(importPublicSeed({ dbPath: targetPath, seed: badSeed })).rejects.toThrow(/private table/);
    } finally {
      cleanup(dir);
    }
  });

  test('sensitivity scan flags unexpected emails and secret shapes', () => {
    expect(scanPublicSeed(JSON.stringify({ a: 'write to someone@gmail.com' })).findings.length).toBeGreaterThan(0);
    const clean = scanPublicSeed(JSON.stringify({ a: 'research@therottenpotato.com and security@kernel.org' }));
    expect(clean.findings).toEqual([]);
    const token = scanPublicSeed(JSON.stringify({ a: `token ghp_${'a'.repeat(24)}` }));
    expect(token.findings.join(' ')).toMatch(/GitHub token/);
  });
});
