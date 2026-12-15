import { all } from '../src/lib/db';
import { ensureSeriesSchema } from '../src/lib/series';
import { createLocalD1 } from './d1-shim';

const db = createLocalD1(process.env.DB_PATH ?? '.data/rottenpotato.db');
await ensureSeriesSchema(db);
type Row = { slug: string; status: string; division: string; title: string; dek: string | null; published_at: string | null; body_md: string; series: string | null; angle: string | null };
const rows = await all<Row>(db, "SELECT slug, status, division, title, dek, published_at, body_md, series, angle FROM articles WHERE is_demo = 0 ORDER BY status, division, slug");
for (const row of rows) {
  const urls = [...new Set(row.body_md.match(/https:\/\/[^\s)\]"']+/g) ?? [])];
  console.log(`\n=== [${row.status}] ${row.division} ${row.slug}`);
  console.log(`TITLE: ${row.title}`);
  console.log(`DEK: ${row.dek ?? ''}`);
  console.log(`LEN: ${row.body_md.length} · URLs: ${urls.length}`);
  for (const url of urls.slice(0, 8)) console.log(`  ${url}`);
}
console.log(`\nTOTAL ${rows.length}`);
