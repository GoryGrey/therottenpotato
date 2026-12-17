# Product media: provenance, review and discovery

The rule is simple: a product image appears on the site only when we can name its source, its
licence and the person who approved it. Anything else is a placeholder.

## What exists

| Piece | Where | Status |
| --- | --- | --- |
| `product_media` table | `migrations/0003_product_media.sql`, applied at runtime by `ensureMediaSchema()` in `src/lib/schema.ts` | Working |
| Data access and rules | `src/lib/media.ts` | Working |
| Admin library and review queue | `/admin/media`, `src/routes/admin-media.ts`, `src/views/media-admin.ts` | Working |
| Discovery job | `scripts/discover-media.ts` | Working, dry-run by default |
| Public rendering | `src/preview/ref/parts.ts` (`productVisual`) | Working |

## The record

Each row describes one asset for one product:

| Field | Meaning |
| --- | --- |
| `product_id`, `kind` | Which product, and whether it is a photo, logo, screenshot, diagram, editorial illustration or placeholder |
| `source_url`, `source_org`, `source_title` | Where it came from, who published it, and the page title |
| `license_name`, `license_url`, `attribution` | The permission relied on, its text, and the credit line we must show |
| `acquired_at`, `verified_at`, `verified_by` | When we took it, when a person checked it, and who |
| `verification_status` | `candidate`, `approved` or `rejected` |
| `verification_note` | Why it was approved or rejected, and anything still uncertain |
| `storage_key` | A file under `public/`, e.g. `img/media/nvidia-4070-super-front.webp` |
| `external_url` | An approved external asset, used only when the licence allows hotlinking |
| `width`, `height`, `format`, `bytes`, `content_hash` | File facts, used for duplicate detection and layout stability |
| `is_primary` | The one image a product card shows; set on approval and cleared on rejection |

A product can have several rows: a hero photograph, a logo, a spec diagram, a screenshot.

## Approved assets (14 December 2026, second pass)

Six photographs have been reviewed by eye and approved with `scripts/approve-media.ts`. Licence,
creator and landing page are stored on each record; each approval note says what was seen.

| Product | File | Licence | Creator | Source |
| --- | --- | --- | --- | --- |
| Raspberry Pi 5 (8GB) | `media/products/raspberry-pi-5-8gb-77a724485f6b.webp` | CC BY 4.0 | SimonWaldherr | Openverse / Wikimedia |
| Raspberry Pi Zero 2 W | `media/products/raspberry-pi-zero-2-w-449c4d55e165.webp` | CC BY-SA 4.0 | Laserlicht | Openverse / Wikimedia |
| Apple Mac mini (M4) | `media/products/apple-mac-mini-m4-0b0dd95c4ae3.webp` | CC BY-SA 4.0 | Kyu3a | Openverse / Wikimedia |
| Intel Arc B580 | `media/products/intel-arc-b580-364fd6a10dad.webp` | CC0 | Jiahwang | Openverse / Wikimedia |
| NVIDIA GeForce RTX 4090 | `media/products/nvidia-geforce-rtx-4090-1732d5d81196.webp` | CC BY-SA 4.0 | Benlisquare | Openverse / Wikimedia |
| AMD Radeon RX 7900 XTX | `media/products/amd-radeon-rx-7900-xtx-72e1a1be03b9.webp` | CC BY-SA 4.0 | Geni | Wikimedia Commons (`File:Sapphire_AMD_Radeon_RX_7900_XTX.jpg`) |

The RX 7900 XTX photo was added by `scripts/acquire-commons.ts`, which reads the Commons API for
the current file URL, licence, artist and file page. The file page places it in
`Category:Radeon RX 7900 XTX` and `Category:Sapphire Technology video cards`; the reviewer then
viewed the image and confirmed a three-fan Sapphire RX 7900-series card on a plain background.

At that time, 37 of 43 products rendered the placeholder. That was the honest result after a second pass:

- Openverse returned no usable file for the RX 7600, RTX 4060, RTX 4070 Super, RTX 5070, Beelink
  SER8, MINISFORUM UM790 Pro or Orange Pi 5. Its query results for those names are video frames,
  group shots and unrelated photos.
- Wikimedia Commons has no file for those models either. Its only "Orange Pi 5" result is licensed
  CC BY-NC-SA, which we may not reuse, and the Beelink and MINISFORUM hits are logos for other
  products.
- One Openverse record for an RTX 4060 file pointed at a Commons file that has since been deleted
  (`Bad title`), and the indexed RX 7900 XTX URL was stale (HTTP 404) until the Commons API gave the
  current name. The Commons script exists because of that.
