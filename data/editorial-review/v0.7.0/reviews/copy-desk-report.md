# Copy-desk pass — 27 'keep' articles (v0.7.0 editorial review)

Copy desk: applied the recorded low-severity corrections from the per-article review JSONs, stripped duplicated leading H1 headings, normalised CRLF line endings, and wrote the canonical body for every 'keep' article to `data/editorial-review/v0.7.0/reviews/<slug>.body.md`.

Validation: `the internal QA gate helper (not copied; gate source in src/lib/editorial-gate.ts)` — 27 of 27 bodies pass `evaluateEditorialGate` (`editorial-gate-1.0.0`) with `ok: true` (warnings only: 3 `gate.single-source`, 3 `gate.single-host`, none blocking).

## Per-article result

- `alpine-3-25-linux-7-3-postgresql-16`: reworded unsupported "large share" market claim to "widely used for small containers, routers, appliances and virtual machines".
- `arm-declares-iso-5230-conformance`: "Arm backed the earlier OpenChain specification" → "Arm announced conformance with the earlier OpenChain specification" (ISO/IEC wording in the next clause).
- `bibites-digital-life-simulation`: completed the site's promotional claim list to "researchers, scientists, students and viewers" (still labelled promotional, unchecked).
- `crab-git-large-files-own-bucket`: no text change (canonical body recorded).
- `dusk-os-forth-operating-system`: no text change (canonical body recorded).
- `edible-tensegrity-robot-nature-communications`: no text change (canonical body recorded; headline simplification left as accepted).
- `forge-rust-compiler-backend-without-llvm`: prebuilt host list clarified — macOS on Intel supported from source, no prebuilt release.
- `fresh-spuds-ladybird-alpha`: removed duplicated H1; normalised CRLF; removed opening paragraph that repeated the standfirst; smoothed the three-beat "That it…" closing.
- `google-gboard-conveyor-belt-keyboard`: removed the unsupported Shift-key inference; the blog says upper/lower case can be typed directly and does not mention a Shift key.
- `haiku-llm-bug-reports`: opening now says bug reports for issues *found by* LLMs and AI agents; named the report author waddlesplash in both places.
- `hugging-face-state-of-open-source-fall-2026`: attributed the two-to-five-month gap to AI World's Composite Leaderboard.
- `jetbrains-price-increase-february-2027`: Black Friday offer period corrected to 25 November – 2 December, overlapping the price announcement.
- `linux-7-4-rc6-holiday-merge-window`: no text change (canonical body recorded).
- `linux-foundation-takes-over-scarf`: Avi Press's quotation converted to an accurate mixed quote ("taboo in open source") without a clipped comma.
- `linux-kernel-security-fixes-500-percent-denominator`: no text change (canonical body recorded).
- `lvfs-three-million-firmware-updates-ai-crawlers`: no text change (canonical body recorded).
- `nist-oran-testbed-1-81-interoperability`: added the tutorial's own result/limitation (Duranta CU + OCUDU DUs showed F1-U data but no end-to-end ping replies due to the N3 uplink limitation); headline clarified in JSON to "NIST's testbed tools add cross-project Open RAN interoperability checks".
- `open-iov-rs-geforce-3090-four-vms`: removed unconfirmed "Shared Hardware path" wording; "about a third slower" → "about a third less throughput"; canonical repository link `https://github.com/luke/open-iov-rs` added and production-guide link updated to the canonical repo.
- `powermove-video-editor-extensions-agent`: no text change (canonical body recorded).
- `roundhouse-rails-inferred-and-transpiled`: no text change (canonical body recorded; volatile star/issue counts are already time-stamped).
- `solidigm-2-5tb-plc-nand-isscc`: Kioxia/SanDisk "2 Tb per package" → "2 Tb per die" (Tom's Hardware says 2 Tb device; the 20% per-package claim is the source's own wording).
- `sugar-powder-watch-strange-inventions`: no text change (canonical body recorded).
- `ublock-origin-drops-webassembly`: first sentence now "uBlock Origin is removing its own WebAssembly code."; JSON standfirst says "40-deletion commit" (exact count from the commit).
- `unreal-engine-5-9-eula-source-conditions`: no body text change; JSON standfirst now says "claims a licence to changes you publish in source form" (matches the EULA clause and the body).
- `uxn-hundred-rabbits-personal-computer`: no text change (canonical body recorded).
- `vramshare-cross-vendor-vram-sharing`: normalised CRLF; replaced the unlinked/unverified "10 December announcement" source bullet with the VRAMShare repository link, creation date 25 Nov 2026 and commits through 14 Dec 2026 (verified via GitHub API).
- `wordfence-premium-199-december-2026`: body unchanged; JSON headline clarified to "Wordfence Premium goes to $199, and legacy plans jump 40%".

## Could not verify / left as noted

- `linux-kernel-security-fixes-500-percent-denominator`: exact Mastodon post date rests on Phoronix coverage (recorded as low in the review).
- `roundhouse-rails-inferred-and-transpiled` and `forge-rust-compiler-backend-without-llvm`: GitHub star/issue counts are point-in-time and time-stamped.
- `dusk-os-forth-operating-system`: the `http://` source links are deliberate (HTTPS certificate does not cover them); kept.
- No review-suggested correction was left unapplied; two optional cosmetic suggestions (edible-robot headline nuance, alpine paragraph-order rewrite) were left as accepted low notes.

## Gate resolution

- Initial gate run on originals: 1 failure (`fresh-spuds-ladybird-alpha`, `gate.body-duplicates-title`).
- During the pass the same article then flagged `gate.body-repeats-dek`; fixed by removing the standfirst paragraph from the body.
- All 27 pass; no gate rules were weakened.
