import { describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalD1 } from '../../scripts/d1-shim';
import { ensureSchema, one } from './db';
import {
  BASE_REQUIRED_ENV,
  CATEGORY_LABELS,
  ENV_FIELDS,
  LABS_SCHEMA,
  LAB_TESTS,
  PROCEDURE_VERSION,
  blankTemplate,
  labTest,
  requiredEnvFor,
  runIdFor,
  sha256Hex,
  testsByCategory,
  validateResultsFile,
  validateRun,
  verificationFor,
  type RawRunInput,
} from './labs';
import { importLabResults, labSummary } from './labs-import';

/** Windows keeps the SQLite handle open after the test; a leftover temp dir is harmless. */
async function cleanup(dir: string): Promise<void> {
  try {
    await rm(dir, { recursive: true, force: true, maxRetries: 2 });
  } catch {
    /* ignore */
  }
}

function environment(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    machine_id: 'test-machine-a',
    cpu: 'Test CPU 8-Core',
    cpu_cores: 8,
    cpu_threads: 16,
    ram_gb: 32,
    ram_type: 'DDR5',
    ram_speed_mt: 6000,
    gpu: 'Test GPU 12GB',
    gpu_vram_gb: 12,
    gpu_driver: 'test-driver 1.0',
    os: 'TestOS 1',
    kernel: '6.0.0-test',
    firmware: 'BIOS 1.0',
    storage_device: 'Test NVMe 1TB',
    software_versions: 'bench 1.0.0',
    thermal_note: 'ambient not measured',
    power_meter: 'Test wall meter',
    ...overrides,
  };
}

function runInput(overrides: Partial<RawRunInput> = {}): RawRunInput {
  return {
    test_key: 'cpu.7zip_mips',
    product_slug: 'test-product',
    experiment_slug: null,
    value: 12345.5,
    unit: 'MIPS',
    recorded_at: '2026-12-14T10:00:00Z',
    run_count: 3,
    environment: environment(),
    config: { tool: '7-Zip', tool_version: '24.09', threads: 'all' },
    raw_attachment: null,
    notes: null,
    ...overrides,
  };
}

async function tempDb() {
  const dir = await mkdtemp(join(tmpdir(), 'rp-labs-'));
  const db = createLocalD1(join(dir, 'test.db'));
  await ensureSchema(db);
  const now = '2026-12-14T00:00:00.000Z';
  await db
    .prepare(
      `INSERT INTO products (id, slug, name, category_slug, status, pricing_model, evaluation_scope, rating_status,
         score_status, score_confidence, featured, is_demo, created_at, updated_at)
       VALUES ('p_test', 'test-product', 'Test Product', 'cpus', 'released', 'purchase', 'full', 'unrated',
         'unrated', 'low', 0, 0, ?, ?)`,
    )
    .bind(now, now)
    .run();
  await db
    .prepare(
      `INSERT INTO experiments (id, slug, title, status, verification, is_demo, created_at)
       VALUES ('e_test', 'test-experiment', 'Test experiment', 'planned', 'preliminary', 0, ?)`,
    )
    .bind(now)
    .run();
  return { dir, db };
}

describe('Potato Labs catalogue', () => {
  test('covers all seven categories with unique keys and complete procedures', () => {
    expect(testsByCategory().map((group) => String(group.category)).sort()).toEqual(Object.keys(CATEGORY_LABELS).sort());
    const keys = LAB_TESTS.map((test) => test.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const test of LAB_TESTS) {
      expect(test.unit.length).toBeGreaterThan(0);
      expect(test.procedure.length).toBeGreaterThanOrEqual(3);
      expect(test.validRun.length).toBeGreaterThan(10);
      expect(test.caveats.length).toBeGreaterThan(0);
      for (const extra of test.extraEnv) {
        expect(ENV_FIELDS.some((field) => field.key === extra)).toBe(true);
      }
      expect(requiredEnvFor(test)).toEqual(expect.arrayContaining([...BASE_REQUIRED_ENV, ...test.extraEnv]));
    }
  });

  test('environment schema includes every field the brief requires', () => {
    const keys = ENV_FIELDS.map((field) => field.key);
    for (const key of [
      'cpu',
      'cpu_cores',
      'cpu_threads',
      'ram_gb',
      'ram_type',
      'ram_speed_mt',
      'gpu',
      'gpu_driver',
      'os',
      'kernel',
      'storage_device',
      'power_meter',
      'thermal_note',
      'software_versions',
      'firmware',
    ]) {
      expect(keys).toContain(key);
    }
    // Power meter is optional in general and required for power tests.
    expect(BASE_REQUIRED_ENV).not.toContain('power_meter');
    for (const test of LAB_TESTS.filter((entry) => entry.category === 'power')) {
      expect(requiredEnvFor(test)).toContain('power_meter');
    }
  });

  test('blank template has no invented measurement', () => {
    const template = blankTemplate('cpu.cinebench_2024_multi') as { runs: Record<string, unknown>[]; schema: string };
    expect(template.schema).toBe(LABS_SCHEMA);
    expect(template.runs[0]?.value).toBeNull();
    expect(template.runs[0]?.recorded_at).toBe('');
    expect(template.runs[0]?.unit).toBe('pts');
    expect(blankTemplate('nope')).toBeNull();
  });
});

