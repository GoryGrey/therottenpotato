# The Rotten Potato v0.8.0 — The First Harvest

**Release report · 15 December 2026**

**Status: preview published; production not deployed; GitHub not pushed. Public launch is a NO-GO until the owner approvals in section 11 are complete.**

This report records what was actually built and checked. It does not treat a plan, a local build or an unverified route as a hosted result.

## 1. Hosted preview

| Item | Verified result |
| --- | --- |
| Preview URL | **https://therottenpotato-dg702w-preview.freebuff.site** |
| State | **Published preview** (`published: true`) |
| Final deployment | `preview-deploy-v080-05`, deployment id `a9445de7-9225-49a2-808b-744bd63b658b`, succeeded 15 Dec 2026 13:30:31 |
| Production URL | `https://therottenpotato-dg702w.freebuff.site` — environment exists, **not deployed and not published** |
| Preferred address | `https://therottenpotato.freebuff.page` — **not active**; it returned 404. `freebuff.page` is selectable in the Sites Domains panel, but no domain was attached through the available tool. |
| Preview health | `/api/health` returned 200 with `{"ok":true,"service":"the-rotten-potato","schemaVersion":2,...}` |
| Preview content | Home rendered 63 products and 15 scores; `/labs` showed 12 benchmarks; `/product/raspberry-pi-5-8gb` showed 90.2; `/product/cursor` showed the software-record illustration; `/admin` redirected to sign-in; `/article/potato-labs-cybergeek-l1-first-benchmarks` rendered. |
| Preview limits | The owner's ISP blocks `freebuff.site` and `freebuff.page`, so local CLI sync and local browser access to the preview are not possible. External `read_url` was the only preview verification route. Some preview pages (`/newsletter`, some article/review pages) intermittently returned “Could not retrieve this page” to that reader; the same build returned 200 on local workerd. Those routes are **not externally verified**. |

The preview was seeded from the bundled public snapshot on first request. It contains no demo rows and no test accounts.

## 2. Hosting configuration and verified costs

Freebuff Sites native hosting is used with the existing Hono Worker and D1 architecture. No standalone Cloudflare account, paid plan, domain or email service was activated.

| Resource | Verified free allowance |
| --- | --- |
| Requests | 200,000/month; 20,000/day |
| CPU | 10,000,000 ms/month; 1,000,000 ms/day |
| D1 storage | 200 MB |
| D1 reads | 100,000,000/month |
| D1 writes | 200,000/month; 20,000/day |
| R2 storage | 2 GB |
| R2 Class A | 50,000/month; 5,000/day |
| R2 Class B | 500,000/month |
| Secrets | 25 per environment |
| Free published sites | 20 |
| Custom subdomain | One per site, production only |
| Cost | **$0** for the preview and the free allowances above |

Configuration:

- Site id `d9e61d98-54fc-4cb5-819b-2c1f34351c6f`.
- Preview environment `8238fde1-2d5f-4709-8046-25f410e94765`; production environment `9f95a795-9ed6-4455-b322-129752b8da4d`.
- Preview D1 binding `DB`, resource `ebf13400-facb-4ca4-a292-fc1eca34f2ab`.
- Five preview secrets set: `APP_ENV`, `AUTO_APPLY_PUBLIC_SEED`, `CONTENT_SYNC_TOKEN`, `SESSION_SECRET`, `SITE_ORIGIN`. Values live only in ignored `.data/secrets/`; none are in Git.
- `AUTO_APPLY_PUBLIC_SEED=1` applies the bundled public seed and media manifest idempotently. It never writes private tables.
- Production has no deployed Worker, no production D1 data and no production secrets.

The full runbook, including deploy and rollback commands, is `docs/FREEBUFF_SITES.md`.

## 3. GitHub synchronization status

**Nothing was pushed.** The remote `origin` is `https://github.com/GoryGrey/therottenpotato` and had **0 refs** at the time of this report. No force-push was performed.

Prepared:

- Branch `release/0.8.0` from the verified v0.7.0 commit `1d308fa56d23ae870e563b2c2e338be24c6f57f6`.
- Annotated tag `v0.7.0` preserved; v0.8.0 release commit and tag are created locally only.
- Sanitized current tree: the machine label in `data/labs/results/cybergeek-l1-2026-12-15.json` was replaced; nine withdrawn AI product renders were removed from the current tree.
- Full audit: `docs/GITHUB_RELEASE_AUDIT_080.md`. No credential shapes, private databases, subscriber rows, admin accounts or private operational tables were found in the current tree or the public seed.
- Secret scan: **PASS** — 357 text files scanned, 54 binary/large skipped, 411 paths checked.

What would still become public in history:

