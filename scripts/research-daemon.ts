import { appendFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { ensureSchema, one } from '../src/lib/db';
import { buildDrafts, runNewsroom, newsroomStatus } from '../src/lib/newsroom';
import { runDiscovery } from '../src/lib/discovery';
import { dueSources, sourceHealth } from '../src/lib/scheduler';
import { newsroomAttention, saveDaemonHeartbeat } from '../src/lib/newsroom-attention';
import { createLocalD1 } from './d1-shim';

/**
 * Owner-controlled research and editorial worker.
 *
 * This runs on the owner's own machine. The hosting plan has no cron, so
 * "scheduled" means: an operating-system task starts this worker on an
 * interval, and the worker runs a bounded number of cycles, writes a log and a
 * heartbeat, and exits.
 *
 * It never publishes an article, never sends an email and never places an
 * order. The strongest thing it can do is queue a draft that a person must
 * approve.
 *
 * Usage:
 *   bun run scripts/research-daemon.ts                                   one dry cycle
 *   bun run scripts/research-daemon.ts --cycles 3 --interval 5 --dry-run
 *   bun run scripts/research-daemon.ts --live --steps newsroom,scores,reviews
 *   bun run scripts/research-daemon.ts --status                           print the heartbeat
 *   bun run scripts/research-daemon.ts --attention                        print the human-attention queues
 *
 * Flags:
 *   --cycles N        cycles to run. Default 1. 0 means unlimited, which then
 *                     requires --max-hours (default 6) as a hard stop.
 *   --interval S      seconds between cycles. Default 900 (15 minutes).
 *   --jitter S        random 0..S seconds added to each wait. Default 30.
 *   --budget MS       per-step time budget. Default 90000.
 *   --dry-run         default; nothing is written to news_items or articles.
 *   --live            write new items; still never publishes.
 *   --steps a,b,c     newsroom,discovery,drafts,health,reviews,scores,catalog,media,summary.
 *                     Default: newsroom,discovery,health,summary.
 *   --newsroom-limit  feeds per cycle. Default 4.
 *   --max-hours H     hard wall-clock stop. Default 6.
 *   --lock PATH       lock file. Default .data/daemon.lock.
 *   --log DIR         log and heartbeat directory. Default .data/logs.
 *   --quiet           do not echo lines to stdout.
 *
 * Exit codes: 0 ok, 3 another worker holds the lock, 4 a step failed after
 * its retries, 5 the run hit its wall-clock limit.
 */

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const numberValue = (flag: string, fallback: number): number => {
  const raw = value(flag);
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

type StepName = 'newsroom' | 'discovery' | 'drafts' | 'health' | 'reviews' | 'scores' | 'catalog' | 'media' | 'summary';

const ALL_STEPS: StepName[] = ['newsroom', 'discovery', 'drafts', 'health', 'reviews', 'scores', 'catalog', 'media', 'summary'];
const DEFAULT_STEPS: StepName[] = ['newsroom', 'discovery', 'health', 'summary'];

function parseSteps(): StepName[] {
  const raw = value('--steps');
  if (!raw) return DEFAULT_STEPS;
  const requested = raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  const unknown = requested.filter((part) => !ALL_STEPS.includes(part as StepName));
  if (unknown.length > 0) {
    console.error(`Unknown step(s): ${unknown.join(', ')}. Use ${ALL_STEPS.join(', ')}.`);
    process.exit(2);
  }
  return ALL_STEPS.filter((step) => requested.includes(step));
}

const live = has('--live');
const dryRun = !live;
const quiet = has('--quiet');
const steps = parseSteps();
const cyclesRequested = Math.floor(numberValue('--cycles', 1));
const unlimited = cyclesRequested === 0;
const intervalSeconds = Math.max(1, numberValue('--interval', 900));
// Jitter must not swamp a short interval: 5s between cycles means 0-5s of jitter.
const jitterSeconds = Math.max(0, Math.min(numberValue('--jitter', 30), intervalSeconds));
const stepBudgetMs = Math.max(5_000, numberValue('--budget', 90_000));
const newsroomLimit = Math.max(1, Math.min(12, numberValue('--newsroom-limit', 4)));
const maxHours = Math.max(0.05, numberValue('--max-hours', 6));
const lockPath = value('--lock') ?? '.data/daemon.lock';
const logDir = value('--log') ?? '.data/logs';
const databasePath = process.env.DB_PATH ?? '.data/rottenpotato.db';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface CycleResult {
  cycle: number;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  mode: 'dry-run' | 'live';
  steps: { step: StepName; status: 'ok' | 'skipped' | 'failed' | 'timeout'; durationMs: number; detail: string; attempts?: number }[];
  counts: {
    newsroomFound: number;
    newsroomNew: number;
    newsroomDuplicate: number;
    drafts: number;
    sourcesDue: number;
    sourcesFailing: number;
    publishedArticles: number;
    pendingArticles: number;
    failedJobs: number;
  };
  ok: boolean;
  error: string | null;
}

interface Heartbeat {
  pid: number;
  mode: 'dry-run' | 'live';
  database: string;
  steps: StepName[];
  intervalSeconds: number;
  startedAt: string;
  updatedAt: string;
  cyclesCompleted: number;
  cyclesRequested: number | 'unlimited';
  consecutiveFailedCycles?: number;
  lastCycle: CycleResult | null;
  nextRunAt: string | null;
  lastOutcome: 'ok' | 'failed' | 'running' | 'stopped';
  lastError: string | null;
}

let heartbeat: Heartbeat | null = null;
let heartbeatDb: ReturnType<typeof createLocalD1> | null = null;
let stopping = false;
let heartbeatPath = join(logDir, 'daemon-status.json');

async function writeHeartbeat(patch: Partial<Heartbeat> = {}): Promise<void> {
  const merged = { ...(heartbeat ?? ({} as Heartbeat)), ...patch, updatedAt: new Date().toISOString() };
  if (!merged.pid) return;
  heartbeat = merged;
  await writeFile(heartbeatPath, `${JSON.stringify(heartbeat, null, 2)}\n`, 'utf8');
  // Also store the heartbeat in the database so /admin/newsroom can show it
  // from a Worker deployment, which cannot read the local logs directory.
  if (heartbeatDb) await saveDaemonHeartbeat(heartbeatDb, heartbeat);
}

if (has('--attention')) {
  const db = createLocalD1(databasePath);
  await ensureSchema(db);
  const summary = await newsroomAttention(db);
  if (has('--json')) console.log(JSON.stringify(summary, null, 2));
  else {
    const items = summary.items;
    console.log(`Open items: ${summary.counts.items.total} (high ${summary.counts.items.high}, medium ${summary.counts.items.medium}, low ${summary.counts.items.low})`);
    for (const item of items) console.log(`[${item.severity.toUpperCase()}] (${item.area}) ${item.title} — ${item.detail}`);
    if (items.length === 0) console.log('Nothing needs a human right now.');
  }
  process.exit(0);
}

if (has('--report-only')) {
  const db = createLocalD1(databasePath);
  await ensureSchema(db);
  console.log(await dailyReport(db));
  process.exit(0);
}

if (has('--status')) {
  try {
    const raw = await readFile(join(logDir, 'daemon-status.json'), 'utf8');
    console.log(raw.trim());
  } catch {
    console.log(`No heartbeat at ${join(logDir, 'daemon-status.json')}. The worker has not run yet.`);
  }
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Lock: one worker per database
// ---------------------------------------------------------------------------

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function acquireLock(): Promise<boolean> {
  try {
    const raw = await readFile(lockPath, 'utf8');
    const existing = JSON.parse(raw) as { pid: number; startedAt: string };
    if (existing.pid && pidAlive(existing.pid)) {
      console.error(
        `Another worker is running (pid ${existing.pid}, started ${existing.startedAt}). ` +
          `Stop it, or delete ${lockPath} if you are sure it is dead.`,
      );
      return false;
    }
    console.error(`Taking over a stale lock from pid ${existing.pid ?? 'unknown'}.`);
  } catch {
    /* no lock, good */
  }
  await mkdir(dirname(lockPath), { recursive: true });
  await writeFile(lockPath, `${JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString(), database: databasePath })}\n`, 'utf8');
  return true;
}

async function releaseLock(): Promise<void> {
  try {
    const raw = await readFile(lockPath, 'utf8');
    const holder = JSON.parse(raw) as { pid?: number };
    if (holder.pid === process.pid) await rm(lockPath, { force: true });
  } catch {
    /* already gone */
  }
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

interface StepContext {
  db: ReturnType<typeof createLocalD1>;
  deadline: number;
}

async function count(db: StepContext['db'], sql: string, params: unknown[] = []): Promise<number> {
  try {
    // Use the first column whatever it is called: SELECT COUNT(*) has no alias.
    const row = await one<Record<string, number>>(db, sql, params);
    return Number(row ? Object.values(row)[0] ?? 0 : 0);
  } catch {
    return 0;
  }
}

async function timed<T>(work: (ctx: StepContext) => Promise<T>, ctx: StepContext): Promise<{ value: T | null; timedOut: boolean; durationMs: number }> {
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), Math.max(1_000, ctx.deadline - Date.now()));
  });
  const result = await Promise.race([work(ctx), timeout]);
  if (timer) clearTimeout(timer);
  return { value: result, timedOut: result === null && Date.now() >= ctx.deadline, durationMs: Date.now() - started };
}

