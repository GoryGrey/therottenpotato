# Catalog, review and media expansion (15 December 2026)

Status: **verified in the local database** (`.data/rottenpotato.db`).
Owner: catalog workstream. Related: `docs/REVIEW_AGGREGATION.md`,
`docs/MEDIA_PROVENANCE.md`.

## Result against the 0.5.0 baseline

| Measure | 0.5.0 | 0.6.0 | Change |
| --- | ---: | ---: | ---: |
| Real products | 43 | 62 | +19 |
| Real companies | 31 | 45 | +14 |
| Categories | 13 | 22 | +9 |
| Accepted independent reviews | 48 | 54 | +6 |
| Reviews with a comparable score | 41 | 47 | +6 |
| Rated products | 5 | 5 | 0 |
| Provisional products | 6 | 10 | +4 |
| Unrated products | 32 | 47 | +15 |
| Approved product media | 6 | 10 | +4 |
| Products with approved media | 6 | 10 | +4 |
| Products with no approved media | 37 | 52 | +15 |
| Content-audit failures | 0 | 0 | 0 |
| Content-audit warnings | 6 | 5 | −1 |

The five rated products did not change value after a full recalculation:
Raspberry Pi 5 (90.2), RTX 4070 Super (85.3), Mac mini M4 (84.6), Arc B580
(80.9), RTX 4060 (69.7). Four new products are provisional on a single
review each: RX 9070 XT (90.0), Ryzen 7 9800X3D (90.0), RTX 5090 (80.0),
Arc B570 (70.0). A single review is not a verdict, and the provisional label
stays on every one of them.

## 1. New products

Each record was checked against the maker's own page or release announcement on
15 December 2026. Prices are the value shown with its own `price_kind` and a
`price_note` that says what was checked. No score, benchmark or review is
invented; every new product starts unrated and is scored only from stored
review evidence.

| Slug | Category | Released | Price (checked) | Primary source |
| --- | --- | --- | --- | --- |
| `nvidia-geforce-rtx-5090` | gpus | 2025-01-30 | $1,999 launch MSRP | nvidianews.nvidia.com (6 Jan 2025), nvidia.com specs |
| `amd-radeon-rx-9070-xt` | gpus | 2025-03-06 | $599 launch SEP | amd.com newsroom (28 Feb 2025), AMD product page |
| `intel-arc-b570` | gpus | 2025-01-16 | $219 launch price | intel.com newsroom (3 Dec 2024), Intel ARK |
| `amd-ryzen-7-9800x3d` | processors | 2024-11-07 | $479 SEP; AMD store $479 | amd.com press release (31 Oct 2024), AMD product page |
| `amd-ryzen-5-7600` | processors | 2023-01-10 | $229 SEP | amd.com press release (4 Jan 2023), AMD product page |
| `samsung-990-pro-2tb` | storage | 2022-11-21 | $309 launch MSRP | news.samsung.com (24 Aug 2022, 18 Oct 2022), Samsung data sheet |
| `synology-diskstation-ds923-plus` | homelab-hardware | 2022-11-16 | $599 list | synology.com press release (16 Nov 2022), Synology data sheet, StorageReview |
| `ubiquiti-unifi-u6-pro` | networking | 2021-11-18 | $159 list (store, 15 Dec 2026) | store.ui.com, techspecs.ui.com |
| `raspberry-pi-4-model-b` | single-board-computers | 2019-06-24 | $45 list for 1GB (launch $35) | raspberrypi.com product page and product brief |
| `raspberry-pi-pico-2` | emerging-computing | 2024-08-08 | $5 | raspberrypi.com announcement and datasheet |
| `nvidia-jetson-orin-nano-super-developer-kit` | emerging-computing | 2024-12-17 | $249 | nvidia.com product page, NVIDIA technical blog (17 Dec 2024) |
| `framework-laptop-13` | laptops | 2021-07-22 | $999 assembled / $749 DIY at pre-order | frame.work blog (25 Feb 2021, 13 May 2021, 22 Jul 2021) |
| `ubuntu-24-04-lts` | operating-systems | 2024-04-25 | free | ubuntu.com release announcement and release notes |
| `debian-12-bookworm` | operating-systems | 2023-06-10 | free | debian.org release announcement |
| `visual-studio-code` | developer-tools | 2015-04-29 | free | code.visualstudio.com licence page, Microsoft Build 2015 post |
| `neovim` | developer-tools | 2024-05-16 (0.10) | free | neovim.io news, GitHub release v0.10.0 |
| `llama-cpp` | ai-assistants | 2023-03-10 | free | github.com/ggml-org/llama.cpp (MIT) |
| `comfyui` | ai-applications | 2023-01-17 | free | github.com/Comfy-Org/ComfyUI (GPL-3.0), comfy.org |
| `openhands` | ai-coding-agents | 2024-03-12 | free / paid cloud | openhands.dev, github.com/OpenHands/OpenHands (MIT core) |

