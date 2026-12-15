import type { D1Database } from './d1';
import type { Bindings, SessionUser } from './env';

/**
 * Password hashing with PBKDF2-SHA256 (WebCrypto, available on Workers and Bun).
 * Format: pbkdf2$<iterations>$<salt-b64>$<hash-b64>
 */
const ITERATIONS = 210_000;
const KEY_LENGTH = 32;

function b64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function unb64(value: string): Uint8Array {
  const s = atob(value);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as unknown as BufferSource, iterations, hash: 'SHA-256' },
    key,
    KEY_LENGTH * 8,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const parts = stored.split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
    const iterations = Number(parts[1]);
    if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 5_000_000) return false;
    const salt = unb64(parts[2] as string);
    const expected = unb64(parts[3] as string);
    if (salt.length < 8 || expected.length !== KEY_LENGTH) return false;
    const actual = await pbkdf2(password, salt, iterations);
    let diff = 0;
    for (let i = 0; i < actual.length; i++) diff |= actual[i]! ^ expected[i]!;
    return diff === 0;
  } catch {
    // A malformed hash must fail the sign-in, never throw a 500.
    return false;
  }
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function randomToken(bytes = 32): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  let s = '';
  for (const b of buf) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const SESSION_COOKIE = 'rp_session';
const SESSION_DAYS = 30;

/**
 * Read one cookie value. A malformed percent-escape in any cookie header must
 * not throw: it is treated as absent so an attacker cannot force a 500.
 */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() !== name) continue;
    const raw = part.slice(index + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

interface SessionRow {
  id: string;
  user_id: string;
  expires_at: string;
  email: string;
  display_name: string;
  role: SessionUser['role'];
  status: string;
}

export async function createSession(
  db: D1Database,
  userId: string,
  userAgent: string | null,
): Promise<{ token: string; expiresAt: string }> {
  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  await db
    .prepare(
      `INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(crypto.randomUUID(), userId, tokenHash, now.toISOString(), expires.toISOString(), now.toISOString(), userAgent?.slice(0, 200) ?? null)
    .run();
  return { token, expiresAt: expires.toISOString() };
}

export async function getSessionUser(db: D1Database, token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT s.id, s.user_id, s.expires_at, u.email, u.display_name, u.role, u.status
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .bind(tokenHash)
    .first<SessionRow>();
  if (!row) return null;
  if (row.status !== 'active') return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await db.prepare('DELETE FROM sessions WHERE id = ?').bind(row.id).run();
    return null;
  }
  return {
    id: row.user_id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
  };
}

export async function destroySession(db: D1Database, token: string | undefined): Promise<void> {
  if (!token) return;
  const tokenHash = await sha256Hex(token);
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
}

export function cookieOptions(secure: boolean): string {
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86_400}${secure ? '; Secure' : ''}`;
}

// ---------------------------------------------------------------------------
// CSRF
// ---------------------------------------------------------------------------

function secretFor(env: Bindings): string | null {
  if (env.SESSION_SECRET && env.SESSION_SECRET.length >= 16) return env.SESSION_SECRET;
  if (env.DEMO_MODE === '1') return 'demo-only-csrf-secret-do-not-use-in-production';
  return null;
}

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** CSRF token bound to the session token. Null when no secret is configured. */
export async function csrfToken(env: Bindings, sessionToken: string | undefined): Promise<string> {
  const secret = secretFor(env);
  if (!secret) return '';
  return hmac(secret, `csrf:${sessionToken ?? 'anonymous'}`);
}

export async function verifyCsrf(
  env: Bindings,
  sessionToken: string | undefined,
  submitted: string | undefined,
): Promise<boolean> {
  if (!submitted) return false;
  const expected = await csrfToken(env, sessionToken);
  if (!expected || expected.length !== submitted.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ submitted.charCodeAt(i);
  return diff === 0;
}

/** Same-origin check for state-changing requests (defence in depth). */
export function isSameOrigin(request: Request, origin: string): boolean {
  const source = request.headers.get('origin') ?? request.headers.get('referer');
  if (!source) return false;
  try {
    return new URL(source).origin === origin;
  } catch {
    return false;
  }
}

export const ROLE_RANK: Record<SessionUser['role'], number> = {
  owner: 40,
  editor: 30,
  moderator: 20,
  member: 10,
};

export function hasRole(user: SessionUser | null, min: SessionUser['role']): boolean {
  if (!user) return false;
  return ROLE_RANK[user.role] >= ROLE_RANK[min];
}

// ---------------------------------------------------------------------------
// Best-effort in-isolate rate limiting
// ---------------------------------------------------------------------------

const buckets = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5000) buckets.clear();
  return true;
}

/** Validate an email without pretending to be a full RFC parser. */
export function isEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

export const MIN_PASSWORD_LENGTH = 12;
