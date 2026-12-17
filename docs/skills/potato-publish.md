# potato-publish (skill definition)

This is the local reference copy of the native Freebuff skill `potato-publish`. It is registered in the account as of 16 December 2026. If the account skill is ever unavailable, this file holds the same standard.

- **Name:** `potato-publish`
- **Description:** Stage, validate and publish approved Rotten Potato content using the existing website infrastructure.

## Instructions

Use this skill to move approved Rotten Potato content from local records to the existing website. Read `ARCHITECTURE.md`, `docs/CONTENT_SYNC.md`, `docs/FREEBUFF_SITES.md`, `docs/EDITORIAL_STANDARDS.md`, `docs/EDITORIAL_AND_PRODUCTION_STANDARD.md` and `docs/STUDIO.md` first.

### 1. Source of truth and targets
- Local database: `.data/rottenpotato.db` (override with `DB_PATH`). It is the editorial source of truth.
- Public seed: `data/seed/public-content.json` plus `data/seed/public-media-manifest.json` (SHA-256 and bytes of published files under `public/media/`).
- Preview site: `therottenpotato-dg702w-preview.freebuff.site`, siteId `d9e61d98-54fc-4cb5-819b-2c1f34351c6f`, environment `preview`. Production is NOT deployed; never deploy or publish production without explicit owner approval.
- Preview deployment is itself blocked until the owner explicitly approves publication of the revised content. Stage locally first.
- The owner's ISP blocks `*.freebuff.site` locally. Local checks use Wrangler/workerd on `127.0.0.1`; the preview is updated through the Sites deploy tool and its bundled seed bootstrap (`AUTO_APPLY_PUBLIC_SEED=1`).

### 2. Stage content
1. Products/companies: edit `data/products.ts` and `data/companies.ts`; run `bun run db:seed` (keeps scores).
2. Lab results: `bun run scripts/import-lab-results.ts --file <results.json>` (dry run), then `--live`.
3. Review media: keep the full package under `reviews/<slug>/`. Put only optimised, approved assets under `public/media/reviews/<slug>/`; keep raw recordings and intermediate files out of the public bundle.
4. Articles: write Markdown with a `## Sources` section containing every source URL, then:
   `bun run scripts/publish-article.ts --file <md> --slug <slug> --title "<title>" --dek "<dek>" --division <daily_rot|deep_fried|fresh_spuds|labs> --angle "<one line>" --source <https url> --product <slug> --evidence <file> --verify [--ai-assisted --reviewed-by "<name>" --fact-checked-by "<name>" --note "<review note>"]`
   The gate (`editorial-gate-1.0.0` + `voice-1.0.0`) must pass. Never weaken the gate or bypass `--verify`.
5. Editorial identity: reviews use author `The Rotten Potato` (rendered as **By The Rotten Potato**). Set article-level research credit columns when applicable: `research_credit_name = 'Larity Labs'`, `research_credit_url = 'https://whatslari.com'` (renders **Research & testing by Larity Labs** with a clickable link). Keep `author_role` empty for a clean byline.
6. AI disclosure: `ai_assisted = 1` stays accurate in the record. The shared template default is unchanged for articles without an override. When an article needs a different accurate disclosure, set `articles.ai_disclosure` via `ensureArticleDisclosureSchema`; keep it short, neutral and factual (e.g. `AI-assisted research, testing and draft.`). Never publish a claim of human editing or human fact-checking that did not happen, and do not add an intrusive workflow explanation.
7. Schema: `ensureArticleDisclosureSchema` in `src/lib/article-disclosure.ts` adds `ai_disclosure`, `research_credit_name` and `research_credit_url`; it is called by content sync, public seed import and both article routes.

### 3. Validate before publishing
Run in order:
- `bun run verify` (typecheck + tests)
- `bun run audit:content`
- `bun run scores:audit`
- `bun run secrets:check`
- `bun run build`
- `bun run seed:public:export` (regenerate public seed and media manifest)
- `bun run sync:check` (validates seed, scores, media digests)
- `bun run smoke` or local dev server check of the changed pages.
- For video: verify every file with `ffprobe`, confirm duration matches `timeline.json` and narration timestamps, and check all factual numbers against the saved results JSON.

### 4. Stage for approval and publish
- Present the complete package for owner inspection: article, byline, research credit, charts, comparisons, review video, narration package, short-form and vertical videos, thumbnail, social images, promotional copy, skills and docs.
- Do not deploy to preview or production, and do not push to GitHub, until the owner explicitly approves.
- After approval, deploy with the Sites tool: `sites {action:"deploy", siteId:"d9e61d98-54fc-4cb5-819b-2c1f34351c6f", environment:"preview", manifestPath:"site.manifest.json", requestId:"<new id>"}`.
- Check `sites {action:"inspect", ...}` for published status and the last operation.
- Verify live pages externally with `read_url`.
- If the preview does not pick up new seed rows, confirm the bundled seed digest changed and the first request triggers the bootstrap; do not claim a direct CLI sync to the preview unless it actually succeeded.

### 5. Rules
- Never commit or print secrets. Never push to GitHub unless the owner asks. Never deploy production without explicit approval.
- Never fabricate data, scores, reviews or media. Keep `is_demo = 0` on real content.
- Record what was published, what was checked and what could not be checked.
