# The Rotten Potato — Editorial Standards

Version `1.0.0` (v0.7.0, 15 December 2026). This is the working rulebook for
every article, review and lab result we publish. Voice and identity live in
`docs/BRAND_VOICE.md`; craft details live in `docs/EDITORIAL_STYLE_GUIDE.md`;
this file covers the editorial process, the quality gate, sourcing, corrections
and accountability. Where a rule and the code disagree, the code is the current
behaviour and this file must be corrected in the same change.

---

## 1. Mission and independence

We publish an independent technology publication. We like technology. We are
not interested in kissing anyone's ass.

- No paid scores, verdicts, rankings or coverage. Advertising, affiliate links
  and review units are disclosed where they appear and never alter a score.
- Manufacturers may correct facts and reply. They may not edit conclusions.
- We criticise products, prices and decisions, not individual employees.
- We do not claim hands-on testing we did not do. Potato Labs results are
  labelled as ours; third-party reviews are labelled as aggregated evidence.
- We say "we don't know" and "this is unverified" when that is true.

## 2. What we publish

| Division | Purpose | Typical length |
| --- | --- | --- |
| The Daily Rot (`daily_rot`) | News and analysis: what happened, what the document says, who is affected | 300–700 words |
| Deep Fried (`deep_fried`) | Investigations: the claim, the evidence, the document trail | 900–2,000 words |
| Fresh Spuds (`fresh_spuds`) | Projects, small hardware and interesting software, found early | 400–900 words |
| Potato Labs (`labs`) | Our own testing: method, setup, numbers, limits | as long as the method needs |

Seven named editorial series run across the divisions and are defined in
`src/lib/series.ts`: What the Spud?!, Straight Outta GitHub, Cheap Shit That
Works, Corporate Compost, The Potato Patch, Worth a Damn? and The Weekend
Fry-Up. Each series has an `evidenceRule` in that registry and only appears in
navigation, the homepage feature and archives when it has at least one real
published article. An empty series is never advertised.

Formatting, spelling, headline and structure rules: `docs/EDITORIAL_STYLE_GUIDE.md`.

## 3. Separated pipeline: no unreviewed publication

Research, generation, verification, review and publication are separate stages.
Automation can do the first two. It cannot do the last three.

| Stage | Owner | Where it happens | What it produces |
| --- | --- | --- | --- |
| 1. Research and source capture | Automated | `scripts/newsroom.ts`, `scripts/discover.ts`, `src/lib/discovery.ts`, daemon `newsroom`/`discovery` steps | `news_items`, `news_sources`, discovery leads, source health |
| 2. Draft generation | Automated | `src/lib/newsroom.ts` (`buildDrafts`), `src/lib/editorial.ts` generators, `scripts/generate-drafts.ts` | `articles` with `status = draft` (or `in_review`), `ai_assisted = 1`; never published |
| 3. Factual verification | Human | Reviewer opens every cited source, records checks; CLI `--verify` / `--fact-checked-by` or admin form | `fact_check_status = verified`, named fact-checker |
| 4. Editorial review | Human | Rewrite/edit in the admin editor or a Markdown file; copy desk; angle, headline and voice checks | `voice_status = passed`, `voice_version`, `angle`, named reviewing editor, review note |
| 5. Publication | Human | `scripts/publish-article.ts` or the admin editor "Publish now" action, both through the editorial gate | `status = published`, revision row, audit row |

`PIPELINE_STAGES` in `src/lib/editorial-gate.ts` defines these five stages and
marks only `publication` as `canPublish: true`. No automated script, daemon
step or admin action publishes a draft:

- The research daemon and newsroom never set `status = published`. Its live
  steps stop at stored leads, prepared drafts and reports.
- Draft generators create `status = 'in_review'` or `draft` rows with
  `ai_assisted = 1`; nothing is scheduled or published automatically.