/** Run one CLI script as a child process and fold its exit code into a detail line. */
async function runScript(script: string, extra: string[], ctx: StepContext): Promise<{ ok: boolean; detail: string; durationMs: number }> {
  const started = Date.now();
  const proc = Bun.spawn([process.execPath, 'run', script, ...extra], {
    cwd: process.cwd(),
    env: { ...process.env, DB_PATH: databasePath },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const remaining = Math.max(1_000, ctx.deadline - Date.now());
  const timer = setTimeout(() => {
    try {
      proc.kill();
    } catch {
      /* already gone */
    }
  }, remaining);
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  clearTimeout(timer);
  const tail = `${stdout}\n${stderr}`
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-1)[0];
  return {
    ok: code === 0,
    detail: `${script} exit ${code}${tail ? ` · ${tail.slice(0, 160)}` : ''}`,
    durationMs: Date.now() - started,
  };
}

async function stepNewsroom(ctx: StepContext): Promise<string> {
  const result = await runNewsroom(ctx.db, { dryRun, limit: newsroomLimit, perSource: 20, delayMs: 120 });
  return `${dryRun ? 'dry run' : 'live'} · ${result.sourcesRun} feed(s) · found ${result.itemsFound} · new ${result.itemsNew} · duplicate ${result.itemsDuplicate}`;
}

async function stepDiscovery(ctx: StepContext): Promise<string> {
  const result = await runDiscovery(ctx.db, {
    dryRun,
    perSource: 12,
    maxSources: 10,
    includeGithub: true,
    maxGithubSources: 3,
    delayMs: 60,
    githubDelayMs: 200,
  });
  return `${dryRun ? 'dry run' : 'live'} · ${result.sourcesRun} source(s) · found ${result.itemsFound} · new ${result.itemsNew} · duplicate ${result.itemsDuplicate} · stored ${result.itemsStored} · rejected ${result.rejectedFreshness} stale / ${result.rejectedRelevance} off-topic`;
}

async function stepDrafts(ctx: StepContext): Promise<string> {
  const drafts = await buildDrafts(ctx.db, { dryRun, limit: 8 });
  const names = drafts.slice(0, 3).map((draft) => draft.slug).join(', ');
  return `${dryRun ? 'dry run' : 'live'} · ${drafts.length} draft(s) prepared${names ? ` · ${names}` : ''} · nothing published`;
}

async function stepHealth(ctx: StepContext): Promise<string> {
  const [health, due] = await Promise.all([sourceHealth(ctx.db), dueSources(ctx.db)]);
  const failing = health.filter((row) => row.enabled && row.consecutiveFailures > 0);
  return `${health.filter((row) => row.enabled).length} enabled · ${due.length} due · ${failing.length} failing${failing.length ? ` (${failing.map((row) => row.slug).slice(0, 3).join(', ')})` : ''}`;
}

async function stepReviews(ctx: StepContext): Promise<string> {
  const extra = dryRun ? [] : ['--live', '--accept'];
  const result = await runScript('scripts/harvest-reviews.ts', extra, ctx);
  return result.detail;
}

async function stepScores(ctx: StepContext): Promise<string> {
  const result = await runScript('scripts/verify-scores.ts', dryRun ? [] : ['--fix'], ctx);
  return result.detail;
}

async function stepCatalog(ctx: StepContext): Promise<string> {
  const result = await runScript('scripts/add-products.ts', dryRun ? ['--dry-run'] : [], ctx);
  return result.detail;
}

async function stepMedia(ctx: StepContext): Promise<string> {
  if (dryRun) return 'skipped: media acquisition needs --live and an owner review of every image';
  const result = await runScript('scripts/acquire-media.ts', ['--live'], ctx);
  return result.detail;
}

async function dailyReport(db: StepContext['db']): Promise<string> {
  const [status, due, products, rated, provisional, unrated, reviews, published, drafts, failedJobs, items, stored, subscribers, issues, benchmarks] = await Promise.all([
    newsroomStatus(db).catch(() => null),
    dueSources(db).catch(() => []),
    count(db, 'SELECT COUNT(*) FROM products WHERE is_demo = 0'),
    count(db, "SELECT COUNT(*) FROM products WHERE is_demo = 0 AND score_status = 'rated'"),
    count(db, "SELECT COUNT(*) FROM products WHERE is_demo = 0 AND score_status = 'provisional'"),
    count(db, "SELECT COUNT(*) FROM products WHERE is_demo = 0 AND score_status = 'unrated'"),
    count(db, "SELECT COUNT(*) FROM reviews WHERE is_demo = 0 AND status = 'accepted'"),
    count(db, "SELECT COUNT(*) FROM articles WHERE status = 'published' AND is_demo = 0"),
    count(db, "SELECT COUNT(*) FROM articles WHERE status IN ('draft','in_review','scheduled')"),
    count(db, "SELECT COUNT(*) FROM ingestion_jobs WHERE status = 'failed'"),
    count(db, 'SELECT COUNT(*) FROM news_items'),
    count(db, 'SELECT COUNT(*) FROM news_items WHERE status = \'new\''),
    count(db, 'SELECT COUNT(*) FROM newsletter_subscribers WHERE status = \'subscribed\''),
    count(db, 'SELECT COUNT(*) FROM newsletter_issues'),
    count(db, 'SELECT COUNT(*) FROM benchmarks WHERE is_demo = 0'),
  ]);
  const attention = await newsroomAttention(db).catch(() => null);
  const attentionItems = attention ? attention.items.slice(0, 8) : [];
  const lines = [
    '# The Rotten Potato — daily operational report',
    '',
    `Generated: ${new Date().toISOString()}`,
    `Database: ${databasePath}`,
    '',
    '## Inventory',
    `- Products (real): ${products} · rated ${rated} · provisional ${provisional} · unrated ${unrated}`,
    `- Accepted independent reviews: ${reviews}`,
    `- Published articles: ${published} · awaiting an editor: ${drafts}`,
    `- News items stored: ${items} (unused ${status?.items.new ?? stored})`,
    `- Sources due: ${due.length} · failed ingestion jobs: ${failedJobs}`,
    `- Newsletter subscribers (subscribed): ${subscribers} · issue drafts: ${issues} · delivery: blocked (no provider)`,
    `- Original benchmark rows: ${benchmarks}`,
    '',
    '## Needs attention',
    ...(attentionItems.length > 0
      ? attentionItems.map((item) => `- [${item.severity.toUpperCase()}] (${item.area}) ${item.title} — ${item.detail}`)
      : ['- Nothing in the stored queues needs a human right now.']),
    '',
    '## Notes',
    '- This report is written by the owner-machine daemon. Nothing is published or sent by automation.',
    '- No page-view, subscriber-open or click metrics exist because the site does not track them.',
    '',
  ];
  return lines.join('\n');
}

async function stepSummary(ctx: StepContext): Promise<string> {
  const status = await newsroomStatus(ctx.db);
  const [due, failedJobs, pending, published] = await Promise.all([
    dueSources(ctx.db),
    count(ctx.db, "SELECT COUNT(*) FROM ingestion_jobs WHERE status = 'failed'"),
    count(ctx.db, "SELECT COUNT(*) FROM articles WHERE status IN ('draft','in_review','scheduled')"),
    count(ctx.db, "SELECT COUNT(*) FROM articles WHERE status = 'published' AND is_demo = 0"),
  ]);
  try {
    const reportDir = join('.data', 'logs', 'reports');
    await mkdir(reportDir, { recursive: true });
    const reportPath = join(reportDir, `daily-${new Date().toISOString().slice(0, 10)}.md`);
    await writeFile(reportPath, await dailyReport(ctx.db), 'utf8');
  } catch {
    /* a report write must not fail the cycle */
  }
  const attention = await newsroomAttention(ctx.db).catch(() => null);
  return `items ${status.items.total} (unused ${status.items.new}) · drafts ${pending} · published ${published} · due ${due.length} · failed jobs ${failedJobs} · attention ${attention?.counts.items.high ?? 0} high / ${attention?.counts.items.medium ?? 0} medium · report written`;
}

/** Two attempts with a short backoff. A failing feed is normal; a crash is not. */
async function runStepSafely(step: StepName, ctx: StepContext): Promise<CycleResult['steps'][number]> {
  const started = Date.now();
  const runners: Record<StepName, (context: StepContext) => Promise<string>> = {
    newsroom: stepNewsroom,
    discovery: stepDiscovery,
    drafts: stepDrafts,
    health: stepHealth,
    reviews: stepReviews,
    scores: stepScores,
    catalog: stepCatalog,
    media: stepMedia,
    summary: stepSummary,
  };
  let lastError: unknown = null;
  let attempts = 0;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    attempts = attempt;
    try {
      const outcome = await timed(runners[step], ctx);
      if (outcome.timedOut) {
        return { step, status: 'timeout', durationMs: outcome.durationMs, detail: `budget of ${stepBudgetMs}ms ran out`, attempts };
      }
      if (outcome.value === null) {
        return { step, status: 'timeout', durationMs: outcome.durationMs, detail: `budget of ${stepBudgetMs}ms ran out`, attempts };
      }
      const detail = String(outcome.value);
      if (detail.startsWith('skipped')) return { step, status: 'skipped', durationMs: outcome.durationMs, detail, attempts };
      return { step, status: 'ok', durationMs: outcome.durationMs, detail, attempts };
    } catch (error) {
      lastError = error;
      if (attempt === 1) await sleep(1_500);
    }
  }
  return {
    step,
    status: 'failed',
    durationMs: Date.now() - started,
    detail: `${attemptsLabel()} · ${(lastError instanceof Error ? lastError.message : String(lastError)).slice(0, 200)}`,
    attempts,
  };
}

