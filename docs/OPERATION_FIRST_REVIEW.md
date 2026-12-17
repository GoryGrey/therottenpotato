# Operation First Review — BEN3

**Date:** 16 December 2026 · **Owner:** Editor-in-chief · **Operator:** Freebuff coding agent (Buffy)
**Status:** Preview published. Production not deployed. Awaiting owner approval.

This document records what was set up, what was tested, what was measured, what was published, and what remains open.

---

## 1. Capability audit

| Freebuff capability | State found | Used for this operation |
| --- | --- | --- |
| Native skills | Account skills list available | Registered `potato-review` and `potato-media` (both enabled). `potato-publish` registration was declined twice by the approval prompt; definition kept at `docs/skills/potato-publish.md`. |
| Mission Mode | Not enabled for this session | Not used. |
| Subagents | Available (`freebuff-projects-subagent`, `researcher-web`, `freebuff-auditor`) | Not needed; work ran directly in the session. |
| Browser automation | Local Chromium preview tools (`preview`, `preview_page`, `preview_debug`) | Captured six screenshots and one screen recording of the local testing interface. |
| Hooks | Available (`propose_hook`) | Not used; no standing rule requested. |
| MCP integrations | None connected | Not used. |
| Sites deployment | Existing site `therottenpotato` (`d9e61d98-54fc-4cb5-819b-2c1f34351c6f`), preview published, production unpublished | Deployed preview twice (`ben3-review-preview-20261216a`, `…b`). |
| Artifacts / inline visuals | Not used | Media lives in `public/media/reviews/ben3/`. |

### Skills

- `potato-review` — enabled. Covers research, isolated install, hands-on tests, benchmarks, scoring and review writing.
- `potato-media` — enabled. Covers original captures, comparisons, charts, branded video and provenance.
- `potato-publish` — **not registered** (approval prompt declined twice; not retried). The exact definition is in `docs/skills/potato-publish.md`. To finish registration later, save that file as a native skill named `potato-publish` and approve the prompt.

---

## 2. Test bench

- **Machine:** CyberGeek Nano L1, AMD Ryzen 7 5700U (8 cores / 16 threads), 32 GB DDR4-3200, AMD Radeon integrated graphics (no CUDA), Windows 11 Pro 10.0.26300 build 26300, ADATA NVMe system drive. Weights and checkout were on an external USB drive.
- **BEN3 environment:** `.data/review/ben3-venv`, Python 3.12.10, PyTorch 2.15.0+cpu, transformers 4.57.6 (pinned), ONNX Runtime 1.32.0, OpenCV 5.1.0, Pillow 13.0.0, ben3 0.1.0 (editable install from `.data/review/ben3-src`).
- **Competitor environment:** `.data/review/rembg-venv`, rembg 2.0.93, ONNX Runtime 1.32.0.
- **Weights:** `ben3.safetensors` 464,466,072 bytes, SHA-256 `07f3d2081eed076edc66ee9fd70531f507f6b9ee6d56e9ebc0627889b6d5dc9e`; `ben3.onnx` 431,727,379 bytes, SHA-256 `a8aee342cb7742e95cf1a3251201608e0978701c6ddc39598ca1b6fce7ccd4f3`.
- **Test media:** 13 licensed photographs (CC BY, CC BY-SA, CC0; credits in `public/media/reviews/ben3/inputs/sources.json`), 6 original synthetic images with ground-truth masks, 2 original 640×360 clips.

---

## 3. Findings and measurements

### Installation
- `pip install -e .` resolved `transformers>=4.56.0` to 5.27.1. The PyTorch backend crashed on first inference: `AttributeError: 'DINOv3ViTModel' object has no attribute 'rope_embeddings'`.
- Pinning `transformers==4.57.6` fixed PyTorch. The ONNX backend ran on 5.27.1 without changes. No lockfile; README does not mention the pin.
- No GUI. Python package plus CLI. Environment 1.2 GB; weights 855 MB for both files; checkout 41 MB.

### Speed (CPU only)

