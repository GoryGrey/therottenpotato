/**
 * Pre-launch checks for The Rotten Potato.
 *
 *   bun run scripts/launch-check.ts --target production
 *   bun run scripts/launch-check.ts --target staging --config-only
 *   bun run scripts/launch-check.ts --target production --db .data/rottenpotato.db --json
 *
 * Read-only. It never deploys, never changes the database and never prints
 * secret values. It answers three questions:
 *   1. Is the target Wrangler configuration safe to deploy?
 *   2. Does the database still contain demo data, test accounts or gate failures?
 *   3. Is a fresh readable backup present?
 *
 * SESSION_SECRET cannot be read from the repository. Set it in the shell (from
 * your password manager) if you want this script to validate its length:
 *   SESSION_SECRET='...' bun run scripts/launch-check.ts --target production
 */

import { Database } from 'bun:sqlite';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { validateRuntimeConfig } from '../src/lib/env';

type Status = 'PASS' | 'WARN' | 'FAIL' | 'INFO';
interface Check {
  status: Status;
  check: string;
  detail: string;
}

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string, fallback?: string): string | undefined => {
  const index = args.indexOf(flag);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const target = (value('--target', 'production') ?? 'production').trim();
const jsonOnly = has('--json');
const configOnly = has('--config-only');
const configPath = value('--config', `wrangler.${target}.jsonc`) ?? '';
const dbPath = resolve(value('--db', process.env.DB_PATH ?? '.data/rottenpotato.db') ?? '.data/rottenpotato.db');
const envFile = value('--env-file');

const checks: Check[] = [];
const add = (status: Status, check: string, detail: string) => checks.push({ status, check, detail });

function stripJsonComments(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    const next = input[i + 1];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < input.length && input[i] !== '\n') i += 1;
      out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < input.length && !(input[i] === '*' && input[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }
    out += ch;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function walkFiles(dir: string): { path: string; size: number }[] {
  const files: { path: string; size: number }[] = [];
  if (!existsSync(dir)) return files;
  const visit = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) files.push({ path: full, size: statSync(full).size });
    }
  };
  visit(dir);
  return files;
}

function readEnvFile(path: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!existsSync(path)) return result;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

// ---------------------------------------------------------------------------
// 1. Wrangler target configuration
// ---------------------------------------------------------------------------

if (target !== 'staging' && target !== 'production') {
  add('FAIL', 'target', `--target must be "staging" or "production" (got "${target}").`);
}