- The nine withdrawn AI product renders remain in earlier commits. They are not in the current tree.
- The old benchmark machine label remains in earlier commits. The current file is sanitized.
- No secrets or private data were found in history, but the owner must decide whether those historical assets are acceptable in a public repository. Removing them requires a history rewrite, which conflicts with the “preserve history” instruction; that decision is the owner's.

`main` has not been established as the stable branch because the initial push has not been authorized.

## 4. Current commit and version

- Version: **0.8.0 “The First Harvest”**.
- Branch: `release/0.8.0`.
- Release commit: `b2a6761f77b22d4866cb7911a6107514ced63839`.
- Report commit: recorded in the final release message; the report was committed immediately after the release commit.
- Previous verified release: `1d308fa` (`v0.7.0`).
- Tag: `v0.8.0` (local annotated tag; not pushed).

## 5. Content synchronization evidence

The sync engine is `src/lib/content-sync.ts`, the authenticated routes are in `src/routes/content-sync.ts`, and the CLI is `scripts/sync-hosted.ts`. The runbook is `docs/CONTENT_SYNC.md`.

Properties implemented and tested:

- Stable article, product, review, snapshot, verification, benchmark and media identifiers.
- Incremental upserts with duplicate prevention.
- Public-table allowlist; private tables are never written.
- No deletes. Rows that exist remotely but not locally are reported as `remoteExtra`, not removed.
- Media verification against `data/seed/public-media-manifest.json` (12 published-file digests).
- Score verification: 63 products, 54 reviews, 171 snapshots, 0 issues.
- Publication history in `content_publications`.
- Before-image rollback with a new run id.
- Sync logs in `content_sync_runs` and `content_sync_changes`.
- Bearer-token authentication, constant-time comparison, rate limiting, `no-store`, and fail-closed behaviour when the token is absent.

Local workerd evidence (same build as the preview):

| Run | Result |
| --- | --- |
| Idempotent apply `5de158d3-7557-421e-b1a2-b735c14a4dd0` | `inserted:0, updated:0, unchanged:882, remoteExtra:0`; 43 publications unchanged |
| Incremental apply `ab25097c-9778-492b-99e0-1fecd5b86b28` | one article title updated: `updated:1, unchanged:881`; 1 publication updated; media 12/12 verified; scores 0 issues; `privateTablesUntouched:true`, `rowsDeleted:0` |
| Rollback `c3eb7e9a-b644-4e8b-bb18-a24483b1aad1` | reverted `ab25097c...`; `restored:1, deleted:0, publications:1`, status `succeeded`; the changed title disappeared |

Preview evidence:

- The bundled seed applied on first request; `/api/health` returned 200.
- Preview counts: 63 products, 43 published articles, 54 accepted reviews, 171 snapshots, 88 score verifications, 12 benchmarks, 12 approved media records.
- Private tables in the preview: 0 users, 0 sessions, 0 subscribers, 0 community rows, 0 outreach rows, 0 audit rows.
- The preview was not synced by CLI because the owner's ISP blocks the host. The bundled-seed path is the verified preview bootstrap; the CLI path was demonstrated against local workerd.

## 6. Published article count

- **43 published articles** (69 article records total; the rest are drafts or unpublished).
- 43/43 published articles pass the editorial quality gate.
- 20 published articles belong to one of the seven series.
- 10 published articles have a hero image.
- 38 AI-assisted published articles have human review evidence.

## 7. Product and review coverage

| Measure | Count |
| --- | --- |
| Product records | 63 |
| Demo products | 0 |
| Products with a score | 15 (5 rated, 10 provisional) |
| Unrated products | 48 |
| Accepted reviews | 54 |
| Paid scores | 0 |
| Approved product photos | 12 |
| Software/service/model records with a category illustration | 37 (23 software, 9 service, 5 model) |
| Hardware records without a photo | 14 |

The 37 software/service/model records use labelled CSS/HTML illustrations (terminal, service-node and model-layer treatments). They are explicitly marked “Software record · illustration” and do not pretend to be product screenshots. No fake commercial product imagery was generated. The remaining 14 hardware records without a photo show an honest placeholder rather than an invented image.

## 8. Original benchmark results

- **12 original PotatoBench rows**, all `preliminary`, from one machine: CyberGeek Nano L1 (AMD Ryzen 7 5700U, 32 GB DDR4-3200, Windows 11 Pro).
- Procedure `labs-1.0.0`, runner 1.0.0. Raw logs and SHA-256 evidence are committed under `data/labs/results/raw/cybergeek-l1-2026-12-15/`.
- Two published Potato Labs articles: `/article/potato-labs-cybergeek-l1-first-benchmarks` and `/article/potato-labs-portable-runner-method-and-limits`.
- PotatoBench is now **1.1.0** with `labs-1.1.0` storage methodology: Linux per-file cache drop where supported, optional `fdatasync` per write, and a counter fix. **No 1.1.0 results have been measured or imported.**
- No local AI benchmark results were published because no safe, reproducible measurements exist yet. The plan and portable instructions are in `docs/LOCAL_AI_BENCHMARKS.md`.
- The existing 12 rows remain unchanged and do not count toward any SpudScore.

