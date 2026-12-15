import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'node:fs';
import { createLocalD1 } from '../../scripts/d1-shim';
import { ensureSchema } from './db';
import {
  cookieOptions,
  csrfToken,
  hashPassword,
  isSameOrigin,
  isEmail,
  rateLimit,
  readCookie,
  verifyCsrf,
  verifyPassword,
} from './auth';
import { hashLocalAsset, normaliseStorageKey } from './media';
import { Form, safeNext } from './forms';
import { esc, html, jsonForScript, markdown } from './html';
import {
  UnsafeFetchError,
  fetchWithSafeRedirects,
  isPrivateHostname,
  isSafeExternalUrl,
  sameOriginReturnPath,
  stripInvisibleChars,
} from './security';
import { ADAPTERS, parseRss, safeUrl, stripHtml } from './ingest';
import { FeedError, fetchFeed, stripHtml as newsroomStripHtml } from './newsroom';
import { fetchPage } from './review-harvest';
import type { SourceRow } from './repo';
import type { Bindings } from './env';
import { app } from '../index';

const paths: string[] = [];

afterAll(() => {
  for (const path of paths) {
    for (const suffix of ['', '-shm', '-wal']) {
      try {
        rmSync(path + suffix, { force: true });
      } catch {
        /* best effort */
      }
    }
  }
});

async function testApp() {
  mkdirSync('.data', { recursive: true });
  const path = `.data/test-security-${Date.now()}-${Math.floor(Math.random() * 100_000)}.db`;
  paths.push(path);
  const db = createLocalD1(path);
  await ensureSchema(db);
  const env: Bindings = {
    DB: db,
    SESSION_SECRET: 'test-secret-value-that-is-long-enough',
    DEMO_MODE: '0',
  };
  return { db, env };
}

function fakeRssSource(endpoint: string, kind = 'rss'): SourceRow {
  return {
    id: 'src-1',
    slug: 'test-source',
    name: 'Test Source',
    url: 'https://example.com',
    kind,
    reliability: 70,
    permission_status: 'api_terms',
    notes: null,
    endpoint,
    schedule: null,
    enabled: 1,
    last_checked_at: null,
    last_status: null,
    created_at: new Date().toISOString(),
  } as SourceRow;
}