let configVars: Record<string, unknown> = {};
if (!existsSync(configPath)) {
  add('FAIL', 'config file', `${configPath} does not exist. Create it from the documented template.`);
} else {
  add('PASS', 'config file', `${configPath} exists.`);
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(stripJsonComments(readFileSync(configPath, 'utf8'))) as Record<string, unknown>;
  } catch (error) {
    add('FAIL', 'config parse', `Could not parse ${configPath}: ${(error as Error).message}`);
  }
  if (parsed) {
    const raw = readFileSync(configPath, 'utf8');
    if (/SESSION_SECRET\s*["':]/.test(raw) || /INGEST_TOKEN\s*["':]/.test(raw) || /(?:sk_live_|re_[A-Za-z0-9]{16,})/.test(raw)) {
      add('FAIL', 'no secrets', 'The Wrangler config appears to contain a secret. Secrets belong in `wrangler secret put`, never in a file.');
    } else {
      add('PASS', 'no secrets', 'No secret or token values are present in the Wrangler config text.');
    }

    if (parsed.name === undefined || String(parsed.name).trim() === '') add('FAIL', 'worker name', 'name is missing.');
    if (parsed.main !== 'src/index.ts') add('WARN', 'worker entry', `main is ${String(parsed.main)}; the expected entry is src/index.ts.`);

    const buildSource = existsSync('scripts/build.ts') ? readFileSync('scripts/build.ts', 'utf8') : '';
    const buildDate = buildSource.match(/compatibilityDate\s*=\s*'([^']+)'/)?.[1] ?? null;
    if (typeof parsed.compatibility_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(parsed.compatibility_date)) {
      add('FAIL', 'compatibility_date', 'compatibility_date must be a YYYY-MM-DD date.');
    } else if (buildDate && parsed.compatibility_date !== buildDate) {
      add('FAIL', 'compatibility_date', `Config date ${parsed.compatibility_date} does not match scripts/build.ts (${buildDate}).`);
    } else {
      add('PASS', 'compatibility_date', `${parsed.compatibility_date} matches the build script.`);
    }

    const assets = parsed.assets as { directory?: string; binding?: string } | undefined;
    if (!assets || assets.directory !== './public') {
      add('FAIL', 'static assets', 'assets.directory must be "./public" so the Worker serves the approved site assets.');
    } else {
      const files = walkFiles('public');
      const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
      const largest = files.reduce((max, file) => Math.max(max, file.size), 0);
      if (files.length === 0) add('FAIL', 'static assets', 'public/ contains no files.');
      else if (files.length > 100_000) add('FAIL', 'static assets', `${files.length} files exceed the Workers Paid static asset limit of 100,000 per version.`);
      else if (files.length > 20_000) add('WARN', 'static assets', `${files.length} files exceed the Workers Free asset limit of 20,000; Workers Paid is needed.`);
      else add('PASS', 'static assets', `${files.length} files (${(totalBytes / 1024).toFixed(1)} KiB); largest ${(largest / (1024 * 1024)).toFixed(2)} MiB (limit 25 MiB).`);
      if (largest > 25 * 1024 * 1024) add('FAIL', 'static asset size', `A static file is ${(largest / (1024 * 1024)).toFixed(2)} MiB; the limit is 25 MiB per file.`);
    }

    const d1 = Array.isArray(parsed.d1_databases) ? (parsed.d1_databases as Record<string, unknown>[]) : [];
    const binding = d1.find((entry) => entry.binding === 'DB');
    if (!binding) {
      add('FAIL', 'D1 binding', 'No d1_databases entry with binding "DB".');
    } else {
      const id = String(binding.database_id ?? '');
      const name = String(binding.database_name ?? '');
      if (!name) add('FAIL', 'D1 name', 'database_name is missing.');
      else if (/replace/i.test(name)) add('FAIL', 'D1 name', `database_name still looks like a placeholder: ${name}`);
      else add('PASS', 'D1 name', `Database binding DB -> ${name}.`);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || /^0{8}-/.test(id) || /replace/i.test(id)) {
        add('FAIL', 'D1 database_id', `database_id is a placeholder or invalid (${id || 'missing'}). Run \`wrangler d1 create ${name || '...'}\` and paste the real ID.`);
      } else {
        add('PASS', 'D1 database_id', 'A real-looking D1 database ID is configured.');
      }
      if (binding.migrations_dir !== 'migrations') add('WARN', 'D1 migrations dir', 'migrations_dir is not "migrations".');
    }

    const vars = (parsed.vars ?? {}) as Record<string, unknown>;
    configVars = vars;
    const secretKey = Object.keys(vars).find((key) => /(secret|token|password|api[_-]?key|private)/i.test(key));
    if (secretKey) add('FAIL', 'vars secrets', `vars contains "${secretKey}". Secrets must be set with \`wrangler secret put\`, not committed in vars.`);

    if (String(vars.APP_ENV ?? '') !== target) add('FAIL', 'vars.APP_ENV', `vars.APP_ENV is "${String(vars.APP_ENV)}"; expected "${target}".`);
    else add('PASS', 'vars.APP_ENV', `APP_ENV=${target}.`);

    if (String(vars.DEMO_MODE ?? '') !== '0') add('FAIL', 'vars.DEMO_MODE', `vars.DEMO_MODE is "${String(vars.DEMO_MODE ?? '(unset)')}"; it must be "0" in ${target}.`);
    else add('PASS', 'vars.DEMO_MODE', 'DEMO_MODE=0; demonstration fixtures are disabled.');

    const origin = String(vars.SITE_ORIGIN ?? '');
    try {
      const url = new URL(origin);
      if (url.protocol !== 'https:' || url.hostname.includes('<') || /replace/i.test(origin) || url.pathname !== '/') {
        add('FAIL', 'vars.SITE_ORIGIN', `SITE_ORIGIN is a placeholder or not a clean https origin: ${origin}`);
      } else {
        add('PASS', 'vars.SITE_ORIGIN', `SITE_ORIGIN=${origin}.`);
      }
    } catch {
      add('FAIL', 'vars.SITE_ORIGIN', `SITE_ORIGIN is missing or not a valid URL (${origin || 'empty'}).`);
    }

    const triggers = parsed.triggers as { crons?: string[] } | undefined;
    if (triggers?.crons && triggers.crons.length > 0) {
      add('WARN', 'Cron Triggers', `Cron triggers are configured (${triggers.crons.join(', ')}). Cloud schedules need explicit owner approval and a scheduled() handler.`);
    } else {
      add('INFO', 'Cron Triggers', 'No cloud cron triggers configured; scheduled research stays local until the owner enables it.');
    }

    // Runtime configuration guard. SESSION_SECRET is normally not readable
    // here because it lives in the Cloudflare secret store.
    const envFileVars = envFile ? readEnvFile(envFile) : {};
    const suppliedSecret = process.env.SESSION_SECRET ?? envFileVars.SESSION_SECRET ?? '';
    const runtimeIssues = validateRuntimeConfig({
      APP_ENV: String(vars.APP_ENV ?? ''),
      DEMO_MODE: String(vars.DEMO_MODE ?? ''),
      SITE_ORIGIN: String(vars.SITE_ORIGIN ?? ''),
      SESSION_SECRET: suppliedSecret,
    });
    for (const issue of runtimeIssues) {
      if (issue.field === 'SESSION_SECRET' && /not set/.test(issue.message) && suppliedSecret === '') {
        add('WARN', 'SESSION_SECRET value', 'Not readable from the repository (expected). Confirm with the owner or `wrangler secret list` that a 32+ character random secret is set for this environment.');
      } else {
        add('FAIL', `runtime guard ${issue.field}`, issue.message);
      }
    }
    if (suppliedSecret) add('PASS', 'SESSION_SECRET value', 'Supplied secret passes the length/known-development-secret guard (value not printed).');
  }
}

