# Operational readiness report — 15 December 2026 (v0.7.0)

## v0.7.0 — The Road to Launch (current)

Everything below was run in this workspace on 15 December 2026. Nothing is deployed, pushed to GitHub, bought, sent by email, contacted or registered as a permanent task.

| Measure | v0.6.0 | v0.7.0 |
| --- | --- | --- |
| Real products (companies) | 62 (45) | **63 (46)** |
| Accepted reviews / with score | 54 / 47 | **54 / 47** |
| Rated / provisional / unrated | 5 / 10 / 47 | **5 / 10 / 48** |
| Approved product media / placeholders | 10 / 52 | **12 / 51** |
| Published articles | 41 | **43** (41 reviewed: 27 keep, 14 rewritten, 0 unpublished; +2 Potato Labs) |
| Potato Labs test definitions / benchmark rows | 25 / 0 | **29 / 12** (all `preliminary`, none in a score) |
| Automated tests | 180 | **292** pass, 0 fail, 3,898 assertions, 18 files |
| Content audit | 0 failures, 4 warnings | **0 failures, 4 warnings** |
| Fresh-DB reconstruction | 1 hard failure (fixed since) | **exit 0, 0 failures, smoke passed** |
| Accessibility (axe-core 4.10.2) | not measured | **30 runs, 0 violations** after fixes |
| Layout checks (390/768/1440 px) | not measured | **60 checks, 0 overflow** |
| Backup + restore drill | passed | **passed** (`rottenpotato-2026-12-15_11-51-55-v070-release.db`) |

Checks: typecheck exit 0; `bun test` 292 pass; build writes `dist/worker.js`; `audit:content` exit 0; `audit-spudscore.ts` PASS (0 failures, 1 warning); `check-secrets.ts` PASS (340 text files, 394 paths); `import-public-seed.ts --check` exit 0; backup manifest + restore check PASS; 24 public routes return 200 and `/admin`, `/admin/outreach`, `/admin/newsroom` return 303 when signed out. Screenshots: `.data/shots/v7-{home,reviews,product,article,labs,experiment,series,newsletter,mediakit,manufacturers}-{d,m}.png`.

Status: **NO-GO for public launch**; ready for owner review. Blockers: GitHub push approval, email provider + double opt-in, domain/Cloudflare resources/legal sign-off, production secrets and D1 data copy, permanent scheduler decision, removal of the local test owner account, one moderate dev-only `esbuild` advisory. Full evidence, per-item status and the 15-section release report: **`docs/RELEASE_REPORT_070.md`**. Subsystem status: `PROJECT_STATE.md` section 0. Changes: `CHANGELOG.md` `[0.7.0]`.

---

# Operational readiness report — 15 December 2026 (v0.6.0)

This is the completion report for **Build a Publication Worth Visiting** (superseded by v0.7.0 above). Everything below was run
in this workspace on 15 December 2026 and read back. Nothing is deployed; no domain was bought; no
email provider was connected; no manufacturer was contacted; no Windows scheduled task was
registered. Status labels follow `PROJECT_STATE.md`.

## 1. What changed against the 0.5.0 checkpoint

| Measure | 0.5.0 | 0.6.0 | Evidence |
| --- | --- | --- | --- |
| Real product records | 43 | **62** | `products WHERE is_demo = 0` |
| Companies / categories | 31 / 13 | **45 / 22** | real rows only |
| Independent reviews on file | 48 | **54** | `reviews`, accepted, non-demo |
| Reviews with a comparable score | 41 | **47** | `score_pct` present |
| Rated / provisional / unrated | 5 / 6 / 32 | **5 / 10 / 47** | `products.score_status`; all 15 scored verified `ok` |
| Approved product media | 6 | **10** | `product_media`, approved |
| Products with the honest placeholder | 37 | **52** | no approved media row |
| Published articles | 5 | **41** | all `voice_status = passed` on `voice-1.0.0` |
| Editorial series with live pages | 1 (empty) | **7, all populated** | 20 series-tagged + 21 untagged published |
| Published with a hero | 0 | **9** | 2 product photos, 6 original diagrams, 1 original chart |
| News items stored | 282 | **1,485** | `news_items`; beats and relevance recorded |
| Monitored sources | 19 | **68 (65 enabled, 3 disabled)** | 49 discovery sources (39 feeds + 10 GitHub queries) plus newsroom feeds |
| Newsletter | none | **foundation, delivery blocked** | tables, signup, consent, unsubscribe, studio, drafts; 0 subscribers, 1 draft issue for preview |
| Potato Labs | 2 planned | **framework, 0 results** | 25 tests in 7 categories; `benchmarks` = 0 |
| Automated tests | 126 | **180 pass, 0 fail** | `bun test`, 10 files |
| Content audit | 0 failures, 6 warnings | **0 failures, 4 warnings** | `bun run audit:content` exit 0 |

