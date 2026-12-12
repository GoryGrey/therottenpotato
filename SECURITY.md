# Security and privacy

Status: pre-launch. This document describes the controls that exist in the repository, the ones that do not exist yet, and what the owner must do before the platform handles real traffic.

Nothing here is a claim of certification. No independent penetration test has been performed.

---

## 1. Threat model

| Asset | Threat | Impact |
| --- | --- | --- |
| Owner and editor accounts | Credential stuffing, session theft, CSRF | Defacement, fake scores, published misinformation |
| Product records and scores | Unauthorised edits, supplier pressure | Loss of editorial credibility |
| Community accounts | Enumeration, spam, brigading, account takeover | Abuse, reputational damage, data exposure |
| Personal data (email, display name, reviews) | Breach, over-collection | Privacy harm, regulatory exposure |
| Ingestion pipeline | Prompt injection, malicious feeds, SSRF-ish fetches, resource exhaustion | Corrupted records, wasted quota, misleading content |
| Database | SQL injection, accidental deletion, loss of backups | Total data loss |
| Secrets | Leakage into client code, logs or git | Full compromise of the above |

Primary adversaries considered: opportunistic scanners, credential-stuffing bots, aggrieved manufacturers or their agencies, and content spammers. Nation-state adversaries are out of scope for the current architecture.

## 2. Implemented controls

### Authentication and sessions (`src/lib/auth.ts`)

- Passwords hashed with PBKDF2-SHA256, 210,000 iterations, 16-byte random salt, 32-byte derived key. Format `pbkdf2$iterations$salt$hash`. Plaintext is never stored or logged.
- Password verification uses a constant-time byte comparison.
- Session tokens are 32 random bytes, base64url encoded. Only the **SHA-256 hash** of the token is stored in `sessions`; a database leak does not yield usable cookies.
- Session lifetime 30 days. Expired or suspended sessions are rejected and deleted on use.
- Cookie: `rp_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when served over HTTPS.
- Login rate limited to 10 attempts per 15 minutes per IP and 6 per 15 minutes per email. Registration 5 per hour per IP. Generic error text and no user enumeration.
- Minimum password length 12.
- Logout deletes the session row server-side, so a copied cookie stops working.

### Authorisation

- Roles: `owner` (40), `editor` (30), `moderator` (20), `member` (10). `hasRole()` is a rank comparison.
- Admin routes are guarded by middleware (`src/routes/admin.ts`), not by per-route checks: `/admin` requires moderator, `/admin/products|articles|sources|claims|jobs|settings|audit|media` require editor, `/admin/users` requires owner.
- Every state-changing admin endpoint calls `checkMutation()`, which re-checks session, role, same-origin header and CSRF token even though middleware already ran.
- Admin access **fails closed** with HTTP 503 when `SESSION_SECRET` is missing outside demo mode.
- Users can only edit their own account; moderation and product data are never scoped by a client-supplied id.

### CSRF and cross-origin

- CSRF tokens are HMAC-SHA256 over the session token, signed with `SESSION_SECRET`. Verification is constant-time.
- `isSameOrigin()` requires the `Origin` or `Referer` header to match the configured origin. A missing header is a rejection.
- State-changing requests are POST only; no mutation is triggered by a GET.

### Input and output

- All SQL uses bound parameters (`?`). Queries are centralised in `src/lib/repo.ts`, `src/lib/score-runner.ts`, `src/lib/ingest.ts` and route modules; no user input is interpolated into SQL strings.
- All HTML interpolation goes through the escaping `html` tagged template in `src/lib/html.ts`. Only explicit `raw()` fragments bypass escaping, and those are never fed user input.
- Article bodies are rendered by a fixed Markdown renderer that escapes first and emits a closed set of tags. Raw HTML in user or ingested content is displayed as text.
- JSON-LD is emitted through `jsonForScript()`, which escapes `<`, `>`, `&` and line separators.
- Form validation lives in `src/lib/forms.ts`: length bounds, enum whitelists, email and URL parsing, numeric parsing. Invalid input returns 400 with field errors and does not partially write.
- JSON API endpoints return JSON errors, never HTML, and never expose stack traces.

### Transport and browser policy (`src/index.ts`)

Response headers on all routes:

```
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline';
  style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
  font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:;
  connect-src 'self'; form-action 'self'; frame-ancestors 'none';
  base-uri 'self'; object-src 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