describe('cookies and sessions', () => {
  test('cookie parsing does not throw on malformed percent escapes', () => {
    expect(readCookie('rp_session=%E0%A4%A', 'rp_session')).toBeUndefined();
    expect(readCookie('rp_session=%ZZ; other=1', 'rp_session')).toBeUndefined();
    expect(readCookie('other=1; rp_session=abc%20def', 'rp_session')).toBe('abc def');
    expect(readCookie(undefined, 'rp_session')).toBeUndefined();
  });

  test('session cookie is HttpOnly and SameSite=Lax, Secure only over https', () => {
    const insecure = cookieOptions(false);
    expect(insecure).toContain('HttpOnly');
    expect(insecure).toContain('SameSite=Lax');
    expect(insecure).not.toContain('Secure');
    expect(cookieOptions(true)).toContain('; Secure');
  });

  test('password hashes verify and malformed stored hashes fail closed', async () => {
    const hash = await hashPassword('a long unique test password');
    expect(await verifyPassword('a long unique test password', hash)).toBe(true);
    expect(await verifyPassword('wrong password', hash)).toBe(false);
    expect(await verifyPassword('x', '')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2$notanumber$AAAA$AAAA')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2$210000$%%%$%%%')).toBe(false);
    expect(await verifyPassword('x', `pbkdf2$999999999$AAAAAAAAAAAAAAAAAAAAAA==$${hash.split('$')[3]}`)).toBe(false);
    expect(await verifyPassword('x', 'plain-text-password')).toBe(false);
  });

  test('csrf tokens bind to the session and require a configured secret', async () => {
    const env = { DB: {} as never, SESSION_SECRET: 'a-secret-at-least-16-chars' } as Bindings;
    const anon = await csrfToken(env, undefined);
    const user = await csrfToken(env, 'session-one');
    expect(anon).not.toBe(user);
    expect(await verifyCsrf(env, 'session-one', user)).toBe(true);
    expect(await verifyCsrf(env, 'session-two', user)).toBe(false);
    expect(await verifyCsrf(env, 'session-one', undefined)).toBe(false);
    const noSecret = { DB: {} as never } as Bindings;
    expect(await csrfToken(noSecret, 'session-one')).toBe('');
    expect(await verifyCsrf(noSecret, 'session-one', '')).toBe(false);
  });

  test('rate limiting accepts the stated number of hits and then refuses', () => {
    const key = `test-rate-${Date.now()}-${Math.random()}`;
    expect(rateLimit(key, 2, 60_000)).toBe(true);
    expect(rateLimit(key, 2, 60_000)).toBe(true);
    expect(rateLimit(key, 2, 60_000)).toBe(false);
    expect(rateLimit(`${key}-other`, 2, 60_000)).toBe(true);
  });

  test('same-origin checks reject cross-site and missing origins', () => {
    const same = new Request('https://therottenpotato.com/login', {
      method: 'POST',
      headers: { origin: 'https://therottenpotato.com' },
    });
    const evil = new Request('https://therottenpotato.com/login', {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
    });
    const refererOnly = new Request('https://therottenpotato.com/login', {
      method: 'POST',
      headers: { referer: 'https://therottenpotato.com/newsletter' },
    });
    const none = new Request('https://therottenpotato.com/login', { method: 'POST' });
    expect(isSameOrigin(same, 'https://therottenpotato.com')).toBe(true);
    expect(isSameOrigin(evil, 'https://therottenpotato.com')).toBe(false);
    expect(isSameOrigin(refererOnly, 'https://therottenpotato.com')).toBe(true);
    expect(isSameOrigin(none, 'https://therottenpotato.com')).toBe(false);
  });
});

