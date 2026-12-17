# Brand guidelines

The Rotten Potato is an independent technology publication. The brand is a commitment: skeptical, evidence-first, and recognisably not a vendor's marketing department.

This document describes the identity as implemented in `public/css/tokens.css`, `public/img/` and `src/views/layout.ts`. Where something the brand kit shows does not exist in the repository yet, that is stated rather than implied.

---

## 1. Name

- The official name is **The Rotten Potato**. The word "The" is part of the name.
- Never "Rotten Potato" in a headline or masthead. It may appear shortened only where space forces it, for example an app icon label, and the shortened form is "Rotten Potato".
- The official slogan is **Your favorite tech company's least favorite website.** Use the full stop. The supporting statement is "We like technology. We're just not particularly interested in kissing anyone's ass."
- The slogan "Digging beneath the hype." is retired. Do not use it, and avoid the word "hype" in public copy. See `docs/BRAND_VOICE.md`.
- The proposed domain is `therottenpotato.com`. The name and domain are pending legal clearance, so both are configurable: the canonical values live in `src/lib/site.ts` (`BRAND`), and the admin settings page stores `site.name`, `site.tagline`, `site.domain` and `site.contact` for the owner. Those stored values are not yet read by the document shell, which still renders the `BRAND` constants; wiring settings into the layout is a follow-up task, not a current behaviour.
- Do not use "Rotten Tomatoes", "RT", tomato imagery, percentage-freshness badges or any certification-style mark. The name is a potato, not a tomato, and the rating system shares no terminology with any other aggregator.

## 2. Voice

Write like a technically literate friend who is tired of press releases.

| Do | Do not |
| --- | --- |
| State the evidence, then the conclusion | Open with a superlative |
| Say "unrated" when the evidence is thin | Invent a score to fill a layout |
| Use exact figures and name the source | Say "up to" without saying "up to what, measured how" |
| Dry humour aimed at the situation | Sneering at readers or at other publications |
| Short sentences, active verbs | Marketing adjectives: revolutionary, game-changing, seamless |
| "We tested" only when we tested | "We tested" when we read someone else's test |

The brand is rebellious about claims and conservative about facts. It is never smug and never cruel to individuals.

## 3. Palette

Colours are defined once, in `public/css/tokens.css`. Never hard-code a hex value in a feature stylesheet.

### Brand tokens

| Token | Value | Role |
| --- | --- | --- |
| `--ink` | `#111214` | Page background, primary text on light surfaces |
| `--ink-raised` | `#17191c` | Header strip, footer, raised panels |
| `--panel` | `#1c2024` | Cards, callouts, table headers |
| `--panel-2` | `#21262b` | Secondary panel fill |
| `--line` | `#2b3137` | Hairline borders |
| `--line-strong` | `#3a424a` | Structural rules, table heads |
| `--paper` | `#f2f2ef` | Primary text on dark |
| `--paper-dim` | `#d7d9d6` | Secondary text |
| `--muted` | `#9aa5ad` | Metadata, captions |
| `--muted-2` | `#7b8790` | Tertiary metadata, disabled states |
| `--accent` | `#91c9e8` | Baby blue: links, active tabs, focus, brand marks |
| `--accent-bright` | `#b5dcf1` | Link hover, button hover |
| `--accent-deep` | `#4d7f9c` | Accent borders where the bright tone would shout |
| `--spud` | `#b99a66` | Potato brown: Potato Labs accents, demo banner, sponsored tag |
| `--spud-dark` | `#6f5a35` | Brown borders and rules |

The supplied brand kit lists `#0B0D10`, `#8FD9FF`, `#EDEDED`, `#A4A980`, `#C79A63`, `#162633`. The implementation uses the palette values approved for the build (`#111214`, `#91C9E8`, `#F2F2EF`, `#24282D` family, `#B99A66`). Do not mix both sets on one page. If the approved set changes, change `tokens.css` and this table together.

