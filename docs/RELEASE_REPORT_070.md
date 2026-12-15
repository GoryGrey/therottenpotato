# The Rotten Potato — v0.7.0 release report ("The Road to Launch")

**Date:** 15 December 2026
**Branch:** `release/0.7.0` (parent `9bd6b9e`, tag `v0.6.0`; release tagged `v0.7.0`, local only, not pushed)
**Environment:** local Windows 11 development machine. Not deployed. No domain bought. No email sent. No manufacturer contacted. No permanent scheduled task registered.
**Slogan:** *Your favorite tech company's least favorite website.*

Every number in this report was read from the working database, raw logs or command output in this workspace on 15 December 2026. Where something is an estimate, an assumption or not verified, it says so.

---

## 1. Executive summary

The v0.7.0 release candidate turns the v0.6.0 site into a publication with reviewed content, real measured benchmarks and launch-ready foundations — locally.

Delivered and verified:

- A v0.6.0 Git checkpoint (`9bd6b9e`, tag `v0.6.0`), tightened ignore rules, an official `origin` remote (not pushed) and development on `release/0.7.0`.
- A full editorial review of all 41 published articles against their sources: **27 kept (with copy-desk corrections), 14 rewritten, 0 unpublished**, 46 corrections, 153 source checks. All 41 bodies were re-published through a new reusable **editorial quality gate** (`editorial-gate-1.0.0`) that also blocks the admin publish path and flags automated drafts without named human review.
- **Potato Labs is real**: a dependency-free portable Rust benchmark runner and **12 measured results** on the verified CyberGeek L1, with raw logs, environment, method and limitations. All 12 are published as `preliminary` because they come from one machine. Two new editorial articles cover the results and the method.
- **Two more provenanced CC0 product photos** (RTX 5070, Framework Laptop 13), bringing approved product imagery to 12 of 63 products. The remaining 51 keep the designed placeholder; 37 of those are software/service records.
- A read-only **SpudScore audit** that reproduces all 63 product records and all scores from stored evidence, with 0 failures.
- A reworked public experience (homepage, articles, product pages, labs, search) without changing the visual identity, plus unique metadata/structured data on 29 routes, a cleaned sitemap and robots file, self-hosted fonts, and an automated accessibility and layout pass (axe-core 0 violations in 30 runs; 0 overflow in 60 layout checks).
- Operational newsroom attention queues, a tested-and-removed temporary Windows task, a fail-closed newsletter provider boundary with a sandbox preview (delivery still blocked), and a private manufacturer outreach studio with four templates.
- A pre-launch security audit with 8 fixed findings and 24 regression tests; 1 dev-only dependency advisory and 3 low accepted risks documented.
- Staging/production configuration, a runtime config guard, launch/deploy check scripts and a dated cost model (~$0.93/month at 1k–10k visitors; ~$0.93–$25.93 at 100k; ~$25.04–$25.93 at 1M).
- A CI workflow and a public-safe seed that reconstructs the site from repository files; a clean-room copy passed install, typecheck, **292 tests**, build, fresh database, audit (0 failures, 4 warnings) and browser smoke.
- Final database backup `rottenpotato-2026-12-15_11-51-55-v070-release.db` with a passed restore drill.
- An independent pre-commit audit was run. It confirmed the counts and found four real gaps, all fixed and re-verified: the raw benchmark logs were wrongly ignored by `*.log` (now committed, with `.gitattributes` `-text`, a secret-scan exception and matching SHA-256), the experiment page showed internal `.data/` import paths (now shows the archived file name and digest prefix), one media file count in this changelog, and one broken doc reference in the launch checklist.

**Recommendation: NO-GO for public launch today.** The release candidate is ready for owner review, but public launch is blocked on owner decisions and external checks (public GitHub approval, domain and Cloudflare account, email provider, legal review, production database/secret setup, permanent scheduler decision). Section 14 lists the exact actions.

---

## 2. Before-and-after project statistics