- **An automated or AI-assisted article cannot be published without a named
  fact-checker, a named reviewing editor and a recorded review note.** The gate
  returns hard errors if any of the three is missing (`gate.no-fact-checker`,
  `gate.no-reviewer`, `gate.no-review-record`). The publish CLI additionally
  refuses `--ai-assisted` without an explicit `--reviewed-by`.
- There is no runtime language model in the newsroom. Automated drafts are
  templated and cited; prose is written or rewritten by a person. Articles that
  used automated help keep `ai_assisted = 1` and the public article page shows
  the disclosure.

## 4. Sourcing and factual verification

- Every factual claim links its primary source: vendor page, filing, mailing
  list, repository, advisory, paper or spec sheet. Prefer primary over
  secondary; if only a secondary source exists, name it.
- Every published article carries a `## Sources` section containing live links.
- At least one `https://` source is required. Plain `http://` is allowed only
  when HTTPS is unavailable, and is recorded as a warning by the content audit.
- Quotations are verbatim and attributed in the same paragraph. Never invent,
  merge, tidy or paraphrase a quotation as though it were verbatim.
- Numbers keep their unit and context. Prices state what kind of price it is
  (launch MSRP, current retail, observed used price) and the date it was
  checked. If a price or fact was not re-verified, say so.
- Source access limits (paywall, truncated extract, stale cache) are recorded
  in the review; claims that depend on unreadable sources must be marked as
  reported by that source or removed.
- The `--evidence <file>` flag on the publish CLI enables the voice validators
  to check quotations and figures against the primary text that was read.

## 5. The editorial quality gate (`editorial-gate-1.0.0`)

`evaluateEditorialGate()` in `src/lib/editorial-gate.ts` is the single reusable
gate. It is pure and deterministic. It runs in:

- `scripts/publish-article.ts` (CLI publication and `--replace` updates);
- the admin article editor when the "Publish now" action is submitted
  (`src/routes/admin.ts`, via `validateArticle`);
- `scripts/audit-content.ts`, which runs the gate over every published
  non-demo article (`editorial.gate_failed`,
  `editorial.ai_published_without_human_review`);
- `src/lib/editorial-gate.test.ts`.

Errors block publication. Warnings are printed for the editor and do not block.

| Rule | Severity | What it checks |
| --- | --- | --- |
| Voice rules from `assessArticle()` (`voice-1.0.0`) | error/warn | Brand voice lint, banned phrases, missing/dropped sources, missing `## Sources`, quote attribution, figures against evidence, hands-on claims, missing angle, provisional score labelling |
| `gate.too-short` / `gate.too-few-words` / `gate.too-few-paragraphs` | error | Body under 1,200 characters, 180 words or three paragraphs |
| `gate.title-length` | error | Headline outside 15–120 characters |
| `gate.no-dek` / `gate.dek-length` | error | Missing standfirst, or outside 20–340 characters |
| `gate.angle-thin` | error | Editorial angle absent or under 12 characters |
| `gate.body-duplicates-title` | error | Body starts with a `#` heading that repeats the page headline |
| `gate.body-repeats-dek` | error | First paragraph repeats the standfirst word for word |
| `gate.placeholder-text` | error | `TODO`, `TBD`, `TBA`, `lorem ipsum` or an unfilled `[insert …]` bracket |
| `gate.draft-scaffold` | error | Automated draft banner or footer left in the body |
| `gate.clickbait` | error | Clickbait phrases in headline or standfirst |
| `gate.title-exclamation` | warning | Exclamation mark in the headline |
| `gate.no-sources` / `gate.no-sources-section` / `gate.empty-sources-section` | error | No https source, no `## Sources` heading, or a Sources section with no links |
| `gate.single-source` / `gate.single-host` | warning | All claims rest on one source, or all links share one host |
| `gate.repeated-sentence` / `gate.repeated-paragraph` | error | Duplicated sentence or paragraph (URLs excluded from sentence matching) |
| `gate.hands-on-claim` | error | First-person testing claim ("we tested", "we benchmarked") without a lab record |
| `gate.no-fact-checker` / `gate.no-reviewer` | error | Missing named fact-checker or named reviewing editor |
| `gate.no-review-record` | error | Automated/AI-assisted article has no recorded human review note |