Notes that matter:

- **Samsung 990 PRO** carries a known-issue note about the early drive-health
  reporting problem and the February 2023 firmware update. The product is the
  2TB model; photos of the 4TB model were refused.
- **Raspberry Pi prices moved.** Raspberry Pi's own product brief listed the Pi 5
  8GB at $175 and the Pi 4 1GB at $45 on 15 December 2026, after memory-price
  increases during 2025 and 2026. The Pi 5 record now shows the current list
  price with the $80 launch price in its note.
- **Cursor was renamed Grok Build** on 30 November 2026. The existing record was
  updated: the entry paid plan on cursor.com/pricing is Plus at $8/month; the
  old $20 Pro plan is legacy. The score evidence is untouched.

### New categories

`ai-applications`, `processors`, `storage`, `networking`, `homelab-hardware`,
`laptops`, `operating-systems`, `developer-tools`, `emerging-computing`.

Only the existing child categories with a published scoring profile use a
non-default profile. The new categories use the documented default technology
profile (see the comment in `data/categories.ts`); no scoring mathematics
changed.

### New companies

Samsung Electronics, Synology, Ubiquiti, Framework Computer, Canonical, Debian
Project, Microsoft, Neovim, ggml-org, Comfy Org, All Hands AI, Aider, Cline and
Continue. The last three fill the `company_id` gap on the existing Aider, Cline
and Continue records.

## 2. Review expansion

`scripts/harvest-reviews.ts --sitemaps --live --accept --product <slug>` was run
for the new hardware records with an exact release month, after adding product
aliases and variant-rejection rules to `src/lib/review-harvest.ts`. Six new
independent reviews were accepted from the publisher's own page:

| Product | Publisher | Page rating | Normalised | Published |
| --- | --- | --- | ---: | --- |
| RX 9070 XT | Tom's Hardware | 4.5 / 5 | 90 | 2025-03-05 |
| Ryzen 7 9800X3D | Tom's Hardware | 4.5 / 5 | 90 | 2024-11-06 |
| Arc B570 | Tom's Hardware | 3.5 / 5 | 70 | 2025-01-16 |
| RTX 5090 | Tom's Hardware | 4 / 5 | 80 | 2025-01-23 |
| Samsung 990 PRO 2TB | Tom's Hardware | 4.5 / 5 | 90 | 2022-10-18 |
| Samsung 990 PRO 2TB | TechRadar | 5 / 5 | 100 | 2022-12-12 |

The two Samsung 990 PRO reviews are stored and shown but fall outside the
48-month window, so the drive stays unrated with evidence on file.

No scored review was found for the Ryzen 5 7600, DS923+, U6 Pro, Pi 4, Pico 2,
Jetson kit, Framework 13, the operating systems or the software records in the
three sitemap publishers. They stay unrated.

After `recalculateAll`, `bun run scripts/verify-scores.ts` checked all 15 scored
products: **15 ok, 0 stale, 0 unsupported**.

## 3. Media expansion

Four photographs were acquired from Wikimedia Commons (three through
`scripts/acquire-commons.ts`, one through the Openverse path in
`scripts/acquire-media.ts`), viewed with the image reading tool, then approved
with `scripts/approve-media.ts --as "Buffy (assistant, visual check)"`.

| Product | File | Licence | Creator | What was seen |
| --- | --- | --- | --- | --- |
| RX 9070 XT | `media/products/amd-radeon-rx-9070-xt-b7825de09696.webp` | CC BY-SA 4.0 | Chaddy | Black triple-fan Sapphire Pulse RX 9070 XT partner card, PULSE hub stickers legible |
| RTX 5090 | `media/products/nvidia-geforce-rtx-5090-56909a3c0399.webp` | CC BY 4.0 | PantheraLeo1359531 | Palit GameRock RTX 5090 with three fans installed in a desktop case, RGB lighting, GAMEROCK and GEFORCE RTX branding |
| Raspberry Pi 4 Model B | `media/products/raspberry-pi-4-model-b-293403aa6959.webp` | CC BY-SA 4.0 | Laserlicht | Top view, silkscreen reads "Raspberry Pi 4 Model B" and "(c) Raspberry Pi 2018" |
| Raspberry Pi Pico 2 | `media/products/raspberry-pi-pico-2-ef0b46331855.webp` | CC0 | Profpcde | Green board on a red background, "Pico 2" silkscreen, RP2350 chip, no wireless module |