Measured from `.data/rottenpotato.db` and test/audit output before (v0.6.0) and after (v0.7.0).

| Measure | v0.6.0 | v0.7.0 | Note |
| --- | --- | --- | --- |
| Real products | 62 | **63** | added `cybergeek-nano-l1` (unrated) |
| Companies / categories | 45 / 22 | **46 / 22** | added CyberGeek |
| Accepted independent reviews | 54 | **54** | 54 with complete provenance; 47 with numeric score |
| Rated / provisional / unrated | 5 / 10 / 47 | **5 / 10 / 48** | 15 scored, all verification `ok` |
| Approved product media | 10 | **12** | 51 honest placeholders (was 52) |
| Published articles | 41 | **43** | 41 reviewed + 2 new Potato Labs articles |
| Articles with a hero | 9 | **10** | 2 photos, 6 diagrams, 2 original charts |
| Potato Labs test definitions | 25 | **29** | added SHA-256 ×2, gzip ×2 |
| Potato Labs benchmark rows | 0 | **12** | all `preliminary`, none in any score |
| Potato Labs experiments | 3 planned, 0 complete | **3 (1 complete, 2 planned)** | `cybergeek-l1-platform-baseline-2026-12` complete |
| News items / sources | 1,485 / 68 | 1,485 / 68 | unchanged; discovery never publishes |
| Newsletter subscribers | 0 | **0** | consent flow verified on a DB copy only |
| Newsletter issues | 1 draft | 1 draft | no send route exists |
| Outreach prospects | — | **0** | table and studio added; no contact data |
| Automated tests | 180 | **292** | 18 files, 3,898 assertions, 0 failures |
| Content audit | 0 failures, 4 warnings | **0 failures, 4 warnings** | same four known warnings |
| Audit warnings detail | — | 1 price without verification date, 21 products without release date, 7 accepted reviews without a numeric score, 3 deliberate `http://` links | unchanged set |

Database state (local, ignored): 63 products, 46 companies, 22 categories, 54 accepted reviews, 69 articles (43 published, 11 draft, 1 in review, 14 archived), 12 product media, 12 benchmarks, 3 experiments, 0 outreach prospects, 0 newsletter subscribers, 1 draft issue, 1,485 news items, 68 sources, 1 local test owner account (`owner@example.invalid`).

---

## 3. Editorial review outcomes

Full ledger: `docs/EDITORIAL_REVIEW_070.md`. Per-article review records: `data/editorial-review/v0.7.0/reviews/` (41 JSON files plus group and copy-desk reports). Rules: `docs/EDITORIAL_STANDARDS.md`.

