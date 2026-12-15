import { one } from '../src/lib/db';
import { createLocalD1 } from './d1-shim';
const db = createLocalD1(process.env.DB_PATH ?? '.data/rottenpotato.db');
const slug = process.argv[2]!;
const row = await one<{ title: string; dek: string | null; body_md: string }>(db, 'SELECT title, dek, body_md FROM articles WHERE slug = ?', [slug]);
if (!row) { console.error('not found'); process.exit(1); }
console.log(`# ${row.title}\n\n${row.dek ?? ''}\n\n${row.body_md}`);
