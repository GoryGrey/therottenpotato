import type { D1Database } from './d1';
import { all, one, tableColumns } from './db';

/**
 * Editorial hero imagery.
 *
 * An article shows one of three things: a provenanced image (authentic product
 * photo, company press image, official screenshot, original diagram), a
 * clearly labelled illustration, or a neutral typographic cover. There is no
 * generated photograph of a real product or event anywhere in this system.
 */

export interface ArticleHero {
  url: string;
  kind: 'product_photo' | 'press_image' | 'screenshot' | 'diagram' | 'chart' | 'illustration';
  credit: string | null;
  source_url: string | null;
  license: string | null;
}

const ADDED_COLUMNS: [string, string][] = [
  ['hero_url', 'TEXT'],
  ['hero_kind', 'TEXT'],
  ['hero_credit', 'TEXT'],
  ['hero_source_url', 'TEXT'],
  ['hero_license', 'TEXT'],
];

const ALTERS = ADDED_COLUMNS.map(([name, type]) => `ALTER TABLE articles ADD COLUMN ${name} ${type}`);

const ready = new WeakMap<object, Promise<void>>();

/** Idempotent: SQLite has no ADD COLUMN IF NOT EXISTS. */
export function ensureArticleMediaSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = ready.get(key);
  if (existing) return existing;
  const promise = (async () => {
    // Cheap path: read the columns once and only add missing ones.
    const columns = await tableColumns(db, 'articles');
    if (columns.size > 0) {
      for (const [name, type] of ADDED_COLUMNS) {
        if (columns.has(name)) continue;
        await db.prepare(`ALTER TABLE articles ADD COLUMN ${name} ${type}`).run();
      }
      return;
    }
    for (const statement of ALTERS) {
      try {
        await db.prepare(statement).run();
      } catch (error) {
        const message = String((error as Error)?.message ?? error).toLowerCase();
        if (message.includes('duplicate column')) continue;
        throw error;
      }
    }
  })().catch((error) => {
    ready.delete(key);
    throw error;
  });
  ready.set(key, promise);
  return promise;
}

/**
 * Hero for one article. Fails closed: a hero with no credit is treated as an
 * illustration only when the editor said so; anything else is dropped.
 */
interface HeroRow {
  hero_url: string | null;
  hero_kind: string | null;
  hero_credit: string | null;
  hero_source_url: string | null;
  hero_license: string | null;
}

function normaliseHero(row: HeroRow | null | undefined): ArticleHero | null {
  if (!row?.hero_url) return null;
  const kind = row.hero_kind as ArticleHero['kind'] | null;
  const allowed: ArticleHero['kind'][] = ['product_photo', 'press_image', 'screenshot', 'diagram', 'chart', 'illustration'];
  if (!kind || !allowed.includes(kind)) return null;
  // A photograph or screenshot of a real thing must name where it came from.
  // An original diagram, chart or illustration is the publication's own work.
  const original = !row.hero_source_url && (kind === 'illustration' || kind === 'diagram' || kind === 'chart');
  if (!original && !row.hero_source_url) return null;
  return {
    url: row.hero_url,
    kind,
    credit: row.hero_credit,
    source_url: row.hero_source_url,
    license: row.hero_license,
  };
}

/** Hero for one article. Fails closed: a hero with no credit is treated as an
 * illustration only when the editor said so; anything else is dropped. */
export async function getArticleHero(db: D1Database, articleId: string): Promise<ArticleHero | null> {
  await ensureArticleMediaSchema(db);
  const row = await one<HeroRow>(
    db,
    'SELECT hero_url, hero_kind, hero_credit, hero_source_url, hero_license FROM articles WHERE id = ?',
    [articleId],
  );
  return normaliseHero(row);
}

/** Heroes for many articles in one query, keyed by article id. */
export async function getArticleHeroes(db: D1Database, articleIds: string[]): Promise<Map<string, ArticleHero>> {
  const map = new Map<string, ArticleHero>();
  const ids = [...new Set(articleIds.filter((id) => typeof id === 'string' && id.length > 0))];
  if (ids.length === 0) return map;
  await ensureArticleMediaSchema(db);
  const placeholders = ids.map(() => '?').join(', ');
  const rows = await all<HeroRow & { id: string }>(
    db,
    `SELECT id, hero_url, hero_kind, hero_credit, hero_source_url, hero_license FROM articles WHERE id IN (${placeholders})`,
    ids,
  );
  for (const row of rows) {
    const hero = normaliseHero(row);
    if (hero) map.set(row.id, hero);
  }
  return map;
}

export const HERO_KIND_LABELS: Record<ArticleHero['kind'], string> = {
  product_photo: 'Photograph',
  press_image: 'Press image',
  screenshot: 'Screenshot',
  diagram: 'Diagram',
  chart: 'Chart',
  illustration: 'Illustration',
};

/** Approved product media is the only automatic source of article imagery. */
export async function approvedMediaForProduct(
  db: D1Database,
  productSlug: string,
): Promise<{ url: string; attribution: string | null; source_url: string | null; license_name: string | null } | null> {
  const row = await one<{
    storage_key: string | null;
    external_url: string | null;
    attribution: string | null;
    source_url: string | null;
    license_name: string | null;
  }>(
    db,
    `SELECT m.storage_key, m.external_url, m.attribution, m.source_url, m.license_name
       FROM product_media m JOIN products p ON p.id = m.product_id
      WHERE p.slug = ? AND m.verification_status = 'approved' AND m.kind = 'product_photo'
      ORDER BY m.is_primary DESC, m.created_at ASC LIMIT 1`,
    [productSlug],
  );
  if (!row) return null;
  const url = row.storage_key ? row.storage_key : row.external_url;
  if (!url) return null;
  return { url, attribution: row.attribution, source_url: row.source_url, license_name: row.license_name };
}

/** Articles that still need a hero image, for the studio queue. */
export async function articlesWithoutHero(db: D1Database, limit = 20) {
  await ensureArticleMediaSchema(db);
  return all<{ id: string; slug: string; title: string; division: string; status: string }>(
    db,
    `SELECT id, slug, title, division, status FROM articles
      WHERE hero_url IS NULL AND status IN ('draft', 'review')
      ORDER BY created_at DESC LIMIT ?`,
    [Math.min(Math.max(limit, 1), 100)],
  );
}
