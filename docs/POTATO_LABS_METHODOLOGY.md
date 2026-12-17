# Potato Labs methodology

**Existing results:** procedure `labs-1.0.0` · 17 benchmark rows (CyberGeek L1 platform baseline, 15 December 2026; BEN3 on CyberGeek L1, 16 December 2026) · 2 completed and 2 planned experiments
**Current runner:** `potato-labs-runner` 1.1.0 · storage method `labs-1.1.0` (see section 3a; no results imported with it yet)

This document records how Potato Labs measures hardware, how the hardware is verified, what each
test does and does not mean, and how a result gets published. The machine-readable test catalogue
lives in `src/lib/labs.ts`. Import validation lives in `src/lib/labs-import.ts`.

## 1. Principles

1. **No fabricated data.** Every number comes from a raw log produced on a real machine. If a test
   was not run, there is no row. If hardware was not accessed, nothing is claimed about it.
2. **Method beside the number.** Every result carries the environment, the config keys that change
   its meaning, the run count, the median, the procedure and the caveats.
3. **One machine is preliminary.** A result from one machine label is `preliminary`. Only a second,
   independent machine with the same hardware identity and configuration promotes matching rows to
   `reproduced`. Nothing in the import path sets `internal_verified`.
4. **Separate from SpudScore.** Imported tests use keys such as `memory.stream_copy_gbs`, not
   `dim:` score dimensions. A test result does not change a SpudScore. Converting a validated result
   into a scoring channel is a separate editorial decision.
5. **Original vs third party.** These rows are our own runs on our own hardware. Third-party review
   aggregation is a different evidence channel and is never presented as Potato Labs testing.

## 2. Hardware verification

Before the first run, the machine's configuration was read from the operating system itself, not
from a product listing:

| Field | Tool | CyberGeek L1 result |
| --- | --- | --- |
| CPU model, cores, threads | PowerShell `Win32_Processor` | AMD Ryzen 7 5700U with Radeon Graphics; 8 cores, 16 threads |
| Installed RAM and speed | PowerShell `Win32_PhysicalMemory` / `Win32_ComputerSystem` | 2 x 16 GB A-DATA DDR4-3200 (SMBIOS type DDR4); 32 GB installed, 28.89 GB usable |
| GPU and driver | PowerShell `Win32_VideoController` | AMD Radeon(TM) Graphics, driver 31.0.21923.11000, shared system memory (0 GB dedicated) |
| OS and build | PowerShell `Win32_OperatingSystem` | Microsoft Windows 11 Pro 64-bit, 10.0.26300 build 26300 |
| Firmware | PowerShell `Win32_BIOS` | L1 1.03, release date 26 November 2023 |
| Storage | PowerShell `Get-PhysicalDisk` / `Get-Partition` | C: is an ADATA LEGEND 700 GOLD 1 TB NVMe; a USB ASMT 2115 drive exists but was not tested |

The product record `cybergeek-nano-l1` in `data/products.ts` uses those verified facts. Its release
date and price are left absent because they were not verified; it has no score and no reviews.

## 3. The portable runner

Source: `labs/bench-runner` (Rust 2021, standard library only, no crates). Commands are listed in
`labs/bench-runner/README.md`; `run-all.sh` and `run-all.ps1` save runner logs under `labs/bench-runner/raw/`.
The same source is intended for the KAMRUI AM02 (Ubuntu) and the older Dell i7-3520M laptop. No
result exists for either machine yet.

### Tests performed on the CyberGeek L1

| Test key | What the tool does | Parameters | Trials and statistic |
| --- | --- | --- | --- |
| `memory.stream_copy_gbs` | STREAM-style Copy (`c[i] = a[i]`) over three private arrays of `f64` | 128 MiB per array, single thread | 5 runs, median |
| `memory.stream_triad_gbs` | STREAM-style Triad (`a[i] = b[i] + 3.0*c[i]`) | 128 MiB per array, single thread | 5 runs, median |
| `memory.latency_ns` | Random cyclic pointer chase over a random permutation of 64-byte cache lines | 128 MiB working set, 64-byte stride, single thread, not pinned | 5 runs, median ns per dependent load |
| `cpu.sha256_single_mb_s` | Runner's own FIPS 180-4 SHA-256 over a fixed buffer | 128 MiB per run, block 64 bytes, 1 thread | 3 runs, median MB/s |
| `cpu.sha256_multi_mb_s` | Same implementation across worker threads | 128 MiB per thread, 16 threads, 64-byte blocks | 3 runs, median aggregate MB/s |
| `software.gzip_compress_mbs` | System gzip level 6 writing a fresh archive | gzip 1.15, level 6, 136,949,110-byte deterministic text-like input | 3 runs, median MB/s |
| `software.gzip_decompress_mbs` | gzip decompressing the archive to the null device | same archive (13,607,667 bytes) | 3 runs, median MB/s |
| `software.build_time_seconds` | `cargo clean` then `cargo build --release` of the dependency-free runner | rustc/cargo 1.85.1, release profile, default parallelism, cold cache | 3 clean builds, median seconds |
| `storage.seq_read_mbs` | Read the 512 MB test file with 1 MB blocks | C: NVMe, NTFS, queue depth 1, OS cache not dropped | 3 runs, median MB/s |
| `storage.seq_write_mbs` | Write a fresh 512 MB file with 1 MB blocks, then `sync_all` | C: NVMe, NTFS, queue depth 1, file 0.5 GB | 3 fresh files, median MB/s including flush |
| `storage.rand_4k_read_iops` | Random aligned 4K reads for 5 seconds | C: NVMe, NTFS, queue depth 1, buffered (cache-warm) | 3 runs, median IOPS |
| `storage.rand_4k_write_iops` | Random aligned 4K writes for 5 seconds | C: NVMe, NTFS, queue depth 1, buffered; final flush outside timer | 3 runs, median IOPS |

