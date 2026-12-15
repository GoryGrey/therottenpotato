import { mkdir, writeFile } from 'node:fs/promises';
import { ensureSchema, all } from '../src/lib/db';
import {
  NEWSLETTER,
  composeWeeklyIssue,
  ensureNewsletterSchema,
  formatWeekRange,
  getIssue,
  getSubscriberByEmail,
  getSubscriberByToken,
  listIssues,
  listSubscribers,
  newsletterStatus,
  previousCompleteWeek,
  renderIssueHtml,
  subscriberCounts,
  unsubscribeByEmail,
  unsubscribeByToken,
} from '../src/lib/newsletter';
import { createLocalD1 } from './d1-shim';

/**
 * Get the Dirt. operator CLI.
 *
 *   bun run scripts/newsletter.ts --status
 *   bun run scripts/newsletter.ts --compose-week [--week-start YYYY-MM-DD --week-end YYYY-MM-DD] [--live]
 *   bun run scripts/newsletter.ts --list-issues
 *   bun run scripts/newsletter.ts --preview <issue-id>
 *   bun run scripts/newsletter.ts --subscribers [--status subscribed]
 *   bun run scripts/newsletter.ts --unsubscribe <email|token> [--live]
 *   bun run scripts/newsletter.ts --export-subscribers .data/subscribers.csv [--live]
 *
 * Dry run is the default for anything that writes. There is no send command:
 * no email provider is connected, and nothing in this tool can send a message.
 */

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};

const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';