function attemptsLabel(): string {
  return 'failed after 2 attempts';
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------

async function main(): Promise<number> {
  await mkdir(logDir, { recursive: true });
  const logPath = join(logDir, `daemon-${new Date().toISOString().slice(0, 10)}.jsonl`);

  const emit = async (line: Record<string, unknown>, echo = true): Promise<void> => {
    await appendFile(logPath, `${JSON.stringify(line)}\n`, 'utf8');
    if (echo && !quiet) {
      const label = line.step ? `${line.kind} ${line.step}` : String(line.kind);
      console.log(`[${line.at ?? new Date().toISOString()}] ${label} · ${line.message ?? ''}`);
    }
  };

  if (!(await acquireLock())) return 3;

  heartbeatPath = join(logDir, 'daemon-status.json');
  // Read the previous heartbeat before overwriting it: a failed previous cycle
  // is recovered by starting a fresh bounded cycle, and the failure streak is
  // carried forward so the dashboard can show a repeated problem.
  let previousHeartbeat: Partial<Heartbeat> | null = null;
  try {
    previousHeartbeat = JSON.parse(await readFile(heartbeatPath, 'utf8')) as Partial<Heartbeat>;
  } catch {
    previousHeartbeat = null;
  }
  const db = createLocalD1(databasePath);
  await ensureSchema(db);
  heartbeatDb = db;

  await writeHeartbeat({
    pid: process.pid,
    mode: dryRun ? 'dry-run' : 'live',
    database: databasePath,
    steps,
    intervalSeconds,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    cyclesCompleted: 0,
    cyclesRequested: unlimited ? 'unlimited' : cyclesRequested,
    consecutiveFailedCycles: previousHeartbeat?.lastOutcome === 'failed' ? (previousHeartbeat.consecutiveFailedCycles ?? 1) : 0,
    lastCycle: null,
    nextRunAt: null,
    lastOutcome: 'running',
    lastError: null,
  });

  const wait = (seconds: number) => (stopping ? Promise.resolve() : sleep(seconds * 1000));

  // A lock that survives a crash is worse than no lock: note the file age.
  const lockAgeMs = await stat(lockPath)
    .then((info) => Date.now() - info.mtimeMs)
    .catch(() => 0);

  await emit(
    {
      kind: 'start',
      at: new Date().toISOString(),
      message: `${dryRun ? 'dry run' : 'LIVE'} · steps ${steps.join(',')} · cycles ${unlimited ? 'unlimited' : cyclesRequested} · interval ${intervalSeconds}s · lock age ${Math.round(lockAgeMs / 1000)}s`,
    },
    true,
  );

  if (previousHeartbeat?.lastOutcome === 'failed') {
    await emit({
      kind: 'recovery',
      at: new Date().toISOString(),
      message: `previous run ended failed (${previousHeartbeat.lastError ?? 'no error recorded'}); starting a fresh bounded cycle`,
    });
  }

  const hardStop = Date.now() + maxHours * 3_600_000;
  let completed = 0;
  let failures = 0;
  let consecutiveFailedCycles = previousHeartbeat?.lastOutcome === 'failed' ? (previousHeartbeat.consecutiveFailedCycles ?? 1) : 0;

  for (let cycle = 1; unlimited ? !stopping : cycle <= cyclesRequested; cycle += 1) {
    if (Date.now() > hardStop) {
      await emit({ kind: 'hard-stop', at: new Date().toISOString(), message: `wall-clock limit of ${maxHours}h reached` });
      await writeHeartbeat({ lastOutcome: 'stopped', nextRunAt: null });
      break;
    }
    if (stopping) break;

    const startedAt = new Date().toISOString();
    const startedMs = Date.now();
    const results: CycleResult['steps'] = [];

    await writeHeartbeat({ lastOutcome: 'running', nextRunAt: null });

    for (const step of steps) {
      if (stopping) break;
      if (Date.now() > startedMs + stepBudgetMs * steps.length) {
        results.push({ step, status: 'skipped', durationMs: 0, detail: 'cycle budget spent' });
        continue;
      }
      const result = await runStepSafely(step, { db, deadline: Date.now() + stepBudgetMs });
      results.push(result);
      await emit({
        kind: 'step',
        at: new Date().toISOString(),
        cycle,
        step,
        status: result.status,
        durationMs: result.durationMs,
        message: result.detail,
      });
      await writeHeartbeat({ lastOutcome: 'running', lastError: result.status === 'failed' ? result.detail : null });
    }

    const counts = await readCounts(db);
    const ok = results.every((result) => result.status === 'ok' || result.status === 'skipped');
    if (!ok) failures += 1;
    consecutiveFailedCycles = ok ? 0 : consecutiveFailedCycles + 1;
    completed += 1;

    const record: CycleResult = {
      cycle,
      startedAt,
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - startedMs,
      mode: dryRun ? 'dry-run' : 'live',
      steps: results,
      counts,
      ok,
      error: ok ? null : results.find((result) => result.status === 'failed')?.detail ?? 'a step timed out',
    };

    await emit({
      kind: 'summary',
      at: record.finishedAt,
      cycle,
      ok,
      message: `found ${counts.newsroomFound} · unused ${counts.newsroomNew} · drafts ${counts.drafts} · due ${counts.sourcesDue} · published ${counts.publishedArticles} · failures ${failures}`,
      counts,
    });

    const nextRunAt = cycle === cyclesRequested && !unlimited ? null : new Date(Date.now() + intervalSeconds * 1000).toISOString();
    await writeHeartbeat({
      cyclesCompleted: completed,
      consecutiveFailedCycles,
      lastCycle: record,
      lastOutcome: ok ? 'ok' : 'failed',
      lastError: record.error,
      nextRunAt,
    });

    if (cycle === cyclesRequested && !unlimited) break;
    if (stopping) break;

    const extraJitter = jitterSeconds > 0 ? Math.floor(Math.random() * jitterSeconds) : 0;
    if (intervalSeconds + extraJitter > 0) {
      await emit({ kind: 'wait', at: new Date().toISOString(), message: `${intervalSeconds + extraJitter}s until the next cycle` }, true);
      await wait(intervalSeconds + extraJitter);
    }
  }

  await writeHeartbeat({ lastOutcome: stopping ? 'stopped' : failures > 0 ? 'failed' : 'ok', nextRunAt: null });
  await emit({
    kind: 'stop',
    at: new Date().toISOString(),
    message: `${completed} cycle(s) completed, ${failures} cycle(s) with a failure, ${stopping ? 'stopped on signal' : 'finished'}`,
  });
  await releaseLock();
  return failures > 0 ? 4 : 0;
}

async function readCounts(db: ReturnType<typeof createLocalD1>): Promise<CycleResult['counts']> {
  const status = await newsroomStatus(db).catch(() => null);
  const [sourcesDue, failing, published, pending, failedJobs] = await Promise.all([
    dueSources(db).then((rows) => rows.length).catch(() => 0),
    count(db, 'SELECT COUNT(*) FROM sources WHERE enabled = 1 AND consecutive_failures > 0'),
    count(db, "SELECT COUNT(*) FROM articles WHERE status = 'published' AND is_demo = 0"),
    count(db, "SELECT COUNT(*) FROM articles WHERE status IN ('draft','in_review','scheduled')"),
    count(db, "SELECT COUNT(*) FROM ingestion_jobs WHERE status = 'failed'"),
  ]);
  return {
    newsroomFound: status?.items.total ?? 0,
    newsroomNew: status?.items.new ?? 0,
    newsroomDuplicate: status?.items.duplicate ?? 0,
    drafts: pending,
    sourcesDue,
    sourcesFailing: failing,
    publishedArticles: published,
    pendingArticles: pending,
    failedJobs,
  };
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stopping = true;
    if (!quiet) console.log(`\n${signal} received. Finishing the current step, then stopping.`);
  });
}

const code = await main();
process.exit(code);