The full environment, config and notes are stored with every benchmark row and in
`data/labs/results/cybergeek-l1-2026-12-15.json`. Individual trial values are in the raw logs under
`data/labs/results/raw/cybergeek-l1-2026-12-15/` (committed; `info.log` holds the runner's environment output and the 7 test logs match the SHA-256 digests in the results JSON).

## 3a. Storage methodology addendum: labs-1.1.0 (runner 1.1.0)

The twelve CyberGeek rows above were produced by runner 1.0.0 under procedure `labs-1.0.0`. Their
storage caveats are part of the record: reads did not drop the page cache, the sequential write
included a flush, and random 4K writes were buffered with the final flush outside the timer. They
stay unchanged and `preliminary`. Runner 1.1.0 adds the `labs-1.1.0` storage method for future runs:

| Storage test | `labs-1.0.0` / runner 1.0.0 (existing rows) | `labs-1.1.0` / runner 1.1.0 |
| --- | --- | --- |
| Sequential read | Buffered, page cache not dropped; cache-warm upper bound | `--cache-policy drop-if-supported` (default) calls `posix_fadvise(POSIX_FADV_DONTNEED)` on the test file before the timed read on Linux. No root and no global cache drop. Windows/macOS log `cache_dropped=no` and stay warm. `--cache-policy warm` keeps the old behaviour. |
| Random 4K read | Buffered, cache-warm | Same per-file drop before the timed random read on Linux when the policy requests it; otherwise warm and labelled. |
| Sequential write | Fresh file, 1 MB blocks, `sync_all` inside timer | Same test, now explicitly logged as `seq_write_sync=all_inside_timer`. A 512 MB file can sit inside an SSD's SLC cache, so this is not a sustained-fill result. |
| Random 4K write | Buffered for 5 s; final flush after the timer | Default `--random-write-sync each`: `sync_data` after every 4K write inside the timer, measuring a durable/synchronised write rate. `--random-write-sync final` keeps the 1.0.0 buffered behaviour. |

The run header records `runner_version`, `procedure=labs-1.1.0`, `cache_policy`, `cache_dropped`,
`cache_drop_backend`, `seq_write_sync` and `rand4k_write_sync`; each run line also records
`cache_dropped` and `rand4k_write_sync`. The existing median keys are unchanged. Runner 1.1.0 also
fixes a 1.0.0 log bug where `rand_read_ops` and `rand_write_ops` printed the same counter; the 1.0.0
IOPS values were computed separately and are unaffected.

**Reading the limits honestly:**

- On Linux, `posix_fadvise(POSIX_FADV_DONTNEED)` evicts clean pages for that file only. It does not
  flush other workloads or the whole system, and it may not evict pages that another process still
  holds. The runner calls it before each read; the raw log records any failure as
  `storage warning=cache_drop_failed`.
- On Windows (including the CyberGeek L1 and likely the Dell laptop), the runner has no portable
  per-file drop. Its default policy logs `cache_dropped=no cache_drop_backend=unsupported_os`. Those
  reads are cache-warm and must be labelled `read_cache_policy: "warm_unsupported"` in the results
  config. A cold-cache comparison needs a Linux run (for example the KAMRUI Ubuntu machine or a
  Linux live USB), with the OS recorded as part of the environment.
- Even with a cache drop, read figures assume queue depth 1 and no preconditioning. The 512 MB file
  is a short test on a drive with a large SLC cache. Neither the sequential write nor the random
  write test pre-fills the drive or measures sustained behaviour after the SLC cache fills.
- A 1.0.0 config (`cache_dropped` not recorded, buffered random write) and a 1.1.0 config (drop
  policy and/or `each` sync) are different configurations. They are not treated as reproductions of
  each other. Record `read_cache_policy`, `rand4k_write_sync`, `seq_write_sync`, `cache_dropped` and
  `runner_version` in `config` for every new storage row; the importer accepts these extra lower-case
  keys and includes them in `config_key`.

The catalogue constant `PROCEDURE_VERSION` in `src/lib/labs.ts` still reads `labs-1.0.0` in this
workstream so the existing rows and public pages remain consistent. Until a follow-up bumps that
constant and the matching page copy, imported rows are stamped `procedure_version = labs-1.0.0`;
keep `runner_version` and the storage policy keys in `config` so a reader can tell them apart from
the original 12 rows.

Local AI inference now has one original session on file: the BEN3 experiment
(`ben3-background-erase-network`) imported 5 preliminary rows measured on the CyberGeek Nano L1 on
16 December 2026 (`data/labs/results/ben3-cybergeek-l1-2026-12-16.json`, raw logs under
`data/labs/results/raw/ben3-cybergeek-l1-2026-12-16/`). They cover `ai.image_inference.seconds`
(PyTorch 14.801 s and ONNX Runtime 11.51 s, median of 3 runs), `ai.peak_rss_gb` (PyTorch 2.464
GB, ONNX Runtime 2.840 GB, single run) and `ai.video_frames_per_s` (0.0956 fps, single run on a
36-frame 640×360 clip). They are preliminary single-machine evidence and do not enter SpudScore.
The safe CPU-only plan for the KAMRUI AM02 and Dell laptop is still in
`docs/LOCAL_AI_BENCHMARKS.md`; neither has run it.

### Deterministic gzip input

The gzip test builds a text-like file from repeated numbered lines with a simple counter-derived
token, so the same version regenerates the same 136,949,110-byte input. The archive produced at
level 6 was 13,607,667 bytes. Compression ratio and speed depend on the input, so a different
generator is a different test.

## 4. Conditions and limitations

- Platform baseline: single machine, single operating system, single session on 15 December 2026.
- BEN3 session: same physical CyberGeek Nano L1 unit on 16 December 2026 (session label `potato-labs-unit-1`). Single-image timings are medians of three timed runs after one warm-up; peak memory and video throughput are single runs. CPU only; GPU inference was not tested.
- Tests ran sequentially on an otherwise idle machine. Background operating-system activity was not
  disabled.
- Ambient temperature was not measured; cooling was as shipped; no fan profile was changed.
- No wall power meter or internal power sensor was recorded. No sustained-load thermal test ran.
- The pointer-chase procedure asks for thread pinning; pinning was not applied on Windows and is
  recorded as a limitation.
- The existing 12 rows (procedure `labs-1.0.0`) used buffered I/O without dropping the page cache,
  so their read figures are cache-warm upper bounds. The sequential write test includes a flush and
  uses a 512 MB file. These numbers are not comparable to vendor SSD claims or dedicated disk tools.
- Runner 1.1.0 (`labs-1.1.0` storage addendum) can drop the test file's cache per run on Linux and
  flush every random 4K write inside the timer; Windows/macOS still cannot drop the cache portably
  and must label those reads warm. No machine has imported a 1.1.0 result yet.
- SHA-256 throughput measures the runner's implementation. Build time includes storage speed. A
  4.139-second build of a tiny dependency-free crate is a repeatability workload, not a large
  project build benchmark.
- Results are not comparable to Cinebench, Geekbench, CrystalDiskMark or official STREAM figures.

## 5. Import and verification

1. Write a results JSON with schema `potato-labs-results-1` including every run, its environment,
   config, `recorded_at`, `run_count` and raw attachment path.
2. Dry run: `bun run scripts/import-lab-results.ts --file <results.json>`.
3. Import: add `--live`. Raw attachments are copied to `.data/labs/raw/<run-id>/` with SHA-256. The published raw logs stay in the repository under `data/labs/results/raw/<run-date>/`, and public pages display only the archived file name and digest prefix.
4. The first machine's rows are `preliminary`. A matching run from a different `machine_id` with
   the same hardware identity (CPU, cores, threads, RAM, GPU, OS, kernel, firmware, storage device)
   and the same test configuration marks both rows `reproduced`.
5. Re-importing the same file is a no-op: 12 duplicate rows, 0 new rows (verified on 15 December 2026). The BEN3 results file dry-runs as 5 duplicate rows, 0 new rows (verified on 17 December 2026).

## 6. Publication and corrections

Published Potato Labs articles link to the results file, the raw logs and the same numbers in the database. A correction follows the normal corrections policy and never silently edits a measurement: the raw log stays, and a wrong entry is corrected with a note. The public pages `/labs` and `/labs/:slug` show the verification label and run count for each row, and state that a planned experiment is not evidence.

## 7. Research attribution and public credit

Potato Labs is The Rotten Potato's dedicated testing and benchmarking division. **Larity Labs** (https://whatslari.com) is its research, experimentation, engineering and technical validation partner.

- Reviews that involve experimental work under the Larity Labs partnership carry **Research & testing by Larity Labs**, with Larity Labs linked to https://whatslari.com, below the editorial byline **By The Rotten Potato**.
- Benchmark graphics, testing methodology pages, experimental reports, original research publications and review video closing credits use the understated credit **Potato Labs — powered by Larity Labs**.
- The credit must be accurate. Never imply that Larity Labs conducted an experiment it did not run, and never present a vendor claim as a lab result.
- Never expose private Larity Labs repositories, proprietary implementations, unpublished research, internal credentials or confidential information in any result, chart, article, recording or manifest.
- The credit is attribution, not advertising. Keep it small and consistent with the brand palette.