## 2. Published product: 41 real stories in seven series

- **41 published** (was 5), all passed through the `voice-1.0.0` gate: Daily Rot 19, Fresh Spuds 15,
  Deep Fried 7. Queue: 11 draft, 1 in review, 14 archived.
- Series counts: Straight Outta GitHub 5; What the Spud?! 3; Cheap Shit That Works 3; The Potato
  Patch 3; Worth a Damn? 3; Corporate Compost 2; The Weekend Fry-Up 1; 21 untagged published carry
  a division instead.
- Every series page lists only real published stories, with a rule line per series and no
  empty placeholders. `/what-the-spud` is kept as an alias of `/series/what-the-spud`.
- Heroes: Raspberry Pi 5 and Pi Zero 2 W (provenanced product photos); original SVG diagrams for
  Forge, Gboard, LVFS, Open-IOV, Unreal Engine 5.9 EULA and Crab; one original chart for the Linux
  kernel fix count. Every diagram/chart is labelled "Original diagram/chart · by The Rotten Potato ·
  CC BY 4.0" and the chart names the figures' source.
- New pages: `/series`, `/series/:slug`, `/what-the-spud`, `/newsletter`, `/newsletter/issues`,
  `/labs/how-it-works`, `/privacy`, `/terms`, `/accessibility`, `/data-sources`, `/contact`,
  `/media-kit`, `/manufacturers` — all HTTP 200 in the public design.
- Homepage: lead story with hero, three image cards, rotating daily series feature, "Recently
  published", "What moved on the scoreboard" from stored `score_updated_at` (no page-view tracking
  exists and none was invented).

## 3. Automation and discovery

- **Live cycle (1 bounded cycle, exit 0):** newsroom found 68 / new 18; discovery found 461 / stored
  1 / rejected 305 stale and 1 off-topic; drafts prepared 8; reviews 0 new candidates; scores
  verified; catalog ok; summary written to `.data/logs/reports/daily-2026-12-15.md`.
- **Repeat cycle (exit 0):** newsroom found 68 / new 0 / duplicate 68; discovery found 461 / new 0 /
  duplicate 155 / stored 0; `news_items` stayed 1,485; published stayed 41; every score stayed the
  same and `ok`. No duplicate rows were added.
- Both runs are recorded in `docs/AUTOMATION_SCHEDULING.md` with full output. The Windows task in
  `scripts/install-task.ps1` now runs the full step list but **was not registered**.

## 4. Get the Dirt. newsletter — verified functionality, blocked delivery

Verified over HTTP against the local server (dev server on 127.0.0.1:8788):

| Step | Result |
| --- | --- |
| `GET /newsletter` | 200, consent wording shown |
| `POST /newsletter/subscribe` with consent and CSRF | 303 → `/newsletter?subscribed=1`; row stored `subscribed` with wording version `newsletter-consent-1.0.0`, consent time and source `/newsletter` |
| Repeat subscribe, same address | 303; still exactly one row |
| `GET /newsletter/unsubscribe?token=…` | 200; address masked, full address not printed |
| `POST /newsletter/unsubscribe` | 303 → `/newsletter?unsubscribed=1`; row `unsubscribed` with timestamp |
| Owner sign-in and `GET /admin/newsletter` | 303 then 200; list and counts shown |
| `POST /admin/newsletter/issues/compose` (week 8–15 Dec 2026) | 303; created one **draft** issue from 40 articles, 0 reviews and 15 score updates; preview 200 |
| `GET /newsletter/issues` | 200; the draft is not listed; "Nothing has gone out yet." is shown |

The test subscriber and the temporary owner account were deleted afterwards. The one draft issue
remains in the studio for preview; the public archive does not show it.

**Blocker:** no email delivery provider is connected, no sending domain is verified and no paid
service is active. The site, docs and pages state this on every screen. Issues can only be drafted.

## 5. Potato Labs — honest empty state

- Framework `labs-1.0.0`: 7 categories, 25 defined tests with units, required environment,
  configuration keys, procedure and validity rules; import validation and provenance rules;
  blank starter files in `data/labs/`; CLI `labs:import`, `labs:env`, `labs:tests`; 18 tests.
- Public pages `/labs`, `/labs/how-it-works` and `/labs/:slug` (the two `planned` experiments)
  return 200 and state at the top that zero original benchmarks exist.
