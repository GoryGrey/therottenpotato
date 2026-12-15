# Public experience, SEO, accessibility and performance (v0.7.0)

Date: 15 December 2026. Workstream: sections 6 and 11 of the v0.7.0 brief, plus the
reader-facing parts of sections 5 and 9. All checks ran locally on a copy of the
working database. Nothing is deployed.

Artifacts from the measurements are in `.data/a11y/` (not committed):
`audit.ts` (QA harness), `axe.min.js` (axe-core 4.10.2), `results.json` (full
output), `audit-run.log`, and `shots/v7-*-{d,m}.png` (desktop and mobile
screenshots).

## 1. What changed

### Reading experience and editorial connections

- **Homepage** (`src/preview/ref/home.ts`): "Fresh out of the Fryer" section;
  the recently published list now shows the series name when a story belongs to
  one; a new "On the bench" section shows real Potato Labs experiment records
  with their actual status (planned records stay labelled Planned) instead of
  hiding them; the rail note for Labs now says "Our own tests and method".
  JSON-LD is an Organization + WebSite graph with a real SearchAction
  (`/search?q={search_term_string}`).
- **Article pages** (`src/preview/ref/pages.ts`):
  - Visible breadcrumb (Home / division / story) and matching `BreadcrumbList`.
  - A transparency note built from stored fields: published date, updated date
    only when it differs from the published date, fact-check status, whether the
    draft was AI-assisted (36 of 41 published stories are), and links to the
    editorial policy and corrections page.
  - Related product cards now load media and review counts through the normal
    product bundle. Products in the story link to their maker page, a
    "Compare these products" link when two or more products are linked, and a
    "Potato Labs on these products" block that appears only when real benchmark
    rows exist for a linked product (it names the measurements and links to the
    product's `#labs` section).
  - "More in <series>" and "Related reading" keep their existing ranking;
    related reading ends with "More from <division>".
  - The active navigation item follows the article's division.
- **Product pages** (`src/preview/ref/product.ts`):
  - "Why this score" section: status, confidence with a plain explanation,
    counted reviews and distinct sources, excluded/not-counted reviews, channel
    weights from the stored snapshot details, snapshot date and method version,
    confidence reasons and notes. Unrated products explain the evidence bar and
    show what would change it.
  - "Score history" table from stored `score_snapshots` rows (date, overall,
    status, confidence, method).
  - Independent reviews: each review shows Counted / Not counted, the normalised
    percentage when counted, disclosed-conflict tags, author when recorded, and
    a link only when a real URL is present. A plain line states that these are
    third-party publisher reviews and not our own testing.
  - A permanent "Potato Labs results" section (with `id="labs"`) that either
    shows our measurements with verification and date, or states plainly that
    no original lab measurement exists for the product yet.
  - Maker links to the company record, and each alternative has a direct
    "Compare" link. The primary compare button now uses a real same-category
    alternative instead of a hardcoded default.
- **Search** (`/search`): results are ranked by name/title match (exact, prefix,
  substring, maker name, scored products first; title and standfirst matches for
  articles). Matching editorial series are listed. The page says it sorts by
  name and title match; no click tracking or hidden model is involved.
- **Series pages** (`src/preview/ref/series.ts`): breadcrumb, `CollectionPage`
  and `BreadcrumbList` JSON-LD; every series page keeps its canonical URL and
  the `/what-the-spud` alias keeps canonical `/series/what-the-spud`.
- **Potato Labs pages** (`src/preview/ref/labs.ts`): `/labs` and
  `/labs/how-it-works` read the real benchmark and experiment counts from the
  database. The old hardcoded "zero rows" paragraphs are now conditional, so
  the pages state the actual position (0 or N results, products tested, machines,
  experiments). Meta descriptions update with the count. Experiment records no
  longer get called "planned experiments" when statuses differ.
- **Legal and policy pages** (`src/preview/ref/legal.ts`, `src/preview/ref/info.ts`):
  - About: explains that own-bench results are labelled Potato Labs and
    third-party scores stay third-party; newsletter text matches the real
    signup/delivery-blocked state.
  - Data sources: benchmark wording no longer claims zero Potato Labs results.
  - Privacy: third-party requests section now says fonts are self-hosted and
    pages load no third-party resources.
  - Accessibility: reflects the automated check that was actually run, with the
    limits stated.
  - Media kit: adds editorial mission, how SpudScore and Potato Labs work,
    working-with-manufacturers link, and keeps "No audience figures are
    published yet". Typography/self-hosting text updated.
  - For manufacturers: adds "What The Rotten Potato is", a four-step review-unit
    submission process, a loaned / gifted / purchased / supplied-with-conditions
    section, and dynamic wording for the current lab state. The existing
    independence, disclosure, corrections and "status today" sections remain.
  - Dead `/what-the-spud` handler in `info.ts` removed; the series router owns
    the route and the alias.
- **Footer**: adds Media kit and For manufacturers links.

### SEO

- **Metadata coverage**: 29 representative public routes were fetched from a
  local server. All returned 200; all 29 had a unique `<title>`, a unique meta
  description of at least 30 characters, a canonical URL, and exactly one `<h1>`.
  Previously `/reviews`, `/compare`, `/category/:slug`, `/community`, `/company/:slug`
  and `/companies` had no description or canonical.
- **Open Graph / social cards**: `og:type`, `og:title`, `og:description`,
  `og:url`, `og:image`, `og:image:alt`, `og:locale` (en_GB), Twitter card/title/
  description/image/image:alt are on every page. Articles add
  `article:published_time`, `article:modified_time`, `article:section` and
  `article:tag` (division and series).
- **Structured data** (`src/preview/ref/seo.ts`, pure builders with tests):
  - Every page graph includes an `Organization` node; the homepage adds
    `WebSite` with `SearchAction`; article pages add `NewsArticle` (headline,
    dates, author, publisher `@id`, mainEntityOfPage, image, section, word count,
    time required, `about` linked products) and `BreadcrumbList`.
  - Product pages add `Product` (name, brand, category, offer only when a price
    is stored, image only when approved media exists, SpudScore and evidence
    status as `additionalProperty`) and `BreadcrumbList`. There is deliberately
    no `aggregateRating`: SpudScore is not a customer rating.
  - Category, series, maker, lab and division pages add the relevant
    `CollectionPage` / `BreadcrumbList` nodes.
- **Sitemap** (`src/routes/feeds.ts`): redirecting legacy paths
  (`/products`, `/categories`, `/rot-index`, `/couch-potatoes`), the
  `/what-the-spud` alias and the old `/hype` path were removed. Added
  `/labs/how-it-works`, `/newsletter/issues`, published newsletter issues, and
  only series that have at least one published story. Draft articles, demo rows
  and unpublished issues stay out.
- **robots.txt**: blocks `/admin`, `/api`, `/account`, `/login`, `/register`,
  `/logout`, `/search` and `/newsletter/unsubscribe`, and points to the sitemap.
- **RSS**: items carry `<category>` for the division and the series name;
  drafts and demo rows remain excluded.
- **Fonts**: Archivo and Inter (Latin WOFF2, 122 KB total) are now self-hosted in
  `public/fonts/` with licence notes in `public/fonts/LICENSES.txt` and
  `@font-face` in `public/css/ref.css`. The Google Fonts links and preconnects
  are gone; the three files are preloaded. No request leaves the reader's
  browser for type.

### Accessibility

Fixes made from the automated findings and review:

- Visible `:focus-visible` outline (2 px baby blue, 2 px offset) on links,
  buttons, summaries, inputs, selects and textareas. No `outline: none` remains
  in `ref.css`.
- `aria-current="page"` on the active desktop and mobile navigation item; the
  article page now marks the division nav item that matches the story.
- Inline links inside article markdown, prose, fine print, lede, notes and
  score panels are underlined as well as coloured, so colour is not the only
  signal. Card and tag links keep their component style.
- Nested `<aside>` elements inside `<main>` / `<article>` were replaced with
  `<section>` or `<div>` (score panel, product side column, article signup /
  related / share blocks) so landmark structure is valid.
- Heading order: a screen-reader-only `h2` was added before article body copy,
  division lead cards, series lead stories and lab empty states. `.rp-sr` is a
  small visually-hidden helper.
- Scrollable table wrappers (score history, specs, labs results, comparison,
  experiment results) are focusable regions with an accessible name.
- Images keep explicit width/height where available, empty alt for decorative
  marks, descriptive alt for content images; all 41 article heroes use the
  provenance-checked image or a typographic cover.
- Existing strengths kept: skip link, semantic landmarks, native `<details>`
  mobile menu, labelled forms, honest score text alongside colour, reduced-motion
  rule, scrollable table wrappers.

### Performance

- Self-hosted fonts remove the Google Fonts DNS/TLS round trips and the render
  blocking third-party stylesheet.
- Font preloads, `font-display: swap`, hero image `fetchpriority="high"` and
  `srcset` for the mascot, lazy loading and async decoding on below-fold and
  card images, explicit dimensions on images where known.
- Article hero images load eager with high priority; related and card images
  stay lazy.

## 2. Automated accessibility check (axe-core 4.10.2)

Harness: `.data/a11y/audit.ts` runs headless Chrome through CDP against a local
server on a copy of the database, injects axe-core into the page and runs
`axe.run(document, { resultTypes: ['violations'] })`.

Scope: 15 representative pages (`/`, `/reviews`, `/category/gpus`, `/compare`,
the Forge article, Raspberry Pi 5 product, `/daily-rot`, `/series/what-the-spud`,
`/labs`, `/labs/how-it-works`, `/newsletter`, `/media-kit`, `/manufacturers`,
`/accessibility`, `/search?q=raspberry`) at 390 px and 1440 px = 30 runs.

First run found four rule types, every one now fixed and re-tested:

| Rule | Impact | Runs | Fix |
| --- | --- | --- | --- |
| `link-in-text-block` | serious | 20 | Underline for inline links in body copy |
| `landmark-complementary-is-top-level` | moderate | 6 | `<aside>` → `<section>` / `<div>` |
| `heading-order` | moderate | 8 | Screen-reader-only `h2` context headings |
| `scrollable-region-focusable` | serious | 1 | Focusable named table region |

Second run: **30 runs, 0 pages with violations** (all rule types, all impacts).

This is automated testing only. It does not prove WCAG 2.2 AA conformance. No
screen-reader testing, keyboard-only manual pass or testing with disabled users
has been done. Colour contrast was checked by axe's automated rule on the
rendered pages; it was not measured against every possible state (hover, focus,
visited, disabled).

## 3. Layout and responsive check

20 routes (the 15 above plus `/deep-fried`, `/fresh-spuds`, `/series`,
`/newsletter/issues`, `/about`) at 390 px, 768 px and 1440 px = 60 checks:

- Horizontal overflow: **0 of 60** pages (document scroll width equals viewport
  width, no element extends past the viewport).
- Images missing an `alt` attribute: **0**.
- Third-party resource loads across all checks: **0**.
- Pages render with one `<h1>`; representative pages carry the skip link,
  `<main id="main">`, `lang="en-GB"` and viewport meta (covered by tests).

## 4. Performance measurements (local headless Chrome)

Method: headless Chrome 1440×900 (desktop) and 390×844 (mobile emulation) on the
development server at `127.0.0.1`, cache disabled, no CPU or network throttling.
LCP, CLS, long tasks and TBT come from `PerformanceObserver` entries injected at
document start; TTFB/load from Navigation Timing. These are local lab-style
proxies, **not** field Core Web Vitals, not throttled 4G and not a production
CDN measurement.

| Page | Viewport | LCP | CLS | TBT | TTFB | Load | DOM nodes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | desktop | 264 ms | 0 | 31 ms | 12 ms | 108 ms | 619 |
| `/` | mobile | 668 ms | 0 | 283 ms | 27 ms | 261 ms | 619 |
| Forge article | desktop | 156 ms | 0 | 0 ms | 6 ms | 65 ms | 284 |
| Forge article | mobile | 164 ms | 0 | 0 ms | 9 ms | 74 ms | 284 |
| Raspberry Pi 5 product | desktop | 116 ms | 0 | 0 ms | 7 ms | 36 ms | 455 |
| Raspberry Pi 5 product | mobile | 112 ms | 0 | 0 ms | 9 ms | 42 ms | 455 |
| `/reviews` | desktop | 196 ms | 0 | 24 ms | 7 ms | 96 ms | 530 |
| `/daily-rot` | desktop | 152 ms | 0 | 24 ms | 5 ms | 96 ms | 286 |
| `/labs` | desktop | 116 ms | 0 | 0 ms | 5 ms | 58 ms | 746 |

Across all measured runs: maximum LCP 668 ms (mobile `/`), maximum TBT 283 ms
(mobile `/`, from three long tasks), maximum CLS 0. The homepage is the heaviest
page (619 nodes, hero image and multiple cards); it is the first candidate for
further trimming if field data shows a problem.

Caching note: the local development server serves static files with
`Cache-Control: no-store` by design; production caching for `/css`,
`/fonts`, `/img` and `/media` is provided by the Cloudflare static asset host
and still has to be verified on the deployed staging site.

## 5. Tests and build

- `bun test src/lib/public-experience.test.ts`: 12 tests, 370 assertions pass.
  Covers homepage graph, article NewsArticle/BreadcrumbList and transparency
  notes, product explanation/history/review links/labs separation, robots,
  sitemap, RSS, metadata uniqueness and accessibility basics across 29 routes,
  search ordering, dynamic lab copy and manufacturer/media-kit copy.
- `bun test src/lib/brand.test.ts`: 13 pass (voice and retired-slogan scan over
  `src/preview/ref`).
- `bun run typecheck`: no errors in the files this workstream owns. Note: at the
  time of writing, `src/lib/newsroom-attention.test.ts` (owned by another
  workstream) had unresolved `possibly undefined` type errors; they are outside
  this workstream's files.
- `bun run build`: see the release parent's final integration run.

## 6. Screenshots (captured 15 December 2026, headless Chrome)

Viewport captures: `.data/a11y/shots/v7-{home,article,product,reviews,labs,manufacturers}-{d,m}.png`
Full-page captures: `.data/a11y/shots/v7-{home,article,product}-{d,m}-full.png`,
capped at 9000 px.

Viewed during this workstream: `v7-home-d.png`, `v7-home-m.png`,
`v7-article-d.png`, `v7-article-m.png`, `v7-product-d.png`. The rest were
captured and checked for overflow and size, not individually viewed.

Observed in the viewed screenshots: self-hosted fonts render as before, the
mobile menu and hero are intact, the homepage reads "Fresh out of the Fryer",
the article transparency note and breadcrumb fit at both widths, and the
product page shows the breadcrumb, "Why this score" action, maker link and the
new comparison target without layout breaks.

## 7. Remaining gaps

1. No manual screen-reader or keyboard-only audit, and no testing with disabled
   users. Automated axe results are a floor, not a certificate.
2. Performance numbers are local and unthrottled. Production Core Web Vitals
   must be measured with real traffic after launch (Cloudflare Web Analytics or
   CrUX can provide field data without a tracking script if chosen).
3. Social cards are SVG files; some social platforms do not render SVG previews.
   A raster share card (WebP/PNG) is a separate asset task that needs owner
   design approval.
4. Caching headers for static assets depend on the production host and are not
   verified here.
5. Search remains a `LIKE` query with page-level relevance ordering; it is not
   full-text search and does not stem words.
6. `.data/a11y/audit.ts` and the axe bundle are QA artifacts and stay out of the
   repository; the measurements above are tied to this run.
7. Automated testing used headless Chromium only; Safari/Firefox and real mobile
   devices were not checked.
