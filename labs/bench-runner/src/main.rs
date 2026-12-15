//! Potato Labs portable benchmark runner.
//!
//! Dependency-free Rust (standard library only) so the same source builds on
//! the owner's Windows, Ubuntu and macOS machines with a stock Rust toolchain.
//! Every subcommand prints plain `key=value` lines that are archived verbatim
//! as the raw attachment for a Potato Labs result.
//!
//! Subcommands:
//!   mem      --array-mb 128 --runs 5                 STREAM-style Copy and Triad (single thread)
//!   latency  --working-set-mb 128 --stride-bytes 64  pointer-chase latency
//!   sha256   --mb 128 --runs 3 [--threads N]         SHA-256 throughput (single or multi thread)
//!   storage  --dir <path> --size-mb 512 --block-kb 1024 --runtime-s 5 --runs 3
//!            [--cache-policy warm|drop|drop-if-supported] [--random-write-sync each|final]
//!   info                                             build and platform information

use std::env;
use std::fs::{self, File, OpenOptions};
use std::hint::black_box;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::Instant;

fn arg(args: &[String], name: &str, default: &str) -> String {
    let flag = format!("--{}", name);
    for (i, a) in args.iter().enumerate() {
        if a == &flag {
            if let Some(v) = args.get(i + 1) {
                return v.clone();
            }
        }
    }
    default.to_string()
}

fn median(mut values: Vec<f64>) -> f64 {
    if values.is_empty() {
        return f64::NAN;
    }
    values.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let mid = values.len() / 2;
    if values.len() % 2 == 1 {
        values[mid]
    } else {
        (values[mid - 1] + values[mid]) / 2.0
    }
}

fn fmt3(v: f64) -> String {
    format!("{:.3}", v)
}

// ---------------------------------------------------------------------------
// mem
// ---------------------------------------------------------------------------

fn run_mem(args: &[String]) {
    let array_mb: usize = arg(args, "array-mb", "128").parse().unwrap_or(128);
    let runs: usize = arg(args, "runs", "5").parse().unwrap_or(5);
    let n = array_mb * 1024 * 1024 / 8;
    let mut a = vec![0.0f64; n];
    let b = vec![1.0f64; n];
    let mut c = vec![0.0f64; n];
    for (i, v) in a.iter_mut().enumerate() {
        *v = (i % 997) as f64;
    }
    let mut copies = Vec::new();
    let mut triads = Vec::new();
    println!("mem array_mb={} runs={} threads=1", array_mb, runs);
    for run in 1..=runs {
        let t = Instant::now();
        for i in 0..n {
            c[i] = black_box(a[i]);
        }
        let copy_secs = t.elapsed().as_secs_f64();
        let copy_gbs = (n as f64 * 8.0 * 2.0) / copy_secs / 1e9;
        let t = Instant::now();
        for i in 0..n {
            a[i] = black_box(b[i]) + 3.0 * black_box(c[i]);
        }
        let triad_secs = t.elapsed().as_secs_f64();
        let triad_gbs = (n as f64 * 8.0 * 3.0) / triad_secs / 1e9;
        println!(
            "mem run={} copy_gbs={} triad_gbs={} copy_s={} triad_s={}",
            run,
            fmt3(copy_gbs),
            fmt3(triad_gbs),
            fmt3(copy_secs),
            fmt3(triad_secs)
        );
        copies.push(copy_gbs);
        triads.push(triad_gbs);
    }
    println!(
        "mem median copy_gbs={} triad_gbs={}",
        fmt3(median(copies)),
        fmt3(median(triads))
    );
}

// ---------------------------------------------------------------------------
// latency
// ---------------------------------------------------------------------------

fn xorshift(state: &mut u64) -> u64 {
    let mut x = *state;
    x ^= x << 13;
    x ^= x >> 7;
    x ^= x << 17;
    *state = x;
    x
}

