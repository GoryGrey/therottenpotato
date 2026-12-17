import type { D1Database } from './d1';
import { all, exec, tableColumns } from './db';

/**
 * Editorial series.
 *
 * A series is a small set of articles that share a running feature name, such
 * as "What the Spud?!". It is not a division: the articles keep their normal
 * division and appear in the normal feeds, and the series page is just another
 * view of the same rows. Every series uses this one registry, one query and one
 * page template, so a new series never needs a second publishing system.
 *
 * SQLite has no ADD COLUMN IF NOT EXISTS, so the columns are added once and the
 * "duplicate column" error is ignored. This is the same pattern as schema.ts.
 */

export interface SeriesDef {
  slug: string;
  name: string;
  /** Short line used on cards and chips. */
  tagline: string;
  /** What the series is for, in one paragraph. */
  description: string;
  /** The normal division the stories usually file under. */
  division: 'daily_rot' | 'deep_fried' | 'fresh_spuds' | 'labs';
  /** The rule every story in the series must meet. Shown on the series page. */
  evidenceRule: string;
  /** The order series appear in navigation and the homepage feature. */
  order: number;
}

export const SERIES: readonly SeriesDef[] = [
  {
    slug: 'what-the-spud',
    name: 'What the Spud?!',
    tagline: 'The stuff that makes you say it out loud.',
    description:
      'Bizarre hardware, strange corporate decisions and ideas that should not work. Reported, sourced, and kept separate from the satire.',
    division: 'daily_rot',
    evidenceRule: 'Only real events with a primary source or a first-hand document. Jokes are labelled as jokes.',
    order: 1,
  },
  {
    slug: 'straight-outta-github',
    name: 'Straight Outta GitHub',
    tagline: 'Repos that do something new.',
    description:
      'Interesting repositories, unconventional software and overlooked open-source projects. Picked for technical novelty and usefulness, not star count.',
    division: 'fresh_spuds',
    evidenceRule: 'The repository exists, the licence is readable, and the claim comes from the code, the README or a release note.',
    order: 2,
  },
  {
    slug: 'cheap-shit-that-works',
    name: 'Cheap Shit That Works',
    tagline: 'Affordable kit that earns its place.',
    description:
      'Cheap hardware, inexpensive software, refurbished equipment and budget homelab gear that delivers more than the price suggests.',
    division: 'fresh_spuds',
    evidenceRule: 'Every recommendation names the price, the date it was checked and independent evidence that it works.',
    order: 3,
  },
  {
    slug: 'corporate-compost',
    name: 'Corporate Compost',
    tagline: 'Decisions that rot from the inside.',
    description:
      'Questionable corporate decisions, unnecessary subscriptions, artificial limits, repair restrictions and marketing that does not survive contact with the product.',
    division: 'deep_fried',
    evidenceRule: 'Documented facts only: terms, filings, support pages, teardowns and dated records. No motive is invented.',
    order: 4,
  },
  {
    slug: 'the-potato-patch',
    name: 'The Potato Patch',
    tagline: 'Where odd things grow.',
    description:
      'Independent developers, experimental projects, unconventional research and alternative approaches to technology.',
    division: 'fresh_spuds',
    evidenceRule: 'A named project or person, a link to their work, and a clear line between what they claim and what is verified.',
    order: 5,
  },
  {
    slug: 'worth-a-damn',
    name: 'Worth a Damn?',
    tagline: 'Short verdicts from the evidence we hold.',
    description:
      'Concise product verdicts built from the existing review aggregation, with the evidence limit stated on the same line as the conclusion.',
    division: 'daily_rot',
    evidenceRule: 'A SpudScore or an explicit unrated state. No claim of original testing unless Potato Labs did the work.',
    order: 6,
  },
  {
    slug: 'the-weekend-fry-up',
    name: 'The Weekend Fry-Up',
    tagline: 'The week, crisped up.',
    description:
      'A weekly editorial roundup of the most interesting stories, projects, reviews and developments the publication covered.',
    division: 'daily_rot',
    evidenceRule: 'Every item links to the story, review or source it summarises. No filler to make the word count.',
    order: 7,
  },
] as const;

export const SERIES_BY_SLUG: Record<string, SeriesDef> = Object.fromEntries(SERIES.map((S) => [S.slug, S]));

/** Older name kept so existing imports do not break. */
export const WHAT_THE_SPUD = SERIES_BY_SLUG['what-the-spud'] as SeriesDef;

export function seriesBySlug(slug: string): SeriesDef | null {
  return SERIES_BY_SLUG[slug] ?? null;
}

const ADDED_COLUMNS: [string, string][] = [
  ['series', 'TEXT'],
  ['series_order', 'INTEGER'],
  ['angle', 'TEXT'],
  ['angle_note', 'TEXT'],
];

const ALTERS = ADDED_COLUMNS.map(([name, type]) => `ALTER TABLE articles ADD COLUMN ${name} ${type}`);

