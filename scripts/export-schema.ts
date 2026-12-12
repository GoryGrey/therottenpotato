import { mkdir, writeFile } from 'node:fs/promises';
import { SCHEMA_SQL, SCHEMA_VERSION } from '../src/lib/schema';

/** Writes the runtime schema to a versioned migration file for review and D1 tooling. */

await mkdir('migrations', { recursive: true });
const header = `-- The Rotten Potato schema v${SCHEMA_VERSION}
-- Generated from src/lib/schema.ts by \`bun run schema:export\`.
-- The application also applies this idempotently at runtime, because D1 has no
-- migration daemon. Keep the two in sync by editing schema.ts and re-running.

`;
await writeFile('migrations/0001_init.sql', header + SCHEMA_SQL);
console.log('Wrote migrations/0001_init.sql');
