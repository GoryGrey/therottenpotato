# Security audit — v0.8.0 prelaunch

**Date:** 15 December 2026
**Scope:** The Rotten Potato application code in `src/`, `scripts/`, the local build/deployment configuration and the published Freebuff Sites preview. Local development runtime and the Worker bundle. Not a penetration test; the preview is public but production is not deployed.
**Method:** Manual code review of authentication, sessions, CSRF, authorisation, input handling, fetch paths and data exposure; targeted reproduction tests; `bun audit` for dependency advisories; automated regression tests added in `src/lib/security.test.ts`.

Status labels: **Fixed** = code changed and a regression test or reproduction confirms the new behaviour. **Accepted risk** = reviewed and documented, not changed. **Owner action** = outside the codebase or this workstream.

## 1. Findings summary

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| F1 | Moderate | Server-side request forgery (SSRF) surface through editable source endpoints and fetchers | **Fixed** (initial URL validation; redirects documented) |
| F2 | Moderate | No request-body size limit before form/JSON parsing (memory/CPU denial of service) | **Fixed** |
| F3 | Low | Malformed percent-escape in the session cookie threw a 500 | **Fixed** |
| F4 | Low | Open redirect through the raw `Referer` header on community vote/report redirects | **Fixed** |
| F5 | Low | Invisible bidi/zero-width/control characters kept from untrusted feed text | **Fixed** |
| F6 | Low | Media storage keys accepted `%2e%2e` (defence in depth for any downstream URL decoding) | **Fixed** |
| F7 | Low | Admin/account pages had no explicit `Cache-Control: no-store`; missing COOP/CORP/HSTS headers | **Fixed** |
| F8 | Low | Malformed stored password hash could throw instead of failing sign-in | **Fixed** |
| F9 | Moderate (dev only) | `esbuild <= 0.24.2` advisory GHSA-67mh-4wv8-2f99 via dev dependencies | **Fixed** (`esbuild` 0.28.2; `bun audit` 0 vulnerabilities) |
| F10 | Low | CSP still allows `script-src 'unsafe-inline'` | **Accepted risk** (documented, migration path below) |
| F11 | Low | Rate limiting is in-memory per isolate; client IP is taken from request headers | **Accepted risk** |
| F12 | Low | `fetch` follows redirects without re-validating each hop | **Fixed** (`fetchWithSafeRedirects` validates every hop) |

No critical or high-severity finding was found in the reviewed code. v0.8.0 closes F9 and F12 and adds authenticated content sync, newsletter collection gating and release hygiene; see section 7.

## 2. Findings and remediation

### F1 — SSRF through editable source endpoints and fetchers (Moderate → Fixed)

**Evidence.** `src/routes/admin.ts` (`POST /admin/sources/:id`) stored `endpoint` as a free-text string with no validation. `src/lib/ingest.ts` fetched RSS endpoints (`rssFeed`), JSON endpoints (`httpJson`), and `httpGet` accepted any `http(s)` URL. `src/lib/newsroom.ts` (`fetchFeed`) fetched the stored `feed_url`; `src/lib/review-harvest.ts` (`fetchPage`) checked HTTPS but not the host. A compromised or careless editor account, or a row edited directly in D1/SQLite, could point a fetch at `http://127.0.0.1:…`, `http://169.254.169.254/…`, a LAN host, or another internal service in a non-Cloudflare runtime.

**Fix.**

- New `src/lib/security.ts`: `isPrivateHostname()` and `isSafeExternalUrl()` reject loopback, private, link-local, CGNAT, multicast/reserved ranges, metadata/internal names, IPv6 loopback/ULA/link-local, numeric shorthand (`127.1`, decimal, hex, leading-zero octets), URL credentials, non-web schemes and control characters. `httpsOnly` is available for endpoints that must be encrypted.
- `src/routes/admin.ts`: when saving a source, URL-looking endpoints and the `rss`/`http_json` kinds are checked; refused endpoints fail the form with a clear message and are not written. `http_json` requires HTTPS.
- `src/lib/ingest.ts`: `safeUrl()` applies the same public-host check; `rssFeed` and `httpJson` refuse non-public endpoints; `httpGet()` re-checks every URL before calling `fetch` (defence in depth if a row is edited directly).
- `src/lib/newsroom.ts` (`fetchFeed`) and `src/lib/review-harvest.ts` (`fetchPage`) refuse private/non-public URLs before any request; review fetch keeps robots.txt handling.
- `src/lib/forms.ts` (`Form.url`): admin URL fields (product website/docs, claim evidence, media provenance URLs) now reject private hosts and credentials.