- `benchmarks` = 0, no lab results imported, no number implied.

## 6. Catalogue, media and reviews

- 62 real products, 45 companies, 22 categories, 54 accepted reviews (47 scored), 10 approved media,
  52 placeholders. 5 rated, 10 provisional, 47 unrated; every one of the 15 scored products has a
  newest `score_verifications` row of `ok`. Details: `docs/CATALOG_EXPANSION.md`.
- No fabricated review, quote, benchmark, photo or subscriber was added. New heroes are original
  SVGs or existing provenanced product photos.
- Audit warnings (4, all data gaps): 1 price without a verification date (Raspberry Pi Zero 2 W),
  20 products without a release date, 7 accepted reviews without a numeric score, 3 `http://`
  links (Orange Pi 5 and two duskos.org pages; HTTPS fails there).

## 7. Checks run

| Check | Result |
| --- | --- |
| `bun run typecheck` | exit 0, clean |
| `bun test` | 180 pass, 0 fail, 2,800 assertions, 10 files |
| `bun run build` | exit 0, wrote `dist/worker.js` and `dist/manifest.json` |
| `bun run audit:content` | exit 0, 0 failures, 4 warnings |
| Headless Chromium at 390 px | `/`, `/series`, `/series/what-the-spud`, the Forge article, `/newsletter`, `/newsletter/issues`, `/media-kit`, `/manufacturers`, `/labs`, `/privacy`, `/data-sources`, `/reviews`, `/daily-rot`: scroll width 390, no element wider than viewport |
| Headless Chromium routes | 29 public routes returned 200; `/admin/newsletter` returns 303 to login when signed out |

## 8. Screenshots (headless Chromium, 15 December 2026)

Desktop at 1440 px:

| File | What it shows |
| --- | --- |
| `.data/shots/v6-home-d.png` | Homepage: lead with original diagram, image cards, rotating series feature, scoreboard, newsletter band |
| `.data/shots/v6-series-d.png` | All seven series |
| `.data/shots/v6-whatthespud-d.png` | What the Spud?! series page with three stories |
| `.data/shots/v6-article-d.png` | Forge article: original diagram hero, series links, sources, newsletter CTA, related reading, share links |
| `.data/shots/v6-newsletter-d.png` | Get the Dirt. signup page with delivery notice |
| `.data/shots/v6-mediakit-d.png` | Media kit in the public design |
| `.data/shots/v6-manufacturers-d.png` | Manufacturer policy page in the public design |
| `.data/shots/v6-labs-d.png` | Potato Labs with the honest "No original benchmarks yet" status |

Mobile at 390 px:

| File | What it shows |
| --- | --- |
| `.data/shots/v6-home-m.png` | Homepage |
| `.data/shots/v6-series-m.png` | Series index |
| `.data/shots/v6-whatthespud-m.png` | What the Spud?! |
| `.data/shots/v6-article-m.png` | Forge article |
| `.data/shots/v6-newsletter-m.png` | Newsletter signup |
| `.data/shots/v6-mediakit-m.png` | Media kit |
| `.data/shots/v6-manufacturers-m.png` | Manufacturers |
| `.data/shots/v6-labs-m.png` | Potato Labs |

Viewed and read back in this pass: home, article, What the Spud?!, newsletter, media kit,
manufacturers and labs (desktop and/or mobile). The remaining files were captured and checked for
size/overflow, not individually read pixel by pixel.

## 9. What is still missing

1. **Email delivery.** No provider. Signup and draft composition work; sending is blocked.
2. **Scheduled task not registered.** Documented and scripted; owner must run it.
3. **52 of 62 products have no approved image.** They keep the honest placeholder.
4. **Zero Potato Labs benchmarks.** Framework only; no hardware was tested.
5. **No deployment, domain or legal sign-off.** Local only.
6. **Accessibility** checked by markup, contrast, labels and layout, not by a screen reader or an
   automated audit. Browser checks used headless Chromium only.
7. **No review candidates** were waiting in this cycle; the review list did not grow beyond 54.
8. The old `/what-the-spud` handler remains in `src/preview/ref/info.ts` as dead code, shadowed by
   the series router.

---

# Operational readiness report — 14 December 2026 (v0.5.0)

This is the completion report for the shift from design work to operating the publication. It
states what ran, what it produced, and what is still missing. Nothing here is deployed.

Status labels follow `PROJECT_STATE.md`: **Verified** means it was run in this workspace and the
result was read back; anything else is named as such. Figures previously reported for v0.4.0 are
kept where they are still the same; changed figures are marked **(was N)**.