- `raspberrypi.com` still answers this machine with HTTP 403, and manufacturer media libraries
  forbid automated retrieval. No restriction was bypassed.
- Software and AI records are not illustrated from random photographs. They need an official
  screenshot or logo the owner is authorised to use. There is no R2 binding, so that upload is a
  local, owner-approved step.

## Approved assets (15 December 2026, v0.7.0 pass)

Two more Wikimedia Commons photographs were acquired with `scripts/acquire-commons.ts`, checked by eye,
and approved with `scripts/approve-media.ts`. The database now holds **12 approved product media
records for 12 of 63 real products**; the other 51 keep the designed placeholder. Per-product
search evidence, rejected candidates and the hardware/software breakdown are in
`docs/MEDIA_IMAGE_COVERAGE_070.md`.

| Product | File | Licence | Creator | Source |
| --- | --- | --- | --- | --- |
| NVIDIA GeForce RTX 5070 | `media/products/nvidia-geforce-rtx-5070-7b0e88024da0.webp` | CC0 1.0 | Striker9498 | Wikimedia Commons (`File:20260521 아수스 RTX5070 그래픽카드.jpg`), `Category:NVIDIA GeForce RTX 5070 second sources` |
| Framework Laptop 13 | `media/products/framework-laptop-13-17b73d6dd549.webp` | CC0 1.0 | Junaruga | Wikimedia Commons (`File:Framework laptop sway community forum small.png`), `Category:Framework Computer` |

Notes from the visual checks:

- The RTX 5070 photo shows an ASUS T1 GeForce RTX 5070 12GB GDDR7 OC Edition partner card on a
  display stand; the retail placard in frame names the exact model. It is not a Founders Edition.
- The Framework photo is dated 9 January 2022 and shows the first-generation 13-inch model running
  Sway; the 2023 AMD edition and aftermarket-mainboard photos were refused as different products.

The full set of approved assets after this pass:

| Product | File | Licence | Attribution |
| --- | --- | --- | --- |
| AMD Radeon RX 7900 XTX | `media/products/amd-radeon-rx-7900-xtx-72e1a1be03b9.webp` | CC BY-SA 4.0 | Geni |
| AMD Radeon RX 9070 XT | `media/products/amd-radeon-rx-9070-xt-b7825de09696.webp` | CC BY-SA 4.0 | Chaddy |
| Apple Mac mini (M4) | `media/products/apple-mac-mini-m4-0b0dd95c4ae3.webp` | CC BY-SA 4.0 | Kyu3a |
| Framework Laptop 13 | `media/products/framework-laptop-13-17b73d6dd549.webp` | CC0 1.0 | Junaruga |
| Intel Arc B580 | `media/products/intel-arc-b580-364fd6a10dad.webp` | CC0 1.0 | Jiahwang |
| NVIDIA GeForce RTX 4090 | `media/products/nvidia-geforce-rtx-4090-1732d5d81196.webp` | CC BY-SA 4.0 | Benlisquare |
| NVIDIA GeForce RTX 5070 | `media/products/nvidia-geforce-rtx-5070-7b0e88024da0.webp` | CC0 1.0 | Striker9498 |
| NVIDIA GeForce RTX 5090 | `media/products/nvidia-geforce-rtx-5090-56909a3c0399.webp` | CC BY 4.0 | PantheraLeo1359531 |
| Raspberry Pi 4 Model B | `media/products/raspberry-pi-4-model-b-293403aa6959.webp` | CC BY-SA 4.0 | Laserlicht |
| Raspberry Pi 5 (8GB) | `media/products/raspberry-pi-5-8gb-77a724485f6b.webp` | CC BY 4.0 | SimonWaldherr |
| Raspberry Pi Pico 2 | `media/products/raspberry-pi-pico-2-ef0b46331855.webp` | CC0 1.0 | Profpcde |
| Raspberry Pi Zero 2 W | `media/products/raspberry-pi-zero-2-w-449c4d55e165.webp` | CC BY-SA 4.0 | Laserlicht |

All twelve rows carry `verification_status = 'approved'`, a source page, a licence, a creator or
attribution line, a local WebP file and a content hash. `bun run audit:content` reports 12 approved
media records and 0 missing provenance, with 0 hard failures.

## Review workflow

1. **Candidate.** Created from the admin form or by the discovery job. Nothing is public.
2. **Verification.** The editor checks manufacturer, model, version, source, licence, attribution,
   duplicates and file quality. Approval fails closed when the source, the licence, a required
   attribution or the file is missing. A filename that contains the product name is a hint only,
   never an approval.
3. **Approved.** The asset becomes public. The first approved image for a product becomes its
   primary image; an editor can change that later.
