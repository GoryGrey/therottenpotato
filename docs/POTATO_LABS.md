# Potato Labs

**Status:** first real results imported. `benchmarks` holds 12 non-demo rows from one machine, the CyberGeek Nano L1 (AMD Ryzen 7 5700U, 32 GB DDR4-3200, Windows 11 Pro). Every row is `preliminary`, every row has a raw log attachment with a recorded SHA-256, and no row counts towards a SpudScore. Two planned experiments remain planned. No other machine has results yet.

## What exists

| Piece | Where |
| --- | --- |
| Test catalogue, environment schema, validation | `src/lib/labs.ts` (procedure `labs-1.0.0`) |
| Import, attachment handling, verification logic | `src/lib/labs-import.ts` |
| CLI: list tests, print a template, import results, check status | `scripts/import-lab-results.ts` |
| Portable benchmark runner (dependency-free Rust) | `labs/bench-runner/` |
| Real results and raw logs | `data/labs/results/cybergeek-l1-2026-12-15.json`, `data/labs/results/raw/cybergeek-l1-2026-12-15/` |
| Blank environment sheet for the owner's machine | `scripts/labs-export-env.ts` |
| Public pages: `/labs`, `/labs/how-it-works`, `/labs/:slug` | `src/preview/ref/labs.ts` |
| Blank starter files (no numbers) | `data/labs/` |
| Tests | `src/lib/labs.test.ts` |

The public `/labs` page reads the real counts from the database: 12 original benchmark rows and 3 experiments, two of them still planned. The completed experiment is `/labs/cybergeek-l1-platform-baseline-2026-12` and lists every measured row with its raw-log path, run count and preliminary label. First published articles: `/article/potato-labs-cybergeek-l1-first-benchmarks` and `/article/potato-labs-portable-runner-method-and-limits`.

## Test catalogue

Seven categories, 29 tests. Each test fixes the unit, direction, required environment, required configuration keys, procedure, what counts as a valid run and its caveats.

| Category | Tests |
| --- | --- |
| CPU benchmarks | Cinebench 2024 multi/single, Geekbench 6 single/multi, 7-Zip MIPS, kernel or project build time, SHA-256 single-thread and all-thread throughput |
| Memory benchmarks | STREAM Copy, STREAM Triad, pointer-chase latency |
| Storage benchmarks | Sequential read, sequential write, random 4K read IOPS, random 4K write IOPS |
| Local AI inference | Prompt evaluation tokens/s, generation tokens/s, time to first token, peak memory use |
| Software performance | Project build time, application cold start, rendered workload frame rate, gzip compression and decompression throughput |
| Power consumption | Idle watts, sustained load watts, energy per completed task |
| System behaviour and specifications | Cold boot seconds, suspend/resume seconds |

System specifications are recorded in the environment block, not as a benchmark row. `bun run scripts/labs-export-env.ts` prints a blank sheet and fills only what Node can detect (CPU model, logical threads, RAM size, OS, kernel). Everything else stays `null` for the owner.

## Environment every run records

Required: `machine_id`, `cpu`, `cpu_cores`, `cpu_threads`, `ram_gb`, `ram_type`, `ram_speed_mt`, `gpu`, `gpu_driver`, `os`, `kernel`, `firmware`, `storage_device`, `software_versions`, `thermal_note`.

Optional in general: `gpu_vram_gb`, `power_meter`, `ambient_c`. Power tests require `power_meter`; AI inference tests require `gpu_vram_gb`.

Config always requires `tool` and `tool_version` plus the keys listed for that test (for example model, quantisation, context length and GPU layers for AI inference).

## Results file format

Schema: `potato-labs-results-1`.

