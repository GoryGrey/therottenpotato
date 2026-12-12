# Roadmap

Status as of 2026-12-12. Every status has evidence; where the evidence is missing, the milestone is not marked done.

- **Done** — implemented and checked by running it here.
- **Partial** — implemented in part, or built but only checked by reading/reported tests.
- **Not started** — no implementation.

## Phase 0 — Discovery and architecture

| Milestone | Status | Evidence |
| --- | --- | --- |
| Inspect workspace and brand assets | Done | Empty workspace apart from the brand kit reference; tokens, logo mark, mascot mark, favicon and OG card created from it; palette and type fixed in `public/css/tokens.css` |
| Verify Freebuff hosting capabilities | Partial | Sites guide read: Workers, D1, R2, static assets, 20 published sites, `sites_setup` for storage. Actual quotas, D1 limits and commercial terms were **not** independently verified against current provider documentation |
| Competitive landscape research | Not started | No competitor analysis performed. The design draws on the functional conventions of review and benchmark databases, not on a documented study |
| Preliminary brand and trademark research | Not started | No search conducted. The name and domain remain unverified; nothing in the build depends on them |
| Architecture and design system | Done | `ARCHITECTURE.md`, `public/css/{tokens,base,components,pages}.css`, brand configuration in `src/lib/site.ts` |
| Database schema | Done | 30 tables in `src/lib/schema.ts`; `migrations/0001_init.sql` generated; created and queried locally |
| Scoring methodology | Done | `src/lib/spudscore.ts`, 24 tests, public `/methodology` generated from the same constants |
| Implementation roadmap | Done | This file |

## Phase 1 — Functional platform foundation

| Milestone | Status | Evidence |
| --- | --- | --- |
| Original responsive homepage | Done (HTTP) | `GET /` → 200; layout unverified visually |
| Product catalogue | Done | 43 real records; `/products` → 200; filters, sorts, pagination, chips |
| Product detail pages | Done | `/product/<real slug>` → 200, `/product/unknown` → 404; 10 render tests |
| Search and filtering | Done | `/search?q=` and catalogue filters; `LIKE`-based, unranked |
| Company profiles | Done | `/companies`, `/company/:slug` |
| Category pages | Done | `/categories`, `/category/:slug` with scoring dimensions |
| Comparison engine | Done | `/compare?products=a,b`; 3 render tests; mixed-category blocking |
| Database integration | Done | D1-compatible schema and query layer; local SQLite confirmed |
| Administrative authentication | Done | Sessions, PBKDF2, CSRF, same-origin; `/admin` → 303 without a session |
| Product management | Done (reported) | Create, edit, archive, recalculate via admin; exercised by the admin workstream |

## Phase 2 — Editorial and ratings

| Milestone | Status | Evidence |
| --- | --- | --- |
| SpudScore engine | Done | Tests: channel separation, thresholds, exclusions, confidence |
| Evidence management | Partial | Sources, reviews, claims, benchmarks and pricing are storable and editable in admin; no file/artifact attachments for evidence |
| Review aggregation | Partial | Aggregation maths and manual/queued review ingestion exist; no automated retrieval of published reviews, by design until terms are confirmed |
| Editorial CMS | Done (reported) | Draft → review → publish → retract with revisions and audit trail |
| The Daily Rot / Deep Fried / Fresh Spuds | Done | Division routes render with empty states; no real articles yet |
| Potato Labs | Done | Index and experiment record with results table, chart and reproduction notes |
| Public methodology pages | Done | `/methodology`, `/hype` |

## Phase 3 — Research automation

| Milestone | Status | Evidence |
| --- | --- | --- |
| Source registry | Done | 20 real sources with reliability, permission status, schedule and last status |
| Automated discovery | Partial | GitHub releases, npm and RSS adapters written and unit-tested; **no live run** has happened |
| Product ingestion | Not started | Discovered items can be linked to existing products; no pipeline creates new product records |
| Review ingestion | Partial | Reviews can be queued and accepted manually; no automated retrieval |
| Pricing monitoring | Not started | Pricing history table and manual rows exist; no monitor |
| Evidence extraction | Not started | No extraction or judge model; ambiguous items land in the queue |
| Editorial queues | Done | `ingestion_items` with statuses new/duplicate/linked/needs_review and admin view |
| Scheduled jobs | Not started | No cron trigger; runs are manual (CLI or authenticated API) |
| Local worker integration | Done | `scripts/worker.ts` with dry-run default |
| Audit logging | Done | Every admin mutation writes `audit_log` |