**Evidence / tests.** `src/lib/security.test.ts` — 24 tests: private hostname matrix, URL matrix, adapters refusing private endpoints with zero fetch calls, newsroom feed refusal, review-harvest refusal, `Form.url`, and `safeUrl`. Existing ingestion test "the JSON adapter refuses a non-https endpoint" still passes.

**Residual (F12).** Fixed in v0.8.0: `fetchWithSafeRedirects` uses `redirect: 'manual'` and validates every hop. Workers also block private-network fetches; self-hosted deployments should still restrict outbound egress.

### F2 — Unbounded request bodies (Moderate → Fixed)

**Evidence.** Forms are parsed with `c.req.parseBody()` (`src/lib/forms.ts` → `checkMutation`) and API endpoints read the body with no size cap. An unauthenticated client could send arbitrarily large bodies to any mutation or API route.

**Fix.** `src/index.ts` registers Hono's `bodyLimit` middleware (`2 MiB`) before all routes; `onError` returns `413 Request body is too large.` The middleware sits inside the main middleware so security headers and logging still apply.

**Test.** `security.test.ts` "oversized request bodies are rejected with 413" sends a >2 MiB body to `/login` and gets 413.

### F3 — Malformed cookie caused HTTP 500 (Low → Fixed)

**Evidence.** Both `src/index.ts` (`getCookie`) and `src/lib/forms.ts` (`sessionTokenFromRequest`) called `decodeURIComponent` on the raw cookie value without a guard. A request with `Cookie: rp_session=%E0%A4%A` raised `URIError` in middleware and returned a 500 error page on every route.

**Fix.** New `readCookie()` in `src/lib/auth.ts` catches decode errors and treats the cookie as absent. Both callers now use it.

**Test.** "cookie parsing does not throw on malformed percent escapes" and "malformed session cookie does not cause a 500" (HTTP `/login` returns 200).

### F4 — Open redirect through `Referer` (Low → Fixed)

**Evidence.** `src/routes/community.ts` redirected to `c.req.header('referer')` verbatim after helpful votes and reports. CSRF/same-origin checks already limited the practical attack, but reflecting an arbitrary URL in a redirect is unsafe.

**Fix.** `sameOriginReturnPath()` in `src/lib/security.ts` resolves the referer against the request origin, rejects off-origin targets, and falls back to `/couch-potatoes`. Both redirects use it.

**Test.** "referer return paths stay on the same origin".

### F5 — Invisible characters in untrusted feed text (Low → Fixed)

**Evidence.** `stripHtml()` in `src/lib/ingest.ts` and `src/lib/newsroom.ts` removed tags and scripts but kept C0 control characters, zero-width characters, bidi overrides (`U+202E`, etc.) and line/paragraph separators. Invisible bidi characters can spoof titles and excerpts stored in the newsroom queue.

**Fix.** `stripInvisibleChars()` in `src/lib/security.ts` removes C0/C1 controls (except whitespace), soft hyphen, zero-width and bidi formatting characters and Unicode line/paragraph separators, then collapses whitespace. Both `stripHtml()` functions use it.

**Test.** "invisible control and bidi characters are removed" and "feed parsing strips scripts, tags and invisible characters".

### F6 — Media storage key accepted percent-encoded traversal (Low → Fixed)

**Evidence.** `normaliseStorageKey()` in `src/lib/media.ts` blocked `..`, backslash and `//` but allowed `%`, so `/media/%2e%2e/package.json` was stored. Local file access treats `%` literally (not a traversal in `Bun.file`), but any downstream consumer that URL-decodes the key could turn it into one.

**Fix.** `normaliseStorageKey()` now refuses `%` as well.

**Test.** "media storage keys cannot escape public/" covers traversal, backslash, scheme, `%2e%2e` and a legitimate key; `hashLocalAsset('/../package.json')` returns null.

### F7 — Cacheability and browser-policy headers (Low → Fixed)

**Evidence.** `/admin`, `/account`, `/login`, `/register` and `/api/ingest` responses had no `Cache-Control: no-store`; subscriber lists and account pages could be stored by a shared cache. Responses lacked COOP/CORP and HSTS.

**Fix (`src/index.ts`).**

- `Cache-Control: no-store` on `/admin*`, `/account*`, `/login`, `/register`, `/logout`, `/api/ingest*`, `/newsletter/unsubscribe*` when the route has not already set caching.
- `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`.
- `Strict-Transport-Security: max-age=31536000` only when the configured/serving origin is HTTPS (not on local HTTP).

**Test.** "security headers are present and admin pages are not cacheable" checks headers on `/login`, `/admin` (303 + `no-store`), and the HTTPS HSTS case.