```json
{
  "schema": "potato-labs-results-1",
  "submitted_by": "owner label",
  "runs": [
    {
      "test_key": "cpu.7zip_mips",
      "product_slug": "raspberry-pi-5-8gb",
      "experiment_slug": null,
      "value": 1234.5,
      "unit": "MIPS",
      "recorded_at": "2026-12-15T10:00:00Z",
      "run_count": 3,
      "environment": { "machine_id": "...", "cpu": "...", "...": "..." },
      "config": { "tool": "7-Zip", "tool_version": "24.09", "threads": "all" },
      "raw_attachment": { "path": "logs/7zip.txt", "media_type": "text/plain", "sha256": "optional 64 hex chars" },
      "notes": null
    }
  ]
}
```

`raw_attachment.path` resolves relative to the results file. The importer reads the file, computes SHA-256 (and checks any declared digest), and on a live import copies it to `.data/labs/raw/<run-id>/<file>`. Maximum 25 MB. The raw directory can be changed with `LABS_RAW_DIR`.

## Commands

```bash
# See every test, its unit and its label
bun run scripts/import-lab-results.ts --list-tests

# Print a blank template for one test (no example numbers)
bun run scripts/import-lab-results.ts --template cpu.cinebench_2024_multi

# Collect a blank environment sheet on the owner's machine
bun run scripts/labs-export-env.ts --out data/labs/environment.json

# Validate a results file (dry run; nothing written)
bun run scripts/import-lab-results.ts --file data/labs/results.json

# Import for real
bun run scripts/import-lab-results.ts --file data/labs/results.json --live

# Counts from the database
bun run scripts/import-lab-results.ts --status
```

Suggested `package.json` scripts (not added by this workstream):

```json
"labs:tests": "bun run scripts/import-lab-results.ts --list-tests",
"labs:import": "bun run scripts/import-lab-results.ts",
"labs:env": "bun run scripts/labs-export-env.ts"
```

## Validation and failure behaviour

The whole file is validated before any write. A file is rejected as a whole if any run has:

- an unknown `test_key`, or a `product_slug` or `experiment_slug` that is not in the catalogue (non-demo rows only);
- a missing or wrong `unit` (units are fixed per test);
- a value that is not a finite positive number;
- a missing required environment or config field, an unknown environment key or a placeholder (`TODO`, `TBD`, `example`, `...`);
- a missing or invalid `recorded_at`, or one in the future;
- a missing `run_count` (whole number, 1–1000);
- a missing, empty, too large or hash-mismatched raw attachment;
- two identical runs in the same file.

Dry run is the default. `--live` is required to write rows or copy attachments.

## Verification levels (honest by construction)

| Level | Meaning | Counted in SpudScore Labs channel? |
| --- | --- | --- |
| `preliminary` | One machine submitted the result. Default for every import. | No |
| `reproduced` | A second submission has the same product, test, config and hardware identity from a different `machine_id`. Both matching rows are marked `reproduced`. | Yes, if it is a `dim:` dimension row |
| `internal_verified` | An editor walked the raw log and a repeated run. **No command sets this.** | Yes |
| `third_party_reported` | Somebody else's number. | No |
| `failed` | The run did not complete. | No |

Imported raw tests use keys such as `cpu.cinebench_2024_multi`, not `dim:...`, so they do not enter the score channel automatically. Turning a validated result into a scoring dimension is a separate editorial decision. The scoring mathematics (`src/lib/spudscore.ts`) was not changed.

A reproduction requires the same hardware identity (CPU, cores, threads, RAM, GPU, OS, kernel, firmware, storage device) from a different machine label. A different GPU is a different test. The same machine on another day stays `preliminary`.

## Import idempotency

Each run has a stable `lab_run_id` derived from the test, product, value, unit, recorded time, environment, config and machine label. A second import of the same file finds the same id and writes nothing. A unique partial index on `lab_run_id` backs this up.

## Schema additions

Additive ALTERs on `benchmarks` (`ensureLabsSchema` in `src/lib/labs.ts`): `lab_run_id`, `environment_json`, `config_key`, `hardware_key`, `machine_id`, `procedure_version`, `run_count`, `submitted_by`, `attachment_path`, `attachment_sha256`, `attachment_media_type`, `notes`. Existing rows are untouched.

