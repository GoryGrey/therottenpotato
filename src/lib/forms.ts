import type { Context } from 'hono';
import type { AppEnv, SessionUser } from './env';
import { SESSION_COOKIE, hasRole, isSameOrigin, verifyCsrf } from './auth';

/**
 * Form reading, validation and mutation guards.
 *
 * Every state-changing request runs through checkMutation(): it enforces an
 * authenticated session (when required), a minimum role, a same-origin check
 * and a CSRF token bound to the session. Routes never trust raw form data.
 */

export function sessionTokenFromRequest(c: Context<AppEnv>): string | undefined {
  const header = c.req.header('cookie');
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === SESSION_COOKIE) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

export function clientIp(c: Context<AppEnv>): string {
  return (
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-real-ip') ??
    (c.req.header('x-forwarded-for') ?? '').split(',')[0]?.trim() ??
    'unknown'
  );
}

export async function readForm(c: Context<AppEnv>): Promise<Record<string, string | string[]>> {
  const parsed = (await c.req.parseBody()) as Record<string, string | File | (string | File)[]>;
  const out: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (Array.isArray(value)) {
      out[key] = value.filter((v): v is string => typeof v === 'string').slice(0, 200);
    } else if (typeof value === 'string') {
      out[key] = value;
    }
  }
  return out;
}

export function str(form: Record<string, string | string[]>, key: string): string {
  const value = form[key];
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export function lineList(form: Record<string, string | string[]>, key: string, max = 40): string[] {
  return str(form, key)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, max);
}

export function commaList(form: Record<string, string | string[]>, key: string, max = 30): string[] {
  return str(form, key)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, max);
}

export function bool(form: Record<string, string | string[]>, key: string): boolean {
  const value = str(form, key).toLowerCase();
  return value === '1' || value === 'on' || value === 'true' || value === 'yes';
}

/** Accepts "1,599", "1599.00", "$1599" and returns cents. */
export function priceToCents(input: string): number | null {
  const cleaned = input.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0 || value > 10_000_000) return null;
  return Math.round(value * 100);
}

export function safeNext(value: string | null | undefined, fallback = '/'): string {
  if (!value) return fallback;
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;
  if (value.includes('\\') || value.includes('\n') || value.includes('\r')) return fallback;
  return value.slice(0, 300);
}

export function slugIsValid(value: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 90;
}

export function isoDateOrNull(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

/** Validated access to submitted values with a shared error list. */
export class Form {
  readonly errors: string[] = [];

  constructor(readonly raw: Record<string, string | string[]>) {}

  value(key: string): string {
    return str(this.raw, key).trim();
  }

  optional(key: string, options: { max?: number; label?: string } = {}): string | null {
    const value = this.value(key).slice(0, options.max ?? 2000);
    return value === '' ? null : value;
  }

  text(
    key: string,
    options: { label: string; required?: boolean; min?: number; max?: number },
  ): string {
    const value = this.value(key);
    const label = options.label;
    if (!value) {
      if (options.required) this.errors.push(`${label} is required.`);
      return '';
    }
    if (value.length < (options.min ?? 1)) this.errors.push(`${label} must be at least ${options.min} characters.`);
    if (value.length > (options.max ?? 2000)) this.errors.push(`${label} must be ${options.max ?? 2000} characters or fewer.`);
    return value.slice(0, options.max ?? 2000);
  }

  email(key = 'email'): string {
    const value = this.value(key).toLowerCase().slice(0, 254);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) this.errors.push('Enter a valid email address.');
    return value;
  }

  int(key: string, options: { label: string; min?: number; max?: number; required?: boolean; fallback?: number }): number | null {
    const raw = this.value(key);
    if (!raw) {
      if (options.required) this.errors.push(`${options.label} is required.`);
      return options.fallback ?? null;
    }
    const value = Number(raw);
    if (!Number.isInteger(value)) {
      this.errors.push(`${options.label} must be a whole number.`);
      return options.fallback ?? null;
    }
    if (options.min !== undefined && value < options.min) this.errors.push(`${options.label} must be at least ${options.min}.`);
    if (options.max !== undefined && value > options.max) this.errors.push(`${options.label} must be at most ${options.max}.`);
    return value;
  }

  pick<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
    const value = this.value(key) as T;
    return allowed.includes(value) ? value : fallback;
  }

  slug(key: string, fallbackSource: string): string {
    let value = this.value(key).toLowerCase();
    if (!value) {
      value = fallbackSource
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[^\w\s-]/g, '')
        .trim()
        .replace(/[\s_]+/g, '-')
        .replace(/-+/g, '-')
        .slice(0, 90);
    }
    if (!slugIsValid(value)) {
      this.errors.push('The web address may contain only lowercase letters, numbers and single hyphens.');
      return value.slice(0, 90);
    }
    return value;
  }

  date(key: string, label: string): string | null {
    const raw = this.value(key);
    if (!raw) return null;
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) {
      this.errors.push(`${label} is not a valid date.`);
      return null;
    }
    return date.toISOString();
  }

  url(key: string, label: string): string | null {
    const raw = this.value(key);
    if (!raw) return null;
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('scheme');
      return url.toString().slice(0, 500);
    } catch {
      this.errors.push(`${label} must be a full web address starting with https://`);
      return null;
    }
  }

  fail(message: string): void {
    this.errors.push(message);
  }

  get ok(): boolean {
    return this.errors.length === 0;
  }
}

export type MutationCheck =
  | { ok: true; user: SessionUser; form: Record<string, string | string[]>; token: string | undefined }
  | { ok: false; response: Response };

/**
 * Guard for state-changing requests.
 * @param minRole Lowest role allowed. Omit for endpoints that accept any signed-in user.
 * @param allowAnonymous Permit unauthenticated mutations (registration, login).
 */
export async function checkMutation(
  c: Context<AppEnv>,
  options: { minRole?: SessionUser['role']; allowAnonymous?: boolean; loginNext?: string } = {},
): Promise<MutationCheck> {
  const origin = c.get('origin');
  if (!isSameOrigin(c.req.raw, origin)) {
    return { ok: false, response: c.text('Cross-origin request rejected.', 403) };
  }

  const user = c.get('user');
  if (!user) {
    if (!options.allowAnonymous) {
      const next = encodeURIComponent(options.loginNext ?? new URL(c.req.url).pathname);
      return { ok: false, response: c.redirect(`/login?next=${next}`, 303) };
    }
  } else if (options.minRole && !hasRole(user, options.minRole)) {
    return { ok: false, response: c.text('You do not have permission to do that.', 403) };
  }

  const form = await readForm(c);
  const token = sessionTokenFromRequest(c);
  const submitted = typeof form['_csrf'] === 'string' ? form['_csrf'] : Array.isArray(form['_csrf']) ? form['_csrf'][0] : undefined;
  if (!(await verifyCsrf(c.env, token, submitted))) {
    return { ok: false, response: c.text('Your form expired. Reload the page and try again.', 403) };
  }

  return { ok: true, user: user as SessionUser, form, token };
}
