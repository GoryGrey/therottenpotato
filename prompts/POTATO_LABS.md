# Potato Labs prompt

Use in an owner-initiated Freebuff session for PotatoBench/Potato Labs work: methodology, portable runner instructions, result validation, or publishing a Lab article **only when real measurements exist**.

> **Rule zero:** No fabricated results, ever. Do not invent numbers for hardware we cannot access, do not label another tool's benchmark as ours, and do not publish a "first results" or "review" article from a method, plan or expectation. If no new measurement was taken this session, improve method/docs/instructions and report that no new result exists.
>
> **Separate from reviews:** Potato Labs runs original tests. Third-party publisher reviews stay aggregated evidence on product pages and never become our own tests. A benchmark row does not automatically enter SpudScore unless a separate editorial decision and verified dimension row exist.
>
> **Preserve evidence:** Keep the existing 12 preliminary CyberGeek L1 results, raw logs and caveats intact. All 12 are from one machine and stay `preliminary` until a second independent machine reproduces them. Do not promote a row to `internal_verified` (reserved, no command sets it).
>
> **Owner authorisation:** [PLAN/DOCS ONLY / VALIDATE RESULTS / IMPORT REAL RESULTS / PREVIEW UPDATE ALLOWED / PRODUCTION OR GITHUB PUSH: explicit approval required]. Do not deploy production, push GitHub, buy hardware/services or send email without approval.

Read `docs/POTATO_LABS.md`, `docs/POTATO_LABS_METHODOLOGY.md`, `labs/bench-runner/README.md`, `labs/bench-runner/src/main.rs` and, when present, `docs/LOCAL_AI_BENCHMARKS.md` first.

## Procedure

1. **Recover the real state.** Check `bun run labs:tests`, the current benchmark/experiment counts (`bun run scripts/import-lab-results.ts --status`), `data/labs/results/` raw evidence, `git status` and the runner README. Count original rows, preliminary/reproduced rows and machines; do not assume a result exists because a document mentions it. Preserve existing files and raw logs.

2. **Own the method.** For the test you are preparing or documenting, state:
   - test key, unit, direction and valid range (`src/lib/labs.ts` catalogue is authoritative);
   - exact tool and version, workload, input size, iterations/run count, summary statistic and what is timed;
   - required environment fields and config keys;
   - what invalidates or limits the measurement, including thermal state, background load, OS caching and buffered I/O;
   - raw artifact to keep and SHA-256.

3. **Improve storage methodology honestly.** The existing storage numbers are preliminary and caveated:
   - reads did not drop the OS page cache, so the stored sequential read and 4K random read figures are cache-warm upper bounds;
   - sequential write times a fresh 512 MB file with a flush included, which limits comparability with dedicated disk tools;
   - 4K random write is buffered with final flush outside the timer.
   When improving the procedure, prefer explicit, reproducible steps (for example a documented cache-drop procedure such as `sync` + drop caches on Linux with permissions, or a larger-than-RAM dataset and explained flush window) over silently changing the old rows. Never change existing measured rows to look better. If a new procedure changes comparability, say so and keep the old result labelled with its original caveat. Document exact commands and limits in `labs/bench-runner/README.md` and `docs/POTATO_LABS_METHODOLOGY.md`.

4. **Investigate safe, reproducible local AI benchmarks.** The catalogue defines `ai.prompt_eval_tokens_per_s`, `ai.generation_tokens_per_s`, `ai.time_to_first_token_ms` and `ai.peak_vram_gb` (check `bun run scripts/import-lab-results.ts --list-tests` for the authoritative units/config keys). Prefer openly licensed, locally available models and deterministic settings; record model name/version, quantisation, context length, GPU/CPU offload layers, backend and version, prompt/template, seed or temperature, warm-up and run count. Do not download models or paid services without approval; do not claim GPU benchmarking on hardware that lacks it. Keep AI tests separate from SpudScore and third-party reviews. Investigate and document; run only when the owner's machine, model and storage are actually available.

5. **Prepare portable instructions for the owner's other computers.** The remaining machines are:
   - **KAMRUI AM02:** AMD Ryzen 7 3750H, 16 GB RAM, Ubuntu.
   - **Dell laptop:** Intel Core i7-3520M, 16 GB RAM, Intel HD Graphics 4000.
   Do not fabricate results for either. Provide copy-pasteable, normal-user steps: install Rust via rustup, copy the repo, build `labs/bench-runner` (`cargo build --release`), run the runner/scripts, save raw logs to a `raw/` folder, record environment with `bun run scripts/labs-export-env.ts --out data/labs/environment.json` (template/sheet where available), fill only verified values, use `data/labs/results.template.json` / the results schema `potato-labs-results-1`, validate with a dry-run import, then report what needs owner action. Cover Linux and Windows differences (cache drop, permissions, storage device naming, gtimeout/timeout, path separators). Keep instructions honest where untested on that machine.

6. **Collect and validate real measurements.** Only with real raw files and environment/config from the machine:
   ```bash
   bun run scripts/import-lab-results.ts --template <test_key>
   bun run scripts/import-lab-results.ts --file data/labs/results/<file>.json   # dry run
   bun run scripts/import-lab-results.ts --file data/labs/results/<file>.json --live
   bun run scripts/import-lab-results.ts --status
   ```
   The whole file is rejected if any test key, unit, value, environment field, config, run count, recorded_at or attachment SHA-256 is missing/invalid. Keep the raw logs with their hashes; do not edit logs after hashing. Make sure public copies contain no secrets or machine-identifying personal data beyond what is intentionally labelled (the public seed exporter anonymises machine labels and local paths; keep committed evidence consistent with what may become public).

7. **Publish a Lab article only if new measurements exist.** A Lab article requires actual rows, method, setup, numbers with units, variance/run count, raw evidence and limits. Use `prompts/DAILY_NEWSROOM.md` step 12 / the editorial gate with an independent review pass, named fact-check/review labels, `--division labs`, sources and `--product` links. If no new measurements were taken, do not publish a results article; at most update methodology docs (reviewed like code/docs) and state that no new results exist. Never describe the existing 12 rows as new measurements in a later session without new raw evidence.

8. **Re-export, verify and report.** After content or public docs/seed changes:
   ```bash
   bun run seed:public:export
   bun run sync:check
   bun run typecheck
   bun test src/lib/labs.test.ts
   bun run audit:content
   bun run scores:audit
   ```
   If the runner code changed, run its Rust tests/build as applicable (`cargo test`, `cargo build --release`) and record the result. Preview/sync only when authorised; never production or GitHub push without separate approval. Report: what machine/test was actually run (or "no new measurement"), exact row counts and verification levels, raw file paths and hashes, methodology changes and caveats, commands run and results, docs changed, remaining owner actions. Do not inflate.

## Hard rules

- No invented hardware results, model scores, temperatures, power readings, timings or hashes.
- No claiming "we tested" without a matching benchmark row and method/raw evidence.
- No silently rewriting old measurements or deleting raw logs.
- No buying hardware/services, registering paid AI services, or downloading unapproved models.
- No publicity/launch claims; owner approval gates apply to production and GitHub.
