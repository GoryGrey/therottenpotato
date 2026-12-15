/**
 * Print what needs a human in the newsroom, from stored rows only.
 *
 *   bun run scripts/newsroom-attention.ts                 attention summary
 *   bun run scripts/newsroom-attention.ts --json          same, as JSON
 *   bun run scripts/newsroom-attention.ts --topics        add ranked topic selection
 *   bun run scripts/newsroom-attention.ts --packet <id>   research packet for one lead
 *   bun run scripts/newsroom-attention.ts --packet <id> --write-packet
 *
 * READ-ONLY with respect to editorial content: it creates missing schema only,
 * never publishes, never accepts a review candidate and never edits a score.
 * The same functions back the /admin/newsroom "Needs attention" panel.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { createLocalD1 } from './d1-shim';
import { ensureSchema } from '../src/lib/db';
import {
  buildResearchPacket,
  formatAttentionReport,
  formatTopicsReport,
  newsroomAttention,
  selectEditorialTopics,
} from '../src/lib/newsroom-attention';

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};

const databasePath = value('--db') ?? process.env.DB_PATH ?? '.data/rottenpotato.db';
const limitRaw = Number(value('--limit') ?? '5');
const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 25) : 5;

const db = createLocalD1(databasePath);
await ensureSchema(db);

const packetId = value('--packet');
if (packetId) {
  const packet = await buildResearchPacket(db, packetId);
  if (!packet) {
    console.error(`No stored lead with id \"${packetId}\".`);
    process.exit(1);
  }
  if (has('--write-packet')) {
    await mkdir('.data/research-packets', { recursive: true });
    const path = `.data/research-packets/${packet.item.id}.md`;
    await writeFile(path, packet.markdown, 'utf8');
    console.error(`Packet written to ${path}`);
  }
  console.log(has('--json') ? JSON.stringify(packet, null, 2) : packet.markdown);
  process.exit(0);
}

const summary = await newsroomAttention(db);
const topics = has('--topics') || has('--json') ? await selectEditorialTopics(db, { limit }) : [];
if (has('--json')) {
  console.log(JSON.stringify({ ...summary, topics }, null, 2));
} else {
  console.log(formatAttentionReport(summary));
  if (has('--topics')) console.log(formatTopicsReport(topics));
}