X-Frame-Options: DENY
Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
```

Known weakness: `script-src` allows `'unsafe-inline'` and `img-src` allows any https origin. Both should be tightened before launch by moving inline JSON-LD to a nonce and restricting images to known hosts. This is tracked as a launch blocker, not as an accepted risk.

### Abuse prevention

- Rate limits (in-isolate, per key): login 10/15min per IP, 6/15min per email; register 5/hour; community review 5/hour per user; helpful vote 60/hour; report 10/hour per IP; ingestion 10/hour per IP.
- Moderation queue for community reviews, report handling, and role-gated moderation views.
- Review submission requires ownership disclosure, usage period and optional commercial disclosure; no "verified purchase" claim is made.

### Data handling

- **Demo isolation:** every fixture row carries `is_demo = 1`. Public queries exclude demo rows unless `DEMO_MODE=1`. The seed script refuses `--demo` when `NODE_ENV=production`. Files are never mixed: demo content lives in `data/demo.ts` and demo publishers are fictional.
- **Audit log:** admin mutations write `audit_log` rows with actor, action, entity and time. IP addresses are not stored.
- **Unvalidated upload path:** there is no user file upload in this release. The optional R2 `FILES` binding exists for a future media library; any future upload must add type validation, size limits and re-encoding.
- **Secrets:** `SESSION_SECRET`, `INGEST_TOKEN` and `CONTACT_EMAIL` come from the environment. Nothing is inlined into client code, and no secret is written to the repository. `.gitignore` excludes `.env*`, databases and build output.
- **Third-party requests:** Google Fonts is the only third-party request, disclosed on the privacy page. No analytics, no advertising pixels, no tracking scripts.

### Ingestion hardening (`src/lib/ingest.ts`)

- Fetched content is untrusted. HTML, `<script>` and `<style>` blocks are stripped, entities decoded, summaries truncated, URLs validated to http/https, and dates validated.
- Content is stored in the editorial queue. It cannot alter instructions, credentials or code; there is no code path from ingested text to a shell, a query without parameters, or a template.
- Retrieval requires `enabled = 1` plus a permitted `permission_status`, checked before any request.
- 15-second timeout, 25-item cap, descriptive User-Agent, one job row per run with a readable log and a failure status instead of an exception.

### Database integrity

- Schema is created idempotently at runtime from `src/lib/schema.ts`; `migrations/0001_init.sql` mirrors it for review.
- Foreign keys with `ON DELETE CASCADE` for owned rows; `PRAGMA foreign_keys = ON`.
- Score history is append-only: recalculation inserts a new `score_snapshots` row and never rewrites prior snapshots.

## 3. Not implemented yet

Be explicit with the owner about these gaps:

1. **No multi-factor authentication** for owner or editor accounts.
2. **No email verification** on registration and no password reset flow. A compromised email cannot be recovered self-service, and a typo'd address creates an unreachable account. Both require an email provider decision.
3. **Rate limits are in-memory per isolate.** They reset on cold start and do not coordinate across instances. Distributed limiting needs Durable Objects or a KV/D1-backed bucket.
4. **No WAF, bot management or CAPTCHA.** Cloudflare's free managed rules are not configured.
5. **No automated dependency scanning in CI.** There is no CI pipeline at all (`bun test` is run manually). `npm audit`/Dependabot should be added on the first commit.
6. **No secret scanning hook** beyond `.gitignore`.
7. **No backup automation.** D1 backups (for example Time Travel) are a hosting capability that must be configured by the owner. Restore has not been rehearsed. This is a launch blocker.
8. **No file upload scanning**, because there is no upload path yet.
9. **`script-src 'unsafe-inline'`** remains in the CSP.
10. **No independent penetration test** and no external security review.
11. **No content moderation queue for article comments**, because comments are not implemented.
12. **No DMCA/takedown workflow software**; the process is manual.
13. **No session binding** to IP or device fingerprint; only the user-agent string is recorded.
14. **No anomaly alerting.** Failed ingestion and failed logins are visible in the admin log, not pushed to the owner.

## 4. Responsible disclosure

- Report to the security route on `/contact` once the contact address is configured. Do not test against accounts or data that are not yours, and do not run denial-of-service or automated scan traffic against production.
- Good-faith reports get an acknowledgement and a fix timeline. No paid bounty programme exists; do not expect payment.
- We will credit reporters by name only with permission.
- We will not pursue legal action for good-faith research that respects the scope above.

## 5. Secret handling and rotation

| Secret | Purpose | Rotation |
| --- | --- | --- |
| `SESSION_SECRET` | CSRF HMAC | Rotate immediately if exposed. Rotation invalidates all CSRF tokens; sessions survive. |
| `INGEST_TOKEN` | Bearer auth for research workers | Rotate on staff change; keep separate per worker if possible |
| `CONTACT_EMAIL` | Published contact | Not a secret; change freely |

Rules: set secrets through the hosting provider's secret store, never in the repository, never in a `NEXT_PUBLIC`/client variable, never in logs. The admin settings page shows whether a secret is configured, not its value.

## 6. Backup and restore

Current state: **no automated backups.** D1 must be backed up through the hosting provider's snapshot capability, and the owner must confirm the retention window.

Required before launch:

1. Enable the provider's point-in-time restore.
2. Export a logical dump weekly to owner-controlled storage outside the provider.
3. Restore into a scratch database and run the smoke tests against it.
4. Record the restore procedure and the measured restore time in `OPERATIONS.md`.
5. Test that a restored database contains no demo rows when `DEMO_MODE` is off.

## 7. Pre-launch security checklist

Owner actions:

- [ ] Configure `SESSION_SECRET` (32+ random bytes) and `INGEST_TOKEN`.
- [ ] Create the owner account with a unique password and store it in a password manager.
- [ ] Confirm `DEMO_MODE` is unset in production and that a non-demo seed has been run.
- [ ] Enable HTTPS-only access and confirm the `Secure` cookie flag is applied.
- [ ] Configure a WAF managed-ruleset and a rate-limit rule at the edge.
- [ ] Enable database backups and complete one restore rehearsal.
- [ ] Add dependency scanning to CI and pin the lockfile.
- [ ] Remove `'unsafe-inline'` from the CSP and move fonts to self-hosted files.
- [ ] Configure the contact mailbox and test it.
- [ ] Review the privacy and terms drafts with a lawyer.
- [ ] Run the abuse paths once: registration spam, repeated login failures, review bombing on a test product, report flood.
- [ ] Review the admin audit log retention and who can read it.
- [ ] Decide the account deletion policy for published community reviews.

Engineering follow-ups:

- [ ] Email verification and password reset, or an explicit decision to require manual account support.
- [ ] Distributed rate limiting.
- [ ] Session revocation UI ("sign out everywhere").
- [ ] Structured security logging with alerting.
- [ ] Automated migration check that `migrations/0001_init.sql` matches `schema.ts`.
- [ ] External penetration test before any paid product or payment processing.