| Measurement | PyTorch 2.15.0+cpu | ONNX Runtime 1.32.0 |
| --- | --- | --- |
| Median single image, 1024×1024 (3 runs) | 14.801 s (14.403 / 14.801 / 14.871) | 11.510 s (11.918 / 11.253 / 11.510) |
| Median over all 19 test images | 14.95 s (12.12–16.63) | 12.34 s (11.27–14.38) |
| Batch of 4, per image | 11.802 s (47.209 s total) | 11.543 s (46.172 s total) |
| Model load | 1.607 s (warm) | 12.348 s full run / 0.876 s fresh process |
| Peak working set, single image | 2.464 GB | 2.840 GB |
| 512×512 input (photo / synthetic fur) | 2.733 s / 2.847 s | not supported (fixed 1024) |
| 768×768 input (photo / synthetic fur) | 6.308 s / 6.061 s | not supported |
| Three hypotheses (hair-red) | 12.81 / 12.17 / 12.01 s | 11.74 / 11.43 / 11.25 s |

- PyTorch and ONNX masks were identical on all 19 images (mean absolute difference 0.0000, minimum IoU 1.0000).
- Offline run with Python sockets blocked: success, load 1.705 s, inference 12.289 s, peak working set 2.454 GB (pagefile 3.903 GB).
- Video (`segment_video`, batch 4, 640×360, PyTorch): 36-frame synthetic clip 376.647 s = 0.0956 fps (transparent WebM 372.568 s = 0.0966 fps); 16-frame photo pan 178.243 s = 0.0898 fps. Peak working set during video 5.747 GB (pagefile 6.985 GB). Single run per clip, not a median of three.

### Quality
- Synthetic silhouette IoU (PyTorch = ONNX): fine strands 0.7955; semi-transparent cup 0.9927 outline but mean alpha 0.9931 vs ground truth 0.3987; white-on-white 0.9935; multiple objects 0.9913; tiny dot 0.9878; dark-on-dark 0.9977.
- Real photos: clean on deodorant cans, perfume bottles, metal teapot, kettle, sleeping white cat; hair mostly kept with clipped curls and jagged edges; deodorant gaps partly filled and caps shaved.
- Failures: full-frame cat returned a 99.7% white mask (border alpha 1.0); fur close-up returned 117 fragments and 2.0% coverage; market scene kept 2 people (12.2% coverage); desk scene kept monitors and 25 fragments; transparent wine glasses and glass carafe rendered opaque; synthetic semi-transparent cup rendered solid.
- 512 input lowered synthetic fur to 0.707 silhouette IoU (0.796 at 1024).

### Competitors (same 19 images, fresh process per tool, default settings)

| Tool | Median s/image | Range s | Peak working set GB |
| --- | --- | --- | --- |
| rembg + u2net | 0.47 | 0.45–0.53 | 0.98 |
| rembg + isnet-general-use | 1.25 | 1.15–1.40 | 1.56 |
| rembg + birefnet-general-lite | 9.84 | 8.88–10.68 | 11.73 |
| BEN3, ONNX Runtime | 12.34 | 11.27–14.38 | 2.84 |
| BEN3, PyTorch | 14.95 | 12.12–16.63 | 2.46 |

- ISNet-general-use beat BEN3 on 5 of 6 synthetic silhouette tests (fur 0.864 vs 0.796) at about one tenth of the time and half the memory. BiRefNet-lite needed 11.7 GB. u2net was fastest but weaker on fur (0.706) and the tiny dot (0.931).
- On real photos, ISNet and BiRefNet-lite kept partial transparency in the wine glasses; BEN3 and u2net returned opaque blobs. BEN3 was the most conservative on the market scene (2 people).
- rembg's default `bria-rmbg` model (CC BY-NC 4.0 weights) was not tested.

### Licensing and privacy
- Repository has no LICENSE file; README: MIT "subject to applicable third-party licensing terms".
- README states both weight files "include the full DINOv3 encoder state". Meta's DINOv3 License is non-transferable, requires the licence copy and notice on redistribution, and carries trade-control/military-use restrictions. Commercial use is permitted per Meta.
- Training data: ~38,000 proprietary images, not released. Fusion network: proprietary, not included.
- Local inference needs no network (verified by blocking sockets). Not a packet-capture audit.

