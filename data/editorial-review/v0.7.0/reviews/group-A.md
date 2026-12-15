# Group A editorial review — 14 published articles

Reviewed 15 December 2026 against the primary sources cited in each article. No database, code or public files were changed by this review.

**Verdicts:** 12 keep, 2 rewrite, 0 unpublish.

| Slug | Verdict | Headline quality | Key finding | Corrections / notes |
| --- | --- | --- | --- | --- |
| vramshare-cross-vendor-vram-sharing | keep | Strong: news plus the right sceptical frame | Claims verified across Tom's Hardware, Chip Dispatch and the GitHub API. Honest about the single unreproduced training run. | Low: Sources names a 10 Dec announcement with no link; add the repository and verify/drop the date. |
| solidigm-2-5tb-plc-nand-isscc | keep | Strong: number plus missing endurance | Matches ISSCC 2027 advance program and coverage: 2.5 Tb, 240 layers, 5 bits/cell, 31 Gb/mm², ~83 mm² estimate, endurance not disclosed. | Low: Kioxia/SanDisk 2 Tb is per die/device, not "per package". |
| haiku-llm-bug-reports | keep | Good: accurate and pointed | Report and Phoronix check out; policy explained correctly (finding yes, LLM prose no). | Low: opening blurs LLM-generated reports with LLM-discovered bugs; name waddlesplash. |
| brcmax-broadcom-wifi6-linux-driver | **rewrite** | Good, but the body has a factual error | ASUS RT-AX56U uses BCM6755, not BCM47622; the RFC targets the BCM47622 family. The required firmware blob cannot be shared by the author. | High: fix board chip. High: add firmware blob limitation and Broadcom question. Medium: add author's own TCP throughput and label it as his test. |
| open-iov-rs-geforce-3090-four-vms | keep | Strong: outcome plus caveat | Every figure verifies against Tom's Hardware, ComputerBase, the production guide and Chip Dispatch. | Low: "a third slower" should be "a third less"; confirm "Shared Hardware path" phrase; add repo link. |
| alpine-3-25-linux-7-3-postgresql-16 | keep | Clear and specific | Release facts, versions, PostgreSQL 19/16, GRUB step and /usr warning all verified. | Low: "large share of small container images" is unsourced; article reads like a release-note summary but is useful. |
| ublock-origin-drops-webassembly | keep | Good: specific and low-key | Commit (+1/-40, 5 files, three reasons, exact paths) verified; GitHub API confirms 1.77.5rc1 includes it. | Low: first sentence could say "removes its own WebAssembly code" to avoid misreading; 40 deletions not "40-line deletion". |
| nist-oran-testbed-1-81-interoperability | keep | Vague ("learns to share") | Release details and tutorial verified; correctly says NIST certifies no vendor. | Low: mostly restates the NIST post; could add the tutorial's own results/limitations. |
| arm-declares-iso-5230-conformance | keep | Clear, appropriately plain | Blog post, author, quote and two limits verified. | Low: "backed" should be "announced conformance with" the 2019 OpenChain spec. |
| linux-foundation-takes-over-scarf | keep | Clear | Asset transfer, quotes, privacy mechanics and opt-outs all verified. | Low: Avi Press quote punctuation changed (comma to full stop); words are verbatim. |
| jetbrains-price-increase-february-2027 | keep | Clear and practical | Announcement, renewal mechanics and example verified; correctly avoids inventing a percentage. | Low: Black Friday offer ran 25 Nov to 2 Dec, not only on 25 Nov. |
| wordfence-premium-199-december-2026 | keep | Slightly ambiguous ("sharpen the pitch") | Prices, tiers, legacy 40%, early renewal and free plugin confirmed; threat rationale correctly labelled vendor argument. | Low: headline could be read as attackers sharpening their pitch; optional headline tweak. |
| swupdate-2026-12-mender-signature-fixes | **rewrite** | Accurate on features, wrong on security | Release facts verify, but all three flaws are called "signature flaws" with no severity. One is a Critical (9.2) GPG trust check bypass allowing code execution as root; one is a High (8.7) signer-name bypass; one is a High pre-authentication double free (DoS, potential code execution on musl). | High: correct labels and severity. Medium: state affected configurations. Low: Mongoose 7.24 omitted. |
| hugging-face-state-of-open-source-fall-2026 | keep | Strong: puts the number in the headline | All figures verified against the report and DeepSWE leaderboard, including agent-tagged one-in-seven and Spaces 3,000→6,500 claims. | Low: name AI World's Composite Leaderboard as the source of the two-to-five-month figure. |

## Most important factual errors found

1. **BRCMAX** — the ASUS RT-AX56U does not use BCM47622 silicon; the RFC author states he uses the BCM6755 in that board. The article also omits that the required firmware file (`brcm/bcm47622-d11.bin`) cannot be shared by the author.
2. **SWUpdate** — the GPG advisory is Critical (CVSS 9.2, arbitrary code execution as root via an untrusted certificate), not just a "signature flaw". The signer-name double free is a pre-authentication denial-of-service bug, not a signature bypass. No severity or affected configuration was given.

## Sources that could not be verified

None of the cited source URLs failed or contradicted the article. Two notes:

- The Tom's Hardware VRAMShare page returned only a short excerpt to the fetcher; its core claims were confirmed through search snippets plus the independent Chip Dispatch report and the project's GitHub repository.
- The uBlock releases HTML page returned a stale listing without 1.77.5rc1; the GitHub Releases API confirmed tag 1.77.5rc1 exists (prerelease, published 14 December 2026) and includes commit c94e504.

## Rewrites produced

- `data/editorial-review/v0.7.0/reviews/brcmax-broadcom-wifi6-linux-driver.body.md`
- `data/editorial-review/v0.7.0/reviews/swupdate-2026-12-mender-signature-fixes.body.md`

Both rewrite bodies use only facts from the cited primary sources, retain every source URL, add the `## Sources` section, and avoid banned phrases and unsupported first-person testing claims.