Refused or not used:

- A Commons file of the **990 PRO 4TB** does not match the 2TB record and was
  not approved.
- An Openverse event photo titled "Framework Laptop 13 Ubuntu" does not establish
  which mainboard generation is shown; the record is the first-generation 2021
  model, so it stays a placeholder.
- Wikimedia Commons had no permitted photo for the RTX 5090 Founders Edition,
  Arc B570, RX 9070 XT reference design, Ryzen 9800X3D, Ryzen 5 7600, DS923+,
  U6 Pro, Jetson Orin Nano or the software records. Those keep the honest
  placeholder.

52 of 62 products still have no approved image. That is the real result, not an
omission.

## 4. Integrity warnings

Current `bun run audit:content`: **0 failures, 5 warnings** (was 6).

Resolved:

- `products.price_without_verification_date`: 16 → 1. Fifteen products now carry
  a date and a note naming the source checked on 15 December 2026. Two were
  also corrected: Cursor (now $8 Plus entry plan, renamed Grok Build) and
  Perplexity Pro ($17/month billed annually as shown on its pricing page). The
  Pi 5 8GB price was updated to the current $175 list price with the $80 launch
  price recorded in the note.
- `products.missing_company`: 3 → 0 (Aider, Cline, Continue now linked).

Still open, with reasons:

| Warning | Count | Why it stays |
| --- | ---: | --- |
| `products.missing_release_date` | 20 | The remaining records are hosted services and software without a single verifiable first-release date. Fabricating one would be worse than the warning. |
| `reviews.accepted_without_numeric_score` | 7 | These are commentary or hands-on coverage that published no numeric score. They are shown as coverage and correctly excluded from scoring. |
| `links.not_https` | 1 | The Orange Pi 5 record links to `http://www.orangepi.org/...`. `https://www.orangepi.org` did not answer from this machine (curl exit 000) on 15 December 2026, so the link was not silently switched. |
| `media.large_unreferenced` | 5 | Mascot source PNGs over 200 KB in `public/img/brand/mascot/`. They belong to the brand asset workstream, not the product media pipeline. |
| `products.price_without_verification_date` | 1 | Raspberry Pi Zero 2 W: launch price $15 is recorded, but the current 2026 list price could not be verified from an official page in this pass. |

## 5. How to repeat or audit this work

```bash
bun run scripts/add-products.ts --dry-run     # show missing rows only
bun run scripts/add-products.ts               # insert missing rows; never overwrites an existing product
bun run scripts/harvest-reviews.ts --product <slug> --sitemaps --live --accept
bun run scripts/verify-scores.ts              # read-only verification of every scored product
bun run scripts/acquire-commons.ts --product <slug> --file "File:Name.jpg" --expect "<regex>" --live
bun run scripts/approve-media.ts --list
bun run audit:content
bun run typecheck && bun test
```

`scripts/add-products.ts` is idempotent: a second run reported zero new
categories, companies or products. It validates categories, companies, claim
URLs and price dates before writing, inserts only missing slugs, fills a null
`company_id` without overwriting an existing one, and never touches rating
fields.

A fresh `DB_PATH=.data/seedcheck.db bun run scripts/seed.ts` also passed with
all 62 products, confirming the seed files and the database agree.

## 6. Files changed

- `data/products.ts` — 19 new product records; price verification dates and
  corrected price notes for existing records; company links for Aider, Cline
  and Continue; `price_verified_at` field on `ProductSeed`.
- `data/companies.ts` — 14 new companies.
- `data/categories.ts` — 9 new categories.
- `scripts/add-products.ts` — new idempotent importer.
- `scripts/seed.ts` — writes `price_verified_at` from the seed when present.
- `src/lib/review-harvest.ts` — aliases and variant-rejection rules for the new
  products.
- `scripts/acquire-media.ts` — Openverse match rules for the new hardware.
- `public/media/products/` — four new approved WebP files.
- Database tables touched: `products`, `companies`, `categories`,
  `product_specs`, `claim_checks`, `pricing_history`, `reviews`,
  `review_candidates`, `score_snapshots`, `score_verifications`,
  `product_media`, `audit_log`.
- This document.
