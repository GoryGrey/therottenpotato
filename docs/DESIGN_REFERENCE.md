# Design reference — the public frontend direction

Status: **canonical local design** (approved 14 Dec 2026). Built from the owner's supplied reference image (13 Dec 2026) and refined with the approved mascot artwork. The routes live in `src/preview/ref` for git history but are mounted at `/`, so `/`, `/reviews`, `/product/*`, `/compare`, `/category/*`, `/article/*`, `/community`, `/search` and the division indexes all use this design. It is not deployed.

## The direction in one line

A consumer technology publication with a clean heavy italic masthead, the approved mascot as the lead image, verified product media or an honest placeholder, and a score panel that is easy to read in three seconds.

## Design tokens

| Token | Value | Use |
| --- | --- | --- |
| Ink | `#111214` | page background, header, footer |
| Panel | `#1a1d21` | cards, score panel, review blocks |
| Line | `#2c3137` | hairline borders, dividers |
| Paper | `#f2f2ef` | headings and body text on dark |
| Muted | `#a7adb5` | secondary text, metadata |
| Baby blue | `#91c9e8` | links, primary buttons, tags, icon rail, chart bars |
| Deep blue | `#5ea6cb` | hero rule, hover states |
| Potato brown | `#b99a66` | mascot skin only, not UI chrome |
| Green | `#79c980` | strong scores, positive bars |
| Amber | `#e6b45c` | provisional scores, limitations |
| Red | `#e08a76` | weak scores, contradicted claims |

## Typography

| Role | Face | Size and treatment |
| --- | --- | --- |
| Wordmark | Archivo 900 italic, `-0.032em` tracking | `clamp(1.5rem, 1.1rem + 1.2vw, 2rem)`, sentence case, blue full stop |
| Hero headline | Archivo 900 italic | `clamp(2.9rem, 4.9vw, 4.9rem)`, leading 0.94, tracking `-0.038em` |
| Editorial headline | Archivo 800 italic | 1.3–1.95 rem, leading 1.02–1.06 |
| Section heading | Archivo 800 italic | `clamp(1.55rem, 2.3vw, 2.05rem)` |
| Product name | Archivo 900 italic | `clamp(2rem, 3.4vw, 3rem)` |
| Body | Inter 400–700 | 16 px base, 1.55 line height, `66ch` measure |
| Navigation | Inter 600 | 0.95 rem |
| Metadata | Inter 500 | 0.72–0.8 rem, muted |
| Rating number | Archivo 900 italic | 2.9–3.1 rem, tabular alignment |

No condensed display face, no distressed or stencil face, no all-caps body text. Uppercase is reserved for small labels (kickers, tags, stamps) with `0.1em` or more tracking. Display headings use sentence case because a heavy italic grotesque is already loud.

Fonts are served from Google Fonts: `Archivo` (600–900, italic) and `Inter` (400–700). Both are open-licence (SIL OFL). Self-hosting is still a planned change (see `docs/PRIVACY_DRAFT.md`).

Layout: 1240 px wrap, 16–40 px fluid gutters, 3.4 rem section rhythm, 12 px card radius, 1 px borders instead of shadows.

## Composition

1. **Header.** Horizontal lockup: vector potato mark, small mono `THE`, italic wordmark with a blue full stop, tagline, then Reviews / Research / Labs / The Daily Rot / About, search icon, a native `<details>` menu (works without JavaScript), and sign in.
2. **Hero.** Two-column composition. Left: kicker, four-line official slogan with "website." in blue, the supporting statement, primary and ghost buttons, and a live product/score count. Right: the owner-approved `mascot-hood-up` cutout over a soft baby-blue radial, with a "No paid scores" stamp. No flattened background image.
3. **Icon rail.** Four sections with line icons: Hardware Reviews, Potato Labs, Research, The Daily Rot.
4. **Latest.** One image-led lead story (`mascot-close-up`), two typographic story rows, and the SpudScore panel. Every fixture carries a **Demo** chip; the image carries an **Illustration** label.
5. **Top rated.** Four product cards. Each shows an approved image or the neutral placeholder, a score chip, category, name, price and review count.
6. **Comparisons and recently rated.** Two columns: comparison shortcuts with both scores, and a compact score list.
7. **Categories.** Four tiles with line icons and real counts.
8. **Community band.** The approved `mascot-standing` cutout, one invitation, and a real link to community reviews.
9. **Footer.** Lockup, pitch, three link columns, legal line.