## 1. The publication

| Measure | Result | Evidence |
| --- | --- | --- |
| Real product records | **43** | `products WHERE is_demo = 0` |
| Makers | 31 | `companies WHERE is_demo = 0` |
| Products with authentic, approved imagery | **6** (14%) (was 5) | Pi 5, Pi Zero 2 W, Mac mini M4, Arc B580, RTX 4090, RX 7900 XTX (CC BY-SA 4.0, Commons) |
| Products with the honest placeholder | 37 (was 38) | `productVisual()` fallback |
| Independent reviews on file | **48** (was 39) | `reviews WHERE is_demo = 0`, accepted |
| Reviews with a comparable score | 41 (was 32) | accepted, `score_pct` present |
| Rated products | **5** | Pi 5 90.2, RTX 4070 Super 85.3, Mac mini M4 84.6, Arc B580 80.9, RTX 4060 69.7 |
| Provisional products | **6** (was 3) | ChatGPT Plus 90.0, Beelink SER8 82.4, Hetzner Cloud 80.0, RX 7600 79.4, Claude Pro 70.0, RTX 5070 65.6 |
| Unrated products | 32 (was 35) | not enough independent evidence, or reviews outside the 48-month window |
| Scores verified against their evidence | **11 of 11** (was 8 of 8) | newest `score_verifications` row is `ok` for every scored product |
| Published editorial | **5** (was 2) | VRAMShare, Solidigm PLC NAND, Haiku LLM bug reports, BRCMAX Wi-Fi 6 driver, Open-IOV on an RTX 3090 |
| Editorial prepared, not published | 4 (was 14) | 3 drafts, 1 in review |
| Archived drafts | 14 (was 2) | 12 rejected for weak sourcing or thin content, 2 superseded rewrites |
| Voice review status | **5 published, all `voice-1.0.0` passed** | `articles.voice_status`, `voice_version`, `angle` |

The two original articles were rewritten in the official voice and kept their verified facts and
primary sources. All five published articles cite their sources on the page. Media grew by one
approved Commons photograph (RX 7900 XTX); 37 products still have no licensable image.

## 1.1 Brand voice and editorial identity (new in v0.5.0)

| Item | Status | Evidence |
| --- | --- | --- |
| Official slogan switched | **Verified** | `src/lib/brand.ts` → `BRAND_IDENTITY`; rendered in the hero, header, footer, `<title>` and og image |
| Retired slogan removed | **Verified** | no occurrence in `src/preview/ref`, `public/og`, brand SVGs, seed defaults or the settings row; `brand.test.ts` fails the build if it returns |
| Brand voice specification | **Verified** | `docs/BRAND_VOICE.md`, `docs/EDITORIAL_STYLE_GUIDE.md`, `docs/MASCOT_PERSONALITY.md` |
| Central language library | **Verified** | `LANG` in `src/lib/brand.ts`, ~40 slots with variants and tone levels; pages call `pick()` |
| SpudScore verdict labels | **Verified** | `DEFAULT_VERDICT_BANDS` + `verdictFor()`; continuous half-open bands, tested for all 1,001 one-decimal scores; provisional flag preserved |
| What the Spud?! series | **Verified (empty by design)** | `/what-the-spud` renders an honest empty state; no story met the sourcing bar this session |
| Voice in the newsroom | **Verified** | `src/lib/editorial-voice.ts` (`voice-1.0.0`) runs after composition; `publish-article.ts` refuses a draft that fails validation |
| Studio | **Verified** | `/admin/health` and `/admin/newsroom` returned 200 for an owner in a browser session; angle, voice status, scheduling and publication history show real rows |
| Scheduled worker | **Verified (dry run)** | `scripts/research-daemon.ts` completed 3 consecutive cycles; live ingestion remains owner-triggered, and no Windows task is registered |

## 2. What runs

| Pipeline | Command | Real result |
| --- | --- | --- |
| Newsroom discovery | `bun run scripts/newsroom.ts --run --live` | 19 sources, 16 answering; 282 items stored; 2 duplicates rejected |
| Second cycle (dedupe proof) | same | 282 found, 280 duplicates, 2 new |
| Draft preparation | `bun run scripts/newsroom.ts --drafts --live` | 12 cited drafts, none published |
| Review harvest | `bun run scripts/harvest-reviews.ts --live --accept` | 5 publisher scores accepted from pages checked with HTTP 200; 1 page kept as qualitative only |
| Score verification | `bun run scripts/verify-scores.ts` | every stored score recomputed; 5 were stale and corrected, 3 already correct |
| Media acquisition | `bun run scripts/acquire-media.ts --live` | 13 hardware records attempted, 5 accepted, 8 refused with a reason |
| Media approval | `bun run scripts/approve-media.ts --product <slug> --note "…"` | reviewer and visual check recorded, audit row written |
| Integrity audit | `bun run scripts/audit-content.ts` | 0 hard failures, 6 warnings |
| Editorial studio | `/admin/newsroom`, `/admin/reviews`, `/admin/health` | HTTP 200 for an owner, real counts on every page |

