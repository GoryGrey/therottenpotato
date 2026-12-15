# Potato Labs portable benchmark runner

`potato-labs-runner` 1.1.0 is a dependency-free Rust program (standard library only) used for
Potato Labs platform baselines. It builds on Windows, Linux and macOS with a stock Rust toolchain.
It prints plain `key=value` lines that are archived as the raw attachment for each result.

Runner 1.0.0 produced the existing CyberGeek Nano L1 results on 15 December 2026
(`data/labs/results/cybergeek-l1-2026-12-15.json`, procedure `labs-1.0.0`). Those 12 rows stay
unchanged and `preliminary`; they are not rewritten by runner 1.1.0. Runner 1.1.0 adds the
`labs-1.1.0` storage-method options described below. Nothing in this repository contains a result
for a machine that has not run the tests.

## Build

```bash
cd labs/bench-runner
cargo build --release
```

The binary is `target/release/potato-labs-runner` (`potato-labs-runner.exe` on Windows). The
`target/` directory is ignored by git.

## Commands

Run from the repository root (or adjust `--dir`):

```bash
R=labs/bench-runner/target/release/potato-labs-runner

# Machine check
$R info

# Memory: STREAM-style Copy and Triad, 128 MiB per array, 5 runs, single thread
$R mem --array-mb 128 --runs 5

# Pointer-chase latency: 128 MiB working set, 64-byte stride, 5 runs, single thread
$R latency --working-set-mb 128 --stride-bytes 64 --runs 5

# SHA-256: 128 MiB per thread, 3 runs
$R sha256 --mb 128 --runs 3 --threads 1
$R sha256 --mb 128 --runs 3 --threads 16    # use the machine's logical CPU count

# Storage, runner 1.1.0 defaults: drop cache where supported (Linux) and
# fdatasync after every random 4K write.
$R storage --dir .data/labs/scratch --size-mb 512 --block-kb 1024 --runtime-s 5 --runs 3 \
  --cache-policy drop-if-supported --random-write-sync each
```

### Storage options (runner 1.1.0, procedure `labs-1.1.0`)

| Option | Values | Default | Effect |
| --- | --- | --- | --- |
| `--cache-policy` | `warm`, `drop`, `drop-if-supported` | `drop-if-supported` | Before each sequential and random read, evict the test file from the OS page cache where possible. On Linux this calls `posix_fadvise(POSIX_FADV_DONTNEED)` on the file descriptor: no root required and no global cache drop. Windows and macOS have no portable per-file equivalent here, so the log records `cache_dropped=no cache_drop_backend=unsupported_os` and reads remain **cache-warm**. |
| `--random-write-sync` | `each`, `final` | `each` | `each` calls `sync_data()` after every random 4K write, inside the timer, so the figure is a durable/synchronised write rate. `final` keeps the 1.0.0 buffered behaviour: writes run buffered and one final `sync_all()` happens after the timer. |
| `--size-mb`, `--block-kb`, `--runtime-s`, `--runs` | numbers | 512, 1024, 5, 3 | Same test definition as 1.0.0. The sequential write test always creates a fresh file and includes `sync_all()` in the timer. |

The header line states the runner version, `procedure=labs-1.1.0`, the requested cache policy, whether
the cache was actually dropped, the backend, and the random-write sync mode. Each run line also
records `cache_dropped=yes|no` and `rand4k_write_sync=each|final`. To reproduce the 1.0.0 storage
behaviour for comparison, pass `--cache-policy warm --random-write-sync final`.

Runner 1.1.0 also fixes a 1.0.0 log bug: `rand_read_ops` and `rand_write_ops` printed the same
value because the read op counter was shadowed by the write counter. The 1.0.0 IOPS calculations
themselves were separate and are unchanged; the corrected counters appear in new logs.

