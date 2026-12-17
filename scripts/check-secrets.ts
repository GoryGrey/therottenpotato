/**
 * Secret and private-file scan for the repository. Dependency-free.
 *
 *   bun run scripts/check-secrets.ts
 *
 * Scans files that would be committed (tracked plus untracked non-ignored
 * files) for obvious credential shapes and refuses tracked database, key,
 * environment and log files. It is a safety net, not a replacement for a
 * dedicated secret scanner.
 */

import { readFileSync, statSync } from 'node:fs';

const BINARY_EXTENSIONS = new Set([
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'ico', 'avif', 'woff', 'woff2', 'ttf', 'otf', 'eot',
  'pdf', 'zip', 'gz', 'tgz', 'br', 'db', 'sqlite', 'sqlite3', 'exe', 'dll', 'so', 'dylib', 'wasm', 'mp4', 'webm',
]);

const FORBIDDEN_TRACKED = [
  { pattern: /(^|\/)\.env$/i, reason: 'environment file' },
  { pattern: /(^|\/)\.env\.(?!example$)[^/]+$/i, reason: 'environment file' },
  { pattern: /\.(db|sqlite|sqlite3)$/i, reason: 'database file' },
  { pattern: /\.(pem|key|p12|pfx|keystore|jks)$/i, reason: 'key or certificate store' },
  { pattern: /(^|\/)id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i, reason: 'SSH key' },
  { pattern: /\.(log)$/i, reason: 'log file' },
  { pattern: /(^|\/)(cookies|subscribers|sessions|credentials?)(\.|$)/i, reason: 'private data file' },
];

const SECRET_PATTERNS: { label: string; pattern: RegExp }[] = [
  { label: 'private key block', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: 'GitHub token', pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/ },
  { label: 'GitHub fine-grained token', pattern: /\bgithub_pat_[A-Za-z0-9_]{30,}/ },
  { label: 'OpenAI or Stripe secret key', pattern: /\bsk-(?:live|test|proj)-[A-Za-z0-9_-]{16,}/ },
  { label: 'Anthropic key', pattern: /\bsk-ant-[A-Za-z0-9_-]{16,}/ },
  { label: 'Slack token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}/ },
  { label: 'Google API key', pattern: /\bAIza[0-9A-Za-z_-]{30,}/ },
  { label: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'hard-coded bearer token', pattern: /\bBearer\s+[A-Za-z0-9._-]{30,}/ },
];

interface GitFile {
  path: string;
  tracked: boolean;
}

function listFiles(): GitFile[] {
  const tracked = Bun.spawnSync(['git', 'ls-files', '-z'], { stdout: 'pipe', stderr: 'pipe' });
  const untracked = Bun.spawnSync(['git', 'ls-files', '--others', '--exclude-standard', '-z'], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (tracked.exitCode !== 0) throw new Error('git ls-files failed; run from the repository root.');
  const paths = new Map<string, boolean>();
  for (const file of tracked.stdout.toString().split('\0').filter(Boolean)) paths.set(file, true);
  if (untracked.exitCode === 0) {
    for (const file of untracked.stdout.toString().split('\0').filter(Boolean)) {
      if (!paths.has(file)) paths.set(file, false);
    }
  }
  return [...paths.entries()].map(([path, isTracked]) => ({ path, tracked: isTracked }));
}

/**
 * Published Potato Labs raw benchmark logs are versioned evidence (they match SHA-256 digests in
 * the results JSON). Published BEN3 review raw logs are part of the public review media package.
 * Every other .log file stays forbidden.
 */
const PUBLISHED_RAW_LOG = /^(?:data\/labs\/results\/raw\/[a-z0-9-]+\/[a-z0-9._-]+|public\/media\/reviews\/ben3\/raw\/[a-z0-9._-]+)\.log$/i;

const files = listFiles();
const findings: { path: string; line?: number; reason: string }[] = [];
let scanned = 0;
let skipped = 0;

for (const file of files) {
  const isPublishedRawLog = PUBLISHED_RAW_LOG.test(file.path);
  if (!isPublishedRawLog && FORBIDDEN_TRACKED.some((rule) => rule.pattern.test(file.path))) {
    findings.push({ path: file.path, reason: 'file type must not be committed' });
    continue;
  }
  const extension = file.path.includes('.') ? file.path.slice(file.path.lastIndexOf('.') + 1).toLowerCase() : '';
  if (BINARY_EXTENSIONS.has(extension)) {
    skipped += 1;
    continue;
  }
  let size = 0;
  try {
    size = statSync(file.path).size;
  } catch {
    continue;
  }
  if (size > 2_000_000) {
    skipped += 1;
    continue;
  }
  let content = '';
  try {
    content = readFileSync(file.path, 'utf8');
  } catch {
    skipped += 1;
    continue;
  }
  if (content.includes('\0')) {
    skipped += 1;
    continue;
  }
  scanned += 1;
  const lines = content.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? '';
    for (const { label, pattern } of SECRET_PATTERNS) {
      if (pattern.test(line)) {
        findings.push({ path: file.path, line: index + 1, reason: `possible ${label}` });
      }
    }
  }
}

console.log(`Secret scan: ${scanned} text file(s) scanned, ${skipped} binary/large file(s) skipped, ${files.length} path(s) checked.`);
if (findings.length > 0) {
  console.error(`SECRET SCAN FAILED (${findings.length}):`);
  for (const finding of findings) {
    console.error(`  - ${finding.path}${finding.line ? `:${finding.line}` : ''} — ${finding.reason}`);
  }
  process.exit(1);
}
console.log('SECRET SCAN PASSED: no credential shapes or private file types found.');
