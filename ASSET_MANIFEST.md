# Asset manifest

Organised brand asset library for The Rotten Potato.

Brand identity: a skeptical, grumpy potato mascot wearing baby-blue (#91C9E8) and black
(#111214) over-ear headphones. The mascot never wears a crown. The wordmark is
"The Rotten Potato" (the word "The" is part of the name). Slogan: "Your favorite tech company's least favorite website."

Most vector files here are original, hand-authored SVG or derivations of the supplied brand kit.
The expressive mascot is now the owner-supplied illustrated artwork (five poses, 14 Dec 2026).
Those five images supersede every earlier mascot painting; the withdrawn files are listed in
"Withdrawn artwork" below and are not served. There is no stock photography.

**Product records show an approved photograph only when provenance is on file.** Twelve product
photos are approved in `product_media` and stored under `public/media/products/` (see
`docs/MEDIA_PROVENANCE.md`). Products without verified media render the branded placeholder
described in `docs/DESIGN_REFERENCE.md`; software and service records use labelled CSS record
illustrations. No stock or generated image is presented as a product photograph.

## Validation

```
bun run scripts/generate-assets.ts --check
```

Checks every SVG under `public/img/brand`, `/icons`, `/social`, `/rating` and `/editorial`
for a root `<svg>` element, a `viewBox`, balanced tags and attributes, unescaped ampersands,
embedded scripts, external references and filters. This is a structural check, not a full
XML parse or a visual review.

Last run (17 December 2026): 45 files checked, 0 failures.

## Approved mascot artwork — `public/img/brand/mascot/`

The character: a skeptical, grumpy comic-style potato in baby-blue (`#91C9E8`) and black
(`#111214`) over-ear headphones and a dark hoodie. No crown, no sweater, no 3D, no human anatomy.
These five files are the **approved creative direction** and supersede all earlier mascot artwork.

Originals are copied byte-for-byte into `source/` with the supplied dimensions in the file name.
Every other file is a derivative: trimmed to the visible pixels, padded 8 px, resized with Lanczos,
never stretched, never recoloured, alpha preserved. The build is reproducible:

```
python3 scripts/build-mascot-assets.py
```

Requires Pillow. It verifies that the alpha is genuine (transparent corners, at least 5% transparent
pixels) and refuses a file whose background looks baked in.

| Pose | Files | Trimmed size | Use |
| --- | --- | --- | --- |
| `thumbs-down` | `mascot-thumbs-down-{1000,640,480}.webp`, `.png` | 1057×1176 | Poor verdicts, error states, "no" editorials |
| `close-up` | `mascot-close-up-{1000,640,480}.webp`, `.png` | 1304×1205 | Unrated and insufficient-evidence states, lead editorial |
| `arms-crossed` | `mascot-arms-crossed-{640,480}.webp`, `.png` | 968×1188 | Default editorial pose, legacy media slot, empty states |
| `hood-up` | `mascot-hood-up-{1000,640,480}.webp`, `.png` | 1024×1189 | Homepage hero, investigations, campaign art |
| `standing` | `mascot-standing-{1000,640,480}.webp`, `.png` | 1021×1209 | Product side art, community band, press |

`manifest.json` in the same folder records the source file, SHA-256, dimensions, transparency share,
alt text and intended use for every pose. The PNGs are press exports; the WebP files are what the
site serves.

Rules for use:

1. Never regenerate, redraw or restyle the character. Do not change the headphones or the hoodie.
2. Do not put the mascot on every component. It belongs in the hero, editorial leads, community band,
   empty and error states, and SpudScore "unrated" or "poor" states.
3. Alt text must say it is an illustration, unless the surrounding label already does.
4. Never place the mascot on, or next to, a manufacturer product photo in a way that suggests
   endorsement.
5. The simplified vector mark (`logo-mark.svg`, `mascot-mark.svg`) stays for favicons, small UI icons,
   watermarks and the score panel.

## Supplied reference

| Path | Type | Purpose | Source | Status | Usage |
| --- | --- | --- | --- | --- | --- |
| `public/img/brand/reference/brand-kit-v1.webp` | Raster reference | Original brand kit sheet supplied by the owner (logos, mascot styles, palette, typography, banners, textures, usage summary). Evidence for the identity. Never ship as UI artwork. | Supplied by owner (attached to the project brief) | Ready, reference only | Do not crop for publication. Do not publish as our own design work. |

## Logos — `public/img/brand/logo/`

Derived from the established mascot geometry. Sharp corners, flat colour, no gradients.

| Path | Type | Purpose | Source | Status | Usage |
| --- | --- | --- | --- | --- | --- |
| `logo-horizontal.svg` | SVG 700x168 | Primary lockup: mark, wordmark, accent rule, tagline | Authored (derived from supplied kit) | Ready | Default for headers, press, partnerships. Clear space: half the headphone cup width. Minimum width 220px. |
| `logo-stacked.svg` | SVG 420x460 | Centred stack for square placements, covers, merchandise proofs | Authored | Ready | Use when width is constrained. Minimum width 160px. |
| `logo-mono.svg` | SVG 96x96, `currentColor` | Single-colour line-art mark for stamps, embossing, one-colour print | Authored | Ready | Inherits the surrounding text colour. Do not add a second colour. |
| `logo-icon-tile.svg` | SVG 512x512 | App icon, avatar, social profile tile | Authored | Ready | Keep the dark tile. Do not place the mark on a coloured or photographic background inside the tile. |

In-app marks already in use at the site root and **not modified** by this workstream:
`public/img/logo-mark.svg` (functional 64px mark), `public/img/mascot-mark.svg`
(expressive 160px mascot), `public/img/favicon.svg`, `public/og/default.svg`.

## Mascot — `public/img/brand/mascot/`

| Path | Type | Purpose | Source | Status | Usage |
| --- | --- | --- | --- | --- | --- |
| `mascot-lockup.svg` | SVG 1200x420 | Editorial lockup: mascot, kicker, wordmark, tagline | Authored | Ready | Article headers, media kit, sponsor decks. Do not stretch or recolour the character. |
| `mascot-watermark.svg` | SVG 160x160, `currentColor`, 38% opacity | Corner watermark on editorial images | Authored | Ready | Only over dark or neutral areas; keep it subtle. Never over a manufacturer's product photo in a way that implies endorsement. |

The functional mark remains `public/img/mascot-mark.svg`. Both approaches are preserved:
simplified vector for UI, expressive mark for editorial and promotion.

## Icon set — `public/img/icons/`

24x24, 1.6px stroke, `currentColor`, no fill, rounded caps. Generated deterministically by
`scripts/generate-assets.ts` so geometry stays consistent.

| Path | Purpose |
| --- | --- |
| `hardware.svg` | CPU / chip: categories, specs |
| `labs.svg` | Flask: Potato Labs |
| `research.svg` | Document with chart: research and evidence |
| `reviews.svg` | Speech bubble: reviews |
| `metrics.svg` | Bars with trend: scores and benchmarks |
| `community.svg` | Two people: The Couch Potatoes |
| `comparison.svg` | Two panels: compare |
| `news.svg` | Newspaper: The Daily Rot |
| `investigation.svg` | Magnifier with alert: Deep Fried |
| `freshness.svg` | Sprout: Fresh Spuds |
| `accountability.svg` | Scales: The Rot Index |
| `search.svg` | Magnifier |
| `filter.svg` | Funnel |
| `save.svg` | Bookmark |
| `external-link.svg` | Outbound link |

Usage: inline where possible so `currentColor` follows the text colour. Decorative icons
must be `aria-hidden="true"`; meaningful icons need a text label or `<title>`.

## Rating assets — `public/img/rating/`

120x48 neutral SpudScore plates. Semantic rating colours only; no brand colour inside the
plate. The value `00` is a placeholder: production values render from the database in HTML.

| Path | Tone | Colour | Status |
| --- | --- | --- | --- |
| `strong.svg` | Strong | `#7CC39A` | Ready |
| `good.svg` | Good | `#A9C46C` | Ready |
| `mixed.svg` | Mixed | `#CBB268` | Ready |
| `weak.svg` | Weak | `#C9796A` | Ready |
| `unrated.svg` | Unrated | `#8794A0` | Ready |
| `provisional.svg` | Provisional | `#CBB268`, dashed border | Ready |

Usage: reference only. Never use a plate image to imply a score for a product that has no
evidence. A plate must never appear on advertising or sponsored material as if it were an
award. These assets are templates, not certifications.

## Social templates — `public/img/social/`

1200x630 SVG templates with placeholder text. The live cards are generated at request time
by `/og/:slug.svg` from database records; these files define the layout language.

| Path | Purpose | Source | Status |
| --- | --- | --- | --- |
| `card-product.svg` | Product score card: name, score plate, evidence counts | Authored | Ready |
| `card-news.svg` | Daily Rot headline card | Authored | Ready |
| `card-comparison.svg` | Two-product comparison card | Authored | Ready |
| `card-investigation.svg` | Deep Fried investigation card | Authored | Ready |

Usage: export to PNG before posting to platforms that reject SVG. Keep the score plate in
the semantic colour for the actual score. Never publish a card with placeholder text.

## Editorial textures — `public/img/editorial/`

| Path | Type | Purpose | Source | Status | Usage |
| --- | --- | --- | --- | --- | --- |
| `tex-blueprint.svg` | SVG 1600x900 | Technical grid behind data-heavy sections | Authored | Ready | Behind type only; keep contrast above WCAG AA for body text. |
| `tex-halftone.svg` | SVG 1600x900 | Dot field with a dark fade for headline blocks | Authored | Ready | Headline blocks and quote cards. |
| `tex-rot-stripes.svg` | SVG 1600x900 | Diagonal stripe field | Authored | Ready | Section dividers; do not use behind long body copy. |

All three are decorative, text-free and low-contrast. They must not carry meaning alone.

## Generated editorial illustrations — `public/img/editorial/`

Six WebP illustrations produced in Phase II. They were generated from the written brand
description (charcoal ground, baby-blue rim light, potato brown, grumpy potato with headphones,
no crown), then converted to WebP with ffmpeg. They are **illustrations, not photography**: no
real product, lab or review unit appears in any of them, and none may be presented as evidence
of testing.

| Path | Size | Purpose | Source | Status |
| --- | --- | --- | --- | --- |
| `lead-desk.webp` | 1600x864, 56 KB | Homepage lead story image: homelab bench, rack, monitor, graphics card | Generated, converted | Ready for editorial use |
| ~~`mascot-editorial.webp`~~ | 1200x892, 72 KB | Expressive mascot at a desk | Generated in Phase II | **Withdrawn.** Superseded by the owner-supplied artwork. Moved to `docs/quarantine/ai-product-renders/` |
| `cat-ai.webp` | 1200x648, 40 KB | Category tile: artificial intelligence | Generated, converted | Ready for editorial use |
| `cat-hardware.webp` | 1200x648, 36 KB | Category tile: computer hardware | Generated, converted | Ready for editorial use |
| `cat-software.webp` | 1200x648, 24 KB | Category tile: software | Generated, converted | Ready for editorial use |
| `cat-emerging.webp` | 1200x648, 40 KB | Category tile: emerging technology | Generated, converted | Ready for editorial use |

Usage rules:

1. Alt text must say it is an illustration, for example "illustration of a hardware test bench".
2. Never place one beside a product specification table in a way that suggests it is the product.
3. The mascot illustration must not replace `logo-mark.svg` or `mascot-mark.svg` in navigation,
favicons, rating plates or the wordmark. Those stay hand-authored vector.
4. If the owner rejects the mascot illustration, remove the file and let the homepage slot fall
back to `mascot-mark.svg`; the CSS already handles a missing image without layout shift.
5. No generated image may carry a score plate, a ranking or a claim.

The site references these files through the illustration slots in `public/css/components.css`.
A missing file degrades to a coloured block with the category initial, so the layout does not break.

## Design tokens

The canonical palette, spacing, type and semantic rating colours live in
`public/css/tokens.css`. That file is owned by the application; this library does not
duplicate it. Reference values:

- Primary black `#111214`, charcoal `#24282D`, off-white `#F2F2EF`
- Baby blue `#91C9E8`, deep blue `#5E93B3`
- Potato brown `#B99A66`, spot brown `#8E7448`
- Semantic ratings `#7CC39A` / `#A9C46C` / `#CBB268` / `#C9796A` / `#8794A0`

Typography in the SVG files names `Bebas Neue` (display), `Inter` (text) and
`JetBrains Mono` (data) with fallbacks.

## Withdrawn artwork — `docs/quarantine/ai-product-renders/`

Nine generated WebP files were withdrawn on 14 December 2026 and moved out of `public/` so they
cannot be served by accident. In v0.8.0 the nine files were removed from the current tree; they
remain in Git history (`9bd6b9e`/`v0.6.0` and `1d308fa`/`v0.7.0`) and must not be restored:

- Eight product-shaped renders from `public/img/preview/` (GPU, mini PC, single-board computer,
laptop, phone, headphones, vacuum, workspace). They were used as imagery for named commercial
products. That breaks the platform's core promise and is now impossible in code.
- The Phase II mascot illustration (`mascot-editorial.webp`), superseded by the approved artwork.

The folder has its own README. Do not copy these files back into `public/`.

## Still needed from a designer or the owner

These do **not** exist and must not be described as available:

- Mascot poses beyond the five supplied (reading, testing hardware, holding a clipboard,
  celebrating a good benchmark) as layered or vector source, if the set needs to grow.
- **Licensed product photography.** None exists. Product records have no photograph of the
  product, and no generated image is used as a substitute. This is the largest visual gap.
- 3D / toon renders of the mascot for video, merchandise and campaign work.
- Pixel-art and sticker variants as clean vector or transparent PNG.
- Favicons in PNG and ICO at 16, 32, 48, 180, 192 and 512 px (only SVG exists today, plus
  the web manifest icon reference).
- Photography: review-unit shots, lab bench imagery, event and team photography.
- Print assets: outlined EPS/PDF logos, CMYK variants, spot-colour versions, large-format
  artwork.
- Merchandise artwork and production files.
- Animated assets: logo stinger, lower thirds, motion templates.
- Social PNG exports and platform-specific crops (profile, banner, story).
- Any photography or illustration that could be mistaken for our own testing.

## Original editorial diagrams and charts — `public/img/editorial/` (0.6.0)

Original SVG artwork drawn for The Rotten Potato and used as article heroes. Each file is labelled
"Original diagram" or "Original chart" on the article page, credited to The Rotten Potato under
CC BY 4.0, and is never presented as a photograph, a benchmark result or a manufacturer image.
Diagrams show structure, not measured numbers. The one chart plots figures reported in its source
article and cites that source in the caption.

| File | Kind | Used on |
| --- | --- | --- |
| `diagrams/forge-pipeline.svg` | Diagram | `forge-rust-compiler-backend-without-llvm` |
| `diagrams/gboard-conveyor.svg` | Diagram | `google-gboard-conveyor-belt-keyboard` |
| `diagrams/lvfs-flow.svg` | Diagram | `lvfs-three-million-firmware-updates-ai-crawlers` |
| `diagrams/open-iov-four-vms.svg` | Diagram | `open-iov-rs-geforce-3090-four-vms` |
| `diagrams/unreal-eula-5-9.svg` | Diagram | `unreal-engine-5-9-eula-source-conditions` |
| `diagrams/crab-flow.svg` | Diagram | `crab-git-large-files-own-bucket` |
| `charts/kernel-fixes-2026.svg` | Chart | `linux-kernel-security-fixes-500-percent-denominator` |

Product-photo heroes reuse approved media from `public/media/products/`; they are not duplicated here.

## v0.7.0 additions

| Path | Type | Purpose | Source / licence | Status |
| --- | --- | --- | --- | --- |
| `public/img/editorial/charts/cybergeek-l1-benchmarks-2026.svg` | Original SVG chart | Hero for `potato-labs-cybergeek-l1-first-benchmarks`: 12 measured Potato Labs results on the CyberGeek L1 with caveats printed on the chart | Original chart by The Rotten Potato, CC BY 4.0; data: `data/labs/results/cybergeek-l1-2026-12-15.json` | Ready; XML validated; labelled original on the page |
| `public/media/products/nvidia-geforce-rtx-5070-7b0e88024da0.webp` | WebP photo 1400×1050 | NVIDIA GeForce RTX 5070 (ASUS T1 OC Edition on display) | Wikimedia Commons `File:20260521 아수스 RTX5070 그래픽카드.jpg`, CC0, own work by Striker9498; provenance row in `product_media` | Approved; retail-display shot with stand and placard visible |
| `public/media/products/framework-laptop-13-17b73d6dd549.webp` | WebP photo 1400×1360 | Framework Laptop 13 (first-generation 13-inch) | Wikimedia Commons `File:Framework laptop sway community forum small.png`, CC0, own work by Junaruga; provenance row in `product_media` | Approved |
| `public/fonts/archivo-latin.woff2`, `archivo-latin-italic.woff2`, `inter-latin.woff2`, `LICENSES.txt` | WOFF2 Latin subsets | Self-hosted display and body fonts; removed runtime requests to Google Fonts | SIL Open Font License 1.1 (see `LICENSES.txt`) | Ready; preloaded |
| `data/labs/results/cybergeek-l1-2026-12-15.json` + `data/labs/results/raw/cybergeek-l1-2026-12-15/*.log` | Result JSON + raw text logs | Original benchmark evidence: raw outputs, environment, method and limitations | Potato Labs run on 15 December 2026, original | Published as `preliminary`; raw attachments copied with SHA-256 |

Product photos added: 2 (total approved product media 12 of 63 products; 51 keep the designed placeholder). Chart files: 2 original charts (was 1). Diagrams unchanged (6). Mascot artwork unchanged. No generated or AI product images were added.

## v0.8.0 additions

- **Software/service record illustrations:** 37 software, service and model records now render category-specific CSS/HTML motifs (terminal lines, service nodes, model layers) in `src/preview/ref/parts.ts` and `public/css/ref.css`. They are labelled as record illustrations, use no `<img>` and are not product photography. Hardware without an approved photo keeps the honest placeholder.
- **Published-media manifest:** `data/seed/public-media-manifest.json` records the SHA-256 and byte size of the 12 published WebP files. The sync verifier checks these actual bytes; `product_media.content_hash` remains the original source-asset digest.
- **Withdrawn AI renders:** the nine `.webp` files under `docs/quarantine/ai-product-renders/` were removed from the current tree. The README remains as a historical note; the files are still in Git history.

## 17 December 2026 audit additions

| Path | Kind | Used on | Source / licence |
| --- | --- | --- | --- |
| `public/img/editorial/charts/ben3-labs-benchmarks-2026.svg` | Original data-driven SVG chart | BEN3 experiment page, `/labs` card, home "On the bench" | Original chart by The Rotten Potato, CC BY 4.0; data: 5 BEN3 benchmark rows in the database (`data/labs/results/ben3-cybergeek-l1-2026-12-16.json`); preliminary, single machine |
| `public/img/editorial/diagrams/potato-labs-runner-flow.svg` | Original explainer SVG diagram | Hero of `potato-labs-portable-runner-method-and-limits` | Original diagram by The Rotten Potato, CC BY 4.0; no measurements |
| `public/media/reviews/ben3/` | Published review evidence (186 files, 55 MB) | BEN3 review article inline figures, experiment artifacts, `testing-interface.html` and media links | Original Potato Labs captures/outputs; third-party inputs and comparisons credited in captions and `inputs/sources.json`; testing interface labelled Rotten Potato tooling. See `docs/MEDIA_PROVENANCE.md` |

Editorial SVG totals after this pass: 4 original charts (`kernel-fixes-2026`, `cybergeek-l1-benchmarks-2026`, `ben3-cpu-benchmarks-2026`, `ben3-labs-benchmarks-2026`) and 7 original diagrams (six existing plus `potato-labs-runner-flow`). Product photos unchanged at 12; local staging folder `reviews/` is git-ignored and is not part of the served site.

## Rules that apply to every asset

1. Do not redraw the character, change the headphone colour, or add a crown.
2. Do not use purple, neon or orange-dominant palettes; no excessive gradients.
3. Do not place the mascot in a way that implies a manufacturer endorsement.
4. Do not use rating colours as brand decoration; they mean evidence status.
5. Do not put a score plate on advertising, sponsorship or affiliate material.
6. Keep the tagline with the wordmark where space allows.