## Phase 4 — Community

| Milestone | Status | Evidence |
| --- | --- | --- |
| Accounts | Done (reported) | Register, login, logout, delete; exercised against a live server |
| Community reviews and ratings | Done (reported) | Submission → moderation → public display; duplicate refused |
| Saved products | Done | `saved_products` with toggle route |
| Watchlists | Not started | Same primitive exists; no UI or notification |
| Moderation tools | Done (reported) | Queue, reports, resolution with notes |
| Anti-abuse controls | Partial | Rate limits, one account per email, duplicate-review guard; no CAPTCHA, device signals or brigading detection |

## Phase 5 — Business readiness

| Milestone | Status | Evidence |
| --- | --- | --- |
| Media kit page | Done | `/media-kit` |
| Manufacturer submission forms | Partial | Contact, manufacturer and advertising pages exist; no structured intake form or database |
| Review unit workflows | Not started | No intake log, disclosure ledger or unit tracking |
| Partnership inquiries | Partial | Copy only |
| Sponsorship and monetisation configuration | Done | Settings flags, all off; sponsored article label |
| Affiliate infrastructure | Not started | No link rewriting or disclosure tracking |
| Newsletter infrastructure | Not started | No provider, no double opt-in |
| Social sharing templates | Partial | Generated OG cards for product, article and default |
| Analytics | Not started | No analytics of any kind; aggregate counts only |

## Phase 6 — Launch preparation

| Milestone | Status | Evidence |
| --- | --- | --- |
| Independent security review | Not started | Controls implemented and reviewed in code only |
| Accessibility testing | Not started | Skip link, labels, table wrappers, focus styles implemented; no audit |
| Performance testing | Not started | No measurement |
| SEO validation | Partial | Sitemap, RSS, robots, canonical, JSON-LD, OG cards implemented; not validated with external tools |
| Backup and restoration | Partial | Local export/reopen verified; production D1 export path documented but not executed |
| End-to-end verification | Partial | 59 tests, HTTP checks on 20+ routes, demo isolation verified; no browser E2E suite |
| Infrastructure quota assessment | Partial | Free-tier figures documented; not verified against current terms |
| Editorial policy review | Not started | Draft only, no legal or editorial sign-off |
| Deployment documentation | Done | `DEPLOYMENT.md` |
| Domain configuration instructions | Done | In `DEPLOYMENT.md`; domain not purchased |

## Next 12 months

| Window | Focus | Success criteria | Main risk |
| --- | --- | --- | --- |
| Q1 2027 | First evidence and first readers | 50 independent reviews accepted with sources; 10 rated products; 20 published articles; 1 completed lab experiment; weekly newsletter with 200 subscribers | No source permissions; reviews too thin to rate honestly |
| Q1 2027 | Testing programme setup | Review-unit intake process, disclosure ledger, test bench documented; 2 manufacturers contacted | Units withheld after an unfavourable score |
| Q2 2027 | Investigative credibility | 3 evidence-backed investigations with company responses; corrections handled in public | Legal exposure on allegations; must stay evidential |
| Q2 2027 | Community quality | 100 approved community reviews; moderation SLA under 48 h; abuse rate measured | Review bombing and manufacturer manipulation |
| Q3 2027 | Sustainable revenue | Disclosed affiliate programme and one sponsorship package live, clearly separated; first paid research report | Commercial pressure on editorial independence |
| Q3 2027 | Premium tools | Historical pricing and comparison alerts behind a membership | Free-tier limits; payment provider complexity |
| Q4 2027 | API and licensing | Read-only public API with documented terms; rating award licensing without selling scores | Misuse of awards as endorsement |
| Q4 2027 | Scale review | Decide hosting tier, add monitoring, run the first external security review | Cost growth before revenue |

**Standing success test:** a reader can open any product page, see what is known, who said it, how strong the evidence is, and what is still unknown — and be unable to find a single paid score.

**Standing risks:** brand clearance, legal exposure in investigations, dependence on third-party sources, and the temptation to fill empty states with invented authority. The empty states are the product's honesty; they stay.