describe('run validation', () => {
  test('accepts a complete run and computes stable keys', async () => {
    const result = await validateRun(runInput(), 0, { products: new Set(['test-product']) });
    expect(result.ok).toBe(true);
    const run = result.run!;
    expect(run.testKey).toBe('cpu.7zip_mips');
    expect(run.environmentHash).toHaveLength(64);
    expect(run.hardwareKey).toHaveLength(64);
    expect(run.configKey).toHaveLength(64);
    const again = await validateRun(runInput(), 0, { products: new Set(['test-product']) });
    expect(again.run?.environmentHash).toBe(run.environmentHash);
    expect(again.run?.configKey).toBe(run.configKey);
  });

  test('rejects a wrong unit', async () => {
    const result = await validateRun(runInput({ unit: 'MB/s' }), 0);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('unit must be "MIPS"');
  });

  test('rejects non-finite, zero and negative values', async () => {
    for (const value of [null, 'abc', Number.NaN, Number.POSITIVE_INFINITY, 0, -5]) {
      const result = await validateRun(runInput({ value }), 0);
      expect(result.ok).toBe(false);
    }
  });

  test('rejects missing environment fields and placeholders', async () => {
    const env = environment();
    delete env.firmware;
    const missing = await validateRun(runInput({ environment: env }), 0);
    expect(missing.ok).toBe(false);
    expect(missing.errors.join(' ')).toContain('environment.firmware');

    const placeholder = await validateRun(runInput({ environment: environment({ cpu: 'TODO' }) }), 0);
    expect(placeholder.ok).toBe(false);
    expect(placeholder.errors.join(' ')).toContain('placeholder');

    const unknownKey = await validateRun(runInput({ environment: environment({ invented_field: 'x' }) }), 0);
    expect(unknownKey.ok).toBe(false);
    expect(unknownKey.errors.join(' ')).toContain('not a recognised environment field');
  });

  test('rejects missing config, unknown products, unknown tests and future dates', async () => {
    const noConfig = await validateRun(runInput({ config: { tool: '7-Zip' } }), 0);
    expect(noConfig.ok).toBe(false);
    expect(noConfig.errors.join(' ')).toContain('config.tool_version');

    const unknownProduct = await validateRun(runInput({ product_slug: 'ghost-product' }), 0, {
      products: new Set(['test-product']),
    });
    expect(unknownProduct.ok).toBe(false);
    expect(unknownProduct.errors.join(' ')).toContain('not in the catalogue');

    const unknownTest = await validateRun(runInput({ test_key: 'cpu.invented' }), 0);
    expect(unknownTest.ok).toBe(false);
    expect(unknownTest.errors.join(' ')).toContain('unknown test_key');

    const future = await validateRun(runInput({ recorded_at: '2099-01-01T00:00:00Z' }), 0);
    expect(future.ok).toBe(false);
    expect(future.errors.join(' ')).toContain('future');
  });

  test('rejects a missing run count and a power test without a meter', async () => {
    const noRuns = await validateRun(runInput({ run_count: null }), 0);
    expect(noRuns.ok).toBe(false);
    expect(noRuns.errors.join(' ')).toContain('run_count');

    const power = await validateRun(
      runInput({
        test_key: 'power.idle_watts',
        unit: 'W',
        value: 12.4,
        environment: environment({ power_meter: '' }),
        config: { tool: 'meter', tool_version: '1.0', meter: 'wall', sample_window_s: '120', load_state: 'idle desktop' },
      }),
      0,
    );
    expect(power.ok).toBe(false);
    expect(power.errors.join(' ')).toContain('environment.power_meter');
  });

  test('rejects a results file with no runs and duplicate runs in one file', async () => {
    const empty = await validateResultsFile({ schema: LABS_SCHEMA, runs: [] });
    expect(empty.ok).toBe(false);

    const duplicated = await validateResultsFile({
      schema: LABS_SCHEMA,
      runs: [runInput(), runInput()],
    });
    expect(duplicated.ok).toBe(false);
    expect(duplicated.errors.join(' ')).toContain('duplicates another run');
  });

  test('verification never jumps to internal_verified automatically', () => {
    expect(verificationFor(false)).toBe('preliminary');
    expect(verificationFor(true)).toBe('reproduced');
    expect(['preliminary', 'reproduced']).not.toContain('internal_verified');
    expect(labTest('cpu.cinebench_2024_multi')?.label).toBe('Cinebench 2024 multi-core');
  });
});

