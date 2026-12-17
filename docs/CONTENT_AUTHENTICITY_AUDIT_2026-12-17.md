# Visual, content-authenticity and production-readiness audit — 17 December 2026

**Scope:** the live preview `https://therottenpotato-dg702w-preview.freebuff.site`, its hosted D1 database, the local `.data/rottenpotato.db`, the public seed, the source tree and the deployment bundle. Potato Studio and production are out of scope. No redesign was made: branding, layout, mascot, typography and editorial identity are unchanged.

**Verdict:** the preview now renders every required visual with no broken asset requests, no mock public records and no known unsupported public claim. Remaining gaps are documented in section 10.

## 1. Exact counts (after fixes)

| Item | Count | Notes |
| --- | --- | --- |
| Real product records | **64** | 0 demo/mock; 5 rated, 10 provisional, 49 unrated; 2 marked `evaluation_scope = 'labs_tested'` (BEN3, CyberGeek Nano L1) |
| Original hands-on reviews | **1** | BEN3 review article (`ben3-background-erase-network-cpu-review`); backed by 2 completed original experiments |
| Third-party sourced reviews | **54** | 22 publishers; 47 comparable-score, 7 unscored; 0 hands-on claims in desk articles |
| Verified original experiments | **4 records** | 2 completed (CyberGeek L1 baseline, 12 rows; BEN3 on CyberGeek L1, 5 rows) and 2 planned (0 rows). 17 benchmark rows total, all `preliminary`, one physical machine (two session labels), 17/17 raw attachments SHA-256 verified |
| Published articles | **44** | Daily Rot 19, Fresh Spuds 15, Deep Fried 8, Potato Labs 2 |
| Authentic product photographs | **12** | 12 approved `product_media` rows for 12 of 64 products; 52 products have no approved photo |
| Original illustrations and data-driven charts | **11 hero SVGs** | 4 data-driven charts + 7 explainer diagrams, all original, CC BY 4.0; plus 5 approved mascot poses, brand assets and CSS record illustrations. BEN3 review article carries 6 inline evidence figures |
| Missing or broken visual assets | **Before:** 0 broken requests; 1 route 404; Labs charts 0; BEN3 review inline figures 0; runner hero diagram 0. **After:** 0 broken requests; 0 route failures; 2 experiment charts on `/labs`; chart + 5-row table + artifacts on BEN3 experiment page; 6 BEN3 inline figures; 1 new runner diagram hero | See section 3 |
| Mock/demo records discovered and removed | **0 discovered, 0 removed** | 0 `is_demo = 1` rows in public tables; no placeholder or mock public records. Stale copy that mentioned demo fixtures was corrected (section 4) |
| Unsupported claims discovered and corrected | **43** default AI-disclosure statements; **2** product scope/sidebar statements; stale copy on **3** pages; **17** benchmark attachment paths made repo-relative | See section 4 |

Other measured figures: 171 score snapshots; 88 score verifications; 54 accepted reviews; companies and categories unchanged.

## 2. Method and evidence

- **Local to hosted parity:** the public seed (`data/seed/public-content.json`) re-exported after fixes is byte-identical to the audited content: 64 products, 54 accepted reviews, 171 snapshots, 88 verifications, 4 experiments, 17 benchmarks, 44 published articles, 12 approved `product_media` rows, 0 emails, 0 demo rows. The hosted preview applied the new seed on first request; live pages, `/labs/ben3-background-erase-network`, the 5 benchmark rows, chart, artifacts and new copy confirm it.
- **Live static crawl:** 220/220 pages HTTP 200; 51/51 unique assets HTTP 200 (CSS, fonts, JS, manifest, 17 WebP, 13 SVG, 4 JPEG, 2 PNG); 823 `<img>` tags; 0 missing `alt` attributes. Before fixes: 219/219 pages and 43/43 assets, with `/labs/ben3-background-erase-network` returning 404.
- **Real browser audit (headless Chrome via CDP):** 22 routes × 2 viewports (desktop 1440 px, mobile 390 px) = 44 renders. Every image scrolled into view and checked after load: 0 broken visible images, 0 failed HTTP requests, 0 console errors, 0 page-level horizontal overflow, 0 missing `alt` attributes. Screenshots saved under `.data/audit/shots/*-desktop.png` and `*-mobile.png` (git-ignored local audit output).
- **Data and content scans:** raw benchmark attachments matched to committed raw logs; SpudScore weights and saved snapshots re-checked; review source URLs 50/54 HTTP 200 and 4 publisher bot-blocks (403), 0 dead/404; text scan found no first-hand testing claim in desk articles, no placeholder prices or specs beyond one unverified-date price; all claim checks remain `insufficient_evidence`.
- **Media provenance search:** Openverse dry run found only a 4 TB Samsung 990 PRO photo (wrong capacity for the 2 TB record) and it was rejected; Wikimedia Commons had no exact-model photos for the missing hardware. No candidate was approved and no generated image was used as a product photo.