---

## 4. Media package

Location: `public/media/reviews/ben3/` (46 MB before screenshots/tour; served at `/media/reviews/ben3/`).

- `testing-interface.html` — static viewer, clearly labelled **"ROTTEN POTATO TESTING INTERFACE — NOT AN OFFICIAL BEN3 INTERFACE"**. Sections: image tests, close-ups, synthetic ground truth, benchmarks, demo video, BEN3 video outputs, browser captures, competitor comparison, method.
- `inputs/` — 13 licensed photos, 6 synthetic images + ground-truth masks, `sources.json`, `synthetic-manifest.json`.
- `outputs/pytorch/`, `outputs/onnx/` — real foreground RGBA and mask PNGs.
- `comparisons/` — 19 three-panel comparisons plus 11 rembg comparison sheets.
- `closeups/` — 8 four-panel edge crops (hair, fur, glass, reflections, white cat, perfume, synthetic fur).
- `charts/` — `ben3-cpu-benchmarks-2026.svg/.png`, `ben3-synthetic-quality-2026.png`, `ben3-vs-rembg-2026.png`. The speed chart is also the article hero at `public/img/editorial/charts/ben3-cpu-benchmarks-2026.svg`.
- `video/ben3-demo.mp4` — 51 s, 1280×720, 30 fps, captioned, built from real outputs and measured numbers; quiet original two-tone ambient bed. Poster: `ben3-demo-poster.jpg`.
- `video/synthetic-solid.mp4`, `photo-solid.mp4`, `synthetic-transparent.webm` — raw BEN3 video outputs.
- `video/review-video-narration-script.md` — 10-scene, ~6-minute narration script with timecodes, on-screen text and pronunciation notes.
- `video/review-video-editing-instructions.md` — brand palette, fonts, shot list, export settings, fact sheet.
- `video/interface-tour.mp4` — 45 s browser screen recording of the testing interface.
- `screenshots/` — six browser captures (`interface-hero`, `-tests`, `-closeups`, `-benchmarks`, `-video`, `-competitors`). The Freebuff browser badge is visible in the corner.
- `raw/` — sanitised results JSON and benchmark logs (local paths replaced).
- `manifest.json` — machine-readable index.

### Narration investigation
- No Voclipo or Muse application is installed on this machine. The only related item found is `Muse from Meta Installer.exe` in the user's Downloads folder; it was not executed.
- `pyttsx3` is importable in the system Python (Windows SAPI offline fallback), but no narration audio was generated. The demo video is caption-driven; the longer review video package is ready for a recorded voice-over.

---

## 5. Publication

- **Article:** `ben3-background-erase-network-cpu-review` — "BEN3 puts background removal on your CPU. The bill is 14.8 seconds a photo." (division `deep_fried`, 8 sources, hero chart, linked to product `ben3`).
  Preview: https://therottenpotato-dg702w-preview.freebuff.site/article/ben3-background-erase-network-cpu-review
- **Product:** `ben3` (company `prama`), product page https://therottenpotato-dg702w-preview.freebuff.site/product/ben3
- **Potato Labs results:** 5 runs imported as `preliminary` from `data/labs/results/ben3-cybergeek-l1-2026-12-16.json` (image inference ×2, peak memory ×2, video fps ×1). Raw attachments copied to `.data/labs/raw/<run-id>/`. Preliminary results are displayed but excluded from SpudScore, so BEN3 has no SpudScore.
- **Testing interface:** https://therottenpotato-dg702w-preview.freebuff.site/media/reviews/ben3/testing-interface.html
- **Checks run:** `bun run verify` (306 pass, 0 fail), `audit:content` (0 failures), `scores:audit` (PASS, 1 warning: ben3 and cybergeek have no score snapshot yet), `secrets:check` (PASS), `seed:public:export`, `sync:check` (PASS), `build` (dist/worker.js 2.3 MB), Sites deploy preview (succeeded, published), external verification with `read_url` on article, product page, interface, raw JSON and screenshot.
- **Production:** not deployed. The production environment remains unpublished and needs explicit owner approval.