describe('external URL and SSRF protection', () => {
  test('private, loopback, link-local and metadata hosts are refused', () => {
    for (const host of [
      'localhost',
      '127.0.0.1',
      '127.1',
      '2130706433',
      '0x7f000001',
      '10.0.0.5',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '[::1]',
      '[::]',
      '[fd00::1]',
      '[fe80::1]',
      'metadata.google.internal',
      'printer.local',
      'localhost.',
    ]) {
      expect(isPrivateHostname(host)).toBe(true);
    }
    for (const host of ['example.com', '93.184.216.34', '8.8.8.8', '172.32.0.1', '[2606:4700:4700::1111]']) {
      expect(isPrivateHostname(host)).toBe(false);
    }
  });

  test('only public http(s) URLs without credentials are accepted', () => {
    expect(isSafeExternalUrl('https://example.com/feed.xml')).toBe(true);
    expect(isSafeExternalUrl('http://example.com/feed.xml')).toBe(true);
    expect(isSafeExternalUrl('http://example.com/feed.xml', { httpsOnly: true })).toBe(false);
    expect(isSafeExternalUrl('https://user:pass@example.com/')).toBe(false);
    expect(isSafeExternalUrl('http://127.0.0.1:8787/admin')).toBe(false);
    expect(isSafeExternalUrl('http://127.1/')).toBe(false);
    expect(isSafeExternalUrl('http://2130706433/')).toBe(false);
    expect(isSafeExternalUrl('http://[::1]:8787/')).toBe(false);
    expect(isSafeExternalUrl('http://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSafeExternalUrl('http://10.0.0.1/')).toBe(false);
    expect(isSafeExternalUrl('http://localhost:6379/')).toBe(false);
    expect(isSafeExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeExternalUrl('https://example.com/a b')).toBe(false);
    expect(isSafeExternalUrl('')).toBe(false);
    expect(isSafeExternalUrl(null)).toBe(false);
  });

  test('the admin form URL field refuses private addresses and accepts public ones', () => {
    const form = new Form({ website: 'http://127.0.0.1:8787/admin' });
    expect(form.url('website', 'Official website')).toBeNull();
    expect(form.ok).toBe(false);

    const good = new Form({ website: 'https://example.com/product' });
    expect(good.url('website', 'Official website')).toBe('https://example.com/product');
    expect(good.ok).toBe(true);
  });

  test('safeNext refuses protocol-relative, backslash and control-character targets', () => {
    expect(safeNext('/account?tab=1', '/account')).toBe('/account?tab=1');
    expect(safeNext('//evil.example', '/account')).toBe('/account');
    expect(safeNext('/\\evil.example', '/account')).toBe('/account');
    expect(safeNext('/ok\nLocation: https://evil.example', '/account')).toBe('/account');
    expect(safeNext('/ok\t/x', '/account')).toBe('/account');
    expect(safeNext('https://evil.example', '/account')).toBe('/account');
    expect(safeNext(undefined, '/account')).toBe('/account');
    expect(safeNext('//evil.example')).toBe('/');
  });

  test('referer return paths stay on the same origin', () => {
    const origin = 'https://therottenpotato.com';
    expect(sameOriginReturnPath('https://therottenpotato.com/couch-potatoes?page=2', origin, '/')).toBe(
      '/couch-potatoes?page=2',
    );
    expect(sameOriginReturnPath('https://evil.example/couch-potatoes', origin, '/couch-potatoes')).toBe(
      '/couch-potatoes',
    );
    expect(sameOriginReturnPath('//evil.example/x', origin, '/couch-potatoes')).toBe('/couch-potatoes');
    expect(sameOriginReturnPath(undefined, origin, '/couch-potatoes')).toBe('/couch-potatoes');
  });

  test('ingestion adapters refuse private endpoints before any fetch', async () => {
    for (const [kind, endpoint] of [
      ['rss', 'http://127.0.0.1:8787/rss.xml'],
      ['rss', 'http://169.254.169.254/latest/meta-data'],
      ['http_json', 'https://192.168.1.10/feed.json'],
    ] as const) {
      let called = false;
      const fetchImpl = (async () => {
        called = true;
        throw new Error('must not fetch');
      }) as unknown as typeof fetch;
      const adapter = ADAPTERS[kind];
      let failed = false;
      try {
        await adapter?.fetchItems(fakeRssSource(endpoint, kind), {
          fetchImpl,
          signal: AbortSignal.timeout(500),
        });
      } catch {
        failed = true;
      }
      expect(failed).toBe(true);
      expect(called).toBe(false);
    }
  });

  test('media storage keys cannot escape public/', async () => {
    for (const key of [
      '/../package.json',
      '/media/../../package.json',
      'media/image.webp',
      '/media\\image.webp',
      '//evil.example/x',
      'https://example.com/x.webp',
      '/media/%2e%2e/package.json',
    ]) {
      expect(normaliseStorageKey(key)).toBeNull();
    }
    expect(normaliseStorageKey('/img/editorial/charts/kernel-fixes-2026.svg')).toBe(
      '/img/editorial/charts/kernel-fixes-2026.svg',
    );
    expect(await hashLocalAsset('/../package.json')).toBeNull();
    expect(await hashLocalAsset('/media/../../package.json')).toBeNull();
  });

  test('discovered item links pointing at private hosts are dropped', () => {
    expect(safeUrl('http://127.0.0.1/admin')).toBeNull();
    expect(safeUrl('https://example.com/article')).toBe('https://example.com/article');
  });
});

describe('untrusted text and output escaping', () => {
  test('invisible control and bidi characters are removed', () => {
    const dirty = 'Hello\u202E\u200B\u0007 world\u2066\uFEFF!\u2028next';
    expect(stripInvisibleChars(dirty)).toBe('Hello world! next');
    expect(stripHtml('<script>alert(1)</script><p>Safe\u202E text</p>')).toBe('Safe text');
    expect(newsroomStripHtml('<b>Title</b>\u200B here')).toBe('Title here');
  });

  test('feed parsing strips scripts, tags and invisible characters', () => {
    const xml = `<rss><channel><item>
      <title><![CDATA[New \u202Eboard <script>alert(1)</script>ships]]></title>
      <link>https://example.org/story</link>
      <description>Summary with <b>markup</b>\u200B and zero width.</description>
      <pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate>
    </item></channel></rss>`;
    const items = parseRss(xml);
    expect(items).toHaveLength(1);
    expect(items[0]?.title).toBe('New board ships');
    expect(items[0]?.summary).toBe('Summary with markup and zero width.');
    expect(items[0]?.title).not.toContain('\u202E');
    expect(JSON.stringify(items)).not.toContain('<script');
  });

  test('markdown and template helpers escape HTML and script-breaking payloads', () => {
    const rendered = markdown('<img src=x onerror=alert(1)>\n\n[click](javascript:alert(1))\n\n[x](https://example.com/"onmouseover="alert(1))').toString();
    expect(rendered).not.toContain('<img');
    expect(rendered).not.toContain('href="javascript:');
    expect(rendered).not.toContain('" onmouseover="');
    expect(rendered).toContain('&lt;img');

    const escaped = html`<p title="${'"><script>alert(1)</script>'}">${'<b>x</b>'}</p>`.toString();
    expect(escaped).toBe('<p title="&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;">&lt;b&gt;x&lt;/b&gt;</p>');
    expect(esc(`"'>`)).toBe('&quot;&#39;&gt;');

    const json = jsonForScript({ text: '</script><script>alert(1)</script>' });
    expect(json).not.toContain('</script>');
    expect(json).toContain('\\u003c/script\\u003e');
  });

  test('newsroom feed fetch refuses private addresses without calling fetch', async () => {
    let called = false;
    const fetchImpl = (async () => {
      called = true;
      throw new Error('must not fetch');
    }) as unknown as typeof fetch;
    await expect(
      fetchFeed({ feed_url: 'http://localhost:8787/feed', slug: 'x', name: 'X' }, fetchImpl),
    ).rejects.toBeInstanceOf(FeedError);
    expect(called).toBe(false);
  });

  test('review harvest refuses private https pages before robots or page fetch', async () => {
    let called = false;
    const fetchImpl = (async () => {
      called = true;
      throw new Error('must not fetch');
    }) as unknown as typeof fetch;
    const outcome = await fetchPage('https://127.0.0.1/review', fetchImpl);
    expect(outcome.status).toBe(0);
    expect(outcome.note).toBe('Only public https pages are fetched.');
    expect(called).toBe(false);
    const v6 = await fetchPage('https://[::1]/review', fetchImpl);
    expect(v6.status).toBe(0);
    expect(called).toBe(false);
  });

  test('safe fetch re-validates every redirect hop and blocks private or downgrade targets', async () => {
    const urls: string[] = [];
    const redirectTo = (location: string, status = 302) =>
      (async (input: string | URL | Request, init?: RequestInit) => {
        urls.push(String(input));
        expect(init?.redirect).toBe('manual');
        return new Response(null, { status, headers: { location } });
      }) as unknown as typeof fetch;

    await expect(
      fetchWithSafeRedirects('https://example.com/feed', {}, { fetchImpl: redirectTo('http://127.0.0.1/admin') }),
    ).rejects.toBeInstanceOf(UnsafeFetchError);
    expect(urls).toEqual(['https://example.com/feed']);

    const downgradeUrls: string[] = [];
    const downgrade = (async (input: string | URL | Request) => {
      downgradeUrls.push(String(input));
      return new Response(null, { status: 301, headers: { location: 'http://example.com/plain' } });
    }) as unknown as typeof fetch;
    await expect(
      fetchWithSafeRedirects('https://example.com/start', {}, { fetchImpl: downgrade, httpsOnly: true }),
    ).rejects.toBeInstanceOf(UnsafeFetchError);
    expect(downgradeUrls).toEqual(['https://example.com/start']);

    const hops: string[] = [];
    const chain = (async (input: string | URL | Request) => {
      const url = String(input);
      hops.push(url);
      if (url === 'https://example.com/start') {
        return new Response(null, { status: 302, headers: { location: '/next' } });
      }
      return new Response('ok', { status: 200 });
    }) as unknown as typeof fetch;
    const response = await fetchWithSafeRedirects('https://example.com/start', {}, { fetchImpl: chain, httpsOnly: true });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('ok');
    expect(hops).toEqual(['https://example.com/start', 'https://example.com/next']);

    const loop = (async () => new Response(null, { status: 302, headers: { location: '/loop' } })) as unknown as typeof fetch;
    await expect(
      fetchWithSafeRedirects('https://example.com/loop', {}, { fetchImpl: loop, maxRedirects: 2 }),
    ).rejects.toBeInstanceOf(UnsafeFetchError);
  });
});

describe('HTTP middleware', () => {
  test('malformed session cookie does not cause a 500', async () => {
    const { env } = await testApp();
    const response = await app.fetch(
      new Request('http://test.local/login', { headers: { cookie: 'rp_session=%E0%A4%A' } }),
      env,
    );
    expect(response.status).toBe(200);
  });

  test('security headers are present and admin pages are not cacheable', async () => {
    const { env } = await testApp();
    const login = await app.fetch(new Request('http://test.local/login'), env);
    expect(login.headers.get('x-content-type-options')).toBe('nosniff');
    expect(login.headers.get('x-frame-options')).toBe('DENY');
    expect(login.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(login.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(login.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(login.headers.get('cache-control')).toBe('no-store');
    expect(login.headers.get('strict-transport-security')).toBeNull();

    const admin = await app.fetch(new Request('http://test.local/admin'), env);
    expect(admin.status).toBe(303);
    expect(admin.headers.get('cache-control')).toBe('no-store');

    const secure = await app.fetch(new Request('https://therottenpotato.com/login'), env);
    expect(secure.headers.get('strict-transport-security')).toBe('max-age=31536000');
  });

  test('oversized request bodies are rejected with 413', async () => {
    const { env } = await testApp();
    const big = 'a=' + 'x'.repeat(2 * 1024 * 1024 + 64);
    const response = await app.fetch(
      new Request('http://test.local/login', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://test.local' },
        body: big,
      }),
      env,
    );
    expect(response.status).toBe(413);
  });

  test('cross-origin and missing-CSRF mutations are rejected', async () => {
    const { env } = await testApp();
    const token = await csrfToken(env, undefined);
    const body = new URLSearchParams({ _csrf: token, email: 'reader@example.com', consent: '1' }).toString();

    const crossSite = await app.fetch(
      new Request('http://test.local/newsletter/subscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.example' },
        body,
      }),
      env,
    );
    expect(crossSite.status).toBe(403);

    const noCsrf = await app.fetch(
      new Request('http://test.local/newsletter/subscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://test.local' },
        body: new URLSearchParams({ email: 'reader@example.com', consent: '1' }).toString(),
      }),
      env,
    );
    expect(noCsrf.status).toBe(403);

    // A configured provider opens collection (the default with none returns 503).
    env.NEWSLETTER_PROVIDER = 'sandbox';
    const sameOrigin = await app.fetch(
      new Request('http://test.local/newsletter/subscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'http://test.local' },
        body,
      }),
      env,
    );
    expect(sameOrigin.status).toBe(303);
  });

  test('email validation is bounded and rejects malformed input', () => {
    expect(isEmail('reader@example.com')).toBe(true);
    expect(isEmail('not-an-email')).toBe(false);
    expect(isEmail(`${'a'.repeat(250)}@example.com`)).toBe(false);
  });
});
