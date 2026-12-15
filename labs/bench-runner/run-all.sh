#!/usr/bin/env bash
# Run the portable Potato Labs runner subcommands and keep raw logs in ./raw/.
# It does not fill the environment block and does not submit anything.
set -u
cd "$(dirname "$0")"

OUT="raw/$(date -u +%Y-%m-%dT%H%M%SZ)"
mkdir -p "$OUT"
cargo build --release 2>&1 | tee "$OUT/build-output.log"
BIN="target/release/potato-labs-runner"
if [ -f "${BIN}.exe" ]; then BIN="${BIN}.exe"; fi

"$BIN" info | tee "$OUT/info.log"
"$BIN" mem --array-mb 128 --runs 5 | tee "$OUT/mem.log"
"$BIN" latency --working-set-mb 128 --stride-bytes 64 --runs 5 | tee "$OUT/latency.log"
"$BIN" sha256 --mb 128 --runs 3 --threads 1 | tee "$OUT/sha256-single.log"
THREADS="$(nproc 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null || echo 4)"
"$BIN" sha256 --mb 128 --runs 3 --threads "$THREADS" | tee "$OUT/sha256-multi.log"
mkdir -p .scratch
"$BIN" storage --dir .scratch --size-mb 512 --block-kb 1024 --runtime-s 5 --runs 3 \
  --cache-policy drop-if-supported --random-write-sync each | tee "$OUT/storage.log"
rm -rf .scratch

echo "Raw logs written to $OUT"
echo "Now run the gzip and clean-build measurements from README.md, record the environment, and validate a results JSON with scripts/import-lab-results.ts."
