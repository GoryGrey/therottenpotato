# Local AI benchmarks: investigation and portable procedure

**Status:** investigation and owner-run procedure only. No local AI measurement has been recorded, imported or published. This document does not claim any tokens-per-second number for any machine.

Potato Labs has four defined local-inference tests in `src/lib/labs.ts` (`ai.prompt_eval_tokens_per_s`, `ai.generation_tokens_per_s`, `ai.time_to_first_token_ms`, `ai.peak_vram_gb`). They are separate from third-party review aggregation and do not automatically change a SpudScore.

## What is safe and fair to run

The two machines not yet tested are:

- **KAMRUI AM02:** AMD Ryzen 7 3750H (4 cores, 8 threads), 16 GB RAM, Ubuntu, integrated Radeon Vega graphics with shared memory.
- **Dell laptop:** Intel Core i7-3520M (2 cores, 4 threads), 16 GB RAM, Intel HD Graphics 4000, operating system not yet recorded.

Neither machine has a CUDA-capable discrete GPU with dedicated VRAM. A reproducible first AI benchmark should therefore be **CPU-only with a small quantised GGUF model**, using a current build of `llama.cpp` and its `llama-bench` tool. No cloud API, paid service, account or proprietary runtime is required. A GPU-offloaded run would be a separate test on different hardware and must not be mixed into a CPU-only row.

Candidate models (choose one exact GGUF file per test and record its filename and SHA-256; do not switch files between runs):

| Model | Quantisation | Why it is a candidate | Rough role |
| --- | --- | --- | --- |
| Qwen2.5-0.5B-Instruct | `Q4_K_M` | Small enough to fit comfortably in 16 GB RAM on both machines; quick to download and load | Primary CPU baseline |
| Qwen2.5-1.5B-Instruct | `Q4_K_M` | Still fits easily; meaningfully heavier on the 2-core Dell | Optional second model |
| TinyLlama-1.1B-Chat | `Q4_K_M` | Widely available GGUF; useful as an independent small-model check | Optional second model |

Get the GGUF files from the model publisher's Hugging Face repository (for example the official Qwen GGUF repositories) or another source whose checksum you can verify. Record the exact repository, filename and SHA-256 in the raw log and results JSON. Do not use a random mirror or a re-quantised file with an unknown origin. The model licence and acceptable-use terms belong to the model publisher; check them before redistributing a model file (do not commit large model weights to this repository).

## What to measure

Use `llama-bench` from a recorded `llama.cpp` build. The exact flags depend on the installed version, so run `llama-bench --help` first and record the full command in the raw log. A representative CPU-only invocation is:

```bash
./build/bin/llama-bench \
  -m models/<model-file>.gguf \
  -p 512 \
  -n 128 \
  -t 4 \
  -ngl 0 \
  -r 3
```

- `-t` is the worker-thread count. Use the physical core count for the primary row (4 on the Ryzen 7 3750H, 2 on the Core i7-3520M). Do not compare a 4-thread row with an 8-thread or 2-thread row as if it were the same configuration.
- `-ngl 0` means no GPU layers. This is the CPU-only test. Do not submit a GPU-offloaded result under the same config.
- `-p 512` and `-n 128` are the recorded prompt and generation lengths. A different prompt or output length is a different test configuration.
- `-r 3` gives three repetitions. Use the median. Do one warm-up load/run that is not included in the reported number, then start the measured runs from the same model and runtime.
- If `llama-bench` cannot report time to first token, do **not** invent it. Measure it separately with the streaming client/runtime you record, or leave `ai.time_to_first_token_ms` absent.
- `ai.peak_vram_gb` is specifically peak GPU VRAM. For a CPU-only run, record peak RSS (for example with `/usr/bin/time -v`, `Maximum resident set size`) in the raw log and results notes. Only submit `ai.peak_vram_gb` if you actually measured GPU memory with a named tool.

Record the environment fields required by the catalogue. Set `gpu_layers` to `none` (or `0` as supported by the runtime) in every AI run's config, and record `gpu_vram_gb: 0` for these integrated/no-dedicated-VRAM machines, with the shared-memory fact in `gpu`. Add these extra config keys so a later reader can tell CPU-only runs apart:

```json
{
  "runtime_version": "llama.cpp build <commit/version>",
  "threads": "4",
  "prompt_tokens": "512",
  "output_tokens": "128",
  "model_sha256": "<64 hex chars>",
  "gpu_layers": "none",
  "peak_rss_mb": "<measured or omit>"
}
```

Keep the existing required keys (`runtime`, `model`, `quantisation`, `context_length`, `gpu_layers`, and `prompt_tokens` for time-to-first-token). The importer accepts additional lower-case config keys, and they are included in `config_key`, so a CPU-only config will not be treated as a reproduction of a different config.