## 3. Missing visual assets found and fixed

| Gap found | Fix | Verified on live preview |
| --- | --- | --- |
| BEN3 benchmarks (5 rows) had no experiment record; `/labs/ben3-background-erase-network` returned 404 and `/labs` listed only the CyberGeek experiment | Added completed preliminary experiment `ben3-background-erase-network` with hardware, software, method, dataset, limitations, reproduction, artifacts; linked all 5 benchmark rows to it; rewrote all 17 attachment paths to repo-relative `data/labs/results/raw/...` | `/labs/ben3-background-erase-network` 200; page shows chart, 5-row table, Conditions and Artifacts; `/labs` shows 4 experiment cards |
| No charts on `/labs` or on either completed experiment page | Built `lab-visuals.ts` mapping experiments to original charts; rendered chart thumbnails on `/labs` and home "On the bench"; rendered chart figure on experiment pages; generated new chart `ben3-labs-benchmarks-2026.svg` from the 5 database rows (PyTorch 14.801 s median of 3, ONNX Runtime 11.51 s median of 3, peak RSS 2.464 / 2.84 GB single run, video 0.0956 fps single run; preliminary) | `/labs` shows 2 chart thumbnails; both completed experiment pages render their chart (3 on the CyberGeek page including existing chart/media) |
| BEN3 review article embedded none of its own evidence figures | Added Markdown standalone image support (`<figure class="rp-inline-figure">` with escaped alt/caption) and embedded 6 evidence figures with credit, licence and source URL: 4 comparison sheets and 2 charts from `public/media/reviews/ben3/`; replaced preview-origin links with relative `/media/reviews/ben3/testing-interface.html` and `/methodology` | Live BEN3 article renders 6 inline figures with captions; 0 preview-origin links |
| Runner article had only a typographic cover; no visual explained the lab runner | Added original diagram `potato-labs-runner-flow.svg` as hero (`hero_kind = diagram`, CC BY 4.0, credited original) | Live runner article shows the diagram hero and original-diagram credit |
| BEN3 and CyberGeek product pages claimed no lab testing | Set `evaluation_scope = 'labs_tested'` for both; sidebar now reads "Preliminary only" when benchmarks exist and the labs section adds "Tested by Potato Labs on the bench." | Live `/product/ben3` and `/product/cybergeek-nano-l1` show both statements |
| Product photos incomplete | Kept 12 approved photos and the honest "No verified image" placeholder for 6 scored hardware records; kept labelled CSS record illustrations for software/services; documented negative Openverse/Commons search; added no unverified imagery | Live `/reviews`, `/product/raspberry-pi-5-8gb` (photo), `/product/ben3` (record illustration), `/product/nvidia-geforce-rtx-4070-super` (placeholder) verified visually |

Published visual inventory after fixes: 11 original hero SVGs (4 charts: `kernel-fixes-2026.svg`, `cybergeek-l1-benchmarks-2026.svg`, `ben3-cpu-benchmarks-2026.svg`, `ben3-labs-benchmarks-2026.svg`; 7 diagrams including new `potato-labs-runner-flow.svg`), 2 product-photo heroes, 5 approved mascot poses, 3 textures, 4 social templates, rating plates, icons, 6 original generated editorial illustrations (category tiles and desk lead, labelled illustrations), and 186 published BEN3 review media files (55 MB) under `public/media/reviews/ben3/` including 4 charts, 30 comparison images, 8 close-ups, 27 inputs, 80 outputs, 21 raw files, 6 screenshots, the labelled testing interface and the video package. Articles with a custom hero: 12 of 44 (was 11); the other 32 keep the typographic division cover.

## 4. Authenticity findings and corrections

No public record was found to be invented, simulated or mock. The fixes below remove misleading wording, stale statements and orphaned evidence links.

