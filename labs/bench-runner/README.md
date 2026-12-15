# Potato Labs portable benchmark runner

`potato-labs-runner` 1.0.0 is a dependency-free Rust program (standard library only) used for
Potato Labs platform baselines. It builds on Windows, Linux and macOS with a stock Rust toolchain.
It prints plain `key=value` lines that are archived as the raw attachment for each result.

Nothing in this repository contains a result for a machine that has not run the tests. The only
imported run so far is the CyberGeek Nano L1: `data/labs/results/cybergeek-l1-2026-12-15.json`.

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

# Storage: 512 MB file, 1 MB sequential blocks, 5 s random 4K at queue depth 1, 3 runs
$R storage --dir .data/labs/scratch --size-mb 512 --block-kb 1024 --runtime-s 5 --runs 3
```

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
not fill in the environment block or submit anything.

## Recording a result

Each measurement needs the environment from the procedure (CPU, cores, threads, RAM, GPU, driver,
OS, kernel/build, firmware, storage device, software versions, thermal note). See
`data/labs/environment.template.json`. Then create a results JSON with schema
`potato-labs-results-1` like `data/labs/results/cybergeek-l1-2026-12-15.json`, pointing
`raw_attachment.path` at the matching raw log relative to the results file.

Validate first (dry run), then import:

```bash
bun run scripts/import-lab-results.ts --file <path/to/results.json>
bun run scripts/import-lab-results.ts --file <path/to/results.json> --live
```

The first submission from a machine is `preliminary`. A second, independent machine with the same
hardware identity (CPU, cores, threads, RAM, GPU, OS, kernel, firmware, storage device) and the
same test configuration turns both rows into `reproduced`. Nothing is marked verified automatically.

## Machines next in line

- **KAMRUI AM02** — AMD Ryzen 7 3750H, 16 GB RAM, Ubuntu. Install Rust with rustup
  (https://www.rust-lang.org/tools/install), then run the commands above.
- **Dell laptop** — Intel Core i7-3520M, 16 GB RAM, Intel HD Graphics 4000.

No measurements exist for either machine yet. A missing row stays missing.