- **41 of 41** published articles reviewed by three independent reviewer groups. Every cited URL was fetched and every DB score claim was checked.
- **Outcomes:** 27 keep (with copy-desk corrections), **14 rewrite**, **0 unpublish**. Published count stayed honest: 41 reviewed stories plus 2 new Potato Labs stories = 43.
- **46 corrections**, **153 source checks** (145 verified, 6 partial, 2 read-only DB checks). Issues found: 7 high, 18 medium, 46 low.
- **High-impact errors caught and fixed** (examples): BRCMAX board chip (BCM6755 in the RTX-AX56U; firmware blob cannot be shared; author's own throughput); SWUpdate advisory severities and types (Critical 9.2 GPG trust bypass, High 8.7, High pre-auth double free); RTX 4060 MSRP vs current price and an unverified PC Gamer quote; ChatGPT Plus provisional rule and misquote; Zero 2 W price and desktop claim; Weekend Fry-Up facts; mini PC AVX2 claim; Adobe settlement wording; Retros Deck unsupported claim; OpenKumite v0.9.2 status; MNT open-hardware caveat; plus copy-desk fixes (open-iov wording/repo, NIST result, duplicate `#` heading, CRLF endings).
- **Re-application:** all 43 published bodies were published through `scripts/publish-article.ts` with `--replace --verify --reviewed-by/--fact-checked-by "The Rotten Potato Editorial Desk"` (and `--ai-assisted` where the row was AI-assisted). 0 failures.
- **Editorial quality gate** (`src/lib/editorial-gate.ts`, `editorial-gate-1.0.0`, 11 unit tests): minimum 1,200 chars / 180 words / 3 paragraphs; title 15–120 chars; dek 20–340; required angle; no body H1; no repeated dek; no placeholder/draft scaffold/clickbait; sources plus `## Sources` links; no repeated sentences or paragraphs; no invented hands-on claims; automated/AI-assisted drafts need a named fact-checker, a named reviewing editor and a review note.
- **Where the gate applies:** `scripts/publish-article.ts`, the admin publish path (`src/routes/admin.ts`, new `angle` field, gate on publish), and `scripts/audit-content.ts` (`editorial.gate_failed`, `editorial.ai_published_without_human_review`). Research, draft generation, verification, review and publication remain separate stages; no unreviewed AI draft is published.
- **Seven series:** all have live stories — straight-outta-github 5, worth-a-damn 3, what-the-spud 3, the-potato-patch 3, cheap-shit-that-works 3, corporate-compost 2, the-weekend-fry-up 1; 23 untagged published (including the 2 new labs articles).

---

## 4. Original Potato Labs results

Evidence: `data/labs/results/cybergeek-l1-2026-12-15.json` and the 8 raw logs committed in `data/labs/results/raw/cybergeek-l1-2026-12-15/` (7 test logs whose SHA-256 digests match the JSON, plus `info.log`; kept byte-exact by a `.gitattributes` `-text` rule, with a `.gitignore` exception and a checker exception for exactly this directory). The public experiment page shows only the archived file name and a 12-character digest prefix, never the local import path. Method: `docs/POTATO_LABS_METHODOLOGY.md`. Runner: `labs/bench-runner/` (Rust, standard library only).

**Test machine (verified by the runner's `info` command):** CyberGeek Nano L1 — AMD Ryzen 7 5700U (8 cores / 16 threads), 32 GB DDR4-3200, ADATA LEGEND 700 GOLD 1 TB NVMe, Windows 11 Pro 10.0.26300.

| Test | Result | Condition / caveat |
| --- | --- | --- |
| Memory Copy (STREAM-style) | 12.718 GB/s | single run |
| Memory Triad (STREAM-style) | 15.952 GB/s | single run |
| Pointer-chase latency | 112.446 ns | single run |
| SHA-256, 1 thread | 275.909 MB/s | 64 MiB buffer |
| SHA-256, 16 threads | 1370.055 MB/s | 64 MiB buffer |
| gzip compress | 74.680 MB/s | incompressible mix, single thread |
| gzip decompress | 218.404 MB/s | single thread |
| Clean Rust build (small crate) | 4.139 s | warm dependency cache |
| Storage sequential read | 5353.126 MB/s | **cache-warm** (within free RAM), not cold-disk |
| Storage sequential write | 35.219 MB/s | includes explicit flush, small block size |
| Storage 4K random read | 144,963.174 IOPS | **cache-warm** |
| Storage 4K random write | 138,577.025 IOPS | buffered, not fsync-per-op |

- All 12 rows are stored as **`preliminary`** in `benchmarks`. The experiment `cybergeek-l1-platform-baseline-2026-12` is complete; 2 further experiments remain planned. No benchmark result affects any SpudScore.
- **Limits, stated publicly:** one machine, no second-machine reproduction yet; no power, temperature, fan-noise or local-AI inference tests; storage figures carry the cache/write caveats in the table; KB/s numbers from a single run are not a statistical study.
- **Not tested:** the KAMRUI AM02 (Ryzen 7 3750H, 16 GB, Ubuntu) and the Dell i7-3520M laptop. The portable runner (`run-all.sh`, `run-all.ps1`) is ready for them; their exact configurations were not verified because they were not accessed.
- **Articles:** `potato-labs-cybergeek-l1-first-benchmarks` (original chart hero `public/img/editorial/charts/cybergeek-l1-benchmarks-2026.svg`, labelled original, CC BY 4.0) and `potato-labs-portable-runner-method-and-limits`.
- **New definitions in `src/lib/labs.ts`:** `cpu.sha256_single_mb_s`, `cpu.sha256_multi_mb_s`, `software.gzip_compress_mbs`, `software.gzip_decompress_mbs` (29 definitions total).

---

## 5. Product imagery improvements

Details: `docs/MEDIA_IMAGE_COVERAGE_070.md` and `docs/MEDIA_PROVENANCE.md`.

- Approved product photos: **10 → 12** of 63 products (51 placeholders, down from 52). 37 of the 51 are software, AI-model or service records where a product photo is not appropriate.
- Added, both CC0 from Wikimedia Commons, both inspected before approval:
  - `nvidia-geforce-rtx-5070`: retail-display photo (ASUS T1 OC card, stand and placard visible). Provenance row records the exact identity and the retail-display context.
  - `framework-laptop-13`: Framework Laptop 13 first-generation photo.
- Each product keeps a placeholder where no exact-product, properly licensed image exists. No generated or AI product images were added. The 9 withdrawn AI renders stay quarantined in `docs/quarantine/ai-product-renders/` and are not used.
- New original chart: `public/img/editorial/charts/cybergeek-l1-benchmarks-2026.svg` (data from the measured run, caveats printed on the chart).
- Asset validation: `bun run scripts/generate-assets.ts --check` checked **42 SVG files**, 0 failures.

---

## 6. SpudScore integrity findings

Report: `docs/SPUDSCORE_AUDIT_070.md`; tool: `scripts/audit-spudscore.ts` (read-only). No scoring code or stored scores changed in v0.7.0.

| Check | Result |
| --- | --- |
| Products reproduced from stored evidence | **63 of 63** exact |
| Scored products with newest verification `ok` | **15 of 15** |
| Accepted review provenance complete | **54 of 54**; all source URLs returned HTTP 200/206 during the audit |
| Numeric scores that normalise correctly | **47 of 47** |
| Duplicate review URLs | **0** |
| Reviews excluded for conflict of interest | 2 |
| Reviews excluded for version mismatch | 1 |
| Reviews excluded as older than 48 months | 10 |
| Benchmarks counted toward a score | 12 `preliminary` rows, **0 in any score** |
| Audit verdict | **PASS** — 0 failures, 1 warning |

- The one warning: `cybergeek-nano-l1` is unrated and has no score snapshot yet (expected for a new product).
- Reader-facing presentation added: "Why this score", score history, counted/excluded review labels, direct source links, confidence limitations, alternatives, and clear separation of third-party review aggregation from Potato Labs testing. The methodology states manufacturers cannot buy a better score.
- Regression tests added to `src/lib/spudscore.test.ts` (31 tests in the file).

---

## 7. Automation verification

Docs: `docs/AUTOMATION_SCHEDULING.md`, `docs/NEWSROOM.md`, `docs/CLOUDFLARE_AUTOMATION.md`.

- **Newsroom attention** (`src/lib/newsroom-attention.ts`, `scripts/newsroom-attention.ts`, 8 tests): queues for drafts needing voice/fact-check/source work, failing or stale sources, failed jobs, score verification problems, review candidates, stale leads and the daemon heartbeat. `/admin/newsroom` renders "Needs attention" and "Editorial topic selection" from real rows; verified by HTTP request on a copy database.
- **Daemon**: writes a heartbeat into `settings` (`daemon.heartbeat`), reports attention counts and failed-attempt recovery, and supports `--attention`; drafting is quality-first with a 21-day maximum age. Automation never auto-publishes.
- **Repeat-run idempotency**: the full research cycle verified in v0.6.0 added zero rows on a repeat run; the attention and daemon paths added in v0.7.0 are read/upsert-only and re-run with the same result.
- **Scheduling test**: a temporary Windows scheduled task `RottenPotatoQATest-1797330899` was registered, started through the scheduler, completed with result 0, then unregistered and confirmed absent (`Get-ScheduledTask -TaskName 'RottenPotato*'` returned none). `scripts/install-task.ps1` Bun discovery was fixed.
- **Permanent task not registered** — owner approval is required. Production split (local daemon vs Cloudflare scheduled Worker, and the fact that local SQLite and D1 do not sync automatically) is documented in `docs/CLOUDFLARE_AUTOMATION.md`.
- **Newsletter flow (readiness only)**: provider boundary `src/lib/newsletter-provider.ts` fails closed unless `NEWSLETTER_SEND_ENABLED=1` with provider/approver/From (and API key/postal address for Resend); sandbox adapter makes no network calls; branded HTML/text template and sandboxed iframe preview. Consent, duplicate-prevention, unsubscribe, admin compose and preview re-verified by HTTP on a DB copy; no send route exists (404). Eligible to send: **0** (0 subscribers, `confirmed_at` null for any future double opt-in). Details: `docs/NEWSLETTER.md`.
- **Outreach studio**: `/admin/outreach` (editor/admin, CSRF, audit rows), 4 segment templates with claim linter, 19 unit tests, HTTP drill 21/21 checks on a temporary DB copy. No contact data seeded, no sending.

---

## 8. Security findings and fixes

Report: `docs/SECURITY_AUDIT.md`. Regression tests: `src/lib/security.test.ts` (24 tests).

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| F1 | Moderate | SSRF surface through editable source endpoints and fetchers | Fixed — private/loopback/link-local hosts and unsafe schemes blocked (`src/lib/security.ts`) |
| F2 | Moderate | No request body size limit | Fixed — 2 MiB limit before parsing |
| F3 | Low | Malformed percent-escape in session cookie threw HTTP 500 | Fixed — safe cookie parsing |
| F4 | Low | Open redirect via raw `Referer` | Fixed — same-origin return paths only |
| F5 | Low | Invisible bidi/zero-width/control characters from untrusted feeds | Fixed — stripped on ingest |
| F6 | Low | Media storage keys accepted `%2e%2e` | Fixed — `%` rejected in keys |
| F7 | Low | Missing `no-store` on admin/auth/unsubscribe/api-ingest; missing COOP/CORP/HSTS | Fixed — headers set |
| F8 | Low | Malformed stored password hash could throw | Fixed — verification fails closed |
| F9 | Moderate (dev only) | `esbuild <= 0.24.2` advisory GHSA-67mh-4wv8-2f99 via dev dependencies | **Open — owner action** (bump dev dependency/lockfile) |
| F10 | Low | CSP allows `script-src 'unsafe-inline'` | Accepted risk (documented migration path) |
| F11 | Low | Rate limiting is in-memory per isolate; IP from request headers | Accepted risk |
| F12 | Low | Server-side `fetch` follows redirects without per-hop revalidation | Accepted risk |

- No critical or high finding is open. CI runs `bun audit --audit-level=high`, which passes; the full `bun audit` shows only the moderate dev-only advisory above.
- `bun run scripts/check-secrets.ts`: **PASS** — 340 text files scanned, 394 paths checked, no credential shapes or private file types. The only `.log` paths allowed are the 8 published raw benchmark logs under `data/labs/results/raw/`.
- Local SQLite and production D1 are not connected.

---

## 9. Accessibility and performance results

Report: `docs/PUBLIC_EXPERIENCE_AND_A11Y.md`. All browser checks used headless Chrome locally.

- **SEO**: 29 routes have unique title, description (≥30 chars), canonical URL and one `<h1>`; Open Graph and Twitter tags; JSON-LD Organization, WebSite, NewsArticle, Product, BreadcrumbList, CollectionPage (`src/preview/ref/seo.ts`); `robots.txt`; sitemap cleaned; RSS with categories. Verified by tests and route checks.
- **Accessibility (automated)**: axe-core 4.10.2, 15 representative pages × 390 px and 1440 px = 30 runs. First run found 4 rule types (`link-in-text-block`, `landmark-complementary-is-top-level`, `heading-order`, `scrollable-region-focusable`); all fixed and re-tested: **30 runs, 0 violations**.
- **Layout**: 20 routes × 390, 768 and 1440 px = 60 checks: **0 horizontal overflow**, 0 images missing `alt`, 0 third-party resource loads.
- **Performance (local, unthrottled, cache disabled — lab proxies, not field data):** desktop max LCP 264 ms (`/`), mobile home LCP 668 ms; CLS 0 on all measured runs; TBT max 31 ms desktop, 283 ms mobile home (three long tasks); TTFB 5–27 ms.
- **Fonts**: Archivo and Inter self-hosted as WOFF2 (about 122 KB total) with `LICENSES.txt`; Google Fonts requests and CSP origins removed.
- **Not done**: screen-reader or manual keyboard-only pass, testing with disabled users, Firefox/Safari/real-device testing, throttled mobile network tests, and production CDN caching verification. Automated axe results are a floor, not a certificate of compliance.

---

## 10. Hosting and operating cost estimates

Docs: `docs/OPERATING_COSTS.md` (pricing verified 15 December 2026), `docs/PRODUCTION_DEPLOYMENT.md`, `docs/LAUNCH_CHECKLIST.md`.

Assumptions: 2.5 page views per visit, ~6 ms Worker CPU per request, ~120 D1 rows read per page, newsletter subscribers ≈ 1% of monthly visitors with one weekly issue. These are estimates, not measurements; they are labelled as such in the cost document.

| Monthly visitors | Cloudflare platform | Domain (`.com`, amortised) | Newsletter | Estimated total/month |
| --- | --- | --- | --- | --- |
| ~1,000 | $0 (Workers Free) | $0.93 | $0 (free tiers) | **≈ $0.93** |
| ~10,000 | $0 (Workers Free) | $0.93 | $0 (free tiers) | **≈ $0.93** |
| ~100,000 | $0–$5.00 (Paid recommended for CPU headroom) | $0.93 | $0 (free) or Resend Pro $20 | **≈ $0.93 – $25.93** |
| ~1,000,000 | $5.00 (Workers Paid; needed for D1 row-read limits) | $0.93 | Resend Pro $20.00 or Cloudflare Email Sending ≈ $14.11 extra | **≈ $25.93** (Resend) or **≈ $25.04** |

- Verified prices used: Workers Paid $5/month minimum (10M requests, 30M CPU ms); D1 free 5M rows read/day, 100k rows written/day; Cloudflare Registrar `.com` $11.17/year; Resend Free 3,000 emails/month (100/day), Pro $20/month. Alternatives documented: Brevo, Buttondown, MailerLite, Amazon SES, Cloudflare Email Sending.
- Not included: legal review, trademark search, accounting, paid research tools or any paid API (the pipeline makes no LLM calls). R2 currently unnecessary (12 images fit the free tier).
- **No purchase, plan upgrade, domain or DNS change was made.** `wrangler.staging.jsonc` and `wrangler.production.jsonc` contain placeholders only. The Worker refuses demo mode, a weak secret or a placeholder/non-HTTPS origin in staging/production (`src/lib/env.ts`, wired into `src/index.ts`).

---

## 11. Git repository status and commit hashes

- Repository remote: `origin` → `https://github.com/GoryGrey/therottenpotato.git` (public, empty; **no push performed**).
- History: `73ba960` (foundation) → `01936f7` (Phase II) → `9bd6b9e` `v0.6.0: Build a Publication Worth Visiting` (annotated tag `v0.6.0`) → release commit on `release/0.7.0` (annotated tag `v0.7.0`, local only). Use `git rev-parse HEAD` and `git rev-parse v0.7.0` to read the exact hash; the tag points at the verified release commit whose parent is `9bd6b9e`.
- `main` remains at `9bd6b9e`; `release/0.7.0` holds the v0.7.0 work. Never force-push.
- `.gitignore` excludes `.data/`, `.freebuff/`, `.cloud-attachments/`, `node_modules/`, `dist/`, `coverage/`, `.wrangler/`, `*.db`, `*.log`, `.env*` (except `.env.example`), key material, OS cruft, and `labs/bench-runner/target/`.
- **What becomes public if pushed** (section 8 of `docs/CI_AND_RELEASE.md`): source, docs, scripts, migrations, `data/seed/public-content.json` (published content only), `data/editorial-review/` records, `data/labs/results/` raw logs and runner, `public/` assets including the mascot master artwork, and docs including the security audit. Not included: `.data/` (databases, backups, QA artifacts, screenshots, logs), `.env` files, user/session/subscriber/audit tables. Owner decision needed on the withdrawn AI renders in `docs/quarantine/` and on adding a licence file.
- **Release candidate changes are uncommitted until the final step of this turn**: the release commit and tag are created locally after this report is written, with no push.

---

## 12. Desktop and mobile screenshot locations

Captured with headless Chrome from the final local dev server (`127.0.0.1:8788`) into `.data/shots/` (ignored, not committed):

- Desktop 1440 px: `v7-home-d.png`, `v7-reviews-d.png`, `v7-product-d.png`, `v7-article-d.png`, `v7-labs-d.png`, `v7-experiment-d.png`, `v7-series-d.png`, `v7-newsletter-d.png`, `v7-mediakit-d.png`, `v7-manufacturers-d.png`
- Mobile 390 px: `v7-home-m.png`, `v7-reviews-m.png`, `v7-product-m.png`, `v7-article-m.png`, `v7-labs-m.png`, `v7-experiment-m.png`, `v7-series-m.png`, `v7-newsletter-m.png`, `v7-mediakit-m.png`, `v7-manufacturers-m.png`

Visually inspected: home desktop (hero, chart lead, image cards, series feature, scoreboard, newsletter band), reviews desktop, product page (CyberGeek L1 with placeholders, "Still in the Dirt" score state, 12 labs results), labs index, the CyberGeek benchmarks article (chart hero, numbers, method, limits, sources), the experiment page (12 rows with raw log links). Mobile home was resized for viewing; full mobile pages longer than Chrome's screenshot limit (8,192 px) were captured but not inspected end-to-end. A visual review of all ten mobile shots by the owner is recommended.

---

## 13. Remaining blockers

1. **Public GitHub push** — owner approval needed; repository is public; review section 8 of `docs/CI_AND_RELEASE.md` first.
2. **Email delivery** — no provider account, API key, verified sending domain or postal address; double opt-in `confirmed_at` flow not built; 0 subscribers; delivery remains fail-closed.
3. **Deployment** — no Cloudflare account resources, D1 database, domain, DNS, HTTPS or secrets; no staging/production deploy; no legal review of privacy, terms, editorial policy or brand clearance.
4. **Permanent scheduler** — not registered; local SQLite and production D1 do not sync automatically.
5. **Content gaps** — 51 of 63 products use the placeholder (37 legitimately software/service); only one machine has benchmarks; no power/thermal/local-AI tests; KAMRUI AM02 and Dell i7-3520M untested; storage results are partly cache-warm/buffered.
6. **Test owner account** — the local database has `owner@example.invalid`; it is excluded from the public seed and flagged by `launch-check`; remove it before any production setup.
7. **Dependency advisory** — `bun audit` reports one moderate dev-only `esbuild` advisory via `wrangler`; CI blocks high/critical only.
8. **Accepted security risks** — CSP `script-src 'unsafe-inline'`, per-isolate rate limiting, redirects followed without per-hop validation.
9. **Assurance gaps** — no manual screen-reader/keyboard audit, no Firefox/Safari/real-device testing, no throttled mobile or production CDN measurements, no legal/editorial sign-off on the 41 reviewed articles beyond the editorial desk.
10. **Independent audit** — an independent pre-commit audit scored spec 8/10, correctness 7/10, quality and design 6/10; the concrete gaps it named (raw logs ignored, internal path on the experiment page, two doc errors, stale counts) were fixed and re-verified. Two design suggestions (split very large admin/labs files, centralise evidence-path mapping) were left out of scope for this release.
11. **Audit warnings** — 4 known warnings remain (1 price without verification date, 21 products without release date, 7 accepted reviews without numeric score, 3 deliberate `http://` source links).
12. **Documentation/asset ownership** — no repository licence file; owner should confirm public sharing of mascot master artwork, machine specifications and security docs.

---

## 14. Exact owner actions required to launch

1. **Review and approve the initial push** of `release/0.7.0` (and tags) to `https://github.com/GoryGrey/therottenpotato`; decide on `docs/quarantine/ai-product-renders/` and a licence file. Never force-push.
2. **Sign off legal**: privacy, terms, accessibility statement, editorial policy, publisher excerpt use, trademark/domain clearance.
3. **Remove the local test owner** (`owner@example.invalid`) and create the real owner account with `scripts/create-owner.ts` and a unique password.
4. **Create Cloudflare resources** (Workers, D1 staging + production, optional R2), buy the domain, fill `wrangler.staging.jsonc` / `wrangler.production.jsonc` with real IDs and HTTPS origins, and set `SESSION_SECRET` (32+ random chars) and `SITE_ORIGIN` — use `bunx wrangler secret put` / `.env` as documented. Do not use demo mode.
5. **Choose an email provider** (Resend recommended; or Cloudflare Email Sending / Brevo), verify the sending domain, add API key + postal address + `NEWSLETTER_APPROVED_BY`, enable `NEWSLETTER_SEND_ENABLED=1`, and add an explicit double opt-in confirmation route before sending any issue. Until then delivery stays blocked.
6. **Run the pre-launch gates**: `bun run scripts/seed:public:export` after final content changes, `bun run scripts/init-fresh-db.ts` check, `bun run scripts/launch-check.ts --target production`, `bun run scripts/deploy-check.ts`, `bun run scripts/smoke.ts`, backup + restore drill. Copy content to D1 with the documented export/import path.
7. **Decide on scheduling**: register the permanent Windows task (`scripts/install-task.ps1`, owner approval) or use an authenticated external trigger / Cloudflare scheduled Worker after measuring CPU on staging.
8. **Optional fixes**: bump the dev-only `esbuild`/`wrangler` dependency to clear the moderate advisory; reproduce the Potato Labs results on the KAMRUI AM02 and Dell laptop; source more licensed product photos; run a manual screen-reader and cross-browser pass on staging; review the mobile screenshots and the two added product photos.
9. **Deploy to staging, verify**, then production — only after steps 1–8 are approved.

---

## 15. GO / NO-GO recommendation

**NO-GO for public launch on 15 December 2026.**

What is ready: a verified local release candidate with reviewed content, real measured lab results, honest imagery, a reproducible score audit, passing checks (typecheck, 292 tests, build, content audit 0 failures, SpudScore audit PASS, secret scan PASS, fresh-database reconstruction, browser smoke, backup + restore), launch documentation and a realistic low-cost hosting plan.

Why not GO yet: public launch requires decisions and accounts that only the owner can approve or create — the public GitHub push, legal sign-off, a domain and Cloudflare resources, production secrets and data migration, an email provider with double opt-in, removal of the test owner account and a scheduling decision. None of these has been done or was permitted in this release. Launching without them would mean an unstable, unmonitored and legally unreviewed site.

**GO for owner review and a private staging deployment** once steps 1–6 in section 14 are completed; re-assess to GO for public launch after a staging acceptance pass (including real-device/screen-reader checks, restored-backup verification on production D1 and confirmed email delivery).
