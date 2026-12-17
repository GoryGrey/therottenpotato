import type { D1Database } from './d1';
import { tableColumns } from './db';

/**
 * Article-level AI disclosure override.
 *
 * The shared templates use an accurate default AI-assisted disclosure for
 * every article that does not set `articles.ai_disclosure`: research, drafting
 * and source checks were AI-assisted, with no human line-editing claim. When
 * an article sets the column, the public article page renders that text
 * instead, so a specific article can state its real authorship (for example,
 * original testing by Potato Labs).
 */

export const DEFAULT_AI_DISCLOSURE = 'AI-assisted research, drafting and source checks.';

const ADDED_COLUMNS: [string, string][] = [
  ['ai_disclosure', 'TEXT'],
  ['research_credit_name', 'TEXT'],
  ['research_credit_url', 'TEXT'],
];

const ALTERS = ADDED_COLUMNS.map(([name, type]) => `ALTER TABLE articles ADD COLUMN ${name} ${type}`);

const ready = new WeakMap<object, Promise<void>>();

/** Idempotent: SQLite has no ADD COLUMN IF NOT EXISTS. */
export function ensureArticleDisclosureSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = ready.get(key);
  if (existing) return existing;
  const promise = (async () => {
    // Cheap path: read the current columns once and only add missing ones.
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

/** Trimmed article-level override, or null when the article uses the default. */
export function aiDisclosureOverride(article: { ai_disclosure?: string | null }): string | null {
  const text = typeof article.ai_disclosure === 'string' ? article.ai_disclosure.trim() : '';
  return text.length > 0 ? text : null;
}

/** Optional article-level research credit, e.g. Larity Labs on review articles. */
export function articleResearchCredit(article: {
  research_credit_name?: string | null;
  research_credit_url?: string | null;
}): { name: string; url: string } | null {
  const name = typeof article.research_credit_name === 'string' ? article.research_credit_name.trim() : '';
  const url = typeof article.research_credit_url === 'string' ? article.research_credit_url.trim() : '';
  if (!name || !/^https:\/\//.test(url)) return null;
  return { name, url };
}
