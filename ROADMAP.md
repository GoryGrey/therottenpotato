# Roadmap

Status as of 2026-12-12, version 0.2.0. Every status has evidence; where the evidence is missing, the milestone is not marked done.

- **Done** — implemented and checked by running it here.
- **Partial** — implemented in part, or built but only checked by reading or by the workstream that built it.
- **Not started** — no implementation.

## Phase 0 — Discovery and architecture

| Milestone | Status | Evidence |
| --- | --- | --- |
| Inspect workspace and brand assets | Done | Brand kit reference preserved; tokens, marks, icons, social templates, rating plates and six editorial illustrations exist |
| Verify Freebuff and hosting capabilities | Done | workerd + local D1 route matrix, timings and quota facts in `docs/RUNTIME_VERIFICATION.md`; Freebuff Sites documents no scheduler or daemons |
| Competitive landscape research | Not started | No documented competitor study; design draws on review/benchmark conventions |
| Preliminary brand and trademark research | Not started | No search conducted; name and domain unverified |
| Architecture and design system | Done | `ARCHITECTURE.md`, `public/css/*`, brand configuration in settings and `src/lib/site.ts` |
| Database schema | Done | v2: 34 tables across `0001_init.sql`, `0002_phase2.sql` and `editorial_drafts`; created and queried locally and under workerd |
| Scoring methodology | Done | v1.1.0, 27 scoring tests, public `/methodology` generated from the same constants |
| Implementation roadmap | Done | This file |

## Phase 1 — Functional platform foundation

| Milestone | Status | Evidence |
| --- | --- | --- |
| Original responsive homepage | Done | Rewritten hierarchy (front plate, recently rated, most watched, comparisons, category tiles); screenshot reviewed at 1440 px |
| Product catalogue | Done | 43 real records; filters, seven sorts, pagination, chips |
| Product detail pages | Done | Rated record renders score, four reviews, provenance and exclusions |
| Search and filtering | Done | `/search` and catalogue filters; `LIKE`-based, unranked |
| Company profiles and category pages | Done | `/companies`, `/company/:slug`, `/categories`, `/category/:slug` |
| Comparison engine | Done | Mixed-category blocking, missing-data wording, shareable URLs |
| Database integration | Done | D1 locally and under workerd; schema bootstrap verified on both |
| Administrative authentication | Done | Owner login exercised in Chromium; 303 without a session |
| Product management | Done (reported) | CRUD and recalculation exercised by the admin workstream |

## Phase 2 — Editorial and ratings

| Milestone | Status | Evidence |
| --- | --- | --- |
| SpudScore engine | Done | v1.1.0; channel separation, thresholds, exclusions, reviewer-led rule, confidence |
| Evidence management | Partial | Reviews, sources, claims, benchmarks and pricing are storable and editable; no file or artifact attachments for evidence |
| Review aggregation | Done | 34 verified reviews imported and aggregated; 5 rated, 3 provisional. Automated retrieval of review text is deliberately not implemented |
| Editorial CMS | Done (reported) | Draft → review → publish → retract with revisions and audit; not exercised for a real article in this pass |
| The Daily Rot / Deep Fried / Fresh Spuds | Partial | Routes render; 4 machine-prepared drafts in review; 0 published real articles |
| Potato Labs | Partial | Index and experiment record render; 2 planned experiments, no completed test |
| Public methodology pages | Done | `/methodology` reflects v1.1.0 including the change log |

## Phase 3 — Research automation

| Milestone | Status | Evidence |
| --- | --- | --- |
| Source registry | Done | 44 real sources, 4 enabled; health, retry and permission fields |
| Automated discovery | Done | Six adapters; two consecutive live cycles on GitHub Releases (25 items + 25 versions, then 304 with no duplicates) |
| Product ingestion | Partial | Detected versions link to existing products and are stored in `product_versions`; no pipeline creates new product records |
| Review ingestion | Partial | Verified evidence imported from a curated file; feeds are not mined for scores, by design until terms and attribution rules are settled |
| Pricing monitoring | Not started | Pricing history exists; no monitor |
| Evidence extraction | Not started | No extraction or judge model; ambiguous items stay in the queue |
| Editorial queues | Done | `/admin/queue` plus ingestion items with statuses; browser-verified generation |
| Scheduled jobs | Partial | `next_run_at`, backoff and sweeps implemented and tested; no host cron, so a local or external trigger is required |
| Local worker integration | Done | `--list`, `--due`, `--sweep`, `--source`, `--all`, `--dry-run`, `--live`, `--max`, `--budget` |
| Audit logging | Done | Every admin and queue mutation writes `audit_log` |