### F8 — Malformed password hash could throw (Low → Fixed)

**Evidence.** `verifyPassword()` in `src/lib/auth.ts` called `atob`/`Number` on stored components without validation; malformed input could throw and surface as a 500 on sign-in.

**Fix.** `verifyPassword()` validates iteration bounds (1,000–5,000,000), salt length (≥8 bytes), hash length (32 bytes) and wraps parsing in `try/catch`, returning `false`.

**Test.** "password hashes verify and malformed stored hashes fail closed".

### F9 — Dependency advisory (Moderate, dev only → Fixed)

**Evidence.** `bun audit` (Bun 1.4.2, 15 Dec 2026) previously reported GHSA-67mh-4wv8-2f99 for the dev-only esbuild server. The direct dependency was raised to `esbuild@^0.28.2` and the lockfile regenerated.

**Result.** `bun audit` now reports **0 vulnerabilities (140 packages checked)**. `bun run typecheck`, `bun test` (306 pass) and `bun run build` pass with the new version. The production Worker bundle does not include esbuild.

### F10 — CSP `script-src 'unsafe-inline'` (Low → Accepted)

**Evidence.** `src/index.ts` sets `script-src 'self' 'unsafe-inline'`. Templates contain no executable inline script (`public/js/app.js` is external); inline `<script type="application/ld+json">` blocks exist in `src/preview/ref/layout.ts` and `src/views/layout.ts`.

**Why not changed here.** Both layouts are owned by other workstreams in this release. All other HTML output is escaped by `src/lib/html.ts` (`html`, `esc`, `markdown`), and `jsonLd` escapes `<`, `>`, `&` and line separators, so no untrusted value is known to reach an executable inline script. The residual risk is that any future inline-script injection would execute.

**Recommended migration.** Generate a per-request nonce in the top-level middleware, add it to the JSON-LD `<script>` tags in both layouts, and change the policy to `script-src 'self' 'nonce-…'`. Retest with the CSP console open.

### F11 — Rate limiting and client IP (Low → Accepted)

**Evidence.** `rateLimit()` in `src/lib/auth.ts` keeps fixed-window counters in an in-isolate `Map` (cleared above 5,000 keys). `clientIp()` in `src/lib/forms.ts` reads `cf-connecting-ip`, then `x-real-ip`, then the first `x-forwarded-for` entry. On Cloudflare the edge sets `cf-connecting-ip`; on another host those headers are client-controlled unless a trusted proxy overwrites them.

**Impact.** Limits reset on cold start and do not coordinate across isolates; a spoofed header can bypass per-IP limits on a non-Cloudflare host. Login also has a per-email limit which is not IP-spoofable, at the cost of allowing a targeted sign-in lockout.

**Recommendation.** Before open registration or high traffic, move counters to Durable Objects or KV/D1, and terminate TLS only at the trusted proxy that sets the client-IP header. Keep per-account limits as they are.

### F12 — Redirect handling in server-side fetches (Low → Fixed)

**Evidence.** Initial and adapter URLs were validated, but `fetch` followed redirects without re-checking each hop. A public URL could redirect to a private or downgraded target on a non-Workers runtime.

**Fix.** `src/lib/security.ts` adds `UnsafeFetchError` and `fetchWithSafeRedirects`: it uses `redirect: 'manual'`, validates every `Location` against the public-host/HTTPS rules, blocks private/loopback/link-local/downgrade targets and caps the hop count. It is used by `src/lib/ingest.ts`, `src/lib/newsroom.ts`, `src/lib/review-harvest.ts` and `src/lib/discovery.ts`. Regression coverage is in `src/lib/security.test.ts`.

**Residual.** Workers already block private-network fetches; self-hosted deployments should still restrict outbound egress.

## 3. Controls verified (no finding)