The **procedure and importer version note:** runner 1.1.0 labels its storage method `labs-1.1.0`,
while the web catalogue constant `PROCEDURE_VERSION` in `src/lib/labs.ts` still reads `labs-1.0.0`
in this workstream. Until a follow-up bumps that constant and the matching public copy, imported
rows are stamped `procedure_version = labs-1.0.0`. Record `runner_version` and the storage/AI
method in `config` so the evidence is unambiguous.

gzip and the clean build are run with the system tools:

```bash
# Deterministic input: repeated numbered text lines, about 128 MiB.
# The generator used for the CyberGeek L1 run is described in
# data/labs/results/cybergeek-l1-2026-12-15.json and the gzip raw log.
gzip --version
# Compress three times to fresh archives and record wall time; decompress three times to /dev/null.

# Clean build timing: run three times with a clean between each
cd labs/bench-runner
cargo clean
cargo build --release
```

`run-all.sh` and `run-all.ps1` run the runner subcommands and save raw logs under `raw/`. They do
not fill in the environment block or submit anything. Both scripts pass the explicit storage flags
so the log records the policy.

## Recording a result

Each measurement needs the environment from the procedure (CPU, cores, threads, RAM, GPU, driver,
OS, kernel/build, firmware, storage device, software versions, thermal note). See
`data/labs/environment.template.json`. Then create a results JSON with schema
`potato-labs-results-1` like `data/labs/results/cybergeek-l1-2026-12-15.json`, pointing
`raw_attachment.path` at the matching raw log relative to the results file.

For storage runs, put the actual policy in `config`, for example:

```json
{
  "tool": "potato-labs-runner",
  "tool_version": "1.1.0",
  "read_cache_policy": "posix_fadvise_dontneed",
  "rand4k_write_sync": "each",
  "seq_write_sync": "all_inside_timer",
  "cache_dropped": "yes"
}
```

On Windows or another OS where the drop is unsupported, use `read_cache_policy: "warm_unsupported"`
and `cache_dropped: "no"`; do not label those reads cold. Existing required storage config keys
(`device`, `filesystem`, `block_size_kb`, `queue_depth`, `file_size_gb`, `runtime_s`) still apply.
Extra lower-case config keys are accepted by the importer and included in `config_key`.

Validate first (dry run), then import:

```bash
bun run scripts/import-lab-results.ts --file <path/to/results.json>
bun run scripts/import-lab-results.ts --file <path/to/results.json> --live
```

The first submission from a machine is `preliminary`. A second, independent machine with the same
hardware identity (CPU, cores, threads, RAM, GPU, OS, kernel, firmware, storage device) and the
same test configuration turns both rows into `reproduced`. Nothing is marked verified automatically.
A 1.1.0 storage config with a different cache/write policy is a different configuration and will not
promote a 1.0.0 row.

## Machines next in line

- **KAMRUI AM02** — AMD Ryzen 7 3750H (4 cores, 8 threads), 16 GB RAM, Ubuntu, integrated Radeon
  graphics. Install Rust from https://www.rust-lang.org/tools/install, then:
  ```bash
  cd labs/bench-runner
  cargo build --release
  ./target/release/potato-labs-runner info
  ./run-all.sh
  ```
  `run-all.sh` uses `--cache-policy drop-if-supported`; on Ubuntu expect `cache_dropped=yes` and
  `rand4k_write_sync=each`. Use neutral `machine_id` values (for example `kamrui-am02-unit-1`), not
  hostnames or usernames.
- **Dell laptop** — Intel Core i7-3520M (2 cores, 4 threads), 16 GB RAM, Intel HD Graphics 4000.
  The OS is not yet recorded. If it runs Windows, storage reads are cache-warm
  (`cache_dropped=no`, `cache_drop_backend=unsupported_os`) unless a Linux environment is used; record
  that in `config`. For CPU inference use 2 threads.

No measurements exist for either machine yet. A missing row stays missing.

Local AI inference is covered separately in `docs/LOCAL_AI_BENCHMARKS.md`: small GGUF models,
CPU-only `llama.cpp` / `llama-bench`, no cloud or paid services, and no fabricated results.