## The first real results (15 December 2026)

The CyberGeek Nano L1 run is recorded in `data/labs/results/cybergeek-l1-2026-12-15.json`. All twelve medians were imported with `scripts/import-lab-results.ts --live` as `preliminary`; a repeated dry run reported 12 duplicates and 0 new rows. Raw logs are committed in `data/labs/results/raw/cybergeek-l1-2026-12-15/` (the 7 per-test logs plus `info.log`, the runner's environment output) and copied to `.data/labs/raw/<run-id>/` with SHA-256 hashes during import. The public experiment page shows only the archived file name and digest prefix, not the local import path.

| Test | Median | Unit | Runs |
| --- | --- | --- | --- |
| `memory.stream_copy_gbs` | 12.718 | GB/s | 5 |
| `memory.stream_triad_gbs` | 15.952 | GB/s | 5 |
| `memory.latency_ns` | 112.446 | ns | 5 |
| `cpu.sha256_single_mb_s` | 275.909 | MB/s | 3 |
| `cpu.sha256_multi_mb_s` | 1370.055 | MB/s | 3 |
| `software.gzip_compress_mbs` | 74.680 | MB/s | 3 |
| `software.gzip_decompress_mbs` | 218.404 | MB/s | 3 |
| `software.build_time_seconds` | 4.139 | s | 3 |
| `storage.seq_read_mbs` | 5353.126 | MB/s | 3 (cache-warm) |
| `storage.seq_write_mbs` | 35.219 | MB/s | 3 (fresh file + flush) |
| `storage.rand_4k_read_iops` | 144963.174 | IOPS | 3 (cache-warm) |
| `storage.rand_4k_write_iops` | 138577.025 | IOPS | 3 (buffered) |

Every row carries the full environment, config and caveat notes. The hardware was verified on the machine itself (CPU, cores, threads, RAM, GPU, driver, OS build, BIOS, NVMe model); ambient temperature and wall power were not measured. The chart is `public/img/editorial/charts/cybergeek-l1-benchmarks-2026.svg` and the method is in `docs/POTATO_LABS_METHODOLOGY.md`.

## What is still missing

- **No independent reproduction.** All 12 rows come from one machine and stay `preliminary`. The KAMRUI AM02 (Ubuntu) and the Dell i7-3520M laptop have no results yet; the portable runner and README are ready for them.
- **No power, thermal or sustained-load measurement.** No wall meter, ambient temperature probe or 30-minute load test exists.
- **Storage caveats remain.** Reads did not drop the OS page cache and the sequential write test times a fresh 512 MB file including flush. A dedicated storage method (cache drop or larger files) is future work.
- **No editor verification tool.** `internal_verified` is reserved and unreachable from scripts; a future studio workflow would need an explicit, audited action.
- **No public submission form.** Results come from an owner-controlled machine by design.
- **No AI inference benchmark** on this machine (no local model was benchmarked).
- **No score impact.** None of the 12 rows is a `dim:` dimension row, so no SpudScore uses them.

## What was checked

- `bun run typecheck` clean.
- `bun test src/lib/labs.test.ts`: 18 pass, catalogue coverage, validation failures, dry-run, idempotent import, independent reproduction, attachment hash mismatch rejection, whole-file rejection.
- `bun run scripts/import-lab-results.ts --file data/labs/results/cybergeek-l1-2026-12-15.json` dry run: accepted 12 planned; `--live`: 12 imported, 0 rejected; repeat dry run: 12 duplicates, 0 planned.
- `bun run scripts/import-lab-results.ts --status`: 3 experiments, 12 original benchmark rows, 0 reproduced, 12 preliminary.
- `bun run audit:content`: labs checks pass (12 rows, none marked verified without reproduction); the single gate failure reported at the time of writing belongs to a separate article outside this workstream.