## Importing safely

Follow the normal Potato Labs import path:

```bash
# Dry run first; nothing is written.
bun run scripts/import-lab-results.ts --file <path/to/ai-results.json>

# Import only when the owner chooses to publish.
bun run scripts/import-lab-results.ts --file <path/to/ai-results.json> --live
```

The first machine's rows are `preliminary`. Only a second independent machine with the same hardware identity, model file/checksum, quantisation, thread count, context and config promotes matching rows to `reproduced`. Keep raw logs under the results directory and follow `docs/POTATO_LABS.md` for the results-file format.

**Version note:** the runner's storage header identifies the new storage method as `labs-1.1.0`, but the web catalogue constant `PROCEDURE_VERSION` in `src/lib/labs.ts` is still `labs-1.0.0` in this workstream. Until a follow-up bumps that constant and the matching public copy, the importer stamps new rows with `procedure_version = labs-1.0.0`; record `runner_version` and the AI/storage method in `config` so the evidence stays unambiguous.

## Portable steps: KAMRUI AM02 (Ubuntu)

1. Use an owner-controlled account; no root is needed for the runner or inference.
2. Record the machine without hostnames or usernames: `lscpu`, `free -h`, `uname -r`, `lsblk -d -o NAME,MODEL,SIZE`, and the firmware version from `/sys/class/dmi/id/bios_version`. Use a neutral `machine_id` such as `kamrui-am02-unit-1`.
3. Install Rust with rustup from the official install page, clone this repository, then build the portable runner: `cd labs/bench-runner && cargo build --release`.
4. Run the baseline and storage tests from `labs/bench-runner/README.md`. On Linux, runner 1.1.0 defaults to `--cache-policy drop-if-supported`, which uses `posix_fadvise(POSIX_FADV_DONTNEED)` on the test file only (no root, no global cache drop). The log should show `cache_dropped=yes` and `rand4k_write_sync=each`. Record `read_cache_policy: "posix_fadvise_dontneed"` and `rand4k_write_sync: "each"` in the storage config.
5. Install build tools and a current `llama.cpp` build from its official repository (the owner runs the package installation; this session does not run `sudo`). Record the build commit/version. Download the chosen GGUF model to a user directory, verify its SHA-256, and run `llama-bench` with 4 threads as above.
6. Save every full log under `labs/bench-runner/raw/<stamp>/` or the results `raw/` folder. Do not fill in a results JSON until the actual numbers are in the logs.

## Portable steps: Dell laptop (Core i7-3520M)

1. Record the exact OS, kernel/build, firmware, CPU threads, RAM and storage device. Use a neutral `machine_id` such as `dell-i7-3520m-unit-1`. The OS is not yet confirmed for this machine.
2. On Linux/Ubuntu, use the KAMRUI steps with `-t 2` for CPU inference. Expect the 2-core Ivy Bridge to be much slower than the Ryzen 7 3750H; start with the 0.5B model. Run the optional 1.5B model only if the 0.5B run completes cleanly and time permits.
3. On Windows, runner 1.1.0 cannot drop the OS page cache portably; its storage log will show `cache_dropped=no cache_drop_backend=unsupported_os`. That is honest but it is a **cache-warm** read: record that in the storage config and do not compare it with a Linux cold-cache row without noting the difference. If a cold-cache storage comparison matters, run the storage test from an Ubuntu live USB (or a Linux install) and record that OS. The random 4K write test's default `--random-write-sync each` is available on Windows too (it flushes after every write inside the timer).
4. Install Rust/llama.cpp for the chosen OS from the official pages, record exact versions, verify the model SHA-256 and run `llama-bench` with 2 threads. Capture the raw logs the same way.

## Rules and limits

- **No fabricated results.** A missing row stays missing until a real log exists.
- **No cloud inference and no paid services.** Model downloads are plain file downloads; inference runs locally.
- **No overclocking, fan-profile changes or unstable settings.** Keep the machine on AC power and note whether it was idle. Ambient temperature and wall power are not measured unless a meter is recorded.
- **Do not run on a machine in active use.** Close other workloads; record swap state (`swapon --show`) and whether the model stayed resident in RAM. If the model swaps, note it and treat the result as a lower bound for that configuration.
- **Do not mix configurations.** Different quantisation, thread count, context length, prompt/output length, model checksum, OS or GPU offload means a different test.
- **Do not publish machine-identifying details.** Use neutral machine labels; keep hostnames, usernames, home paths, serial numbers and personal account names out of public results and raw logs.
- **Keep third-party reviews separate.** A review score or a manufacturer's AI claim is not a Potato Labs result.