describe('import pipeline (isolated database)', () => {
  test('empty database reports an honest zero state', async () => {
    const { dir, db } = await tempDb();
    try {
      const summary = await labSummary(db);
      expect(summary.benchmarks).toBe(0);
      expect(summary.reproduced).toBe(0);
      expect(summary.experiments).toBe(1);
    } finally {
      await cleanup(dir);
    }
  });

  test('dry run writes nothing; live import is idempotent', async () => {
    const { dir, db } = await tempDb();
    try {
      const payload = { schema: LABS_SCHEMA, submitted_by: 'Test Owner', runs: [runInput()] };
      const dry = await importLabResults({ db, payload, baseDir: dir, rawDir: join(dir, 'raw'), live: false });
      expect(dry.ok).toBe(true);
      expect(dry.imported).toBe(1);
      expect(dry.runs[0]?.status).toBe('planned');
      expect(Number((await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM benchmarks'))?.c)).toBe(0);

      const live = await importLabResults({ db, payload, baseDir: dir, rawDir: join(dir, 'raw'), live: true });
      expect(live.ok).toBe(true);
      expect(live.imported).toBe(1);
      expect(live.runs[0]?.verification).toBe('preliminary');
      const row = await one<{ verification: string; submitted_by: string; procedure_version: string; is_demo: number }>(
        db,
        'SELECT verification, submitted_by, procedure_version, is_demo FROM benchmarks',
      );
      expect(row?.verification).toBe('preliminary');
      expect(row?.submitted_by).toBe('Test Owner');
      expect(row?.procedure_version).toBe(PROCEDURE_VERSION);
      expect(row?.is_demo).toBe(0);

      const repeat = await importLabResults({ db, payload, baseDir: dir, rawDir: join(dir, 'raw'), live: true });
      expect(repeat.ok).toBe(true);
      expect(repeat.imported).toBe(0);
      expect(repeat.duplicates).toBe(1);
      expect(Number((await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM benchmarks'))?.c)).toBe(1);
    } finally {
      await cleanup(dir);
    }
  });

  test('a second independent machine upgrades rows to reproduced; the same machine does not', async () => {
    const { dir, db } = await tempDb();
    try {
      const first = { schema: LABS_SCHEMA, runs: [runInput()] };
      await importLabResults({ db, payload: first, baseDir: dir, rawDir: join(dir, 'raw'), live: true });

      // Same machine on another day: still preliminary, because it is not independent.
      const sameMachine = {
        schema: LABS_SCHEMA,
        runs: [runInput({ value: 12399, recorded_at: '2026-12-15T10:00:00Z' })],
      };
      const sameReport = await importLabResults({ db, payload: sameMachine, baseDir: dir, rawDir: join(dir, 'raw'), live: true });
      expect(sameReport.runs[0]?.verification).toBe('preliminary');

      // A second machine submits the same test, configuration and hardware identity.
      const second = {
        schema: LABS_SCHEMA,
        runs: [runInput({ value: 12400, environment: environment({ machine_id: 'test-machine-b' }) })],
      };
      const secondReport = await importLabResults({ db, payload: second, baseDir: dir, rawDir: join(dir, 'raw'), live: true });
      expect(secondReport.ok).toBe(true);
      expect(secondReport.runs[0]?.verification).toBe('reproduced');
      const rows = await db.prepare('SELECT verification FROM benchmarks ORDER BY machine_id').all<{ verification: string }>();
      expect(rows.results.length).toBe(3);
      expect(rows.results.every((row) => row.verification === 'reproduced')).toBe(true);
    } finally {
      await cleanup(dir);
    }
  });

  test('attachments are hashed and copied; a bad digest rejects the file', async () => {
    const { dir, db } = await tempDb();
    try {
      const logPath = join(dir, '7zip.log');
      await writeFile(logPath, 'threads = 16\nrating = 12345 MIPS\n', 'utf8');
      const digest = await sha256Hex(new Uint8Array(await readFile(logPath)));
      const good = {
        schema: LABS_SCHEMA,
        runs: [runInput({ raw_attachment: { path: '7zip.log', media_type: 'text/plain', sha256: digest } })],
      };
      const report = await importLabResults({ db, payload: good, baseDir: dir, rawDir: join(dir, 'raw'), live: true });
      expect(report.ok).toBe(true);
      const row = await one<{ attachment_path: string | null; attachment_sha256: string | null }>(
        db,
        'SELECT attachment_path, attachment_sha256 FROM benchmarks',
      );
      expect(row?.attachment_sha256).toBe(digest);
      expect(row?.attachment_path).not.toBeNull();
      const copied = await readFile(join(dir, 'raw', row!.attachment_path!.split('/').slice(-2).join('/')), 'utf8');
      expect(copied).toContain('12345 MIPS');

      const before = Number((await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM benchmarks'))?.c);
      const bad = {
        schema: LABS_SCHEMA,
        runs: [
          runInput({
            value: 999,
            recorded_at: '2026-12-13T10:00:00Z',
            raw_attachment: { path: '7zip.log', media_type: 'text/plain', sha256: '0'.repeat(64) },
          }),
        ],
      };
      const badReport = await importLabResults({ db, payload: bad, baseDir: dir, rawDir: join(dir, 'raw'), live: true });
      expect(badReport.ok).toBe(false);
      expect(badReport.fileErrors.join(' ')).toContain('SHA-256');
      expect(Number((await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM benchmarks'))?.c)).toBe(before);
    } finally {
      await cleanup(dir);
    }
  });

  test('incomplete input is rejected as a whole and writes nothing', async () => {
    const { dir, db } = await tempDb();
    try {
      const env = environment();
      delete env.gpu;
      const payload = {
        schema: LABS_SCHEMA,
        runs: [runInput(), runInput({ value: 500, environment: env })],
      };
      const report = await importLabResults({ db, payload, baseDir: dir, rawDir: join(dir, 'raw'), live: true });
      expect(report.ok).toBe(false);
      expect(report.fileErrors.join(' ')).toContain('environment.gpu');
      expect(Number((await one<{ c: number }>(db, 'SELECT COUNT(*) AS c FROM benchmarks'))?.c)).toBe(0);
    } finally {
      await cleanup(dir);
    }
  });

  test('unknown product in the database is rejected', async () => {
    const { dir, db } = await tempDb();
    try {
      const payload = { schema: LABS_SCHEMA, runs: [runInput({ product_slug: 'not-in-db' })] };
      const report = await importLabResults({ db, payload, baseDir: dir, rawDir: join(dir, 'raw'), live: false });
      expect(report.ok).toBe(false);
      expect(report.fileErrors.join(' ')).toContain('not in the catalogue');
    } finally {
      await cleanup(dir);
    }
  });

  test('run ids are stable across calls', async () => {
    const a = (await validateRun(runInput(), 0)).run!;
    const b = (await validateRun(runInput(), 0)).run!;
    expect(await runIdFor(a)).toBe(await runIdFor(b));
    expect(await runIdFor(a)).toMatch(/^lab_[a-f0-9]{24}$/);
  });
});