Feed health, as measured: The Verge, Ars Technica, Tom's Hardware, Phoronix, Techmeme, GitHub Blog,
Rust Blog, arXiv cs.AI, Hugging Face, OpenAI News, Google AI Blog, NVIDIA Technical Blog,
Raspberry Pi News, Apple Newsroom, Ollama releases and llama.cpp releases all return HTTP 200.
Intel returns 404, Anthropic serves HTML with no feed and AMD times out; those three are disabled
with the reason stored.

## 3. Publishing gate

`scripts/publish-article.ts` refuses to publish when the body is under 400 characters, cites no
https source, or does not contain every URL passed as a source. It writes an article revision and
an audit row with the publication. `scripts/purge-demo.ts` removes every `is_demo` row from a
database.

Demonstration data now lives in its own file:

```bash
bun run db:seed:demo            # DB_PATH=.data/demo.db
DEMO_MODE=1 DB_PATH=.data/demo.db bun run dev
```

The working database has zero fixture rows. Demonstration articles are drafts and demonstration
products are unrated, in every database, so the audit can never count a fictional score.

## 4. Media storage

Five approved photographs are stored under `public/media/products/`, 0.65 MB in total, served by
the same origin as the site. That is enough for hundreds of product photographs and costs nothing.
The pipeline writes WebP at a maximum width of 1400 px.

There is **no** R2 `FILES` binding in `wrangler.jsonc`, so `/admin/media` cannot accept an upload in
the deployed Worker. The owner-controlled workflow that works today is the local one: acquire or
upload a file, record its provenance, approve it, commit `public/media/`. If the owner wants uploads
in the browser later, the R2 free tier covers 10 GB of storage and the binding is a one-line change
plus the bucket creation. No paid service is needed either way.

## 5. What is still missing

1. **37 products have no photograph.** Software and AI services need official screenshots or press
   images from the vendor; no openly licensed photograph of ChatGPT Plus or Claude Pro exists.
   Hardware without a licensed photo stays a placeholder on purpose.
2. **Seven legacy pages still use the old renderer**: `/privacy`, `/terms`, `/accessibility`,
   `/data-sources`, `/contact`, `/media-kit`, `/manufacturers`. `/methodology` was ported in this
   version. This is the largest remaining gap in voice consistency.
3. **No scheduler registered.** `scripts/research-daemon.ts` repeats, logs and writes a heartbeat,
   and `scripts/install-task.ps1` exists, but the Windows task was not registered because that
   changes the owner's machine. Live ingestion is still owner-triggered.
4. **No in-house lab results.** The `benchmarks` table is empty, and the copy now says so rather
   than implying otherwise.
5. **What the Spud?! has no stories.** One candidate was rejected for lack of a primary source.
6. **No deployment.** The site runs locally only. No domain, no paid service, no public URL.
7. **Six audit warnings remain**, all honest data gaps: 6 large unreferenced images, 16 prices with
   no verification date, 3 products with no maker link, 20 with no release date, 7 accepted reviews
   with no numeric score, and 1 source still served over http.

## 6. Screenshots

| File | What it shows |
| --- | --- |
| `.data/shots/v5-home.png` | Homepage at 1440 px with the official slogan |
| `.data/shots/v5-home-390.png` | Homepage at 390 px |
| `.data/shots/v5-reviews.png` | Reviews index with verdict labels and provisional markers |
| `.data/shots/v5-about.png` | About page and the verdict table |
| `.data/shots/v5-methodology.png` | Methodology in the public design |
| `.data/shots/v5-article.png` | Rewritten article with clickable sources |
| `.data/shots/v5-article-390.png` | Article at 390 px |
| `.data/shots/v5-spud.png` | What the Spud?! empty state |
| `.data/shots/v4-studio-health.png` | Studio: workflow, scheduling, publication history |
| `.data/shots/v4-studio-newsroom.png` | Studio: draft queue with angle and voice status |

Earlier screenshots (`canon-*.png`) are kept as the v0.4.0 record.