The admin "Publish now" action records the signed-in editor as both fact-checker
and reviewing editor with the note `Admin editor publish by <name>`; the article
form also exposes the required editorial angle field. Separate fact-checker and
reviewer fields on the admin form are a future improvement.

To run the checks locally:

```bash
bun run typecheck
bun test src/lib/editorial-gate.test.ts
bun test src/lib/editorial-voice.test.ts src/lib/brand.test.ts
bun run audit:content
```

## 6. Publishing an article

### CLI (`scripts/publish-article.ts`)

```bash
bun run scripts/publish-article.ts \
  --file .data/articles/story.md \
  --slug my-story \
  --title "Headline" \
  --dek "Standfirst that adds to the headline" \
  --angle "One sentence on why this story matters" \
  --division daily_rot \
  --series straight-outta-github --series-order 3 \
  --author "The Rotten Potato Editorial Desk" \
  --source https://primary.example/report \
  --verify \
  --fact-checked-by "Checker name" \
  --reviewed-by "Reviewing editor" \
  --note "What was checked and changed" \
  --ai-assisted
```

Required by the CLI: `--file`, `--slug`, `--title`, `--angle`, `--verify`, a body
of at least 400 characters with an `https://` source, and every `--source` URL
present in the body. The file is normalised to LF line endings. Before writing,
the CLI runs `assessArticle()` and the full editorial gate and exits non-zero on
any error. On success it writes or updates the article (`--replace` updates an
existing slug), inserts an `article_revisions` row, records
`voice_status`/`voice_version`/`angle`/`fact_check_status`/`workflow_stage`, links
`--product` slugs, and writes an `article.publish` audit row that names the gate
version, fact-checker and reviewer. `--dry-run` runs the checks and exits before
writing.

### Admin editor

Editors can create or edit an article at `/admin/articles`, supply the
editorial angle, save a draft, submit for review, schedule, publish through the
gate, or retract. Every action is role-checked (`editor` or higher), CSRF- and
origin-checked, and audited. A published article stays published on a plain
save; only explicit actions change state.

## 7. Corrections, retractions and returning to draft

- **Correction note:** a factual correction gets a visible note with the date
  and what changed (`articles.correction_note`, rendered on the article page;
  the public `/corrections` page explains the policy). Serious corrections use
  neutral language with no jokes.
- **Score corrections:** a correction that would change a SpudScore triggers a
  recalculation from stored evidence and is logged; scores are never edited by
  hand.
- **Retraction:** `POST /admin/articles/:id/retract` requires a public reason.
  It sets `status = 'retracted'` and writes the reason to `correction_note` and
  the audit log. Retraction is the public way to pull a story.
- **Returning a draft to the queue:** pre-publication drafts can be saved as
  `draft` or `in_review`; weak automated drafts can be archived with a recorded
  reason (`scripts/archive-weak-drafts.ts`). There is no separate admin
  "unpublish to draft" button; pulling a live article uses retraction.
- A published article that fails the editorial gate is a hard content-audit
  failure (`editorial.gate_failed`) and must be fixed or retracted before release.
- **Cadence:** every published article is reviewed against its sources before
  publication and re-checked in editorial review passes; scores are re-verified
  against their stored review evidence (`scripts/verify-scores.ts`) and the
  content audit reports stale verifications. Factual corrections found later
  are applied with a correction note rather than silently rewritten.

## 8. Voice, headlines and structure

Follow `docs/BRAND_VOICE.md` and `docs/EDITORIAL_STYLE_GUIDE.md`:

