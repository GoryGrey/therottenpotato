# Run the portable Potato Labs runner subcommands and keep raw logs in .\raw\.
# It does not fill the environment block and does not submit anything.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$stamp = [DateTime]::UtcNow.ToString("yyyy-MM-ddTHHmmssZ")
$out = Join-Path "raw" $stamp
New-Item -ItemType Directory -Force -Path $out | Out-Null

cargo build --release 2>&1 | Tee-Object -FilePath (Join-Path $out "build-output.log")
$bin = Join-Path "target\release" "potato-labs-runner.exe"
if (-not (Test-Path $bin)) { $bin = Join-Path "target\release" "potato-labs-runner" }

& $bin info | Tee-Object -FilePath (Join-Path $out "info.log")
& $bin mem --array-mb 128 --runs 5 | Tee-Object -FilePath (Join-Path $out "mem.log")
& $bin latency --working-set-mb 128 --stride-bytes 64 --runs 5 | Tee-Object -FilePath (Join-Path $out "latency.log")
& $bin sha256 --mb 128 --runs 3 --threads 1 | Tee-Object -FilePath (Join-Path $out "sha256-single.log")
$threads = [Environment]::ProcessorCount
& $bin sha256 --mb 128 --runs 3 --threads $threads | Tee-Object -FilePath (Join-Path $out "sha256-multi.log")
New-Item -ItemType Directory -Force -Path ".scratch" | Out-Null
& $bin storage --dir .scratch --size-mb 512 --block-kb 1024 --runtime-s 5 --runs 3 --cache-policy drop-if-supported --random-write-sync each | Tee-Object -FilePath (Join-Path $out "storage.log")
Remove-Item -Recurse -Force ".scratch" -ErrorAction SilentlyContinue

Write-Host "Raw logs written to $out"
Write-Host "Now run the gzip and clean-build measurements from README.md, record the environment, and validate a results JSON with scripts/import-lab-results.ts."
