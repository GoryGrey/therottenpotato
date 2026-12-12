import type { D1Database, R2BucketLike } from './d1';

export interface Bindings {
  DB: D1Database;
  FILES?: R2BucketLike;
  /** Optional public origin, e.g. https://therottenpotato.com. Used for canonical URLs. */
  SITE_ORIGIN?: string;
  /** "1" enables the isolated demonstration dataset. Production must leave this unset. */
  DEMO_MODE?: string;
  /** Secret used to sign CSRF tokens. Required before owner/auth features are exposed. */
  SESSION_SECRET?: string;
  /** Optional: bearer token for authenticated external research workers. */
  INGEST_TOKEN?: string;
  /** Optional: contact address published on policy pages. */
  CONTACT_EMAIL?: string;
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