### Disclosure notes for the owner
- The article is marked `ai_assisted = 1`. The gate requires named reviewer and fact-checker fields; they are recorded as "Buffy (Freebuff agent, for The Rotten Potato)" and "Buffy (Freebuff agent, commissioned by the owner)" because the work was done by the agent under the owner's mission. The shared template wording was corrected for this article on 16 December 2026; see section 7.
- The three voice warnings on publication are the "Potato pun budget" warning for the publication's own name ("Potato Labs", "The Rotten Potato"). No errors.

---

## 6. Limitations and next steps

- One machine, one session, CPU only; no GPU, Linux or macOS run.
- 13 photographs are a sample, not a benchmark; synthetic tests measure masks, not aesthetics.
- Video figures are single runs, not medians of three (noted in the lab result).
- The full-run PyTorch JSON was reconstructed from the saved benchmark log after the results directory was missing at write time; timings are unchanged from the log.
- To upgrade lab results from `preliminary` to `reproduced`, a second independent machine must submit the same tests and configuration.
- Optional follow-ups: register `potato-publish`; add claim checks for BEN3's four marketing claims; record a voice-over from the narration script; deploy production after owner approval.

### Reproduce

```bash
# BEN3 environment
.data/review/ben3-venv/Scripts/python.exe .data/review/run_bench.py pytorch --out .data/review/results/pytorch.json
.data/review/ben3-venv/Scripts/python.exe .data/review/run_bench.py onnx --out .data/review/results/onnx.json
.data/review/ben3-venv/Scripts/python.exe .data/review/metrics.py
# Competitors
.data/review/rembg-venv/Scripts/python.exe .data/review/run_rembg.py isnet-general-use --out .data/review/results/rembg-isnet-general-use.json
# Media and publication
python .data/review/build_media.py
python .data/review/make_demo_video.py
python .data/review/build_lab_results.py
bun run scripts/import-lab-results.ts --file data/labs/results/ben3-cybergeek-l1-2026-12-16.json --live
bun run seed:public:export && bun run build
```

---

## 7. Disclosure correction — 16 December 2026

**Problem.** The public article template rendered "AI-assisted draft, edited and checked by a person" for every article with `ai_assisted = 1`. For the BEN3 review that was false: the piece was researched, tested, written and fact-checked by the Freebuff agent from its own experiments, with no human line-editing.

**What changed.**
- Added an article-level override column, `articles.ai_disclosure TEXT` (nullable). The runtime schema extension is `ensureArticleDisclosureSchema` in `src/lib/article-disclosure.ts`; it is called from `prepareAllSchemas` in `src/lib/content-sync.ts` and `prepareSchema` in `scripts/import-public-seed.ts`, and from both article routes before the row is read. `ArticleRow` in `src/lib/repo.ts` gained the optional `ai_disclosure` field.
- `src/preview/ref/pages.ts` (the canonical public article page) renders the override in its own note box when set. When the column is null, it renders the exact previous default wording. `src/views/editorial.ts` (the legacy view) does the same. No shared default wording was rewritten, so every other article renders as before.
- Set `ai_disclosure` on `ben3-background-erase-network-cpu-review` only, in `.data/rottenpotato.db`, to: "AI-written, agent fact-checked. This review was researched, tested, written and fact-checked by the Freebuff agent under the owner's brief. It has not yet been human-edited." No other article row was changed. The article body, tone, sources, hero chart, product link, division styling, scoring methodology, branding and mascot were not touched.
- Re-exported the public seed (`data/seed/public-content.json`), which now carries the `ai_disclosure` column and the BEN3 value. The preview Worker applies the changed seed on its first request.
- Added a focused test in `src/lib/public-experience.test.ts`: an article with an override shows the override and not the default; the existing test still checks the default wording for an article without an override.

