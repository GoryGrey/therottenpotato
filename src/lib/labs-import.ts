/**
 * Potato Labs result import.
 *
 * Node-side only (used by scripts and tests, never bundled into the Worker).
 * It validates a results file written on an owner-controlled machine, copies
 * any raw attachments into `.data/labs/raw/<run-id>/` with a recorded SHA-256,
 * and writes `benchmarks` rows with an honest verification status:
 *
 *   - `preliminary` for a first result from one machine;
 *   - `reproduced` when a second, independent machine submits the same test,
 *     configuration and hardware identity;
 *   - never `internal_verified` automatically.
 *
 * Importing the same file twice writes nothing the second time. A file with
 * any validation or attachment error is rejected as a whole: no partial rows.
 */

import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, resolve } from 'node:path';
import type { D1Database } from './d1';
import { all, audit, exec, one } from './db';
import {
  PROCEDURE_VERSION,
  ensureLabsSchema,
  runIdFor,
  sha256Hex,
  validateResultsFile,
  verificationFor,
  type NormalisedRun,
} from './labs';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

export interface ImportOptions {
  db: D1Database;
  payload: unknown;
  /** Directory the results JSON came from. Attachment paths resolve against it. */
  baseDir: string;
  /** Where copied raw attachments go. Default: .data/labs/raw */
  rawDir?: string;
  /** Recorded as submitted_by when the file does not name one. */
  submittedBy?: string;
  /** When false, nothing is written and no file is copied. */
  live: boolean;
  now?: Date;
}

export type RunStatus = 'imported' | 'planned' | 'duplicate' | 'rejected';

export interface RunReport {
  index: number;
  testKey: string;
  productSlug: string;
  status: RunStatus;
  runId: string | null;
  verification: 'preliminary' | 'reproduced' | null;
  message: string;
  attachment: { declared: string | null; stored: string | null; sha256: string | null; note: string } | null;
}

export interface ImportReport {
  ok: boolean;
  live: boolean;
  fileErrors: string[];
  runs: RunReport[];
  imported: number;
  duplicates: number;
  rejected: number;
}

interface PreparedRun {
  run: NormalisedRun;
  runId: string;
  productId: string;
  experimentId: string | null;
  duplicate: boolean;
  independentReproduction: boolean;
  verification: 'preliminary' | 'reproduced';
  attachment: {
    sourcePath: string | null;
    destPath: string | null;
    storedRelative: string | null;
    sha256: string | null;
    mediaType: string | null;
    bytes: number | null;
  } | null;
}

function slugSafe(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 100) || 'attachment.bin';
}

function relativeToCwd(path: string): string {
  const cwd = process.cwd().replace(/\\/g, '/');
  const normalised = path.replace(/\\/g, '/');
  return normalised.startsWith(`${cwd}/`) ? normalised.slice(cwd.length + 1) : normalised;
}

