import type { D1Database } from './d1';
import { all, exec } from './db';
import { ensurePhase2Schema } from './schema';
import {
  FETCH_PERMITTED,
  adapterFor,
  runIngestion,
  type ResearchSource,
  type RunResult,
} from './ingest';

/**
 * Scheduler for the research pipeline.
 *
 * Cloudflare Workers has no cron trigger on the free plan and Freebuff Sites
 * exposes no scheduled execution, so "scheduling" is explicit and portable:
 * every source carries a next_run_at, and a sweep (started by the local worker
 * or an authenticated external trigger) runs the sources that are due. A total
 * time budget keeps one sweep inside a request's CPU and wall-clock limits; the
 * rest stay due for the next sweep.
 */

export const DEFAULT_BUDGET_MS = 60_000;

export interface SweepOptions {
  dryRun?: boolean;
  now?: Date;
  fetchImpl?: typeof fetch;
  maxSources?: number;
  budgetMs?: number;
  triggeredBy?: string;
}

export interface SweepResult {
  sweepId: string;
  startedAt: string;
  finishedAt: string;
  dryRun: boolean;
  sourcesDue: number;
  sourcesRun: number;
  /** Sources left due because the time budget ran out. */
  deferred: number;
  status: 'complete' | 'completed_with_failures' | 'budget_exhausted' | 'failed';
  budgetMs: number;
  results: RunResult[];
  error: string | null;
}

export interface SourceHealth {
  slug: string;
  name: string;
  kind: string;
  enabled: boolean;
  permission: string;
  adapter: string | null;
  reliability: number;
  lastCheckedAt: string | null;
  lastStatus: string | null;
  lastItemCount: number;
  lastError: string | null;
  consecutiveFailures: number;
  nextRunAt: string | null;
  successCount: number;
  failureCount: number;
  successRate: number | null;
  staleHours: number | null;
  due: boolean;
}

/** A source is runnable when enabled, permitted and has an adapter. */
export function isRunnable(source: ResearchSource): boolean {
  const adapter = adapterFor(source);
  if (!adapter) return false;
  if (!FETCH_PERMITTED.has(source.permission_status)) return false;
  if ((adapter.needsEndpoint ?? true) && !source.endpoint) return false;
  return true;
}

export async function dueSources(db: D1Database, now = new Date()): Promise<ResearchSource[]> {
  await ensurePhase2Schema(db);
  const rows = await all<ResearchSource>(
    db,
    `SELECT * FROM sources
     WHERE enabled = 1 AND (next_run_at IS NULL OR next_run_at <= ?)
     ORDER BY (next_run_at IS NULL) DESC, COALESCE(next_run_at, '') ASC, name ASC`,
    [now.toISOString()],
  );
  return rows.filter(isRunnable);
}

export async function runDue(db: D1Database, options: SweepOptions = {}): Promise<SweepResult> {
  const now = options.now ?? new Date();
  const dryRun = options.dryRun ?? true;
  const budgetMs = options.budgetMs ?? DEFAULT_BUDGET_MS;
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const sweepId = crypto.randomUUID();

  await ensurePhase2Schema(db);

  const due = await dueSources(db, now);
  const limit = Math.max(0, Math.min(options.maxSources ?? due.length, due.length));
  const planned = due.slice(0, limit);

  await exec(
    db,
    `INSERT INTO ingestion_sweeps (id, started_at, dry_run, sources_due, status, budget_ms)
     VALUES (?, ?, ?, ?, 'running', ?)`,
    [sweepId, startedAt, dryRun ? 1 : 0, due.length, budgetMs],
  );

  const results: RunResult[] = [];
  let status: SweepResult['status'] = 'complete';
  let deferred = 0;

  try {
    for (const source of planned) {
      if (Date.now() - startedAtMs >= budgetMs) {
        status = 'budget_exhausted';
        break;
      }
      let result: RunResult;
      try {
        result = await runIngestion(db, source, {
          dryRun,
          now,
          fetchImpl: options.fetchImpl,
          triggeredBy: options.triggeredBy ?? 'scheduler',
          budgetMs,
        });
      } catch (error) {
        // runIngestion is designed not to throw; this is belt and braces.
        result = {
          jobId: crypto.randomUUID(),
          status: 'failed',
          sourceSlug: source.slug,
          itemsFound: 0,
          itemsCreated: 0,
          itemsUpdated: 0,
          itemsLinked: 0,
          itemsSkipped: 0,
          versionsCreated: 0,
          notModified: false,
          adapter: null,
          error: error instanceof Error ? error.message : String(error),
          log: '',
        };
      }
      results.push(result);
    }

    // Anything due but not run (budget or maxSources) stays due for the next
    // sweep; report it so an operator can see the backlog.
    deferred = due.length - results.length;

    if (status === 'complete' && results.some((result) => result.status === 'failed')) {
      status = 'completed_with_failures';
    }
  } catch (error) {
    status = 'failed';
    const message = error instanceof Error ? error.message : String(error);
    await exec(
      db,
      'UPDATE ingestion_sweeps SET finished_at = ?, status = ?, error = ? WHERE id = ?',
      [new Date().toISOString(), status, message, sweepId],
    ).catch(() => undefined);
    return {
      sweepId,
      startedAt,
      finishedAt: new Date().toISOString(),
      dryRun,
      sourcesDue: due.length,
      sourcesRun: results.length,
      deferred,
      status,
      budgetMs,
      results,
      error: message,
    };
  }

  const finishedAt = new Date().toISOString();
  const summary = results.map((result) => ({
    source: result.sourceSlug,
    status: result.status,
    found: result.itemsFound,
    created: result.itemsCreated,
    duplicate: result.itemsUpdated,
    versions: result.versionsCreated,
    notModified: result.notModified,
    error: result.error,
  }));

  await exec(
    db,
    `UPDATE ingestion_sweeps SET finished_at = ?, status = ?, sources_run = ?, results = ? WHERE id = ?`,
    [finishedAt, status, results.length, JSON.stringify(summary).slice(0, 20_000), sweepId],
  );

  return {
    sweepId,
    startedAt,
    finishedAt,
    dryRun,
    sourcesDue: due.length,
    sourcesRun: results.length,
    deferred,
    status,
    budgetMs,
    results,
    error: null,
  };
}