| Finding | Count | Correction |
| --- | --- | --- |
| Default AI disclosure on published articles claimed human editing ("edited and checked by a person") even when no person did that | 43 articles sharing one template (all published articles except BEN3, which has its own accurate override) | Default changed to **"AI-assisted research, drafting and source checks."** in `src/lib/article-disclosure.ts`; verified on live runner and CyberGeek articles; BEN3 keeps its own concise override; test added/updated |
| BEN3 and CyberGeek product records had no `evaluation_scope`, so pages said Potato Labs had not tested them despite 5 and 12 benchmark rows | 2 products | Added `evaluation_scope = 'labs_tested'` in `data/products.ts`, seed and `scripts/seed.ts`; product page shows "Preliminary only" and "Tested by Potato Labs on the bench." |
| Benchmark rows carried local-only attachment paths | 17 rows | Rewritten to repo-relative `data/labs/results/raw/...`; raw files verified by SHA-256 and tracked in Git |
| `/reviews` note said demo fixtures are marked/hidden when no demo fixtures exist | 1 page template | Changed to "every score links to its evidence" |
| `/labs` results note and `/labs/how-it-works` used demo/planned wording | 2 templates | Removed demo-fixtures wording; results note states what the rows are; how-it-works separates completed and planned experiments |
| `/labs/how-it-works` counted two machine labels as two machines when both sessions used the same CyberGeek Nano L1 hardware (different `machine_id` labels: `potato-labs-unit-1` and `cybergeek-l1-owner-unit`) | 1 page | Machine count now groups by environment hardware identity (CPU, OS, kernel, firmware); live page reads "covering 2 products on 1 machine, across 2 completed and 2 planned experiment records" |
| BEN3 review article linked back to the preview origin | 2 links | Replaced with relative links |
| BEN3 experiment record missing; 5 benchmark rows orphaned | 1 experiment, 5 rows | Experiment record created from the recorded method/environment; rows linked; original raw files unchanged |

**Claims not made:** the 54 accepted reviews are labelled third-party publisher reviews; SpudScores are reviewer-led only (no lab or community score); all 17 benchmark rows are labelled preliminary and excluded from SpudScore; the 2 planned experiments state no measurements exist; the BEN3 harness and runner diagram are labelled as Rotten Potato tooling/diagrams, not vendor or lab results. AI-assisted article disclosure is shown on every published article.

## 5. Live visual verification

Inspected on the final preview deployment (`audit-visuals-preview-20261217b`, deployment `0a95012f-c896-4aad-9dab-1094c507453a`):

- **Home:** 23 images loaded, charts visible on "On the bench" cards, no overflow at 1440 px or 390 px.
- **Reviews:** 15 scored cards and the unscored list render; 12 product photos and 3 labelled record illustrations display; "No verified image" placeholders are honest; updated note visible.
- **Potato Labs:** 17-row results table, 4 experiment cards with 2 chart thumbnails, testing framework, no demo wording; at 390 px the table scrolls inside its wrapper with no page overflow.
- **Experiment pages:** BEN3 page shows original chart, 5 rows, Conditions (machine `potato-labs-unit-1`), Method, Limitations, Reproduction, Dataset, Recorded result notes and Artifacts; CyberGeek page shows its existing chart and artifacts.
- **BEN3 review article:** hero chart plus 6 inline figures (4 comparisons, 2 charts) with captions, credits, licences and source links; byline "By The Rotten Potato", "Research & testing by Larity Labs", concise AI disclosure, relative testing-interface and methodology links.
- **Runner and CyberGeek lab articles:** original diagrams/charts, authored dates, updated default AI disclosure.
- **Product pages:** Raspberry Pi 5 (approved photo, "Potato Labs results: no original measurement on file"), RTX 4070 Super (placeholder + mascot, no fake image), BEN3 (labelled record illustration, 5 preliminary lab rows, "Preliminary only", "Tested by Potato Labs on the bench."), ChatGPT Plus (labelled record illustration).

## 6. Backend, bootstrap and free-tier checks

- Recent bootstrap fast-path work is preserved: first request on a fresh bundle applies the bundled public seed idempotently and records a run; later isolates short-circuit when the seed digest matches. No schema initialization or seed import is repeated on normal visitor requests.
- Query counts measured locally (`.data/audit/query-measurement.json`, warm): home 10 queries, reviews 8, labs 3, experiment 2, product 13, BEN3 article 18 (cold 19), desk article 6; local warm elapsed 1.5–6.6 ms. These are local workerd measurements, not Cloudflare per-request CPU.
- Hosted plan remains Freebuff Sites free tier; preview quota inspected during the deploy showed 1,490 monthly requests of 200,000, 15,053.83 ms monthly CPU of 10,000,000 ms and 2.26 MB D1 storage of 200 MB. No paid infrastructure, R2 bucket, new hosted service or production deploy was introduced.
- Fresh seed reconstruction test: `import-public-seed.ts` into a new DB produced 4 experiments, 17 linked benchmarks, 44 articles and 2 `labs_tested` products.

## 7. Checks