export async function importLabResults(options: ImportOptions): Promise<ImportReport> {
  const { db, payload, live } = options;
  await ensureLabsSchema(db);

  const productRows = await all<{ id: string; slug: string }>(db, 'SELECT id, slug FROM products WHERE is_demo = 0');
  const experimentRows = await all<{ id: string; slug: string }>(db, 'SELECT id, slug FROM experiments WHERE is_demo = 0');
  const productBySlug = new Map(productRows.map((row) => [row.slug, row.id]));
  const experimentBySlug = new Map(experimentRows.map((row) => [row.slug, row.id]));

  const file = await validateResultsFile(payload, {
    products: new Set(productBySlug.keys()),
    experiments: new Set(experimentBySlug.keys()),
    now: options.now,
  });
  if (!file.ok) {
    return {
      ok: false,
      live,
      fileErrors: file.errors,
      runs: [],
      imported: 0,
      duplicates: 0,
      rejected: file.runs.length,
    };
  }

  const submittedBy =
    options.submittedBy ??
    (typeof (payload as { submitted_by?: unknown }).submitted_by === 'string' && (payload as { submitted_by: string }).submitted_by.trim()
      ? (payload as { submitted_by: string }).submitted_by.trim()
      : 'owner-machine');
  const rawDir = options.rawDir ?? resolve('.data/labs/raw');
  const fileErrors: string[] = [];
  const prepared: PreparedRun[] = [];
  const runReports: RunReport[] = [];

  // Preflight: duplicate check, reproduction check and attachment reading.
  for (const run of file.runs) {
    const productId = productBySlug.get(run.productSlug);
    if (!productId) {
      fileErrors.push(`Run ${run.index + 1}: product "${run.productSlug}" not found.`);
      continue;
    }
    const experimentId = run.experimentSlug ? (experimentBySlug.get(run.experimentSlug) ?? null) : null;
    const runId = await runIdFor(run);

    const existing = await one<{ id: string }>(db, 'SELECT id FROM benchmarks WHERE lab_run_id = ?', [runId]);

    const sameConfig = await all<{ id: string; machine_id: string | null; verification: string }>(
      db,
      `SELECT id, machine_id, verification FROM benchmarks
        WHERE product_id = ? AND test_key = ? AND config_key = ? AND hardware_key = ?
          AND is_demo = 0 AND lab_run_id IS NOT NULL`,
      [productId, run.testKey, run.configKey, run.hardwareKey],
    );
    const independentReproduction = sameConfig.some((row) => row.machine_id && row.machine_id !== run.machineId);
    const verification = verificationFor(independentReproduction);

    let attachment: PreparedRun['attachment'] = null;
    if (run.attachment) {
      const sourcePath = isAbsolute(run.attachment.path) ? run.attachment.path : resolve(options.baseDir, run.attachment.path);
      let bytes: Uint8Array;
      try {
        const info = await stat(sourcePath);
        if (!info.isFile()) {
          fileErrors.push(`Run ${run.index + 1}: raw attachment is not a file: ${run.attachment.path}`);
          continue;
        }
        if (info.size === 0) {
          fileErrors.push(`Run ${run.index + 1}: raw attachment is empty: ${run.attachment.path}`);
          continue;
        }
        if (info.size > MAX_ATTACHMENT_BYTES) {
          fileErrors.push(`Run ${run.index + 1}: raw attachment is larger than 25 MB: ${run.attachment.path}`);
          continue;
        }
        bytes = new Uint8Array(await readFile(sourcePath));
      } catch {
        fileErrors.push(`Run ${run.index + 1}: raw attachment not found: ${run.attachment.path}`);
        continue;
      }
      const digest = await sha256Hex(bytes);
      if (run.attachment.sha256 && run.attachment.sha256 !== digest) {
        fileErrors.push(
          `Run ${run.index + 1}: raw attachment SHA-256 does not match the declared value (${digest.slice(0, 12)}… vs ${run.attachment.sha256.slice(0, 12)}…).`,
        );
        continue;
      }
      const destPath = resolve(rawDir, runId, slugSafe(basename(sourcePath)));
      attachment = {
        sourcePath,
        destPath,
        storedRelative: relativeToCwd(destPath),
        sha256: digest,
        mediaType: run.attachment.mediaType,
        bytes: bytes.byteLength,
      };
    }

    prepared.push({ run, runId, productId, experimentId, duplicate: !!existing, independentReproduction, verification, attachment });

    if (existing) {
      runReports.push({
        index: run.index,
        testKey: run.testKey,
        productSlug: run.productSlug,
        status: 'duplicate',
        runId,
        verification: sameConfig.find((row) => row.id === existing.id)?.verification as RunReport['verification'] ?? null,
        message: 'Already imported. Nothing written.',
        attachment: attachment
          ? { declared: run.attachment?.path ?? null, stored: attachment.storedRelative, sha256: attachment.sha256, note: 'already on file' }
          : null,
      });
    }
  }

  if (fileErrors.length > 0) {
    return {
      ok: false,
      live,
      fileErrors,
      runs: runReports,
      imported: 0,
      duplicates: runReports.filter((report) => report.status === 'duplicate').length,
      rejected: prepared.length,
    };
  }

  const now = (options.now ?? new Date()).toISOString();
  let imported = 0;
  let duplicates = 0;

  for (const item of prepared) {
    const { run } = item;
    if (item.duplicate) {
      duplicates += 1;
      continue;
    }
    if (!live) {
      runReports.push({
        index: run.index,
        testKey: run.testKey,
        productSlug: run.productSlug,
        status: 'planned',
        runId: item.runId,
        verification: item.verification,
        message: item.independentReproduction
          ? 'Dry run. Would insert as reproduced (independent machine already on file).'
          : 'Dry run. Would insert as preliminary.',
        attachment: item.attachment
          ? { declared: run.attachment?.path ?? null, stored: item.attachment.storedRelative, sha256: item.attachment.sha256, note: 'would copy' }
          : null,
      });
      continue;
    }

    if (item.attachment && item.attachment.destPath && item.attachment.storedRelative) {
      await mkdir(dirname(item.attachment.destPath), { recursive: true });
      const bytes = new Uint8Array(await readFile(item.attachment.sourcePath!));
      await writeFile(item.attachment.destPath, bytes);
    }

    await exec(
      db,
      `INSERT INTO benchmarks
        (id, product_id, experiment_id, source_id, test_key, test_label, metric, value, unit, config, verification,
         is_demo, recorded_at, lab_run_id, environment_json, config_key, hardware_key, machine_id, procedure_version,
         run_count, submitted_by, attachment_path, attachment_sha256, attachment_media_type, notes)
       VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        item.productId,
        item.experimentId,
        run.testKey,
        run.test.label,
        run.test.metric,
        run.value,
        run.unit,
        JSON.stringify(run.config),
        item.verification,
        run.recordedAt,
        item.runId,
        JSON.stringify(run.environment),
        run.configKey,
        run.hardwareKey,
        run.machineId,
        PROCEDURE_VERSION,
        run.runCount,
        submittedBy,
        item.attachment?.storedRelative ?? null,
        item.attachment?.sha256 ?? null,
        item.attachment?.mediaType ?? null,
        run.notes,
      ],
    );

    if (item.independentReproduction) {
      await exec(
        db,
        `UPDATE benchmarks SET verification = 'reproduced'
          WHERE product_id = ? AND test_key = ? AND config_key = ? AND hardware_key = ?
            AND is_demo = 0 AND lab_run_id IS NOT NULL AND verification = 'preliminary'`,
        [item.productId, run.testKey, run.configKey, run.hardwareKey],
      );
    }

    await audit(
      db,
      { id: null, label: submittedBy },
      'labs.import',
      'benchmarks',
      item.runId,
      `${run.testKey} · ${run.productSlug} · ${run.value} ${run.unit} · ${item.verification}`,
    );

    imported += 1;
    runReports.push({
      index: run.index,
      testKey: run.testKey,
      productSlug: run.productSlug,
      status: 'imported',
      runId: item.runId,
      verification: item.verification,
      message: item.independentReproduction
        ? 'Imported as reproduced. Earlier matching result(s) from another machine are now marked reproduced.'
        : 'Imported as preliminary. Needs a second independent machine to become reproduced.',
      attachment: item.attachment
        ? { declared: run.attachment?.path ?? null, stored: item.attachment.storedRelative, sha256: item.attachment.sha256, note: 'copied' }
        : null,
    });
  }

  if (!live) {
    // In dry-run mode, preflight-valid non-duplicates were reported as planned.
    imported = runReports.filter((report) => report.status === 'planned').length;
  }

  return {
    ok: true,
    live,
    fileErrors: [],
    runs: runReports.sort((a, b) => a.index - b.index),
    imported,
    duplicates,
    rejected: 0,
  };
}

/** Read-only checks a page or a CLI status command needs. */
export async function labSummary(db: D1Database): Promise<{
  benchmarks: number;
  experiments: number;
  reproduced: number;
  preliminary: number;
}> {
  const rows = await all<{ verification: string; n: number }>(
    db,
    'SELECT verification, COUNT(*) AS n FROM benchmarks WHERE is_demo = 0 GROUP BY verification',
  );
  const benchmarks = rows.reduce((sum, row) => sum + Number(row.n), 0);
  const experiments = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM experiments WHERE is_demo = 0');
  const count = (status: string) => Number(rows.find((row) => row.verification === status)?.n ?? 0);
  return {
    benchmarks,
    experiments: Number(experiments?.n ?? 0),
    reproduced: count('reproduced') + count('internal_verified'),
    preliminary: count('preliminary') + count('third_party_reported') + count('failed'),
  };
}
