# Potato Labs

**Status:** framework delivered, no original measurements. `benchmarks` holds zero non-demo rows and no product has been tested by Potato Labs. Nothing in this document or the code changes that fact.

## What exists

| Piece | Where |
| --- | --- |
| Test catalogue, environment schema, validation | `src/lib/labs.ts` (procedure `labs-1.0.0`) |
| Import, attachment handling, verification logic | `src/lib/labs-import.ts` |
| CLI: list tests, print a template, import results, check status | `scripts/import-lab-results.ts` |
| Blank environment sheet for the owner's machine | `scripts/labs-export-env.ts` |
| Public pages: `/labs`, `/labs/how-it-works`, `/labs/:slug` | `src/preview/ref/labs.ts` |
| Blank starter files (no numbers) | `data/labs/` |
| Tests | `src/lib/labs.test.ts` |

The public `/labs` page states at the top that no original benchmarks exist. The existing `/labs/:slug` records are `planned` experiments with a method and no result.

## Test catalogue

Seven categories, 25 tests. Each test fixes the unit, direction, required environment, required configuration keys, procedure, what counts as a valid run and its caveats.

| Category | Tests |
| --- | --- |
| CPU benchmarks | Cinebench 2024 multi/single, Geekbench 6 single/multi, 7-Zip MIPS, kernel or project build time |
| Memory benchmarks | STREAM Copy, STREAM Triad, pointer-chase latency |
| Storage benchmarks | Sequential read, sequential write, random 4K read IOPS, random 4K write IOPS |
| Local AI inference | Prompt evaluation tokens/s, generation tokens/s, time to first token, peak memory use |
| Software performance | Project build time, application cold start, rendered workload frame rate |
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

## What is still missing

- **No hardware has been tested.** Zero original benchmark rows exist; 25 tests are defined and none has a result.
- **No raw logs on file.** `.data/labs/raw/` is empty.
- **No editor verification tool.** `internal_verified` is reserved and unreachable from scripts; a future studio workflow would need an explicit, audited action.
- **No public submission form.** Results come from an owner-controlled machine by design.
- **No automatic experiment creation from tests.** A run must target an existing product; an experiment link is optional.
- **Sustained-thermal testing** has no dedicated test yet. The `thermal_note` field records conditions but cannot prove throttling behaviour.

## What was checked

- `bun run typecheck` clean.
- `bun test src/lib/labs.test.ts`: catalogue coverage, validation failures, dry-run, idempotent import, independent reproduction, attachment hash mismatch rejection, whole-file rejection, zero state.
- `bun run scripts/import-lab-results.ts --list-tests`, `--template`, `--status`.
- Live database left unchanged: `labs --status` shows 0 benchmark rows.