## 9. Security findings

The full audit is `docs/SECURITY_AUDIT.md`.

| Finding | Status |
| --- | --- |
| F1 SSRF / private-address fetches | Fixed; 24 security tests |
| F2 Unbounded request bodies | Fixed; 2 MiB limit, 413 test |
| F3 Malformed cookie 500 | Fixed |
| F4 Open redirect | Fixed; local-path validation |
| F5 Invisible bidi/zero-width/control characters from feed text | Fixed |
| F6 Path traversal in media keys | Fixed |
| F7 Missing `no-store` and COOP/CORP/HSTS headers | Fixed |
| F8 Malformed stored password hash could throw | Fixed |
| F9 `esbuild` advisory | **Fixed**; `esbuild` 0.28.2, `bun audit` 0 vulnerabilities |
| F10 CSP `unsafe-inline` | Accepted risk; JSON-LD inline blocks need nonces before removal |
| F11 In-memory rate limiting / header-derived client IP | Accepted risk; not shared across isolates |
| F12 Redirect-hop validation | **Fixed**; `fetchWithSafeRedirects` validates every hop |

Additional v0.8.0 controls:

- Content sync fails closed without a bearer token; private tables are protected by allowlist.
- Newsletter collection is disabled when no provider is configured: the page says signup is paused and `POST /newsletter/subscribe` returns 503 without storing an address.
- Local QA owner `owner@example.invalid` and its sessions were removed from `.data/rottenpotato.db`; the hosted seed has zero users and sessions.
- Backup and restore drill passed: backup `rottenpotato-2026-12-15_13-25-20-v080-clean.db`, SHA-256 and row counts verified, restore check passed.
- Preview secrets are stored only in ignored `.data/secrets/`; no secret is in Git or the report.

Remaining security limitations:

- Rate limits are per isolate and reset on cold start.
- CSP still allows inline scripts because of JSON-LD blocks.
- No hosted admin account exists, so real admin sign-in against the preview was not tested. Signed-out `/admin` redirects to `/login`.
- No production secrets, production backup or monitoring exist yet.
- No legal or accessibility compliance claim is made.

## 10. Test results

| Check | Result |
| --- | --- |
| `bun run typecheck` | exit 0 |
| `bun test` | **306 pass, 0 fail, 4,035 assertions, 20 files** |
| `bun run build` | exit 0; wrote `dist/worker.js` and `site.manifest.json` |
| `bun audit` | 0 vulnerabilities (140 packages) |
| `bun run audit:content` | exit 0; 0 failures, 4 warnings |
| `bun run scores:audit` | PASS; 0 failures, 1 warning (`cybergeek-nano-l1` has no snapshot) |
| Fresh DB reconstruction + audits | PASS; content audit 0 failures/4 warnings; SpudScore audit PASS with 1 warning |
| Browser smoke | 24 routes PASS; Chrome rendered home, an article and `/reviews` |
| Secret scan | PASS; 357 text files, 411 paths |
| Backup + restore | PASS |
| Sync tests | 11 focused tests pass (idempotency, incremental update, rollback, deletion protection, score/media rejection, auth fail-closed, private-table protection) |

Content-audit warnings are real editorial gaps, not hidden failures: one price without a verification date, 21 products without a release date, 7 accepted reviews without a numeric score, and 3 plain-HTTP source links.

Screenshots (ignored evidence, not in Git):

- `.data/shots/v080/home-desktop.png`
- `.data/shots/v080/home-mobile.png` (true 390px viewport; `scrollWidth` 390, no horizontal overflow)
- `.data/shots/v080/product-cursor-desktop.png`
- `.data/shots/v080/product-cursor-mobile.png`

The first mobile capture was a 500px Chrome layout cropped to 390px; it was replaced with a CDP-captured 390px viewport. The corrected screenshots were viewed and show the mascot, the software-record illustration label and no clipped content.

## 11. Remaining blockers and owner approvals