const ready = new WeakMap<object, Promise<void>>();

export function ensureSeriesSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  let promise = ready.get(key);
  if (!promise) {
    promise = (async () => {
      // Cheap path: read the columns once and only add missing ones.
      const columns = await tableColumns(db, 'articles');
      if (columns.size > 0) {
        for (const [name, type] of ADDED_COLUMNS) {
          if (columns.has(name)) continue;
          await exec(db, `ALTER TABLE articles ADD COLUMN ${name} ${type}`);
        }
        return;
      }
      for (const statement of ALTERS) {
        try {
          await exec(db, statement);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (!/duplicate column|already exists/i.test(message)) throw error;
        }
      }
    })();
    ready.set(key, promise);
  }
  return promise;
}

export interface SeriesArticle {
  id: string;
  slug: string;
  title: string;
  dek: string | null;
  division: string;
  series_order: number | null;
  published_at: string | null;
  created_at: string;
  body_md: string;
  angle: string | null;
  hero_url?: string | null;
  hero_kind?: string | null;
}

/**
 * Published articles in a series. Demo rows are hidden unless demo mode is on,
 * exactly like every other public listing.
 */
export async function listSeries(db: D1Database, series: string, demo = false, limit = 30): Promise<SeriesArticle[]> {
  await ensureSeriesSchema(db);
  return all<SeriesArticle>(
    db,
    `SELECT id, slug, title, dek, division, series_order, published_at, created_at, body_md, angle, hero_url, hero_kind
       FROM articles
      WHERE series = ? AND status = 'published' AND (? = 1 OR is_demo = 0)
      ORDER BY COALESCE(series_order, 9999), COALESCE(published_at, created_at) DESC
      LIMIT ?`,
    [series, demo ? 1 : 0, limit],
  );
}

/** Count of published articles in a series. */
export async function seriesCount(db: D1Database, series: string, demo = false): Promise<number> {
  await ensureSeriesSchema(db);
  const rows = await all<{ n: number }>(
    db,
    `SELECT COUNT(*) AS n FROM articles WHERE series = ? AND status = 'published' AND (? = 1 OR is_demo = 0)`,
    [series, demo ? 1 : 0],
  );
  return Number(rows[0]?.n ?? 0);
}

export interface ActiveSeries extends SeriesDef {
  count: number;
  latest: { slug: string; title: string; dek: string | null; published_at: string | null } | null;
}

/**
 * Series that contain at least one genuine published article. Empty series are
 * left out of the homepage feature, the navigation and the archive cards so a
 * running feature never advertises subjects it does not have.
 */
export async function activeSeries(db: D1Database, demo = false): Promise<ActiveSeries[]> {
  await ensureSeriesSchema(db);
  const rows = await all<{
    series: string;
    n: number;
    slug: string;
    title: string;
    dek: string | null;
    published_at: string | null;
  }>(
    db,
    `SELECT a.series AS series, COUNT(*) AS n,
            (SELECT b.slug FROM articles b WHERE b.series = a.series AND b.status = 'published' AND (? = 1 OR b.is_demo = 0)
              ORDER BY COALESCE(b.published_at, b.created_at) DESC LIMIT 1) AS slug,
            (SELECT b.title FROM articles b WHERE b.series = a.series AND b.status = 'published' AND (? = 1 OR b.is_demo = 0)
              ORDER BY COALESCE(b.published_at, b.created_at) DESC LIMIT 1) AS title,
            (SELECT b.dek FROM articles b WHERE b.series = a.series AND b.status = 'published' AND (? = 1 OR b.is_demo = 0)
              ORDER BY COALESCE(b.published_at, b.created_at) DESC LIMIT 1) AS dek,
            (SELECT COALESCE(b.published_at, b.created_at) FROM articles b WHERE b.series = a.series AND b.status = 'published' AND (? = 1 OR b.is_demo = 0)
              ORDER BY COALESCE(b.published_at, b.created_at) DESC LIMIT 1) AS published_at
       FROM articles a
      WHERE a.series IS NOT NULL AND a.status = 'published' AND (? = 1 OR a.is_demo = 0)
      GROUP BY a.series`,
    [demo ? 1 : 0, demo ? 1 : 0, demo ? 1 : 0, demo ? 1 : 0, demo ? 1 : 0],
  );
  const bySlug = new Map(rows.map((row) => [row.series, row]));
  return SERIES.map((def) => {
    const row = bySlug.get(def.slug);
    if (!row || Number(row.n) === 0) return null;
    return {
      ...def,
      count: Number(row.n),
      latest: row.slug ? { slug: row.slug, title: row.title, dek: row.dek, published_at: row.published_at } : null,
    };
  })
    .filter((entry): entry is ActiveSeries => entry !== null)
    .sort((a, b) => a.order - b.order);
}