- Sound like a knowledgeable, independent technology enthusiast who reads the
  document and respects the reader. Dry humour comes from facts. No generic
  AI-corporate filler, artificial enthusiasm, clickbait, filler intros or
  generic conclusions.
- The headline carries the news plus the angle; the standfirst adds what the
  headline could not say. The body must not repeat either as its opening.
- Every article gives the reader something useful they did not already know.
- British English outside product names and quotations; two em dashes per
  article maximum; banned marketing phrases are hard errors in the voice lint.
- The retired slogan "Digging beneath the hype." must never return.

## 9. Images and provenance

- Product photographs must come from a verified permitted source (manufacturer
  media with documented permission, appropriately licensed Wikimedia Commons or
  an approved press kit) or be supplied by the owner. Provenance (source URL,
  licence, attribution, reviewer, note) is stored in `product_media` and must be
  approved before display.
- Never generate fake photographs of real commercial products and never
  substitute a similar-looking product for the one being discussed. Where no
  legitimate image exists, the honest placeholder stays.
- Original diagrams and charts are labelled as original with credit, licence
  (CC BY 4.0) and the underlying data source. A chart's numbers must match the
  stored evidence or measured results.
- The approved mascot library and brand assets are preserved; alternative
  mascots or identities are not created.
- Article heroes record kind, credit, source URL and licence; the content audit
  fails a photograph, press image or screenshot without a source URL.

## 10. SpudScore and Potato Labs are separate

- A SpudScore is an **aggregation of independent, stored review evidence**
  (reviewer channel) plus, where real, community and lab channels. It is not
  original testing. Products without sufficient evidence stay `unrated`; one or
  two counted reviews give a `provisional` score, never a final verdict.
- Manufacturers cannot buy, influence or preview a score. Scores are recomputed
  from stored rows and verified (`score_verifications`).
- **Potato Labs** reports our own tests. Every result records hardware,
  operating system, software versions, command, configuration, date, raw log
  and limitations; results stay `preliminary` until an independent machine
  reproduces them. We never present a third-party benchmark as ours.
- A product page must keep the two channels visibly distinct.

## 11. AI disclosure and review record

- `articles.ai_assisted = 1` marks an article that used automated drafting or
  AI assistance. The public article page discloses the fact-check status, voice
  status and AI-assistance flag alongside publication and update dates.
- Articles published under v0.7.0 and later carry the gate result in the
  publication audit row and an `article_revisions` row written at review.
- The v0.7.0 review of the 41 previously published articles is recorded in
  `docs/EDITORIAL_REVIEW_070.md`; per-article verdicts are in
  `data/editorial-review/v0.7.0/reviews/`.

## 12. Escalation and owner sign-off

- **Editorial errors in a live article:** fix the primary source error, publish
  through the gate again if the body changes, add a correction note, and audit
  the change.
- **Legal, privacy or security concerns:** remove or retract first, then
  escalate to the owner. Never argue a complaint in public copy.
- **Scores:** any change to scoring maths or weights requires owner approval,
  a methodology version bump and re-verification of every scored product.
- **Series and brand rules:** changes to `docs/BRAND_VOICE.md`,
  `docs/EDITORIAL_STYLE_GUIDE.md` or this document are made first, then
  reflected in code and tests.
- **Publishing/retracting outside the normal flow:** owner-approved only.
- **AI-assisted verdict policy:** any automated draft proposed for publication
  must have a human reviewer, named fact-checker and review note recorded; the
  gate enforces this and must not be weakened to push copy out.

## 13. Versioning

- Gate version: `editorial-gate-1.0.0` (`GATE_VERSION` in
  `src/lib/editorial-gate.ts`). Change the version when a rule changes and
  update this file and the tests in the same change.
- Voice version: `voice-1.0.0` (`VOICE_VERSION` in
  `src/lib/editorial-voice.ts`).
- Brand version: `brand-1.0.0` (`docs/BRAND_VOICE.md`).