### Semantic rating colours

These are deliberately *outside* the brand palette so that a rating colour can never be read as a brand statement.

| Token | Value | Meaning |
| --- | --- | --- |
| `--score-strong` | `#7cc39a` | 80–100 |
| `--score-good` | `#a9c46c` | 65–79 |
| `--score-mixed` | `#cbb268` | 50–64 |
| `--score-weak` | `#c9796a` | below 50 |
| `--score-unrated` | `#8794a0` | no score (dashed border, "—") |
| `--claim-supported` / `--claim-partial` / `--claim-unsupported` / `--claim-contradicted` / `--claim-none` | as above | Marketing claim status |

Rules:

- A rating colour never appears as a background wash behind editorial copy.
- "Unrated" is grey and dashed. It is a legitimate state, not an error.
- Never use green to imply "we recommend buying" or red to imply "the company is dishonest". The colour describes the score, nothing else.

## 4. Typography

| Use | Family | Fallback stack |
| --- | --- | --- |
| Display, section titles, masthead | Bebas Neue | Oswald, Haettenschweiler, Arial Narrow, sans-serif |
| Body, UI | Inter | system-ui, Segoe UI, sans-serif |
| Data, scores, dates, metadata | JetBrains Mono | ui-monospace, Consolas |

- Display type is uppercase with 0.02–0.05em tracking. Never letterspace body copy.
- Scores are monospaced and always one decimal place (`78.4`), never `78` or `78.44`.
- Body measure is 68–72 characters. Editorial prose is `--step-1` at 1.7 line height.
- Fonts are currently loaded from the Google Fonts CDN in `src/views/layout.ts`. That is a third-party request and is disclosed on the privacy page. Self-hosting the three families is a planned change; when it happens, update the CSP in `src/index.ts` and the privacy page at the same time.

## 5. Layout and structure

- Container max width 1240px, 24px gutters.
- Corners are 2–3px. The design is printed-page sharp, not app-round.
- Borders are hairline. Structure comes from rules and spacing, not from shadows. The single shadow token is for the homepage ledger panel only.
- Dense is good. A table of 20 products is more useful than six large cards.
- One accent per view region. If everything is baby blue, nothing is.
- Mobile: 350px must work. Tables scroll inside `.table-wrap`; they never break the page width.

## 6. The mascot

The mascot is a skeptical, grumpy potato wearing baby-blue over-ear headphones. It has no crown, no cape, no sunglasses by default, and no weapons.

Two forms exist and both must be preserved:

1. **Functional vector mark** — `public/img/logo-mark.svg` (64px) and `public/img/favicon.svg` (32px). Used for navigation, favicons, avatars, small UI marks and watermarks.
2. **Larger vector portrait** — `public/img/mascot-mark.svg` (160px). Used for the homepage "how a SpudScore is built" band, empty states and editorial accents.

Social cards are generated as SVG at `/og/product-*.svg`, `/og/article-*.svg` and `/og/default.svg`, plus a static `public/og/default.svg` fallback.

Rules:

- Never redesign the character for a new section. Reuse the existing files.
- Do not generate new AI mascot variants. A generated potato with a different face is a different mascot and it dilutes the brand.
- The expressive illustrated character (as opposed to the vector mark) is referenced in the supplied brand kit but the full illustration library is **not yet in the repository**. Treat the brand kit reference as the source of truth for future illustrations, keep it in the asset library, and record additions in `ASSET_MANIFEST.md`.
- Do not place the mascot in a hero banner that pushes the actual product data below the fold.
- Alt text: `The Rotten Potato mascot` for decorative use; describe the expression only when the image carries meaning.

## 7. Banned