**Verification.**
- `bun run verify`: 307 pass, 0 fail (typecheck and tests).
- `bun run audit:content`: 0 failures, 4 warnings (unchanged).
- `bun run scores:audit`: PASS, 1 warning (BEN3 and CyberGeek Nano L1 have no score snapshot yet).
- `bun run secrets:check`: PASS.
- `bun run sync:check`: PASS.
- `bun run build`: OK (`dist/worker.js` and `site.manifest.json` written).
- Preview redeployed with request ID `ben3-disclosure-preview-20261216a`; Sites inspect reports preview `published: true`.
- Live fetch of https://therottenpotato-dg702w-preview.freebuff.site/article/ben3-background-erase-network-cpu-review shows the new disclosure text and no "edited and checked by a person". The hero chart, sources and BEN3 product link are still present.
- Live fetch of https://therottenpotato-dg702w-preview.freebuff.site/article/potato-labs-cybergeek-l1-first-benchmarks still shows "AI-assisted draft, edited and checked by a person", proving the default rendering for other articles is unchanged.
- Production was not deployed or published.

---

## 8. Editorial refinement and multimedia production — 16 December 2026

**Goal.** Refine the BEN3 review's editorial identity without reducing its technical substance, and establish permanent editorial, research-attribution and multimedia standards. Nothing in this phase was deployed to preview or production; nothing was pushed to GitHub.

### Editorial identity and website changes
- Byline is **By The Rotten Potato** for the BEN3 review (`author_name = 'The Rotten Potato'`, `author_role = ''`, rendered with the `By ` prefix unless already prefixed). The logo line, research credit and AI disclosure are moved out of the body into the article's note line.
- Added nullable `articles.research_credit_name` and `articles.research_credit_url` via `ensureArticleDisclosureSchema` in `src/lib/article-disclosure.ts`; `ArticleRow` in `src/lib/repo.ts` carries both. `src/preview/ref/pages.ts` and the legacy `src/views/editorial.ts` render **Research & testing by <a href="https://whatslari.com">Larity Labs</a>** under the byline when set. Styles added in `public/css/ref.css` and `public/css/editorial.css`.
- BEN3 row fields: `ai_disclosure = 'AI-assisted research, testing and draft.'` (concise, accurate, no human-editing claim), `research_credit_name = 'Larity Labs'`, `research_credit_url = 'https://whatslari.com'`, `hero_credit` adds Larity Labs. Internal Buffy reviewer/fact-checker records and `ai_assisted = 1` are retained. Other articles keep the shared default disclosure.
- Rewrote `.data/review/article-ben3.md` in The Rotten Potato's voice while keeping every technical section, all six source entries (with inline links), measurements, failures, licensing analysis and conclusion. Published to the local DB with `--replace --verify` (gate PASS: 0 errors, 3 publication-name warnings).
- Focused test added in `src/lib/public-experience.test.ts` asserts the byline and clickable research credit on an article with credit set, while the existing test protects the default disclosure.

### Permanent standards and skills
- Updated `EDITORIAL_POLICY.md`, `docs/BRAND_VOICE.md` (§8 byline/authorship/research credit), `docs/EDITORIAL_STYLE_GUIDE.md`, `docs/POTATO_LABS_METHODOLOGY.md` (§7 attribution), `BRAND_GUIDELINES.md` (§13 byline and Larity credit), `docs/MEDIA_PROVENANCE.md` (review video and multimedia production standards), and created `docs/EDITORIAL_AND_PRODUCTION_STANDARD.md` with the 18-step workflow.
- Registered all three native account skills: `potato-review`, `potato-media` and `potato-publish`. `docs/skills/potato-publish.md` updated to match the registered definition.