| Area | Evidence |
| --- | --- |
| Authentication | PBKDF2-SHA256, 210,000 iterations, 16-byte salt, 32-byte key, constant-time compare (`src/lib/auth.ts`). Unknown-email sign-in runs the dummy hash so timing does not reveal account existence (`src/routes/auth.ts`). Minimum password 12 characters; registration validates email, display name, confirmation and terms. |
| Sessions | 32-byte random token, only its SHA-256 stored in `sessions`; expiry checked and expired rows removed; deleting a user cascades to sessions (`src/lib/schema.ts`); new session token on every sign-in; logout destroys the row and clears the cookie. Cookie is `HttpOnly; SameSite=Lax; Path=/` and adds `Secure` when the serving origin is HTTPS. |
| CSRF / cross-origin | Every state-changing route in `src/routes/*` calls `checkMutation()`, which enforces same-origin (`Origin`, else `Referer`), session/role and an HMAC CSRF token bound to the session cookie. Missing `SESSION_SECRET` (outside demo mode) makes CSRF tokens empty so mutations fail closed; admin routers also return 503. Tested over HTTP in `security.test.ts`. |
| Authorisation | Guards are per router because Hono middleware is router-scoped: `src/routes/admin.ts` (`moderator` base, `editor` for catalogue/editorial/settings/audit/jobs, `owner` for users), `queue.ts` (`editor`), `admin-media.ts` (`editor`, `owner` for delete), `admin-newsletter.ts` (`editor`), `admin-newsroom.ts` (`editor` newsroom, `moderator` health/reviews, `editor` candidate actions). Every mutation repeats `minRole` inside `checkMutation()`. Owner demotion protects the last active owner and blocks self-demotion. Non-owners cannot access `/admin*`. |
| SQL injection | All queries use bound parameters through `all/one/exec/scalar`. Dynamic fragments are fixed strings; `listProducts()` uses an allowlisted `sortMap`; `getProductsBySlugs()` builds placeholders from the array length. No user value is interpolated into SQL. |
| XSS | `html` tagged templates escape every interpolation (`src/lib/html.ts`). `markdown()` escapes input before emitting a fixed tag set; links only accept `http(s)` URLs; raw HTML is displayed as text. `jsonForScript` escapes `<`, `>`, `&`, `U+2028/2029`. Tests cover HTML attributes, markdown payloads and JSON-LD script-breaking strings. |
| File uploads | There is no upload handler. `/admin/media` records metadata only; `readForm()` drops non-string (file) values. The R2 `FILES` binding is not configured and no route writes it. Local asset references are validated by `normaliseStorageKey()` (after F6) and resolved under `public/`. |
| Prompt injection | The runtime makes no LLM call: newsroom drafts and editorial generators are deterministic templates (`src/lib/editorial.ts`, `src/lib/newsroom.ts`). Retrieved feed/review content is stripped of markup and control characters, length-limited, stored as data, and escaped on output. Publication requires the human/scripted publish gate in `scripts/publish-article.ts` (voice check, sources, `--verify`). No retrieved text is executed as an instruction or used to build a shell/SQL statement. |
| Subscriber data | Newsletter signup requires explicit consent, stores wording version/time/source, is rate-limited, has a honeypot field and is CSRF-protected. Unsubscribe pages mask the email address; unsubscribe by token is POST + CSRF. Admin subscriber list is `editor`-only and now `no-store`. Test subscriber and temporary accounts were deleted in the release verification (0 subscribers in DB at audit time). |
| Secret management | No `.env` files, private keys or provider tokens exist in the working tree (`git ls-files` scan and regex scan for common token formats returned none). `.gitignore` excludes `.env*`, `*.db*`, `.data/`, `.wrangler/`, `*.log`, `.freebuff/`, `.cloud-attachments/`. `wrangler.jsonc` contains only a placeholder `database_id` and no secrets. Admin settings show only whether `SESSION_SECRET` is configured, never its value. |
| Error handling | `app.onError` logs the error and returns a generic 500 page; the stack trace is shown only when `DEMO_MODE=1`. API errors use fixed `{error:{code,message}}` shapes; no internal paths or SQL messages are returned. `JSON.parse` of stored `platforms` in `/api/products/:slug` is the only uncaught parse noticed in review (data-integrity, not attacker input). |
| Demo isolation | Public queries exclude `is_demo = 1` when demo mode is off; seeding refuses production; `purge-demo` exists. Test app runs with `DEMO_MODE=0`. |
| Backup and recovery | `scripts/backup.ts` uses `VACUUM INTO` plus a SHA-256/row-count manifest; `scripts/restore-check.ts` verifies hash, integrity, every table count and sample queries on a scratch copy. The release workstream ran both on 15 Dec 2026; restore check passed. Not re-run inside this audit. |

## 4. Verification run in this audit

| Check | Result |
| --- | --- |
| `bun test src/lib/security.test.ts` | **25 pass, 0 fail**, 154 assertions (includes redirect-hop coverage) |
| `bun test src/lib/ingest.test.ts src/lib/newsletter.test.ts src/lib/editorial.test.ts src/routes/catalog.test.ts src/views/product.test.ts` | **84 pass, 0 fail** (existing suites touched by shared libs) |
| `bun run typecheck` | exit 0 |
| `bun test` | **306 pass, 0 fail, 4,035 assertions, 20 files** |
| `bun audit` | **0 vulnerabilities** (140 packages) |
| Secret/token regex scan over `src scripts data public docs labs` | No matches; no `.env` files present |