1. **GitHub push approval.** The repository is public and empty. The owner must approve the sanitized contents, or make the repository private and authorize synchronization. The historical AI renders and old machine label need an explicit decision.
2. **Production hosting approval.** No production Worker, production D1, domain or paid service is active. Production deployment and publication need owner approval.
3. **Domain.** `therottenpotato.freebuff.page` is not active. Attaching it requires the Sites Domains panel and owner action; no domain was purchased.
4. **Hosted admin account.** No owner account exists in the preview. Creating one and testing real sign-in is an owner action.
5. **Newsletter.** No delivery provider is configured. Collection is paused. Enabling delivery later requires a provider, sender identity, postal address and owner approval; no email was sent.
6. **Legal and brand.** There is no root `LICENSE`. Mascot and brand redistribution terms need owner confirmation. Privacy, terms and accessibility pages exist but are not legal advice or a compliance certification.
7. **Local network.** The owner's ISP blocks `freebuff.site` and `freebuff.page`; local CLI sync and local browser checks against the preview are unavailable. External `read_url` is GET-only and failed intermittently on some preview pages.
8. **Scheduled automation.** No native Freebuff scheduled agent-session capability was found or demonstrated. Owner-triggered sessions remain the supported newsroom model. Freebuff Alerts/reminders are not unattended newsroom automation. The research daemon remains optional and is not prioritized.
9. **Production operations.** Production backups, monitoring, rollback rehearsal and secret rotation are not set up because production is not deployed.

## 12. Exact steps required for public launch

Do these in order. Stop at any step the owner has not approved.

1. **Approve the public contents.** Read `docs/GITHUB_RELEASE_AUDIT_080.md`. Decide whether the nine historical AI renders and the old machine label are acceptable in public history. If not, authorize a history rewrite separately; do not force-push without explicit approval.
2. **Synchronize GitHub.** After approval:
   ```bash
   git remote -v
   git push -u origin release/0.8.0
   git push origin v0.8.0
   ```
   Then create `main` from the approved release commit and push it:
   ```bash
   git branch main release/0.8.0
   git push -u origin main
   ```
   Do not force-push.
3. **Create production D1 and bind it.** In Freebuff Sites, create the production database, bind it as `DB`, and set production secrets: `APP_ENV=production`, `SESSION_SECRET`, `CONTENT_SYNC_TOKEN`, `SITE_ORIGIN=https://therottenpotato-dg702w.freebuff.site`. Keep values out of Git.
4. **Seed production safely.** For the first boot, either set `AUTO_APPLY_PUBLIC_SEED=1` once, or run the authenticated sync against the production URL:
   ```bash
   bun run sync:hosted --url https://therottenpotato-dg702w.freebuff.site --seed data/seed/public-content.json
   ```
   Then set `AUTO_APPLY_PUBLIC_SEED=0` and redeploy. Verify counts and that private tables are empty.
5. **Deploy production.** Use the Freebuff Sites production deployment workflow. Verify `/api/health`, home, a product, an article, `/labs`, `/reviews`, `/newsletter` and the signed-out `/admin` redirect. Do not publish until these pass.
6. **Attach the domain.** In the Sites Domains panel, attach `therottenpotato.freebuff.page` if it is available. Verify DNS and HTTPS. Do not buy a domain.
7. **Create the owner admin account.** Bootstrap one owner account, sign in, change the password, and confirm no test or demo accounts exist. Do not seed a shared password.
8. **Run production backup and restore checks.** Run `bun run backup` against the production database and `bun run restore:check` on a scratch copy. Record the result.
9. **Decide newsletter state.** Leave collection paused, or configure a provider later with owner approval. Do not send email during launch.
10. **Complete legal and brand review.** Add a root `LICENSE` if the owner approves the terms; confirm mascot/brand redistribution; review privacy, terms and accessibility pages. Do not claim compliance without verification.
11. **Publish.** Only after steps 1–10 pass, publish the production site. Announce it as the owner's decision, not as an automated release.
12. **Start the newsroom cycle.** Use `prompts/DAILY_NEWSROOM.md` in an owner-triggered Freebuff session. Research → verify → write → independent review → local checks → preview deploy → owner approval → sync → GitHub. No quotas.

## 13. Evidence and limitations

Evidence is in ignored `.data/` paths and is not committed:

- `.data/evidence/final-typecheck.log`, `final-tests.log`, `final-build.log`, `final-audit.log`, `final-content-audit.log`, `final-scores-audit.log`, `final-secrets.log`, `final-sync-check.log`.
- `.data/evidence/sync-apply-idempotent.log`, `sync-apply-incremental.log`, `sync-rollback.log`.
- `.data/evidence/fresh-db*.log`, `audit-content-fresh*.log`, `audit-scores-fresh*.log`, `smoke.log`, `backup.log`, `restore-check.log`.
- `.data/shots/v080/*.png`.
- `.data/rottenpotato.db` (clean working DB), `.data/fresh-v080.db` (fresh reconstruction), `.data/backups/rottenpotato-2026-12-15_13-25-20-v080-clean.db`.

Limitations stated plainly:

- The preview was verified through an external reader, not a local browser. Some preview routes could not be retrieved by that reader.
- The CLI sync and rollback were demonstrated on local workerd, not against the hosted preview, because the owner's ISP blocks the host.
- No production deployment, domain, email, payment or public launch occurred.
- No native scheduled agent sessions were demonstrated.
- No claim of legal or accessibility compliance is made.
- The release is a working hosted preview and a prepared, sanitized release candidate — not a public launch.