4. **Rejected.** The image never renders. The reason stays on the record.

Every mutation writes to `audit_log` (`media.create`, `media.approve`, `media.reject`,
`media.primary`, `media.delete`, `media.discover`). Roles: editor and above can view and review;
only the owner can delete a record.

## What the admin screen shows

- Counts by status, storage bytes, and how many products have no media at all.
- A filterable record table and the pending queue.
- A provenance detail page with every field, explicitly showing "Unknown" where a field is null.
- Products with no approved media, duplicate content hashes, and approved rows with a broken or
  missing file.
- A form for recording a local file or an approved external URL, and a discovery trigger that
  explains the command-line job rather than pretending to run a network crawl from a web request.

Uploads use the R2 binding `FILES` when it is bound. In an environment without it, uploads are
refused with a clear message instead of failing silently. This repository does not configure R2, so
the current answer is: record the file path under `public/` and commit the file.

## Wikimedia Commons

```
bun run scripts/acquire-commons.ts --product <slug> --file "File:Name.jpg" --expect "model regex"
bun run scripts/acquire-commons.ts --product <slug> --file "File:Name.jpg" --live
```

It reads `extmetadata` from the Commons API, refuses anything that is not CC0, public domain,
CC BY or CC BY-SA, refuses a file with no named creator, checks the title against the expected
model, downloads the current file URL, optimises it to WebP and records a candidate. Like the
Openverse job, it never approves anything.

## Discovery job

```
bun run scripts/discover-media.ts                 # dry run: prints what it would add
bun run scripts/discover-media.ts --apply         # writes candidate rows
bun run scripts/discover-media.ts --product slug  # one product
bun run scripts/discover-media.ts --limit 5
```

What it does:

1. Selects real products with an official `https://` URL and no approved or pending media.
2. Reads `robots.txt` for the origin and **stops** if the path is disallowed. If `robots.txt` cannot
   be read, it treats the site as disallowed.
3. Fetches the official page once, with a project user agent and a timeout, at most one request per
   second.
4. Reads `og:image` and records it as a **candidate**: image URL as `source_url`, organisation from
   the company record or hostname, licence `NULL`, status `candidate`, and a note that model and
   licence are unverified.
5. Skips duplicates on `(product_id, source_url)`.

It never downloads an image, never publishes, never bypasses a paywall, login or anti-bot check, and
never treats "publicly reachable" as "licensed". A candidate is a lead for a human, not an asset.

## Why it is this small

A fully automatic downloader would create the exact risk the platform exists to avoid: unlicensed
images, wrong models and no accountable approver. The bottleneck is permission and human
verification, not HTTP. Automation therefore stops at the candidate, and the scarce resource - an
editor's judgement - is spent in the review queue.

## Known limits

- No manufacturer media kits are integrated yet. Each publisher has different terms, so onboarding a
  source is a manual, documented decision (see `DATA_SOURCES.md`).
- `content_hash` is computed when the file exists locally. In the deployed Worker there is no
  filesystem, so the hash is recorded at upload time or left null.
- The public site reads `product_media` through a guarded query. On a database without the table it
  returns no media, so the placeholder renders instead of an error.
- There is no bulk import or licence-expiry reminder yet. Both are listed in the backlog.

## Review video and multimedia production standards

These rules apply to every Rotten Potato review package, not only product media records.

### Provenance and accuracy
- Never fabricate screenshots, footage, interfaces, results or demonstrations. If a product has no GUI, a local testing interface is allowed only when it says **Rotten Potato testing interface — not an official <product> interface** on the page and on every video frame that shows its output.
- Diagrams built from documentation are labelled as explainer diagrams. Document quotes are labelled as source-document excerpts. Measured charts and animated bars are drawn from the saved results JSON, with the machine, run count, units and preliminary label.
- Credit licensed photographs by creator, licence and source page. Keep the `sources.json` next to the inputs. Do not capture private information, credentials, unrelated desktop content, hostnames or usernames. Sanitise raw logs before publication.
- Keep raw source clips, original outputs, logs and intermediate renders outside the public deployment bundle. Only optimised, approved publication assets go under `public/`.

### Production directory
Each review keeps its complete package under `reviews/<slug>/`:

```text
reviews/<slug>/
  article/          final Markdown, evidence and review record
  research/         raw logs, results JSON, environment and method
  benchmarks/       chart sources and generated chart images
  raw-footage/      original recordings and extracted frames
  screenshots/      browser and interface captures
  comparisons/      before/after and competitor sheets
  graphics/         original diagrams and title cards
  video/            review-video.mp4, narration.md, narration.txt, narration.srt, timeline.json
  shorts/           horizontal/ and vertical/ promotional videos with their own narration packages
  promotional/      thumbnail, social images and copy
  manifests/        package manifests and checksums
```