| Check | Result |
| --- | --- |
| `bun run verify` | **315 pass, 0 fail**, 4,110 assertions, 22 files (includes new Markdown figure/relative-link tests and bootstrap tests) |
| `bun run audit:content` | exit 0, **0 failures, 4 warnings** (1 price without verification date, 7 reviews without numeric score, 3 deliberate plain-HTTP source links, 1 other existing warning) |
| `bun run scores:audit` | PASS, 0 failures, 1 warning (unrated `ben3` and `cybergeek-nano-l1` have no score snapshot by design) |
| `bun run build` | OK, `dist/worker.js` 2,431,134 bytes, SHA-256 `5f90a588866de5233c39cf453443f9630adb2cfd6e263aa4acd0a653e5207c0e` |
| `bun run sync:check` | exit 0 |
| `bun run secrets:check` | PASS |
| `scripts/generate-assets.ts --check` | 45 SVG files checked, 0 failures |
| Live crawl + browser audit | 220/220 pages, 51/51 assets, 823 image tags, 0 missing alt; 44 browser renders with 0 broken images, 0 HTTP errors, 0 console errors, 0 page overflow |

## 8. Deployment and source synchronization

- Final preview deployment: request ID `audit-visuals-preview-20261217b`, deployment ID `0a95012f-c896-4aad-9dab-1094c507453a`, completed 2026-12-17T10:46:02Z, preview environment `8238fde1-2d5f-4709-8046-25f410e94765`.
- Production environment `9f95a795-9ed6-4455-b322-129752b8da4d` was not touched and stays unpublished.
- Source is committed and pushed to `https://github.com/GoryGrey/therottenpotato` on branch `release/0.8.0`; the commit SHA is reported with this audit. A rebuild from the committed tree produces the same `dist/worker.js` SHA-256 as the deployed build.
- Local review staging folder `reviews/` (36 MB) is git-ignored; published review assets `public/media/reviews/ben3/` (186 files, 55 MB) are tracked and deployed.

## 9. Representative screenshots (local audit output, `.data/audit/shots/`)

Desktop 1440 px and mobile 390 px, captured from the final preview deployment:

- Reviews: `reviews-desktop.png`, `reviews-mobile.png`
- Potato Labs index: `labs-desktop.png`, `labs-mobile.png`
- BEN3 experiment: `labs-ben3-desktop.png`, `labs-ben3-mobile.png`
- CyberGeek experiment: `labs-cybergeek-desktop.png`, `labs-cybergeek-mobile.png`
- BEN3 review: `article-ben3-desktop.png`, `article-ben3-mobile.png`
- Runner article: `article-runner-desktop.png`, `article-runner-mobile.png`
- Product pages: `product-pi5-desktop.png`, `product-pi5-mobile.png`, `product-ben3-desktop.png`, `product-ben3-mobile.png`, `product-chatgpt-desktop.png`, `product-chatgpt-mobile.png`, `product-rtx4070s-desktop.png`, `product-rtx4070s-mobile.png`

`.data/` is git-ignored, so screenshots are not in Git.

## 10. Remaining issues

1. **Product photography gap:** 52 of 64 products have no authentic photo. Six scored hardware records show the honest placeholder: GeForce RTX 4070 Super, Ryzen 7 9800X3D, Beelink SER8, Radeon RX 7600, Arc B570, GeForce RTX 4060. Three scored software/service records use labelled record illustrations. Owner or licensed manufacturer assets are needed; no new photos were approved in this audit.
2. **Article hero coverage:** 32 of 44 published articles use the typographic division cover; they have no custom hero image.
3. **Review source reachability:** 4 of 54 third-party review URLs return 403 to automated requests (Phoronix Orange Pi 5, TechSpot RTX 4060, TechSpot RTX 4070 Super, Trusted Reviews Pi Zero 2 W). They are publisher bot-blocks; 0 URLs are dead or 404. No manual browser check was recorded this pass.
4. **Lab evidence maturity:** all 17 benchmark rows are preliminary from one physical machine; a second independent machine is needed for `reproduced`. Two experiments are planned and have no results.
5. **Content audit warnings:** Pi Zero 2 W price lacks a verification date; 7 accepted reviews publish no numeric score; 3 source links use plain HTTP deliberately; one further existing warning.
6. **Newsletter:** signup is paused because no email provider is configured. No email is collected.
7. **Video and narration:** the public `public/media/reviews/ben3/video/` still contains the earlier package; the new full review video and shorts remain in the local `reviews/` staging package. Voice narration is not generated; the owner records it.
8. **Browser and accessibility limits:** verification used headless Chrome only; no screen reader, Firefox/Safari or manual keyboard pass was run. An interactive preview-browser session earlier showed a host-injected Cloudflare Insights CSP console warning; the final headless audit recorded 0 console errors.
9. **Performance measurement:** local query counts are recorded; per-request Cloudflare CPU was not measured from Workers Analytics.