fn run_latency(args: &[String]) {
    let working_set_mb: usize = arg(args, "working-set-mb", "128").parse().unwrap_or(128);
    let stride: usize = arg(args, "stride-bytes", "64").parse().unwrap_or(64);
    let runs: usize = arg(args, "runs", "5").parse().unwrap_or(5);
    let stride = stride.max(8);
    let elems_per_line = (stride + 7) / 8;
    let lines = (working_set_mb * 1024 * 1024) / stride;
    let total = lines * elems_per_line;
    let mut next = vec![0usize; total];
    let mut perm: Vec<usize> = (0..lines).collect();
    let mut rng = 0x9E3779B97F4A7C15u64;
    for i in (1..lines).rev() {
        let j = (xorshift(&mut rng) % (i as u64 + 1)) as usize;
        perm.swap(i, j);
    }
    for k in 0..lines {
        let cur = perm[k] * elems_per_line;
        let nxt = perm[(k + 1) % lines] * elems_per_line;
        next[cur] = nxt;
    }
    let steps = (lines as u64) * 4;
    println!(
        "latency working_set_mb={} stride_bytes={} lines={} steps={} runs={} threads=1",
        working_set_mb, stride, lines, steps, runs
    );
    let mut values = Vec::new();
    for run in 1..=runs {
        let mut idx = perm[0] * elems_per_line;
        let t = Instant::now();
        for _ in 0..steps {
            idx = black_box(next[idx]);
        }
        let ns_total = t.elapsed().as_nanos() as f64;
        black_box(idx);
        let ns = ns_total / steps as f64;
        println!("latency run={} ns={}", run, fmt3(ns));
        values.push(ns);
    }
    println!("latency median ns={}", fmt3(median(values)));
}

// ---------------------------------------------------------------------------
// SHA-256 (FIPS 180-4), standard library only
// ---------------------------------------------------------------------------

const K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

fn sha256_compress(state: &mut [u32; 8], block: &[u8]) {
    let mut w = [0u32; 64];
    for i in 0..16 {
        w[i] = u32::from_be_bytes([
            block[i * 4],
            block[i * 4 + 1],
            block[i * 4 + 2],
            block[i * 4 + 3],
        ]);
    }
    for i in 16..64 {
        let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
        let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
        w[i] = w[i - 16]
            .wrapping_add(s0)
            .wrapping_add(w[i - 7])
            .wrapping_add(s1);
    }
    let mut a = state[0];
    let mut b = state[1];
    let mut c = state[2];
    let mut d = state[3];
    let mut e = state[4];
    let mut f = state[5];
    let mut g = state[6];
    let mut h = state[7];
    for i in 0..64 {
        let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
        let ch = (e & f) ^ ((!e) & g);
        let temp1 = h
            .wrapping_add(s1)
            .wrapping_add(ch)
            .wrapping_add(K[i])
            .wrapping_add(w[i]);
        let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
        let maj = (a & b) ^ (a & c) ^ (b & c);
        let temp2 = s0.wrapping_add(maj);
        h = g;
        g = f;
        f = e;
        e = d.wrapping_add(temp1);
        d = c;
        c = b;
        b = a;
        a = temp1.wrapping_add(temp2);
    }
    state[0] = state[0].wrapping_add(a);
    state[1] = state[1].wrapping_add(b);
    state[2] = state[2].wrapping_add(c);
    state[3] = state[3].wrapping_add(d);
    state[4] = state[4].wrapping_add(e);
    state[5] = state[5].wrapping_add(f);
    state[6] = state[6].wrapping_add(g);
    state[7] = state[7].wrapping_add(h);
}

/// Hash a whole buffer of 64-byte-aligned length (no padding needed for timing).
fn sha256_buffer(blocks: &[u8]) -> [u32; 8] {
    let mut state: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];
    let n = blocks.len() / 64 * 64;
    for chunk in blocks[..n].chunks_exact(64) {
        sha256_compress(&mut state, chunk);
    }
    state
}

fn hash_chunk(bytes: &[u8]) -> [u32; 8] {
    sha256_buffer(bytes)
}

fn run_sha256(args: &[String]) {
    let mb: usize = arg(args, "mb", "128").parse().unwrap_or(128);
    let runs: usize = arg(args, "runs", "3").parse().unwrap_or(3);
    let threads: usize = arg(args, "threads", "1").parse().unwrap_or(1);
    let bytes_per_thread = mb * 1024 * 1024;
    let data = vec![0x61u8; bytes_per_thread];
    println!(
        "sha256 mb={} runs={} threads={} algo=sha256-std block_bytes=64",
        mb, runs, threads
    );
    let mut values = Vec::new();
    for run in 1..=runs {
        let t = Instant::now();
        let mut acc: u64 = 0;
        if threads <= 1 {
            let out = hash_chunk(&data);
            acc ^= out[0] as u64;
        } else {
            thread::scope(|scope| {
                let mut handles = Vec::new();
                for _ in 0..threads {
                    let slice = &data;
                    handles.push(scope.spawn(move || hash_chunk(slice)[0] as u64));
                }
                for h in handles {
                    acc ^= h.join().unwrap_or(0);
                }
            });
        }
        black_box(acc);
        let secs = t.elapsed().as_secs_f64();
        let mbs = (mb as f64 * threads as f64) / secs;
        println!(
            "sha256 run={} mbs={} seconds={} digest_word={:016x}",
            run,
            fmt3(mbs),
            fmt3(secs),
            acc
        );
        values.push(mbs);
    }
    println!(
        "sha256 median mbs={} total_mb={} threads={}",
        fmt3(median(values)),
        mb * threads,
        threads
    );
}