interface HealthRow {
  slug: string;
  name: string;
  kind: string;
  enabled: number;
  endpoint: string | null;
  permission_status: string;
  reliability: number;
  last_checked_at: string | null;
  last_status: string | null;
  last_item_count: number | null;
  last_error: string | null;
  consecutive_failures: number | null;
  next_run_at: string | null;
  success_count: number | null;
  failure_count: number | null;
}

export async function sourceHealth(db: D1Database, now = new Date()): Promise<SourceHealth[]> {
  await ensurePhase2Schema(db);
  const rows = await all<HealthRow>(
    db,
    `SELECT s.slug, s.name, s.kind, s.enabled, s.endpoint, s.permission_status, s.reliability,
            s.last_checked_at, s.last_status, s.last_item_count, s.last_error,
            s.consecutive_failures, s.next_run_at,
            (SELECT COUNT(*) FROM ingestion_jobs j WHERE j.source_id = s.id AND j.status IN ('success','partial')) AS success_count,
            (SELECT COUNT(*) FROM ingestion_jobs j WHERE j.source_id = s.id AND j.status = 'failed') AS failure_count
     FROM sources s
     ORDER BY s.enabled DESC, s.name`,
  );

  return rows.map((row) => {
    const success = Number(row.success_count ?? 0);
    const failure = Number(row.failure_count ?? 0);
    const total = success + failure;
    const lastChecked = row.last_checked_at ? new Date(row.last_checked_at) : null;
    const staleHours =
      lastChecked && !Number.isNaN(lastChecked.getTime())
        ? Math.round(((now.getTime() - lastChecked.getTime()) / 3_600_000) * 10) / 10
        : null;
    const adapter = adapterFor({ kind: row.kind } as ResearchSource);
    const runnable = Boolean(
      adapter && FETCH_PERMITTED.has(row.permission_status) && (!(adapter.needsEndpoint ?? true) || row.endpoint),
    );
    const due =
      row.enabled === 1 &&
      (row.next_run_at === null || new Date(row.next_run_at).getTime() <= now.getTime());
    return {
      slug: row.slug,
      name: row.name,
      kind: row.kind,
      enabled: row.enabled === 1,
      permission: row.permission_status,
      adapter: adapter?.id ?? null,
      reliability: Number(row.reliability ?? 0),
      lastCheckedAt: row.last_checked_at,
      lastStatus: row.last_status,
      lastItemCount: Number(row.last_item_count ?? 0),
      lastError: row.last_error,
      consecutiveFailures: Number(row.consecutive_failures ?? 0),
      nextRunAt: row.next_run_at,
      successCount: success,
      failureCount: failure,
      successRate: total === 0 ? null : Math.round((success / total) * 1000) / 10,
      staleHours,
      due: due && row.enabled === 1 && runnable,
    };
  });
}

export async function recentSweeps(
  db: D1Database,
  limit = 5,
): Promise<
  { id: string; started_at: string; finished_at: string | null; status: string; dry_run: number; sources_due: number; sources_run: number }[]
> {
  await ensurePhase2Schema(db);
  return all(
    db,
    `SELECT id, started_at, finished_at, status, dry_run, sources_due, sources_run
     FROM ingestion_sweeps ORDER BY started_at DESC LIMIT ?`,
    [limit],
  );
}
