/**
 * Security helpers shared by routes and ingestion code.
 *
 * Pure module: no Node built-ins, so it imports cleanly in the Worker runtime.
 */

const INVISIBLE_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

/**
 * Remove control characters, zero-width characters and bidirectional
 * overrides from untrusted text (feed titles, summaries, stored form input)
 * and collapse whitespace.
 */
export function stripInvisibleChars(value: string): string {
  return value
    .replace(INVISIBLE_CHARS, '')
    .replace(/[\u2028\u2029]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function isPrivateIPv4(host: string): boolean | null {
  const match = IPV4_RE.exec(host);
  if (!match) return null;
  const raw = match.slice(1);
  // Leading-zero octets (octal shorthand) and out-of-range values are refused.
  if (raw.some((part) => part.length > 1 && part.startsWith('0'))) return true;
  const octets = raw.map(Number);
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = octets as [number, number, number];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

/**
 * True for loopback, private-network, link-local, reserved and metadata
 * hostnames and IP literals. Used to keep server-side fetches away from
 * internal services (SSRF defence).
 */
export function isPrivateHostname(hostname: string): boolean {
  let host = hostname.trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  host = host.replace(/\.+$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === 'metadata' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  ) {
    return true;
  }
  const ipv4 = isPrivateIPv4(host);
  if (ipv4 !== null) return ipv4;
  if (host.includes(':')) {
    // IPv6 literal: allow only global unicast (2000::/3). Loopback,
    // unique-local (fc00::/7), link-local (fe80::/10) and mapped addresses
    // are refused.
    if (host === '::' || host === '::1') return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(host);
    if (mapped) return isPrivateHostname(mapped[1] as string);
    const first = host.split(':')[0] ?? '';
    return !/^[23][0-9a-f]{0,3}$/.test(first);
  }
  // Short or non-standard numeric hosts (for example 127.1, 2130706433 or
  // 0x7f000001). The URL parser normally rewrites these to a dotted quad; a
  // raw hostname in any such form is refused rather than guessed at.
  if (/^[0-9]+(\.[0-9]+)*$/.test(host) || /^0x[0-9a-f.]+$/.test(host)) return true;
  return false;
}

/**
 * Validate a URL that server-side code may fetch or store as a citation.
 * Rejects non-web schemes, embedded credentials, private hosts and control
 * characters. Set `httpsOnly` for endpoints that must be encrypted.
 */
export function isSafeExternalUrl(
  value: string | null | undefined,
  options: { httpsOnly?: boolean } = {},
): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (/[\u0000-\u0020\u007f]/.test(trimmed)) return false;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && !options.httpsOnly)) return false;
  if (url.username || url.password) return false;
  if (!url.hostname) return false;
  if (isPrivateHostname(url.hostname)) return false;
  return true;
}

/** Turn a Referer (or a relative path) into a same-origin path, or fall back. */
export function sameOriginReturnPath(
  value: string | null | undefined,
  origin: string,
  fallback: string,
): string {
  if (!value) return fallback;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin) return fallback;
    const path = `${url.pathname}${url.search}${url.hash}`;
    if (!path.startsWith('/') || path.startsWith('//')) return fallback;
    return path;
  } catch {
    return fallback;
  }
}

export class UnsafeFetchError extends Error {}

/**
 * Fetch a public URL and validate every redirect hop before following it.
 * Redirects are handled manually so a public URL cannot bounce the request to
 * loopback, a private network, a metadata endpoint or a non-web scheme. Once a
 * request has used HTTPS, later hops must stay on HTTPS.
 */
export async function fetchWithSafeRedirects(
  input: string | URL,
  init: RequestInit = {},
  options: { fetchImpl?: typeof fetch; maxRedirects?: number; httpsOnly?: boolean } = {},
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? fetch;
  let current = new URL(String(input));
  let httpsRequired = options.httpsOnly === true || current.protocol === 'https:';
  const maxRedirects = options.maxRedirects ?? 5;
  for (let hop = 0; ; hop += 1) {
    if (!isSafeExternalUrl(current.toString(), { httpsOnly: httpsRequired })) {
      throw new UnsafeFetchError('Refusing to fetch a non-public or disallowed URL.');
    }
    const response = await fetchImpl(current.toString(), { ...init, redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return response;
      if (hop >= maxRedirects) throw new UnsafeFetchError('Too many redirects.');
      let next: URL;
      try {
        next = new URL(location, current);
      } catch {
        throw new UnsafeFetchError('Invalid redirect target.');
      }
      if (current.protocol === 'https:' || next.protocol === 'https:') httpsRequired = true;
      try {
        await response.body?.cancel();
      } catch {
        /* body may already be empty */
      }
      current = next;
      continue;
    }
    return response;
  }
}