## SpudScore treatment

- Panel: mark, `SpudScore™` in display italic, status (Rated / Provisional / Not rated), product name, number out of 100, and a bar for each channel.
- Bars read `score_snapshot.reviewer`, `.community` and `.labs`. A channel with no stored value shows an empty track and "No data" / "Not scored" / "Not tested". No invented percentages.
- Colour follows the score: green ≥85, blue 75–84, amber 65–74, red below 65.
- Mascot state art appears only where it adds meaning: `mascot-close-up` for "not rated / insufficient evidence", `mascot-thumbs-down` for a score below 65. It does not appear on every card.
- Chips on cards repeat the same number, colour and status.
- Product pages repeat the panel in the sidebar and add an evidence block: reviews counted, conflicts excluded, claims checked, specs on file.

## Product media rules

- A product image is shown only when a row in `product_media` has `verification_status = 'approved'` and a storage key or approved external URL.
- If no approved image exists, the page renders a neutral branded placeholder that says **No verified image** and "Authentic product image not yet available". The card variant uses a faint category glyph; the product-page variant uses the mascot and the licensing explanation.
- There is no slug-to-image map anywhere. A generic GPU render can never stand in for an Intel card.
- The placeholder is HTML plus a small SVG/WebP, so it costs no photography licence and cannot be mistaken for the product.

## Page templates

| Page | Route | Notes |
| --- | --- | --- |
| Homepage | `/preview/ref` | Sections above |
| Reviews index | `/preview/ref/reviews` | Scored grid, then an "unrated, waiting for evidence" list |
| Product | `/preview/ref/product/:slug` | Split hero with verified media or placeholder, score, price, facts, case for/against, specs, publisher reviews, community reviews, Potato Labs results, evidence, alternatives |
| Comparison | `/preview/ref/compare?a=&b=` | Two cards and a measured table; empty cells stay empty |
| Category | `/preview/ref/category/:slug` | Masthead, child categories, scored product grid |
| Article | `/preview/ref/article/:slug` | Mascot cover labelled Illustration, headline, byline, 46 rem measure, related products |
| Community | `/preview/ref/community` | Approved owner reviews only, with demo labelling |

## Data and honesty rules

- Every number comes from the D1 database. The reference image's example ratings were not copied.
- Products without enough evidence show `—` and "Unrated". Provisional scores are marked.
- Editorial rows are demo fixtures today, so every one carries a **Demo** chip and a footnote. When real articles publish, the chip disappears automatically (`is_demo = 0`).
- Mascot artwork is illustration. It is labelled as illustration wherever it could be read as documentary.
- Publisher quotes are short excerpts with a link to the source. Conflicts of interest stay visible and excluded from the score.

## Assets

- `public/img/brand/mascot/` — the five approved poses, source copies, WebP derivatives and press PNGs. See `public/img/brand/mascot/manifest.json` and `ASSET_MANIFEST.md`.
- `public/img/logo-mark.svg` — vector mark for the header, favicon, score panel and watermarks.
- `public/img/brand/logo/logo-horizontal.svg` — export lockup for press use.
- `public/img/editorial/*.webp` — abstract category illustrations. Not product imagery.
- `docs/quarantine/ai-product-renders/` — the withdrawn generated product renders. Not served.

## Not yet done

- The live public routes are unchanged; promotion needs owner approval.
- No manufacturer photography or licence exists yet, so every product shows the placeholder.
- Newsletter, search overlay and saved products are out of scope for this pass.
- No cross-browser testing beyond Chromium; no screen-reader pass.

## Promotion path (on approval)

1. Move the approved views out of `src/preview/ref` into `src/views`, point public routes at them, keep the admin UI on its existing stylesheet.
2. Keep `/preview/ref` as a staging path while the swap is checked.
3. Re-run `bun run verify` and the workerd check, then screenshot the live routes.