## Phase 4 — Community

| Milestone | Status | Evidence |
| --- | --- | --- |
| Accounts | Done (reported) | Register, login, logout, delete; exercised by the auth workstream |
| Community reviews and ratings | Done (reported) | Submission → moderation → display; duplicate refused |
| Saved products | Done | Toggle route and table |
| Watchlists | Not started | No UI or notification |
| Moderation tools | Done (reported) | Queue, reports, resolution with notes |
| Anti-abuse controls | Partial | Rate limits, one account per email, duplicate guard; no CAPTCHA or brigading detection |

## Phase 5 — Business readiness

| Milestone | Status | Evidence |
| --- | --- | --- |
| Media kit | Done | `/media-kit` |
| Manufacturer submission forms | Partial | Pages exist; no structured intake or database |
| Review unit workflows | Not started | No intake log or disclosure ledger |
| Sponsorship configuration | Done | Settings flags, all off; sponsored label |
| Affiliate infrastructure | Not started | No link rewriting or disclosure tracking |
| Newsletter | Not started | No provider, no double opt-in |
| Social templates | Done | Four SVG templates plus runtime OG cards, including a dynamic product score card |
| Analytics | Not started | No analytics of any kind |

## Phase 6 — Launch preparation

| Milestone | Status | Evidence |
| --- | --- | --- |
| Independent security review | Partial | Auth, RBAC, CSRF, origin checks and demo isolation re-verified under workerd; no external penetration test |
| Accessibility testing | Not started | Structure and labels exist; no audit run |
| Performance testing | Partial | Local workerd timings recorded; no CPU measurement on Cloudflare |
| SEO validation | Partial | Sitemap, RSS, robots, canonical, JSON-LD and OG cards; not validated with external tools |
| Backup and restoration | Done | Scripted backup plus verified restore: SHA match, integrity ok, 30/30 tables |
| End-to-end verification | Partial | 93 tests, workerd route matrix, one browser session for admin/queue; no full browser E2E suite |
| Infrastructure quota assessment | Done | Workers, D1 and R2 free-tier figures verified with documentation URLs in `docs/RUNTIME_VERIFICATION.md` |
| Editorial policy review | Not started | Draft only |
| Deployment documentation | Done | `DEPLOYMENT.md`; workerd notes in `docs/RUNTIME_VERIFICATION.md` |
| Domain configuration instructions | Done | `DEPLOYMENT.md`; domain not purchased |

## Next 90 days

| Window | Focus | Success criteria | Main risk |
| --- | --- | --- | --- |
| Days 1–14 | Approve the visual layer | Six illustrations approved or replaced; brand clearance started | Mascot interpretation drifting from the approved kit |
| Days 1–21 | First real publishing | Four drafts edited and published with every citation checked; one correction example | Editorial capacity; template prose needs rewriting |
| Days 1–30 | Research rhythm | Scheduled daily sweep (local or external cron); queue triaged weekly; source health monitored | Sweeps silently stopping; no alerting |
| Days 15–45 | Evidence depth | 60 reviewed products; 15 rated; refreshed evidence for 2023–24 reviews; first completed lab experiment | Publishers publish no numeric scores |
| Days 30–60 | Second channel | 100 approved community ratings, or 3 verified lab dimensions, so a rated overall is not always reviewer-led | Brigading; thin community |
| Days 45–75 | Launch preparation | Accessibility pass at four widths; uptime and error monitoring; legal review of excerpt use and terms | Legal exposure on publisher quotes |
| Days 60–90 | Soft launch | Preview deployment tested on real D1; 10 published articles; one newsletter issue to a test list | Free-tier CPU and request limits |

**Standing success test:** a reader can open any product page, see what is known, who said it, how strong the evidence is, and what is still unknown — and be unable to find a single paid score.

**Standing risks:** brand clearance, legal exposure in excerpt use and investigations, dependence on third-party sources, absence of a scheduler, and the temptation to fill empty states with invented authority. The empty states are the product's honesty; they stay.
