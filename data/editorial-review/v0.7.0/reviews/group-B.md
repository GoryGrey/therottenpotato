# Editorial review — group B (13 articles)

Reviewed 15 December 2026 against the live sources, the Rotten Potato database (read-only) and the voice rules in `docs/BRAND_VOICE.md` / `src/lib/editorial-voice.ts`.

**Verdicts:** 4 keep, 9 rewrite, 0 unpublish.

| # | Slug | Verdict | Headline | Key finding | Corrections |
| --- | --- | --- | --- | --- | --- |
| 1 | linux-7-4-rc6-holiday-merge-window | keep | Strong: news in the headline, date in the first sentence | All quotes, dates, subsystem list and schedule match Torvalds' post; Phoronix's AI framing is attributed | None |
| 2 | linux-kernel-security-fixes-500-percent-denominator | keep | Strong: number plus a demand to read it properly | Arithmetic, Mythos breakdown, LWN quotes and source status all verified; best investigation in the group | None |
| 3 | lvfs-three-million-firmware-updates-ai-crawlers | keep | Strong: the number and the cost | All post details verified; article correctly flags what Hughes does not say about the bot screen | None |
| 4 | unreal-engine-5-9-eula-source-conditions | keep | Strong: the promise and the catch | EULA announcement, change log, EULA text, AI-agent clause and refunds all verified | None |
| 5 | the-weekend-fry-up-2026-12-15 | rewrite | Good: clear and specific | Two summaries inaccurate: Mythos outcome and JetBrains renewal terms; Alpine GRUB note imprecise | Kernel item now says 20 needed attention (7 malicious-filesystem only), ten real fixes; JetBrains renewal clarified; GRUB wording fixed |
| 6 | worth-a-damn-raspberry-pi-5 | rewrite | Good: verdict plus reason | Body repeated title and dek as an H1; PCMag quote trimmed from Bottom Line; missing $80 launch price context | Removed duplicate heading/dek; exact PCMag wording; added $80 launch price; added link to mini PC piece |
| 7 | worth-a-damn-rtx-4060 | rewrite | Good: verdict plus the consensus angle | $299 presented as a price checked in Dec 2026 but the record holds it as launch MSRP, not re-verified retail; PC Gamer quote not found; body repeated title/dek | Reframed $299 as June 2023 launch MSRP; replaced PC Gamer quote with published verdict wording; completed TechSpot sentence; added mean reliability 73.5 |
| 8 | worth-a-damn-chatgpt-plus | rewrite | Good: the number and the caveat together | Threshold explanation contradicts provisional scores ('before it can carry any number at all'); CNET verdict was a paraphrase in quotation marks; body repeated title/dek | Corrected thresholds (1-2 = provisional, 0 = unrated, rated at ≥3 sources/≥55, reviewer-led at ≥65); used CNET's actual wording; noted Ziff Davis disclosure |
| 9 | cheap-shit-raspberry-pi-zero-2-w | rewrite | Good: price and product named | Official page does not mention a limited desktop (reviewers do); price verification stronger than the record (price date null); ZDNET wording; body repeated title/dek | Removed unsupported page claim; attributed tagline not receipt; quoted ZDNET accurately; removed duplicate heading/dek |
| 10 | cheap-shit-used-office-mini-pc | rewrite | Good: clear recommendation | ServeTheHome and Energy Star figures had no source links; Frigate warning confused AVX with AVX2 and crash reports; body repeated title/dek; dates loose | Added three source links; corrected Frigate/AVX paragraph; tighter dates; removed duplicate heading/dek |
| 11 | cheap-shit-self-hosted-replacements | rewrite | Good: price and promise | All money and software claims verified against How-To Geek, Jellyfin and project sites; body repeated title/dek | Removed duplicate heading/dek; added 3-2-1 backup caution; linked back to mini PC piece |
| 12 | corporate-compost-hp-dynamic-security | rewrite | Good: dry and specific | All HP quotes verbatim; court coverage, EPEAT piece and HP response figures verified; body repeated title/dek | Removed duplicate heading/dek; tightened opening; kept every quote |
| 13 | corporate-compost-adobe-cancellation-fee | rewrite | Good: number plus theme | FTC/DOJ/order/FAQ/Adobe/Reuters all verified; closing overstated ('court order saying so'); long DOJ quote lacked link in paragraph; former-customer benefit loose; body repeated title/dek | Softened closing; added DOJ link; clarified former-customer benefit (two months free access to one product, redeem by 31 Dec 2027); removed duplicate heading/dek |

## Most important factual errors found

1. **RTX 4060 price (worth-a-damn-rtx-4060).** The article says $299 was "checked on 15 December 2026". The database row is `price_kind = msrp_launch` with a note that it is the June 2023 launch MSRP and was *not* re-verified against current retail. Presenting a 2023 launch price as a current check is misleading for a buying decision.
2. **Scoring thresholds (worth-a-damn-chatgpt-plus).** The article claims a product needs three reviews at reliability 55 "before it can carry any number at all", which is false: one or two counted reviews produce a provisional number; zero counted reviews produce unrated. Fixed against `SCORING_METHODOLOGY.md`.
3. **Misquotation (worth-a-damn-chatgpt-plus).** The CNET "verdict" in quotation marks is a paraphrase; CNET's published summary differs. Replaced with the actual wording.
4. **Unsupported product-page claim (cheap-shit-raspberry-pi-zero-2-w).** The official page does not pitch the board as a limited desktop; that is the reviewers' framing.
5. **Mythos sequence (the-weekend-fry-up).** The summary says the 79 reports became 20 bugs after removing false positives and non-security issues; LWN reports 20 needed attention including seven malicious-filesystem-only issues, and the exercise ended in ten real fixes.
6. **Unverified quote (worth-a-damn-rtx-4060).** PC Gamer's "A good graphics card with the wrong name." was not found on the review; replaced with its actual verdict wording.
7. **AVX vs AVX2 (cheap-shit-used-office-mini-pc).** Frigate's TensorFlow Lite object detection requires AVX, not specifically AVX2; crash reports include segfaults and `Illegal instruction`.

## Repeated formatting defect

Eight of the nine rewrites (all except the Weekend Fry-Up) had bodies copied from Markdown drafts that begin with `# <title>` and repeat the standfirst, with CRLF line endings. On the public article page this duplicates the title and dek. Every rewrite removes the heading and standfirst and uses LF line endings.

## Proof needed / limits of this review

- WIRED's Zero 2 W review and Tom's Hardware's Zero 2 W verdict were paywalled or truncated on fetch; their quotes and scores are as recorded in the accepted review rows, not independently re-read in full.
- PC Gamer's 77/100 RTX 4060 score is recorded in the database; the fetched extract showed its verdict text but not the numeric widget.
- The FTC's June 2026 status report is a large PDF; the Adobe entry was found and matches (order entered 10 April 2026).
- Reuters and some review sites block full extraction; headline, date and the quoted sentence were verified from the fetched text or search cache.
