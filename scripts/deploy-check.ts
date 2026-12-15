/**
 * Pre-deploy gate for The Rotten Potato.
 *
 *   bun run scripts/deploy-check.ts --target staging
 *   bun run scripts/deploy-check.ts --target production
 *   bun run scripts/deploy-check.ts --target production --skip-tests
 *
 * Runs typecheck, the full test suite, the production build, the content audit
 * and the target Wrangler configuration checks. It NEVER runs `wrangler deploy`,
 * creates resources, sets secrets or touches DNS. Those remain explicit owner
 * actions described in docs/PRODUCTION_DEPLOYMENT.md.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const value = (flag: string, fallback?: string): string | undefined => {
  const index = args.indexOf(flag);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const target = (value('--target', 'staging') ?? 'staging').trim();
const skipTests = has('--skip-tests');
const jsonOnly = has('--json');

interface StepResult {
  step: string;
  ok: boolean;
  exitCode: number;
  durationMs: number;
  summary: string;
  outputTail: string;
}

const results: StepResult[] = [];

function runStep(step: string, command: string[]): StepResult {
  const started = performance.now();
  const proc = Bun.spawnSync(command, { stdout: 'pipe', stderr: 'pipe' });
  const durationMs = Math.round(performance.now() - started);
  const out = `${proc.stdout.toString()}${proc.stderr.toString()}`;
  const lines = out.trim().split(/\r?\n/).filter(Boolean);
  const summary = lines.slice(-3).join(' | ') || (proc.exitCode === 0 ? 'ok' : 'failed with no output');
  const result: StepResult = {
    step,
    ok: proc.exitCode === 0,
    exitCode: proc.exitCode,
    durationMs,
    summary: summary.slice(0, 300),
    outputTail: lines.slice(-25).join('\n'),
  };
  results.push(result);
  return result;
}

// 1. Static project checks.
runStep('typecheck', [process.execPath, 'run', 'typecheck']);
if (!skipTests) runStep('tests', [process.execPath, 'run', 'test']);
runStep('production build', [process.execPath, 'run', 'build']);
runStep('content audit', [process.execPath, 'run', 'audit:content']);
const configOverride = value('--config');
runStep('target config and launch checks', [
  process.execPath,
  'scripts/launch-check.ts',
  '--config-only',
  '--target',
  target,
  ...(configOverride ? ['--config', configOverride] : []),
]);

// 2. Build artifact checks.
const artifactIssues: string[] = [];
const workerPath = 'dist/worker.js';
const manifestPath = 'site.manifest.json';
if (!existsSync(workerPath)) artifactIssues.push('dist/worker.js is missing');
else {
  const bytes = statSync(workerPath).size;
  if (bytes < 10_000) artifactIssues.push(`dist/worker.js is suspiciously small (${bytes} bytes)`);
  else if (bytes > 64 * 1024 * 1024) artifactIssues.push(`dist/worker.js exceeds the 64 MiB Worker size limit (${bytes} bytes)`);
}
if (!existsSync(manifestPath)) artifactIssues.push('site.manifest.json is missing');
else {
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { entrypoint?: string; compatibilityDate?: string; assetsDirectory?: string };
    if (manifest.entrypoint !== 'worker.js') artifactIssues.push('site.manifest.json entrypoint is not the worker.js module name');
    if (manifest.assetsDirectory !== 'public') artifactIssues.push('site.manifest.json assetsDirectory is not public');
  } catch (error) {
    artifactIssues.push(`site.manifest.json is not valid JSON: ${(error as Error).message}`);
  }
}
const publicFiles: { size: number }[] = [];
if (existsSync('public')) {
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) publicFiles.push({ size: statSync(full).size });
    }
  };
  visit('public');
}
if (publicFiles.length === 0) artifactIssues.push('public/ has no assets');
if (publicFiles.length > 100_000) artifactIssues.push(`${publicFiles.length} public files exceed the Workers static asset limit`);
const largestAsset = publicFiles.reduce((max, file) => Math.max(max, file.size), 0);
if (largestAsset > 25 * 1024 * 1024) artifactIssues.push(`largest public file is ${(largestAsset / (1024 * 1024)).toFixed(1)} MiB (limit 25 MiB)`);

results.push({
  step: 'build artifacts',
  ok: artifactIssues.length === 0,
  exitCode: artifactIssues.length === 0 ? 0 : 1,
  durationMs: 0,
  summary:
    artifactIssues.length === 0
      ? `dist/worker.js (${existsSync(workerPath) ? (statSync(workerPath).size / 1024).toFixed(0) : 0} KiB), site.manifest.json and ${publicFiles.length} public files present`
      : artifactIssues.join('; '),
  outputTail: artifactIssues.join('\n'),
});

const ok = results.every((step) => step.ok);

if (jsonOnly) {
  console.log(JSON.stringify({ target, generatedAt: new Date().toISOString(), ok, steps: results }, null, 2));
} else {
  console.log(`\nThe Rotten Potato — pre-deploy check (${target})`);
  for (const step of results) {
    console.log(`[${step.ok ? 'PASS' : 'FAIL'}] ${step.step} (${step.durationMs} ms): ${step.summary}`);
    if (!step.ok && step.outputTail) {
      console.log(step.outputTail.split('\n').map((line) => `    ${line}`).join('\n'));
    }
  }
  console.log(
    ok
      ? '\nPRE-DEPLOY CHECK PASSED. No deployment was performed. The owner still runs the deploy commands in docs/PRODUCTION_DEPLOYMENT.md.'
      : '\nPRE-DEPLOY CHECK FAILED. Fix the failing steps above before deploying.',
  );
}
process.exit(ok ? 0 : 1);
