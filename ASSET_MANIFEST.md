# Asset manifest

Organised brand asset library for The Rotten Potato.

Brand identity: a skeptical, grumpy potato mascot wearing baby-blue (#91C9E8) and black
(#111214) over-ear headphones. The mascot never wears a crown. The wordmark is
"The Rotten Potato" (the word "The" is part of the name). Tagline: "Digging beneath the hype."

All files here are original, hand-authored SVG or derivations of the supplied brand kit.
No third-party artwork, no stock imagery, no generated raster mascots.

## Validation

```
bun run scripts/generate-assets.ts --check
```

Checks every SVG under `public/img/brand`, `/icons`, `/social`, `/rating` and `/editorial`
for a root `<svg>` element, a `viewBox`, balanced tags and attributes, unescaped ampersands,
embedded scripts, external references and filters. This is a structural check, not a full
XML parse or a visual review.

Last run: 34 files checked, 0 failures.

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

## Still needed from a designer or the owner

These do **not** exist and must not be described as available:

- Expressive illustrated mascot poses beyond the supplied sheet (reading, testing hardware,
  holding a clipboard, reacting to a bad benchmark), as vector or layered source.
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

## Rules that apply to every asset

1. Do not redraw the character, change the headphone colour, or add a crown.
2. Do not use purple, neon or orange-dominant palettes; no excessive gradients.
3. Do not place the mascot in a way that implies a manufacturer endorsement.
4. Do not use rating colours as brand decoration; they mean evidence status.
5. Do not put a score plate on advertising, sponsorship or affiliate material.
6. Keep the tagline with the wordmark where space allows.
