import type { D1Database, R2BucketLike } from './d1';

export interface Bindings {
  DB: D1Database;
  /** Static asset binding supplied by Freebuff Sites / Cloudflare Workers. */
  ASSETS?: { fetch(request: Request): Promise<Response> };
  FILES?: R2BucketLike;
  /** Deployment environment: development, staging, production (or test). Defaults to development when unset. */
  APP_ENV?: string;
  /** Optional public origin, e.g. https://therottenpotato.com. Used for canonical URLs. */
  SITE_ORIGIN?: string;
  /** "1" enables the isolated demonstration dataset. Production must leave this unset. */
  DEMO_MODE?: string;
  /** Secret used to sign CSRF tokens. Required before owner/auth features are exposed. */
  SESSION_SECRET?: string;
  /** Optional: bearer token for authenticated external research workers. */
  INGEST_TOKEN?: string;
  /** Bearer token for the authenticated public-content sync endpoint. */
  CONTENT_SYNC_TOKEN?: string;
  /** Optional: contact address published on policy pages. */
  CONTACT_EMAIL?: string;
  /** "1" lets the Worker apply the bundled public snapshot to an empty or changed preview DB. */
  AUTO_APPLY_PUBLIC_SEED?: string;
  /** Newsletter provider boundary (names only; values come from the host secret store). */
  NEWSLETTER_PROVIDER?: string;
  NEWSLETTER_SEND_ENABLED?: string;
  NEWSLETTER_APPROVED_BY?: string;
  NEWSLETTER_FROM_EMAIL?: string;
  NEWSLETTER_FROM_NAME?: string;
  NEWSLETTER_REPLY_TO?: string;
  NEWSLETTER_POSTAL_ADDRESS?: string;
  RESEND_API_KEY?: string;
}

export interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  role: 'owner' | 'editor' | 'moderator' | 'member';
}

export type AppEnv = {
  Bindings: Bindings;
  Variables: {
    user: SessionUser | null;
    demoMode: boolean;
    origin: string;
    siteName: string;
    tagline: string;
    csrf: string;
  };
};

export function isDemo(env: Bindings): boolean {
  return env.DEMO_MODE === '1';
}

// ---------------------------------------------------------------------------
// Runtime configuration guard
//
// Development stays permissive: DEMO_MODE=1 and the local dev secret are fine.
// Staging and production are treated as non-development environments: demo
// fixtures are refused, SESSION_SECRET must be at least 32 characters and
// SITE_ORIGIN must be a real HTTPS origin. The deploy and launch checks call
// validateRuntimeConfig() before anything is uploaded; the index middleware
// should call assertRuntimeConfig(c.env) at the top of each deployment.
// ---------------------------------------------------------------------------

export type AppEnvironment = 'development' | 'preview' | 'staging' | 'production' | 'test';

export interface RuntimeConfigIssue {
  field: 'APP_ENV' | 'DEMO_MODE' | 'SESSION_SECRET' | 'SITE_ORIGIN';
  severity: 'error' | 'warning';
  message: string;
}

const KNOWN_DEV_SECRETS = new Set([
  'dev-local-only-secret-change-me',
  'local-dev-secret-for-qa-only',
  'test-secret-value-that-is-long-enough',
]);

const PLACEHOLDER_RE = /<REPLACE|REPLACE_|example\.(?:com|org|invalid|test)|placeholder|changeme/i;

export function resolveAppEnvironment(value: string | undefined): AppEnvironment | null {
  if (value === undefined || value === null || value.trim() === '') return 'development';
  const normalised = value.trim().toLowerCase();
  if (normalised === 'development' || normalised === 'dev' || normalised === 'local') return 'development';
  if (normalised === 'preview') return 'preview';
  if (normalised === 'staging' || normalised === 'stage') return 'staging';
  if (normalised === 'production' || normalised === 'prod') return 'production';
  if (normalised === 'test') return 'test';
  return null;
}

export type RuntimeConfigInput = Pick<Bindings, 'APP_ENV' | 'DEMO_MODE' | 'SESSION_SECRET' | 'SITE_ORIGIN'>;

/**
 * Check the runtime configuration. Pure and deterministic so it can be used
 * from a Worker, a test or a command-line release check.
 */
export function validateRuntimeConfig(env: RuntimeConfigInput): RuntimeConfigIssue[] {
  const issues: RuntimeConfigIssue[] = [];
  const environment = resolveAppEnvironment(env.APP_ENV);
  if (!environment) {
    issues.push({
      field: 'APP_ENV',
      severity: 'error',
      message: `APP_ENV="${env.APP_ENV}" is not recognised. Use development, staging, production or test.`,
    });
    return issues;
  }
  const strict = environment === 'production' || environment === 'staging' || environment === 'preview';
  if (!strict) return issues;

  if (env.DEMO_MODE === '1' || String(env.DEMO_MODE ?? '').toLowerCase() === 'true') {
    issues.push({
      field: 'DEMO_MODE',
      severity: 'error',
      message: `DEMO_MODE is enabled in ${environment}. Demonstration fixtures must never reach production or staging.`,
    });
  }

  const secret = env.SESSION_SECRET ?? '';
  if (secret.trim() === '') {
    issues.push({
      field: 'SESSION_SECRET',
      severity: 'error',
      message: `SESSION_SECRET is not set. ${environment} needs a random secret of at least 32 characters.`,
    });
  } else if (secret.length < 32) {
    issues.push({
      field: 'SESSION_SECRET',
      severity: 'error',
      message: `SESSION_SECRET is too short (${secret.length} characters). Use at least 32 random characters.`,
    });
  } else if (KNOWN_DEV_SECRETS.has(secret) || /change[-_ ]?me/i.test(secret)) {
    issues.push({
      field: 'SESSION_SECRET',
      severity: 'error',
      message: 'SESSION_SECRET still looks like a development or example secret. Generate a fresh random value.',
    });
  }

  const origin = (env.SITE_ORIGIN ?? '').trim();
  if (origin === '') {
    issues.push({
      field: 'SITE_ORIGIN',
      severity: 'error',
      message: `SITE_ORIGIN is not set. ${environment} needs the final https:// origin for canonical URLs and feeds.`,
    });
  } else if (PLACEHOLDER_RE.test(origin)) {
    issues.push({
      field: 'SITE_ORIGIN',
      severity: 'error',
      message: `SITE_ORIGIN still contains a placeholder value (${origin}). Set the real domain before deploying.`,
    });
  } else {
    let parsed: URL | null = null;
    try {
      parsed = new URL(origin);
    } catch {
      parsed = null;
    }
    if (!parsed) {
      issues.push({ field: 'SITE_ORIGIN', severity: 'error', message: `SITE_ORIGIN="${origin}" is not a valid URL.` });
    } else {
      if (parsed.protocol !== 'https:') {
        issues.push({ field: 'SITE_ORIGIN', severity: 'error', message: 'SITE_ORIGIN must use https:// in staging and production.' });
      }
      if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
        issues.push({ field: 'SITE_ORIGIN', severity: 'error', message: 'SITE_ORIGIN must be an origin only, with no path, query or fragment.' });
      }
    }
  }

  return issues;
}

/**
 * Throws when the configuration would put demo data or a weak secret into a
 * staging or production deployment. Call it at Worker startup / in middleware.
 */
export function assertRuntimeConfig(env: RuntimeConfigInput): void {
  const errors = validateRuntimeConfig(env).filter((issue) => issue.severity === 'error');
  if (errors.length > 0) {
    throw new Error(`Unsafe ${env.APP_ENV ?? 'development'} configuration: ${errors.map((issue) => issue.message).join(' ')}`);
  }
}