- Purple as a brand or accent colour.
- Orange-dominated branding (brown is the spud tone, not a warning orange).
- Neon, glow, scanlines, chromatic aberration, cyberpunk framing.
- Gradients except the single, subtle top-of-page wash on the homepage hero.
- Grunge textures, rust overlays, distressed type.
- Rounded pill cards for everything; pill shapes are reserved for counts and tags.
- Crowns, medals, stars, "award" rosettes, percentage-freshness marks.
- Stock or generated imagery of generic futuristic technology: holograms, humanoid robots, glowing brains.
- Emoji in editorial copy and headlines.

## 8. Score presentation

- Show the number, the channel status and the confidence tier together. A bare number is a brand violation because it hides the evidence.
- Provisional scores are labelled. Unrated products show `—` and the word "Unrated", never `0`.
- Never place a score inside an advertisement, sponsored block or affiliate module.
- A score never appears without a path to its sources on the same page.

## 9. Social cards

Generated at `/og/product-<slug>.svg`, `/og/article-<slug>.svg` and `/og/default.svg` (1200×630). They use:

- Ink background with a 10px baby-blue top rule.
- Product name in display type, score plate, "SpudScore · provisional/rated" label.
- Article title in display type with the division kicker.
- The mascot head at the right, at no more than 30% of the width.
- The domain in mono at the bottom right.

Text is always escaped by the feed route. Cards contain no logo lockups from third parties.

## 10. Applications

| Surface | Rule |
| --- | --- |
| Masthead | Full lockup: mark plus "THE / ROTTEN POTATO" stacked wordmark |
| Favicon / app icon | Mark only, 32px, on ink rounded square |
| Score plate | Number plus label plus status; colour from semantic tokens |
| Sponsored content | Must carry the `spud` "Sponsored" tag and an in-body disclosure |
| Demo data | Must carry the `accent` "DEMO" tag and the site-wide demo bar |
| Print / PDF | Ink on paper inversion is acceptable; keep the rules and mono data |

## 11. Accessibility

- Body text on ink is `#f2f2ef` on `#111214` (≈15.8:1). Secondary text `#d7d9d6` (≈12.6:1). Muted `#9aa5ad` (≈7.0:1) is for metadata only, never long copy.
- Baby blue on ink is ≈10.6:1. Do not place baby blue on `--panel` for body-size text without checking contrast.
- Never use colour alone to convey a status: every tag carries a word.
- Focus is a 2px baby-blue outline with 2px offset. Do not remove it.
- Motion is limited to hover/focus transitions and is disabled under `prefers-reduced-motion`.

## 12. Dos and don'ts

**Do**

- Put a real product, its score and its evidence within the first screen.
- Use the mascot once per page at most.
- Label every claim: manufacturer, independent, community, verified in house.
- Keep the word "unrated" visible and unembarrassed.

**Don't**

- Launch a hero carousel, a cookie-wall popup or a newsletter interstitial before launch.
- Use the mascot's face as a rating icon for a product.
- Write "the internet's most trusted" or anything similar.
- Reuse another publication's layout, badge or terminology.

## 13. Editorial byline and Larity Labs research credit

- Reviews and reported features carry the editorial byline **By The Rotten Potato**. The mascot is the brand mark, not a fictional AI journalist. Freebuff is an internal production tool and is never the public identity of the publication.
- **Larity Labs** (https://whatslari.com) is the research, experimentation, engineering and technical validation partner. Where a review involves experimental work under that partnership, the article shows **Research & testing by Larity Labs** beneath the byline, with Larity Labs linked to https://whatslari.com.
- Benchmark graphics, methodology pages, experimental reports, original research publications and review video closing credits use the understated credit **Potato Labs — powered by Larity Labs**.
- Put the credit in the kicker, footer or closing card, not in a banner or advertisement. Never imply Larity Labs ran experiments it did not run. Never expose private Larity Labs repositories, proprietary implementations, unpublished research, credentials or confidential information.
- Review videos keep the baby-blue and black palette, approved mascot, self-hosted or system display/mono typography and a clean underground technology look. The top rule, footer attribution and testing-footage label stay consistent with the existing brand.