### BEN3 review video
- **File:** `reviews/ben3/video/review-video.mp4` — 1920×1080, 16:9, H.264 (yuv420p), 30 fps, 14,700 frames, 490.0 s (8:10), 14.6 MB, no audio stream, no generated voice, no watermarks, no music. Built with Python/Pillow frames piped into ffmpeg from real BEN3 outputs, charts, logs, raw video frames, the Rotten Potato testing interface recording and labelled explainer diagrams.
- **Scenes:** 0:00 cold open; 0:26 what BEN3 is (DINOv3/DPT architecture diagram); 1:00 bench and the transformers 5.27.1 crash; 1:42 speed/load/input size/memory; 2:42 what works; 3:46 what fails; 4:56 video at 0.10 fps and offline operation; 5:38 rembg competitors; 6:32 licence and training data; 7:10 verdict and credits (Larity Labs, https://whatslari.com).
- **Narration package:** `narration.md` (10 timestamped Visual/Narration scenes), `narration.txt` (clean spoken text), `narration.srt` (subtitle cues), `timeline.json` (`rotten-potato-video-timeline-1`: scene ids, times, durations, 64 source references, visual descriptions, exact narration, timing, pauses, transitions, graphics/measurements, credits). Spoken rates validated 116–144 wpm, under the 150 wpm ceiling.

### Promotional media
- **Horizontal short:** `reviews/ben3/shorts/horizontal/ben3-short-review.mp4` — 1920×1080, H.264, 30 fps, 1,980 frames, 66.0 s, 1.7 MB, with its own `narration.md`, `narration.txt`, `narration.srt`, `timeline.json` (6 scenes, 125–149 wpm).
- **Vertical short:** `reviews/ben3/shorts/vertical/ben3-short-review.mp4` — 1080×1920, H.264, 30 fps, 1,980 frames, 66.0 s, 2.0 MB, with its own synchronized narration package.
- **Images:** `youtube-thumbnail.jpg` (1280×720), `social-og-1200x630.jpg`, `social-square-1080x1080.jpg`, `social-story-1080x1920.jpg` — all built from real BEN3 outputs and the approved mascot.
- **Copy:** `reviews/ben3/promotional/youtube.md` (suggested title, description, chapters, short/video captions, social posts) and `social.md`.
- Promo title cards and copy now say 66 seconds to match the actual 66.0 s duration.
- Benchmark graphics and testing interface now carry **Potato Labs — powered by Larity Labs**; synthetic comparison sheets and synthetic fur close-up added, fixing previously missing links in the testing interface. Sanitised the local ffmpeg path out of the published `raw/video.json`.

### Local review package (`reviews/ben3/`)
`article/` (Markdown, evidence, metadata), `research/` (inputs and licences, sanitised raw results/logs, Potato Labs results, README), `benchmarks/` (results JSON and charts), `raw-footage/` (original clips and raw video outputs), `screenshots/`, `comparisons/` (including `closeups/`), `graphics/`, `video/`, `shorts/horizontal/`, `shorts/vertical/`, `promotional/`, `manifests/` (`package-manifest.json` with SHA-256, sizes, video probes and narration checks; `checksums.sha256`). Raw footage and intermediate files are kept outside `public/`. The existing public media package was rebuilt for the updated credit line, the synthetic comparison sheets and synthetic fur close-up, and the sanitised `raw/video.json`; no new review video or narration package was placed in `public/`.

### Verification
- `bun run seed:public:export`: OK (44 articles, 3 experiments, 17 benchmarks, 12 product_media; no public email addresses).
- `bun run verify`: 307 pass, 0 fail, 4059 expect() calls across 20 files.
- `bun run audit:content`: exit 0, no hard integrity failures.
- `bun run scores:audit`: PASS, 0 failures, 1 warning (unrated `ben3` and `cybergeek-nano-l1` have no score snapshot yet). No SpudScore invented.
- `bun run secrets:check`: PASS (462 text files, 289 binary/large skipped, 751 paths).
- `bun run build`: OK (`dist/worker.js`, `site.manifest.json`); `bun run sync:check`: exit 0.
- Local dev server render of `/article/ben3-background-erase-network-cpu-review`: shows "By The Rotten Potato" once, "Research & testing by Larity Labs" linking to https://whatslari.com, the concise AI disclosure once, and zero occurrences of "edited and checked by a person". The comparison article without an override still shows the default wording.
- Video probe: full review 1920×1080 / 30 fps / 14,700 frames / 490.0 s; horizontal short 1920×1080 / 30 fps / 1,980 frames / 66.0 s; vertical short 1080×1920 / 30 fps / 1,980 frames / 66.0 s.
- Scanned `public/media/reviews/ben3` and `reviews/ben3` for the local username/path: none left.

### Not done / blocked
- Revised article, template changes, updated chart credits and media are **not deployed to preview or production**. Preview still serves the previous BEN3 article render from the earlier disclosure deploy.
- No GitHub commit or push was made.
- No SpudScore was computed: results remain preliminary on one machine.
- Voice narration is deliberately not generated; the owner records it from `narration.txt` / `narration.*`.
- The public `public/media/reviews/ben3/video/` still contains the earlier demo and package until the owner approves replacing it with the new review video; raw footage stays out of `public/`.

---

## 9. Visual, content-authenticity and production-readiness audit — 17 December 2026

**Goal.** Audit the live preview in a real browser, fix missing visual assets, remove unsupported claims, preserve bootstrap and free-tier constraints, update documentation, redeploy preview and push verified source. Full report: `docs/CONTENT_AUTHENTICITY_AUDIT_2026-12-17.md`.

### Visual and content fixes
- Added the missing completed experiment `ben3-background-erase-network` and linked its 5 benchmark rows (the experiment URL was 404); rewrote all 17 benchmark attachment paths to repo-relative `data/labs/results/raw/...`.
- Added `src/lib/lab-visuals.ts` for experiment charts; `/labs`, home "On the bench" cards and `/labs/:slug` now render charts. Generated original chart `public/img/editorial/charts/ben3-labs-benchmarks-2026.svg` from the 5 database rows (preliminary; medians/single runs marked).
- Added Markdown standalone image figures (`src/lib/html.ts`) and embedded 6 evidence figures in the BEN3 review article with captions, credits, licences and sources; replaced preview-origin links with relative links.
- Added original explainer diagram `public/img/editorial/diagrams/potato-labs-runner-flow.svg` as the runner article hero.
- Changed the default AI disclosure to "AI-assisted research, drafting and source checks." (43 articles shared the old template); set `evaluation_scope = 'labs_tested'` for BEN3 and CyberGeek with "Preliminary only" and "Tested by Potato Labs on the bench." on their product pages; removed stale demo-fixture wording; fixed `/labs/how-it-works` to count hardware identity ("2 products on 1 machine").
- Exported public seed with 64 products, 44 published articles, 54 accepted reviews, 4 experiments, 17 benchmarks, 12 approved media rows.

### Deployment and verification
- Preview deployed twice in this pass: `audit-visuals-preview-20261217a` (`ea76cb55-919a-413a-860f-dda8e5821d9b`) and final `audit-visuals-preview-20261217b` (`0a95012f-c896-4aad-9dab-1094c507453a`, completed 2026-12-17T10:46:02Z). Production was not touched.
- Live preview verified with headless Chrome (desktop 1440 px + mobile 390 px, 22 routes each): 0 broken images, 0 HTTP errors, 0 console errors, 0 page-level overflow. Static crawl: 220/220 pages 200, 51/51 assets 200, 823 image tags, 0 missing alt. No demo or mock public records found; 4 review source URLs return publisher bot-block 403, 0 are dead.
- `bun run verify`: 315 pass / 0 fail / 4,110 assertions / 22 files. `audit:content`: exit 0, 0 failures, 4 warnings. `scores:audit`: PASS, 0 failures, 1 warning. `sync:check`: exit 0. `secrets:check`: PASS. `bun run build`: OK, `dist/worker.js` SHA-256 `5f90a588866de5233c39cf453443f9630adb2cfd6e263aa4acd0a653e5207c0e`.
- Committed and pushed to https://github.com/GoryGrey/therottenpotato on `release/0.8.0`; a rebuild from the committed tree matches the deployed worker hash.

This section supersedes the deployment and push notes in section 8's "Not done / blocked" list. Voice narration, replacing the public demo video and the 52 missing product photos remain owner actions.