// ---------------------------------------------------------------------------
// 2. Database checks
// ---------------------------------------------------------------------------

const counts: Record<string, number> = {};

if (!configOnly) {
  if (!existsSync(dbPath)) {
    add('FAIL', 'database', `Database not found at ${dbPath}. Run the seed and import steps first (see docs/PRODUCTION_DEPLOYMENT.md).`);
  } else {
    const db = new Database(dbPath, { readonly: true });
    const tableNames = (db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((row) => row.name);
    const hasTable = (name: string) => tableNames.includes(name);
    const count = (sql: string): number => {
      try {
        return Number((db.query(sql).get() as { c: number } | null)?.c ?? 0);
      } catch {
        return 0;
      }
    };

    // Demo rows anywhere.
    const demoCounts: string[] = [];
    for (const table of tableNames) {
      const columns = db.query(`PRAGMA table_info("${table.replace(/"/g, '""')}")`).all() as { name: string }[];
      if (!columns.some((col) => col.name === 'is_demo')) continue;
      const demo = count(`SELECT COUNT(*) AS c FROM "${table.replace(/"/g, '""')}" WHERE is_demo = 1`);
      if (demo > 0) demoCounts.push(`${table}=${demo}`);
    }
    if (demoCounts.length > 0) {
      add('FAIL', 'demo rows', `Demonstration rows exist in the database (${demoCounts.join(', ')}). Purge them before launch (bun run scripts/purge-demo.ts --apply).`);
    } else {
      add('PASS', 'demo rows', 'Zero is_demo rows across every table that has the column.');
    }

    // Test accounts.
    if (hasTable('users')) {
      const users = db.query('SELECT email, role FROM users').all() as { email: string; role: string }[];
      counts.users = users.length;
      const testPattern = /(^|[._+-])(test|qa|demo|fixture|example)([._+-]|@)|@(example\.(com|org|invalid|test)|test\.[a-z]+|localhost)$/i;
      const suspicious = users.filter((user) => testPattern.test(user.email));
      if (suspicious.length > 0) {
        add('FAIL', 'test accounts', `${suspicious.length} user account(s) look like test or demo accounts: ${suspicious.map((u) => u.email).join(', ')}.`);
      } else if (users.length === 0) {
        add('WARN', 'owner account', 'No user account exists yet. Create the production owner before opening the studio.');
      } else {
        const roles = users.reduce<Record<string, number>>((acc, user) => {
          acc[user.role] = (acc[user.role] ?? 0) + 1;
          return acc;
        }, {});
        const owners = users.filter((user) => user.role === 'owner').length;
        add(owners === 1 ? 'PASS' : 'WARN', 'owner account', `${users.length} account(s): ${JSON.stringify(roles)}${owners === 1 ? '' : ' — expected exactly one owner before launch.'}`);
      }
    }

    counts.products = count('SELECT COUNT(*) AS c FROM products WHERE is_demo = 0');
    counts.reviewsAccepted = count("SELECT COUNT(*) AS c FROM reviews WHERE is_demo = 0 AND status = 'accepted'");
    counts.articlesPublished = count("SELECT COUNT(*) AS c FROM articles WHERE is_demo = 0 AND status = 'published'");
    counts.productMediaApproved = hasTable('product_media') ? count("SELECT COUNT(*) AS c FROM product_media WHERE verification_status = 'approved'") : 0;
    counts.benchmarks = hasTable('benchmarks') ? count('SELECT COUNT(*) AS c FROM benchmarks WHERE is_demo = 0') : 0;
    counts.newsletterSubscribers = hasTable('newsletter_subscribers') ? count('SELECT COUNT(*) AS c FROM newsletter_subscribers') : 0;
    counts.newsItems = hasTable('news_items') ? count('SELECT COUNT(*) AS c FROM news_items') : 0;
    counts.newsletterIssues = hasTable('newsletter_issues') ? count('SELECT COUNT(*) AS c FROM newsletter_issues') : 0;
    add('INFO', 'content counts', `${counts.products} products, ${counts.reviewsAccepted} accepted reviews, ${counts.articlesPublished} published articles, ${counts.productMediaApproved} approved media, ${counts.benchmarks} original benchmarks, ${counts.newsletterSubscribers} newsletter subscribers, ${counts.newsItems} news leads.`);
    if (counts.products === 0 || counts.articlesPublished === 0) {
      add('WARN', 'content readiness', 'The database has no published products or articles; confirm this is intentional before launch.');
    }
    db.close();

    // Content integrity audit (read-only) on this database.
    const audit = Bun.spawnSync([process.execPath, 'scripts/audit-content.ts', '--json', `--db=${dbPath}`], { stdout: 'pipe', stderr: 'pipe' });
    const auditOut = audit.stdout.toString().trim();
    try {
      const parsedAudit = JSON.parse(auditOut) as { failureCount?: number; warningCount?: number; findings?: { id: string; severity: string }[] };
      const failures = Number(parsedAudit.failureCount ?? -1);
      const warnings = Number(parsedAudit.warningCount ?? -1);
      if (failures === 0) {
        add('PASS', 'content audit', `0 hard failures, ${warnings} warning(s) on ${dbPath}.`);
      } else {
        const ids = (parsedAudit.findings ?? []).filter((f) => f.severity === 'fail').map((f) => f.id);
        add('FAIL', 'content audit', `${failures} hard failure(s): ${ids.join(', ') || 'see audit output'}.`);
      }
    } catch {
      add('FAIL', 'content audit', `Could not parse audit output (exit ${audit.exitCode}): ${(audit.stderr.toString() || auditOut).slice(-300)}`);
    }
  }

  // Backup freshness.
  const backupDir = resolve('.data/backups');
  if (!existsSync(backupDir)) {
    add('WARN', 'backup', 'No backups directory found. Run `bun run scripts/backup.ts --label prelaunch` and `bun run scripts/restore-check.ts`.');
  } else {
    const manifests = readdirSync(backupDir)
      .filter((file) => file.endsWith('.manifest.json'))
      .map((file) => ({ file, mtime: statSync(join(backupDir, file)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    if (manifests.length === 0) {
      add('WARN', 'backup', 'No backup manifest found. Run `bun run scripts/backup.ts --label prelaunch`.');
    } else {
      const newest = manifests[0]!;
      let createdAt = '';
      let sha = '';
      try {
        const manifest = JSON.parse(readFileSync(join(backupDir, newest.file), 'utf8')) as { createdAt?: string; sha256?: string };
        createdAt = manifest.createdAt ?? '';
        sha = manifest.sha256 ?? '';
      } catch {
        // handled by the empty createdAt below
      }
      const dbMtime = existsSync(dbPath) ? statSync(dbPath).mtimeMs : 0;
      const backupTime = Date.parse(createdAt);
      if (!createdAt || Number.isNaN(backupTime)) {
        add('WARN', 'backup', `Newest backup manifest ${newest.file} has no readable createdAt.`);
      } else if (dbMtime > backupTime + 60_000) {
        add('WARN', 'backup', `Newest backup (${newest.file}, ${createdAt}) is older than the database file. Take a fresh backup before importing or deploying.`);
      } else {
        add('PASS', 'backup', `Newest backup ${newest.file} (${createdAt.slice(0, 19)}Z, sha256 ${sha.slice(0, 12)}…) is newer than the database file.`);
      }
    }
  }

  // Newsletter delivery blocker.
  const provider = (process.env.NEWSLETTER_PROVIDER ?? 'none').toLowerCase();
  const sendEnabled = process.env.NEWSLETTER_SEND_ENABLED === '1';
  if (!sendEnabled || provider === 'none' || provider === '') {
    add('WARN', 'newsletter delivery', 'No email provider is enabled. Subscribers can sign up and issues can be drafted, but nothing can be sent (docs/NEWSLETTER.md).');
  } else {
    add('INFO', 'newsletter delivery', 'A newsletter provider is enabled in this shell; confirm the owner approved it and the sending domain is verified.');
  }
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

const totals = { PASS: 0, WARN: 0, FAIL: 0, INFO: 0 };
for (const check of checks) totals[check.status] += 1;
const ok = totals.FAIL === 0;

if (jsonOnly) {
  console.log(JSON.stringify({ target, configPath, dbPath: configOnly ? null : dbPath, generatedAt: new Date().toISOString(), ok, totals, counts, checks }, null, 2));
} else {
  console.log(`\nThe Rotten Potato — launch check (${target})`);
  console.log(`Config: ${configPath}${configOnly ? ' (config only)' : ` · DB: ${dbPath}`}\n`);
  for (const check of checks) {
    console.log(`[${check.status.padEnd(4)}] ${check.check}: ${check.detail}`);
  }
  console.log(`\n${totals.PASS} pass, ${totals.WARN} warning, ${totals.FAIL} failure (${totals.INFO} info)`);
  console.log(ok ? 'LAUNCH CHECK PASSED (warnings still need owner decisions).' : 'LAUNCH CHECK FAILED: fix the failures above before deploying.');
}
process.exit(ok ? 0 : 1);