### Video and narration
- Full review video: 1920×1080, 16:9, H.264 MP4 in MP4 container, consistent 30 fps, readable on-screen graphics, no editing software watermarks, no unauthorised copyrighted music and no generated voice narration. The owner adds voice narration separately.
- Never restrict the full review to 30–90 seconds. Use the length the findings need, without filler. Use real screen recordings, screenshots, product outputs and measured data; use zooms, close-ups, wipes, motion graphics and explanatory diagrams to keep it edited rather than a slideshow.
- Plan the narration and the visual timeline together. Write the narration first, target about 130–150 spoken words per minute, leave lead-in and tail pauses, and adjust the visual timeline instead of forcing fast speech. Never invent timestamps separately from the finished file: verify the rendered duration with `ffprobe` and generate the package from the same timeline data.
- Required full-review deliverables: `review-video.mp4`, `narration.md` (timestamped intervals with Visual and Narration lines), `narration.txt` (spoken words only), `narration.srt` and `timeline.json` (scene ids, start/end, durations, source footage, visual descriptions, exact narration, timing, pauses, transitions, graphics and measurements).
- Promotional video: 30–90 seconds horizontal and a vertical 1080×1920 version for Shorts, TikTok and Reels. Each video version gets its own synchronized narration package. No generated voice.
- Promotional images: branded YouTube thumbnail (1280×720) and social preview images, built from real outputs and measured figures. Promotional copy stays in The Rotten Potato's voice, avoids misleading clickbait and points to the full review.
- Branding: palette from `public/css/tokens.css` (ink `#111214`, baby blue `#91C9E8`, bright `#B5DCF1`, deep `#4D7F9C`, paper `#F2F2EF`, spud `#B99A66`), existing mascot under `public/img/brand/mascot/`, display/body/mono typography, baby-blue top rule, understated **Potato Labs — powered by Larity Labs** credit.
- Approval: stage the full package locally for editorial inspection. Do not deploy an updated review to public preview or production, and do not push to GitHub, without explicit owner approval.

## 17 December 2026 visual and authenticity audit

- **Product photos:** unchanged at **12 approved `product_media` rows for 12 of 64 products**; 52 products have no approved photo. Of these, 6 scored hardware records show the branded "No verified image" placeholder (GeForce RTX 4070 Super, Ryzen 7 9800X3D, Beelink SER8, Radeon RX 7600, Arc B570, GeForce RTX 4060); 3 scored software/service records (ChatGPT Plus, Claude Pro, Hetzner Cloud) and the 43 unscored no-photo records use labelled CSS record illustrations or the placeholder, not photography. An Openverse dry run returned only a 4 TB Samsung 990 PRO photo (wrong capacity for the 2 TB record) and was rejected; Wikimedia Commons had no exact-model files for the missing hardware. No candidate was approved and no generated or stock image was substituted.
- **BEN3 review evidence:** `public/media/reviews/ben3/` (186 files, 55 MB) is tracked as published review media. Six original evidence figures are embedded in the BEN3 review article with caption, credit, licence and source URL: comparison sheets `comparisons/product-deodorant-compare.jpg`, `hair-red-compare.jpg`, `transparent-wineglass-compare.jpg`, `complex-market-compare.jpg`, and charts `charts/ben3-vs-rembg-2026.png`, `charts/ben3-synthetic-quality-2026.png`. Input sources and licences are listed in `inputs/sources.json`. `testing-interface.html` is labelled **Rotten Potato testing interface — not an official BEN3 interface**. Raw inputs, outputs, close-ups and comparisons stay under this folder; no private or unrelated desktop content is published.
- **Original editorial visuals added:** `public/img/editorial/charts/ben3-labs-benchmarks-2026.svg` (drawn from the 5 BEN3 benchmark rows in the database; medians and single runs labelled preliminary; CC BY 4.0) and `public/img/editorial/diagrams/potato-labs-runner-flow.svg` (explainer of how a lab number gets published; CC BY 4.0; now the runner article hero). Both are labelled original on the page.
- **Local staging package:** the complete production package `reviews/` (36 MB) stays local and is git-ignored (`/reviews/`); only publication assets under `public/media/reviews/ben3/` are tracked. The earlier `public/media/reviews/ben3/video/` package remains; narration is still recorded by the owner and the public video was not replaced in this pass.
- **Media manifest:** `data/seed/public-media-manifest.json` is unchanged for product media (12 approved WebP files; hashes and byte sizes verified by the seed sync). Review media are static assets referenced by articles, not `product_media` rows.