// ---------------------------------------------------------------------------
// storage
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CachePolicy {
    Warm,
    Drop,
    DropIfSupported,
}

impl CachePolicy {
    fn parse(value: &str) -> Result<Self, String> {
        match value.trim().to_lowercase().as_str() {
            "warm" | "off" | "none" => Ok(Self::Warm),
            "drop" | "cold" => Ok(Self::Drop),
            "drop-if-supported" | "auto" => Ok(Self::DropIfSupported),
            other => Err(format!(
                "Invalid --cache-policy value \"{}\". Use warm, drop or drop-if-supported.",
                other
            )),
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Warm => "warm",
            Self::Drop => "drop",
            Self::DropIfSupported => "drop-if-supported",
        }
    }

    fn requests_drop(self) -> bool {
        matches!(self, Self::Drop | Self::DropIfSupported)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum WriteSyncMode {
    Each,
    Final,
}

impl WriteSyncMode {
    fn parse(value: &str) -> Result<Self, String> {
        match value.trim().to_lowercase().as_str() {
            "each" | "sync-each" | "fdatasync-each" => Ok(Self::Each),
            "final" | "buffered" => Ok(Self::Final),
            other => Err(format!(
                "Invalid --random-write-sync value \"{}\". Use each or final.",
                other
            )),
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Each => "each",
            Self::Final => "final",
        }
    }
}

/// Drop the page cache for one file on Linux with posix_fadvise(POSIX_FADV_DONTNEED).
/// This needs no root privileges and does not touch other processes' cache. Other
/// operating systems do not expose a portable per-file equivalent here, so the
/// caller reports that the file was not dropped and the read remains cache-warm.
#[cfg(target_os = "linux")]
fn drop_file_cache(file: &File) -> Result<(), i32> {
    use std::os::unix::io::AsRawFd;
    extern "C" {
        fn posix_fadvise(fd: i32, offset: i64, len: i64, advice: i32) -> i32;
    }
    const POSIX_FADV_DONTNEED: i32 = 4;
    let rc = unsafe { posix_fadvise(file.as_raw_fd(), 0, 0, POSIX_FADV_DONTNEED) };
    if rc == 0 {
        Ok(())
    } else {
        Err(rc)
    }
}

#[cfg(not(target_os = "linux"))]
fn drop_file_cache(_file: &File) -> Result<(), i32> {
    Err(-1)
}

fn run_storage(args: &[String]) {
    let cache_policy_arg = arg(args, "cache-policy", "drop-if-supported");
    let cache_policy = match CachePolicy::parse(&cache_policy_arg) {
        Ok(value) => value,
        Err(message) => {
            eprintln!("{}", message);
            std::process::exit(2);
        }
    };
    let write_sync_arg = arg(args, "random-write-sync", "each");
    let write_sync = match WriteSyncMode::parse(&write_sync_arg) {
        Ok(value) => value,
        Err(message) => {
            eprintln!("{}", message);
            std::process::exit(2);
        }
    };
    let drop_supported = cfg!(target_os = "linux");
    let drop_reads = cache_policy.requests_drop() && drop_supported;
    if cache_policy == CachePolicy::Drop && !drop_supported {
        eprintln!("warning: --cache-policy drop is not supported on this OS; reads stay cache-warm");
    }
    let dir: PathBuf = PathBuf::from(arg(args, "dir", "."));
    let size_mb: u64 = arg(args, "size-mb", "512").parse().unwrap_or(512);
    let block_kb: usize = arg(args, "block-kb", "1024").parse().unwrap_or(1024);
    let runtime_ms: u64 = {
        let s = arg(args, "runtime-s", "5");
        (s.parse::<f64>().unwrap_or(5.0) * 1000.0) as u64
    };
    let runs: usize = arg(args, "runs", "3").parse().unwrap_or(3);
    let total_bytes = size_mb * 1024 * 1024;
    let file_name = arg(args, "file", "potato-labs-storage.bin");
    let path: PathBuf = dir.join(file_name);
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let _ = fs::remove_file(&path);
    let cache_dropped = if drop_reads { "yes" } else { "no" };
    let cache_backend = if drop_reads {
        "posix_fadvise_dontneed"
    } else if cache_policy.requests_drop() {
        "unsupported_os"
    } else {
        "warm_requested"
    };
    println!(
        "storage dir={} file={} size_mb={} block_kb={} runtime_ms={} queue_depth=1 runs={} runner_version={} procedure=labs-1.1.0 cache_policy={} cache_dropped={} cache_drop_backend={} seq_write_sync=all_inside_timer rand4k_write_sync={}",
        dir.display(),
        path.display(),
        size_mb,
        block_kb,
        runtime_ms,
        runs,
        env!("CARGO_PKG_VERSION"),
        cache_policy.label(),
        cache_dropped,
        cache_backend,
        write_sync.label()
    );
    let mut seq_writes = Vec::new();
    let mut seq_reads = Vec::new();
    let mut rand_reads = Vec::new();
    let mut rand_writes = Vec::new();
    for run in 1..=runs {
        // Sequential write on a fresh file, including flush.
        let _ = fs::remove_file(&path);
        let block = vec![0xA5u8; block_kb * 1024];
        let t = Instant::now();
        {
            let mut f = File::create(&path).expect("create test file");
            let blocks = total_bytes / (block_kb as u64 * 1024);
            for _ in 0..blocks {
                f.write_all(&block).expect("write block");
            }
            f.sync_all().expect("flush test file");
        }
        let wsecs = t.elapsed().as_secs_f64();
        let write_mbs = total_bytes as f64 / wsecs / 1e6;

        // Sequential read. On Linux with a drop policy, evict this file from the
        // page cache first so the read measures storage rather than RAM.
        let mut f = File::open(&path).expect("open test file");
        if drop_reads {
            if let Err(code) = drop_file_cache(&f) {
                println!(
                    "storage warning=cache_drop_failed run={} stage=seq_read code={}",
                    run, code
                );
            }
        }
        let t = Instant::now();
        let mut buf = vec![0u8; block_kb * 1024];
        let mut read_bytes: u64 = 0;
        loop {
            let n = f.read(&mut buf).expect("read block");
            if n == 0 {
                break;
            }
            read_bytes += n as u64;
        }
        let rsecs = t.elapsed().as_secs_f64();
        let read_mbs = read_bytes as f64 / rsecs / 1e6;
        drop(f);

        // Random 4K read for the recorded duration.
        let mut f = File::open(&path).expect("open test file");
        if drop_reads {
            if let Err(code) = drop_file_cache(&f) {
                println!(
                    "storage warning=cache_drop_failed run={} stage=rand_read code={}",
                    run, code
                );
            }
        }
        let max_block = (total_bytes / 4096).saturating_sub(1).max(1);
        let mut rng = 0xD1B54A32D192ED03u64 ^ (run as u64);
        let mut rbuf = [0u8; 4096];
        let t = Instant::now();
        let mut read_ops: u64 = 0;
        while t.elapsed().as_millis() < runtime_ms as u128 {
            let off = (xorshift(&mut rng) % max_block) * 4096;
            f.seek(SeekFrom::Start(off)).expect("seek");
            f.read_exact(&mut rbuf).expect("read 4k");
            read_ops += 1;
        }
        let rr_secs = t.elapsed().as_secs_f64();
        let rr_iops = read_ops as f64 / rr_secs;
        drop(f);

        // Random 4K write for the recorded duration. With the default "each"
        // mode every write is followed by fdatasync inside the timer; "final"
        // keeps the buffered 1.0.0 behaviour with one flush after the timer.
        let mut f = OpenOptions::new()
            .read(true)
            .write(true)
            .open(&path)
            .expect("open for random write");
        let wbuf = [0x5Au8; 4096];
        let mut rng = 0x94D049BB133111EBu64 ^ (run as u64);
        let t = Instant::now();
        let mut write_ops: u64 = 0;
        while t.elapsed().as_millis() < runtime_ms as u128 {
            let off = (xorshift(&mut rng) % max_block) * 4096;
            f.seek(SeekFrom::Start(off)).expect("seek");
            f.write_all(&wbuf).expect("write 4k");
            if write_sync == WriteSyncMode::Each {
                f.sync_data().expect("sync random write");
            }
            write_ops += 1;
        }
        let rw_secs = t.elapsed().as_secs_f64();
        let rw_iops = write_ops as f64 / rw_secs;
        if write_sync == WriteSyncMode::Final {
            f.sync_all().expect("flush random writes");
        }
        drop(f);

        println!(
            "storage run={} seq_write_mbs={} seq_read_mbs={} rand4k_read_iops={} rand4k_write_iops={} rand_read_ops={} rand_write_ops={} cache_dropped={} rand4k_write_sync={}",
            run,
            fmt3(write_mbs),
            fmt3(read_mbs),
            fmt3(rr_iops),
            fmt3(rw_iops),
            read_ops,
            write_ops,
            cache_dropped,
            write_sync.label()
        );
        seq_writes.push(write_mbs);
        seq_reads.push(read_mbs);
        rand_reads.push(rr_iops);
        rand_writes.push(rw_iops);
    }
    let _ = fs::remove_file(&path);
    println!(
        "storage median seq_write_mbs={} seq_read_mbs={} rand4k_read_iops={} rand4k_write_iops={}",
        fmt3(median(seq_writes)),
        fmt3(median(seq_reads)),
        fmt3(median(rand_reads)),
        fmt3(median(rand_writes))
    );
}

// ---------------------------------------------------------------------------
// info
// ---------------------------------------------------------------------------

fn run_info() {
    println!("runner name=potato-labs-runner version={}", env!("CARGO_PKG_VERSION"));
    println!("runner arch={} os={}", std::env::consts::ARCH, std::env::consts::OS);
    println!("runner logical_cpus={}", thread::available_parallelism().map(|n| n.get()).unwrap_or(0));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cache_policy_parses_expected_names() {
        assert_eq!(CachePolicy::parse("warm").unwrap(), CachePolicy::Warm);
        assert_eq!(CachePolicy::parse("drop").unwrap(), CachePolicy::Drop);
        assert_eq!(
            CachePolicy::parse("drop-if-supported").unwrap(),
            CachePolicy::DropIfSupported
        );
        assert_eq!(CachePolicy::parse("auto").unwrap(), CachePolicy::DropIfSupported);
        assert!(CachePolicy::parse("sometimes").is_err());
    }

    #[test]
    fn write_sync_parses_expected_names() {
        assert_eq!(WriteSyncMode::parse("each").unwrap(), WriteSyncMode::Each);
        assert_eq!(WriteSyncMode::parse("sync-each").unwrap(), WriteSyncMode::Each);
        assert_eq!(WriteSyncMode::parse("final").unwrap(), WriteSyncMode::Final);
        assert_eq!(WriteSyncMode::parse("buffered").unwrap(), WriteSyncMode::Final);
        assert!(WriteSyncMode::parse("never").is_err());
    }

    #[test]
    fn median_handles_even_and_odd_samples() {
        assert_eq!(median(vec![3.0, 1.0, 2.0]), 2.0);
        assert_eq!(median(vec![4.0, 1.0, 3.0, 2.0]), 2.5);
        assert!(median(Vec::new()).is_nan());
    }
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let command = args.get(1).map(|s| s.as_str()).unwrap_or("info");
    match command {
        "mem" => run_mem(&args[2..]),
        "latency" => run_latency(&args[2..]),
        "sha256" => run_sha256(&args[2..]),
        "storage" => run_storage(&args[2..]),
        "info" => run_info(),
        other => {
            eprintln!("Unknown subcommand: {}", other);
            eprintln!("Use: mem | latency | sha256 | storage | info");
            std::process::exit(2);
        }
    }
}

// Keep a helper that shows the runner can also hash arbitrary in-memory data
// with padding; used only by the recipient of the raw log, not by timing.
#[allow(dead_code)]
fn sha256_padded(data: &[u8]) -> [u32; 8] {
    let mut padded = data.to_vec();
    let bit_len = (data.len() as u64) * 8;
    padded.push(0x80);
    while padded.len() % 64 != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());
    let mut state: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];
    for chunk in padded.chunks_exact(64) {
        sha256_compress(&mut state, chunk);
    }
    state
}

#[allow(dead_code)]
fn _unused(_: &Path) {}