function csvCell(input: string): string {
  if (/[",\r\n]/.test(input)) return `"${input.replace(/"/g, '""')}"`;
  return input;
}

async function main(): Promise<void> {
  await mkdir('.data', { recursive: true });
  const db = createLocalD1(databasePath);
  await ensureSchema(db);
  await ensureNewsletterSchema(db);
  const dryRun = !has('--live');

  if (has('--status')) {
    const status = await newsletterStatus(db);
    console.log(`Newsletter: ${NEWSLETTER.name}`);
    console.log(`Database: ${databasePath}`);
    console.log(`Subscribers: ${status.counts.subscribed} subscribed, ${status.counts.unsubscribed} unsubscribed, ${status.counts.total} records`);
    console.log(`Issues: ${status.issues.draft} draft, ${status.issues.ready} ready, ${status.issues.published} published`);
    console.log(`Delivery: ${status.delivery} — no provider connected, nothing sent (${status.sent}).`);
    return;
  }

  if (has('--compose-week')) {
    const fallback = previousCompleteWeek();
    const weekStart = value('--week-start') ?? fallback.weekStart;
    const weekEnd = value('--week-end') ?? fallback.weekEnd;
    const origin = value('--origin') ?? '';
    const preparedBy = value('--prepared-by') ?? 'The Rotten Potato Editorial Desk';
    console.log(`Composing Get the Dirt. for ${formatWeekRange(weekStart, weekEnd)} (${dryRun ? 'dry run: nothing stored' : 'live: draft issue stored'}).`);
    const result = await composeWeeklyIssue(db, { weekStart, weekEnd, origin, preparedBy, dryRun });
    console.log(
      `Items: ${result.counts.articles} article(s), ${result.counts.reviews} review(s), ${result.counts.scores} score update(s).`,
    );
    if (dryRun) {
      console.log(`\nWould ${result.created ? 'create' : result.updated ? 'update' : 'skip'} issue ${result.issue.slug} (${result.issue.status}).`);
      console.log(`Title: ${result.issue.title}`);
      console.log(`Subject: ${result.issue.subject}`);
      console.log(`\n--- preview ---\n${result.issue.body_md.slice(0, 1200)}${result.issue.body_md.length > 1200 ? '\n…' : ''}`);
      console.log('Dry run: re-run with --live to store the draft.');
      return;
    }
    if (result.skippedReason) {
      console.log(result.skippedReason);
      return;
    }
    console.log(`Issue ${result.issue.id}: ${result.issue.slug} (${result.issue.status})`);
    console.log(`Preview in studio: /admin/newsletter/issues/${result.issue.id}`);
    return;
  }

  if (has('--list-issues')) {
    const issues = await listIssues(db, value('--status') as 'draft' | 'ready' | 'published' | undefined);
    if (issues.length === 0) {
      console.log('No issues prepared yet. Run --compose-week --live after a week with published work.');
      return;
    }
    for (const issue of issues) {
      console.log(`${issue.status.padEnd(9)} ${issue.slug.padEnd(28)} ${issue.week_start ?? '—'}…${issue.week_end ?? '—'}  ${issue.title}`);
      console.log(`  id=${issue.id} updated=${issue.updated_at}`);
    }
    return;
  }

  if (has('--preview')) {
    const id = value('--preview');
    if (!id) {
      console.error('Use --preview <issue-id>.');
      process.exitCode = 2;
      return;
    }
    const issue = await getIssue(db, id);
    if (!issue) {
      console.error(`No issue with id ${id}.`);
      process.exitCode = 1;
      return;
    }
    console.log(`${issue.title} [${issue.status}]`);
    console.log(`Subject: ${issue.subject ?? '—'}`);
    console.log(`Preheader: ${issue.preheader ?? '—'}`);
    console.log(`Week: ${issue.week_start ?? '—'} to ${issue.week_end ?? '—'}`);
    console.log(`\n--- Markdown ---\n${issue.body_md}`);
    console.log(`--- HTML length: ${renderIssueHtml(issue).value.length} chars ---`);
    return;
  }

  if (has('--subscribers')) {
    const statusRaw = value('--status');
    const status = statusRaw === 'subscribed' || statusRaw === 'unsubscribed' ? statusRaw : 'all';
    const rows = await listSubscribers(db, { status, query: value('--q'), limit: 500 });
    const counts = await subscriberCounts(db);
    console.log(`Subscribers: ${counts.subscribed} subscribed, ${counts.unsubscribed} unsubscribed, ${counts.total} records.`);
    for (const row of rows) {
      console.log(`${row.status.padEnd(12)} ${row.email.padEnd(36)} consent=${row.consent_at} source=${row.source ?? '—'} token=${row.token.slice(0, 8)}…`);
    }
    return;
  }

  if (has('--unsubscribe')) {
    const target = (value('--unsubscribe') ?? '').trim();
    if (!target) {
      console.error('Use --unsubscribe <email or token>.');
      process.exitCode = 2;
      return;
    }
    const isToken = /^[a-f0-9]{16,64}$/.test(target);
    const subscriber = isToken ? await getSubscriberByToken(db, target) : await getSubscriberByEmail(db, target);
    if (!subscriber) {
      console.error('No subscriber matched that email address or token.');
      process.exitCode = 1;
      return;
    }
    console.log(`Match: ${subscriber.email} (${subscriber.status}), consent ${subscriber.consent_at}.`);
    if (subscriber.status === 'unsubscribed') {
      console.log('Already unsubscribed. Nothing to do.');
      return;
    }
    if (dryRun) {
      console.log('Dry run: re-run with --live to mark this record unsubscribed.');
      return;
    }
    const result = isToken ? await unsubscribeByToken(db, target) : await unsubscribeByEmail(db, target);
    if (!result.ok) {
      console.error(result.error);
      process.exitCode = 1;
      return;
    }
    console.log(`Unsubscribed ${result.subscriber.email}. Nothing was sent.`);
    return;
  }

  if (has('--export-subscribers')) {
    const file = value('--export-subscribers');
    if (!file || file.startsWith('--')) {
      console.error('Use --export-subscribers <file.csv>.');
      process.exitCode = 2;
      return;
    }
    const rows = await listSubscribers(db, { status: 'subscribed', limit: 1000 });
    if (dryRun) {
      console.log(`Dry run: would export ${rows.length} subscribed address(es) to ${file}. Re-run with --live to write the file.`);
      console.log('An export contains personal data. Store it only where the privacy policy allows, and delete it when done.');
      return;
    }
    const lines = ['email,status,consent_version,consent_at,source,unsubscribe_token'];
    for (const row of rows) {
      lines.push(
        [row.email, row.status, row.consent_version, row.consent_at, row.source ?? '', row.token].map(csvCell).join(','),
      );
    }
    await writeFile(file, lines.join('\n') + '\n', 'utf8');
    console.log(`Exported ${rows.length} subscribed address(es) to ${file}.`);
    return;
  }

  if (has('--check')) {
    const rows = await all<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM newsletter_subscribers');
    console.log(`Newsletter tables present. ${Number(rows[0]?.n ?? 0)} subscriber record(s). Delivery is blocked: no provider.`);
    return;
  }

  console.log(`Get the Dirt. — newsletter tools for ${databasePath}

  --status                          counts, issue states, delivery blocker
  --compose-week                    build a weekly draft (dry run by default)
      --week-start YYYY-MM-DD       start of the window
      --week-end YYYY-MM-DD         end of the window (inclusive)
      --origin https://…            absolute site origin for links in the draft
      --live                        store the draft issue
  --list-issues                     prepared issues
  --preview <issue-id>              print an issue's Markdown and HTML size
  --subscribers [--status …]        list records (includes unsubscribe tokens)
  --unsubscribe <email|token>       unsubscribe a record (dry run by default)
  --export-subscribers <file.csv>   export subscribed records (dry run by default)
  --check                           confirm the tables exist

There is no send command. Delivery is blocked: no email provider is connected.`);
}

try {
  await main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (/locked|busy/i.test(message)) {
    console.error('The database is locked by another process. Wait a moment and retry.');
  }
  console.error(message);
  process.exitCode = 1;
}