## 5. Remaining risks and owner actions

1. **Dependency advisory (F9).** Fixed: `esbuild` 0.28.2, `bun audit` clean. Keep the lockfile current.
2. **CSP nonce migration (F10).** Remove `'unsafe-inline'` from `script-src` once both layouts emit nonces on their JSON-LD blocks.
3. **Distributed rate limiting (F11).** Replace the per-isolate map with Durable Objects/KV before open registration or paid traffic; trust `cf-connecting-ip` only behind Cloudflare or a proxy that overwrites client IP headers.
4. **MFA, email verification, password reset.** Still not implemented; require an email-provider decision (see `docs/NEWSLETTER.md`). Until then, owner/editor accounts rely on long unique passwords.
5. **No WAF, bot management or CAPTCHA.** Enable Cloudflare's free managed rules at launch.
6. **No independent penetration test.** This audit is code review plus targeted tests by the implementation team, not third-party testing.
7. **Deployment secrets.** Set `SESSION_SECRET` (32+ random bytes) and `INGEST_TOKEN` (16+ random bytes, different from the session secret) through the hosting secret store, never in `wrangler.jsonc` or the repository.
8. **Production database backups.** Local backup/restore is verified; enable D1 point-in-time restore and a scheduled logical export before launch (see `docs/PRODUCTION_DEPLOYMENT.md`).
9. **Ethical test traffic.** Do not run DoS, credential-stuffing or automated scanning against a deployed instance without written authorisation.

## 6. Files changed in this audit

- New: `src/lib/security.ts`, `src/lib/security.test.ts`, `docs/SECURITY_AUDIT.md`.
- Modified: `src/index.ts` (body limit, cookie parsing, headers, no-store), `src/lib/auth.ts` (`readCookie`, hardened `verifyPassword`), `src/lib/forms.ts` (`safeNext` control characters, `Form.url` public-host check, cookie helper), `src/lib/ingest.ts` (URL guard in `safeUrl`/`httpGet`/adapters, invisible-character cleanup), `src/lib/newsroom.ts` (feed URL guard, invisible-character cleanup), `src/lib/review-harvest.ts` (public-https guard), `src/lib/media.ts` (reject `%` in storage keys), `src/routes/admin.ts` (source endpoint validation), `src/routes/community.ts` (safe referer redirect).

## 7. v0.8.0 update (15 December 2026)

### New controls

- **Content sync authentication.** `POST /api/content-sync/apply`, `POST /api/content-sync/rollback` and `GET /api/content-sync/status` require `Authorization: Bearer $CONTENT_SYNC_TOKEN`. The token must be at least 16 characters; comparison is constant-time; the route fails closed with 503 when unset, returns 401 for a wrong token, is rate limited to 40 requests/hour/IP and returns `Cache-Control: no-store`. The token is never logged or returned.
- **Private-table protection.** Sync writes only the public allowlist. It never deletes remote rows, records before-images for rollback, and reports stale remote rows as `remoteExtra`. Users, sessions, subscribers, newsletter issues, community, outreach and audit tables are never touched.
- **Newsletter collection gating.** With no provider configured, `/newsletter` hides the form and says signup is paused; `POST /newsletter/subscribe` returns 503 and stores nothing. No personal data is collected before delivery exists.
- **Secrets and release hygiene.** Preview secrets live only in ignored `.data/secrets/` and the Sites secret store. The local QA owner `owner@example.invalid` and its sessions were removed from `.data/rottenpotato.db`; the hosted seed contains no users or subscribers. Secret scan PASS (409 paths, 355 text files).
- **Backups.** Clean backup + restore drill PASS (SHA-256, integrity check, 43 table counts).
- **Dependency audit.** `bun audit`: 0 vulnerabilities after `esbuild` 0.28.2.

### Remaining risks

1. **CSP `'unsafe-inline'` (F10).** Still accepted; JSON-LD blocks are inline. Migrate to per-request nonces before tightening.
2. **Per-isolate rate limiting (F11).** Still accepted; counters reset on cold start and do not coordinate across isolates. Move to Durable Objects/KV before open registration or paid traffic.
3. **No hosted admin account.** The preview has no user rows, so admin sign-in cannot be tested there. Signed-out `/admin` redirects to `/login`; owner bootstrap remains an owner action.
4. **Local network block.** The owner's ISP blocks `freebuff.site` and `freebuff.page`; preview verification used an external reader and local workerd. This is an operational limitation, not a code vulnerability.
5. **No root `LICENSE`.** Brand/mascot redistribution approval is still required before a public GitHub push.
6. **No independent penetration test.** This remains code review plus targeted tests by the implementation team.
