# Editorial review — group C (project profiles, Straight Outta GitHub, The Potato Patch, What the Spud?!)

Reviewed: 15 December 2026. Scope: 14 published articles. Method: read each full body, opened
every cited URL, checked GitHub repositories and releases through the API, and compared each
factual claim and quotation with the source.

## Outcome

| Verdict | Count | Slugs |
| --- | --- | --- |
| keep | 11 | ladybird, powermove, forge, roundhouse, crab, dusk-os, uxn, bibites, edible-tensegrity-robot, gboard, sugar-powder-watch |
| rewrite | 3 | fresh-spuds-mnt-reform-next, fresh-spuds-retros-deck-picocalc, openkumite-fighting-game-engine-own-discs |
| unpublish | 0 | — |

No fabricated sources, invented quotations or fake hands-on claims were found. All 14 articles
disclose where The Rotten Potato has not tested the subject, and the two benchmark-heavy pieces
(Powermove, Forge) label developer figures correctly.

## Most important findings

1. **Retros Deck (high, factual).** The article said revisionpc.com is the home of a broader
   "Retros toolchain, including Retros Shell and a BASIC implementation". The page does not say
   that. It lists Retros Deck (PicoCalc & Web) with a feature line that includes BASIC, and a
   Quarx game credited to David Murray. Rewrite removes the unsupported claim and attributes
   BASIC to the project site.
2. **OpenKumite (high, stale status).** The article describes release v0.9.1 (14 Dec 2026),
   where Tekken Tag Tournament and Tekken 4 were beta. Release v0.9.2 shipped on 15 Dec 2026 at
   05:19 UTC, about two hours after publication, and lists both as full games. Rewrite updates
   the status table, adds the v0.9.2 release link and replaces volatile star/issue counts.
3. **MNT Reform Next (medium, missing caveat).** All facts check out, but the piece left out the
   caveat reported by its own source: the Firefly iCore-3588Q module on the RCORE board is not
   open; only MNT's adapter board is. Rewrite adds that limit and tightens repeating lines.
4. **Forge / Roundhouse (low, volatile figures).** Open-issue and star counts moved between the
   author's read and this recheck (Forge 34 -> 29 API open items; Roundhouse 572/393 ->
   573/381). Both were time-stamped and are not treated as errors.
5. **Gboard (low).** "Removes the need for a Shift key" is an inference from the blog's direct
   upper/lower input claim; not stated verbatim. Not worth a rewrite.

## Per article

| Slug | Verdict | Headline | Key finding | Corrections |
| --- | --- | --- | --- | --- |
| fresh-spuds-ladybird-alpha | keep | Strong: news plus independence angle | Quotes and November update details all match primary posts; Windows absence stated | none |
| fresh-spuds-mnt-reform-next | rewrite | Strong, accurate | Missing caveat: Firefly SoM is not open; only the RCORE adapter board is | Added caveat; named base 16GB/256GB spec; tightened repeats |
| fresh-spuds-retros-deck-picocalc | rewrite | Strong, specific | "Retros Shell" and "broader toolchain" claim unsupported by revisionpc.com | Replaced with what the site actually lists; BASIC attributed to site |
| powermove-video-editor-extensions-agent | keep | Strong, clear | Kernel, pricing, sandbox and developer benchmarks all confirmed; limits honest | none |
| forge-rust-compiler-backend-without-llvm | keep | Strong, plain | 0.955x/0.964x, 72s/89MB vs 232MB and fallback details confirmed | none |
| roundhouse-rails-inferred-and-transpiled | keep | Accurate, a little long | Inference, emitters, Spinel and conformance oracle confirmed; microbenchmark qualified | none |
| crab-git-large-files-own-bucket | keep | Good, concrete | Filter driver, safety guarantees and limitations match the CLI docs | none |
| openkumite-fighting-game-engine-own-discs | rewrite | Good, clear | v0.9.2 promoted Tekken Tag Tournament and Tekken 4 to full games after publication | Updated status; removed volatile counts; added room details and v0.9.2 release |
| dusk-os-forth-operating-system | keep | Evocative, accurate | All status claims confirmed; https cert is *.user.fm, so http links are deliberate | none |
| uxn-hundred-rabbits-personal-computer | keep | Strong, specific | 64KB, 32 opcodes, ~100 lines C89, tools and origin story confirmed; licence file returns HTTP 418 | none |
| bibites-digital-life-simulation | keep | Plain but clear | Developer, date, price and community tools confirmed; promotional claims labelled | none |
| edible-tensegrity-robot-nature-communications | keep | Funny and accurate | All paper figures confirmed: 54.1%, 4 cm/s, 16 cm, 1.6 m, 1,075 calories, mice trial | none |
| google-gboard-conveyor-belt-keyboard | keep | Good, concrete | Components, 116 keys, two editions and "not an official Google product" confirmed | none |
| sugar-powder-watch-strange-inventions | keep | Clear and honest | Maker, video, shop product and unknowns confirmed; no invented details | none |

## Files written

- `<slug>.json` for all 14 slugs (verdict, checks, issues, corrections).
- `<slug>.body.md` for the three rewrites only:
  - `data/editorial-review/v0.7.0/reviews/fresh-spuds-mnt-reform-next.body.md`
  - `data/editorial-review/v0.7.0/reviews/fresh-spuds-retros-deck-picocalc.body.md`
  - `data/editorial-review/v0.7.0/reviews/openkumite-fighting-game-engine-own-discs.body.md`
