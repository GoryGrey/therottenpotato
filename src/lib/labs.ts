/**
 * Potato Labs testing framework, labs-1.0.0.
 *
 * This module defines what a Potato Labs test is, what environment must be
 * recorded and what makes a run valid. It contains no measurements and never
 * invents one. Imported results are stored as `preliminary` until a second,
 * independent machine reproduces the same test and configuration; only then
 * do they become `reproduced`. Nothing here sets `internal_verified` on its
 * own.
 *
 * Pure module: no Node built-ins, so the public pages can import it in a Worker.
 * File reading, attachments and database writes live in `labs-import.ts`.
 */

export const LABS_SCHEMA = 'potato-labs-results-1';
export const PROCEDURE_VERSION = 'labs-1.0.0';

import type { D1Database } from './d1';
import { exec, tableColumns } from './db';

export type TestCategory = 'cpu' | 'memory' | 'storage' | 'ai_inference' | 'software' | 'power' | 'system';

export const CATEGORY_LABELS: Record<TestCategory, string> = {
  cpu: 'CPU benchmarks',
  memory: 'Memory benchmarks',
  storage: 'Storage benchmarks',
  ai_inference: 'Local AI inference',
  software: 'Software performance',
  power: 'Power consumption',
  system: 'System behaviour and specifications',
};

export type EnvKind = 'text' | 'integer' | 'number';

export interface EnvFieldDef {
  key: string;
  label: string;
  kind: EnvKind;
  hint: string;
  /** Whether every run must record this field. */
  required: boolean;
}

/** The environment every run records. Test definitions can require more. */
export const ENV_FIELDS: readonly EnvFieldDef[] = [
  { key: 'machine_id', label: 'Machine label', kind: 'text', hint: 'A label the owner chooses for this machine, e.g. "desk-ryzen-7600". Used to tell independent submissions apart.', required: true },
  { key: 'cpu', label: 'CPU model', kind: 'text', hint: 'Exact model string, e.g. "AMD Ryzen 5 7600".', required: true },
  { key: 'cpu_cores', label: 'CPU physical cores', kind: 'integer', hint: 'Physical cores only, not threads.', required: true },
  { key: 'cpu_threads', label: 'CPU threads', kind: 'integer', hint: 'Logical processors visible to the OS.', required: true },
  { key: 'ram_gb', label: 'RAM size (GB)', kind: 'number', hint: 'Total usable memory in GB.', required: true },
  { key: 'ram_type', label: 'RAM type', kind: 'text', hint: 'e.g. DDR5, DDR4, LPDDR5X.', required: true },
  { key: 'ram_speed_mt', label: 'RAM speed (MT/s)', kind: 'integer', hint: 'Rated transfer rate, e.g. 6000.', required: true },
  { key: 'gpu', label: 'GPU', kind: 'text', hint: 'Discrete or integrated model, or "none".', required: true },
  { key: 'gpu_vram_gb', label: 'GPU VRAM (GB)', kind: 'number', hint: 'Dedicated VRAM. Use 0 for none or shared-memory only.', required: false },
  { key: 'gpu_driver', label: 'GPU driver', kind: 'text', hint: 'Driver version string, e.g. "Mesa 24.3.0" or "NVIDIA 565.57".', required: true },
  { key: 'os', label: 'Operating system', kind: 'text', hint: 'Distribution or edition and version.', required: true },
  { key: 'kernel', label: 'Kernel / build', kind: 'text', hint: 'Kernel release or OS build number.', required: true },
  { key: 'firmware', label: 'BIOS / firmware', kind: 'text', hint: 'BIOS/UEFI/bootloader version.', required: true },
  { key: 'storage_device', label: 'Storage device', kind: 'text', hint: 'Exact model of the drive tested or booted from.', required: true },
  { key: 'software_versions', label: 'Software versions', kind: 'text', hint: 'Semicolon-separated list of the relevant versions, e.g. "benchmark 1.2.3; runtime 0.5.1".', required: true },
  { key: 'power_meter', label: 'Power meter model', kind: 'text', hint: 'Wall meter model, or the internal sensor name. Required for power tests.', required: false },
  { key: 'ambient_c', label: 'Ambient temperature (°C)', kind: 'number', hint: 'Room temperature during the run.', required: false },
  { key: 'thermal_note', label: 'Thermal note', kind: 'text', hint: 'Cooling used, fan profile, or "ambient not measured".', required: true },
];

const ENV_BY_KEY = new Map(ENV_FIELDS.map((field) => [field.key, field]));

export const BASE_REQUIRED_ENV: readonly string[] = ENV_FIELDS.filter((field) => field.required).map((field) => field.key);

export type Direction = 'higher' | 'lower' | 'neutral';

export interface LabTestDef {
  key: string;
  label: string;
  category: TestCategory;
  /** What the number measures. */
  metric: string;
  /** Canonical unit. Imports must use exactly this unit. */
  unit: string;
  direction: Direction;
  /** Extra environment fields this test requires on top of BASE_REQUIRED_ENV. */
  extraEnv: readonly string[];
  /** Config keys required on top of tool and tool_version. */
  config: readonly { key: string; hint: string }[];
  procedure: readonly string[];
  validRun: string;
  caveats: readonly string[];
}

const TOOL = { key: 'tool', hint: 'Name of the benchmark or measurement tool.' } as const;
const TOOL_VERSION = { key: 'tool_version', hint: 'Exact version of that tool.' } as const;

export const LAB_TESTS: readonly LabTestDef[] = [
  {
    key: 'cpu.cinebench_2024_multi',
    label: 'Cinebench 2024 multi-core',
    category: 'cpu',
    metric: 'Rendered scene score, all cores',
    unit: 'pts',
    direction: 'higher',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION],
    procedure: [
      'Close every other application and let the machine idle for five minutes.',
      'Run the CPU multi-core test in Cinebench 2024 three times.',
      'Record the median of the three scores and keep all three raw results.',
    ],
    validRun: 'Three runs, same machine and environment, median reported with the run count.',
    caveats: ['Scores scale with core count, so they only compare within the same class.', 'Thermal throttling can lower the third run. Keep all three.'],
  },
  {
    key: 'cpu.cinebench_2024_single',
    label: 'Cinebench 2024 single-core',
    category: 'cpu',
    metric: 'Rendered scene score, one core',
    unit: 'pts',
    direction: 'higher',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION],
    procedure: [
      'Close every other application and let the machine idle for five minutes.',
      'Run the CPU single-core test in Cinebench 2024 three times.',
      'Record the median and keep all three raw results.',
    ],
    validRun: 'Three runs, same machine and environment, median reported with the run count.',
    caveats: ['Short runs are sensitive to background processes.', 'Do not compare across major Cinebench versions.'],
  },
  {
    key: 'cpu.geekbench_6_single',
    label: 'Geekbench 6 single-core',
    category: 'cpu',
    metric: 'Geekbench 6 CPU score, single core',
    unit: 'points',
    direction: 'higher',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION],
    procedure: ['Install Geekbench 6 from the official release.', 'Run the CPU benchmark three times with the default workload.', 'Record the median and export the raw result file.'],
    validRun: 'Three runs, median reported, raw result file attached.',
    caveats: ['Geekbench is proprietary; scoring weights are not fully public.', 'Results uploaded to the Geekbench browser can differ from local runs. Use local.'],
  },
  {
    key: 'cpu.geekbench_6_multi',
    label: 'Geekbench 6 multi-core',
    category: 'cpu',
    metric: 'Geekbench 6 CPU score, all cores',
    unit: 'points',
    direction: 'higher',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION],
    procedure: ['Install Geekbench 6 from the official release.', 'Run the CPU benchmark three times with the default workload.', 'Record the median and export the raw result file.'],
    validRun: 'Three runs, median reported, raw result file attached.',
    caveats: ['Geekbench is proprietary; scoring weights are not fully public.', 'Sustained load behaviour needs a separate thermal test.'],
  },
  {
    key: 'cpu.7zip_mips',
    label: '7-Zip built-in benchmark',
    category: 'cpu',
    metric: 'Dictionary compression and decompression throughput',
    unit: 'MIPS',
    direction: 'higher',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'threads', hint: 'Logical threads used, e.g. "all" or a number.' }],
    procedure: ['Open 7-Zip and run Tools > Benchmark.', 'Wait for the rated MIPS result.', 'Record the average MIPS and the thread count.'],
    validRun: 'One full benchmark pass with the thread count recorded; repeat three times and report the median.',
    caveats: ['Results move with thread count. Record it.', 'Different 7-Zip builds can report different numbers.'],
  },
  {
    key: 'cpu.kernel_compile_seconds',
    label: 'Kernel or project build time',
    category: 'cpu',
    metric: 'Wall-clock time to build a fixed source tree from clean',
    unit: 's',
    direction: 'lower',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'source', hint: 'Project and release tag, e.g. "linux v6.12".' }, { key: 'build_config', hint: 'Config target or defconfig name.' }, { key: 'toolchain', hint: 'Compiler and version.' }],
    procedure: ['Start from a clean checkout of the named source release.', 'Run the documented build command with a warm page cache.', 'Time the build with the same command three times and record the median.'],
    validRun: 'Three clean builds of the same source and config, median reported, command recorded.',
    caveats: ['Compiler version and config change the result completely. Both must be recorded.', 'Storage speed affects a build; do not present this as a pure CPU result.'],
  },
  {
    key: 'cpu.sha256_single_mb_s',
    label: 'SHA-256 throughput, single thread',
    category: 'cpu',
    metric: 'SHA-256 hashing throughput on one thread',
    unit: 'MB/s',
    direction: 'higher',
    extraEnv: [],
    config: [
      TOOL,
      TOOL_VERSION,
      { key: 'input_mb', hint: 'MiB hashed per thread per run.' },
      { key: 'block_bytes', hint: 'Hash block size in bytes (64 for SHA-256).' },
      { key: 'runs', hint: 'Timed runs in the median.' },
    ],
    procedure: [
      'Build the portable runner from a clean checkout with the recorded toolchain.',
      'Let the machine idle, then hash the recorded input size three times on one thread with no other workload running.',
      'Record the median throughput in MB/s and keep the full runner output.',
    ],
    validRun: 'Three timed runs of the same input size on the same machine, median reported, tool version and build recorded.',
    caveats: [
      "This measures the runner's SHA-256 implementation, not a general CPU score and not every hashing workload.",
      'Mini PCs and laptops can throttle during long runs; keep every run and note the thermal conditions.',
    ],
  },
  {
    key: 'cpu.sha256_multi_mb_s',
    label: 'SHA-256 throughput, all threads',
    category: 'cpu',
    metric: 'SHA-256 hashing throughput across the recorded worker threads',
    unit: 'MB/s',
    direction: 'higher',
    extraEnv: [],
    config: [
      TOOL,
      TOOL_VERSION,
      { key: 'input_mb', hint: 'MiB hashed per thread per run.' },
      { key: 'block_bytes', hint: 'Hash block size in bytes (64 for SHA-256).' },
      { key: 'threads', hint: 'Worker threads hashing in parallel.' },
      { key: 'runs', hint: 'Timed runs in the median.' },
    ],
    procedure: [
      'Build the portable runner from a clean checkout with the recorded toolchain.',
      'Let the machine idle, then hash the recorded input size on every worker thread three times.',
      'Record the median aggregate throughput in MB/s and keep the full runner output.',
    ],
    validRun: 'Three timed runs with the same thread count and input size, median reported, tool version recorded.',
    caveats: [
      'Thread count is part of the test. A different thread count is a different configuration.',
      'Short runs include thread start and join overhead; do not read small differences as scaling.',
    ],
  },
  {
    key: 'memory.stream_copy_gbs',
    label: 'STREAM Copy bandwidth',
    category: 'memory',
    metric: 'Sustained copy bandwidth',
    unit: 'GB/s',
    direction: 'higher',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'array_size_mb', hint: 'Per-array size in MB; must be several times larger than cache.' }, { key: 'threads', hint: 'Threads used.' }, { key: 'compiler_flags', hint: 'Compiler and flags used to build STREAM.' }],
    procedure: ['Build STREAM from source with the recorded compiler and flags.', 'Choose an array size well above the last-level cache.', 'Run five times and record the median Copy result.'],
    validRun: 'Five runs with the same array size, median reported, build flags recorded.',
    caveats: ['Small arrays measure cache, not RAM.', 'Memory timings and channel count dominate the result.'],
  },
  {
    key: 'memory.stream_triad_gbs',
    label: 'STREAM Triad bandwidth',
    category: 'memory',
    metric: 'Sustained triad bandwidth',
    unit: 'GB/s',
    direction: 'higher',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'array_size_mb', hint: 'Per-array size in MB.' }, { key: 'threads', hint: 'Threads used.' }, { key: 'compiler_flags', hint: 'Compiler and flags used to build STREAM.' }],
    procedure: ['Build STREAM from source with the recorded compiler and flags.', 'Choose an array size well above the last-level cache.', 'Run five times and record the median Triad result.'],
    validRun: 'Five runs with the same array size, median reported, build flags recorded.',
    caveats: ['Small arrays measure cache, not RAM.', 'NUMA systems need a recorded placement policy.'],
  },
  {
    key: 'memory.latency_ns',
    label: 'Pointer-chase memory latency',
    category: 'memory',
    metric: 'Dependent-load latency at a recorded working set',
    unit: 'ns',
    direction: 'lower',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'working_set_mb', hint: 'Working set size in MB, above last-level cache.' }, { key: 'stride_bytes', hint: 'Stride between accesses in bytes.' }],
    procedure: ['Run the latency measurement with the recorded working set and stride.', 'Use one thread pinned to a core.', 'Run five times and record the median.'],
    validRun: 'Five runs, same working set and stride, median reported, pinning noted.',
    caveats: ['Latency depends on the working set size. A different size is a different test.', 'Virtualisation adds a large penalty.'],
  },
  {
    key: 'storage.seq_read_mbs',
    label: 'Storage sequential read',
    category: 'storage',
    metric: 'Sequential read bandwidth',
    unit: 'MB/s',
    direction: 'higher',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'device', hint: 'Device tested, e.g. "/dev/nvme0n1" or a drive letter.' }, { key: 'filesystem', hint: 'Filesystem, or "raw block device".' }, { key: 'block_size_kb', hint: 'Request size in KB.' }, { key: 'queue_depth', hint: 'Queue depth.' }],
    procedure: ['Use a dedicated test file or an unmounted raw device.', 'Run the recorded read workload three times, dropping caches between runs if the tool requires it.', 'Record the median and keep the tool output.'],
    validRun: 'Three runs with the same file size, block size and queue depth; median reported.',
    caveats: ['A cache-warm read measures RAM, not the drive. Record whether caches were dropped.', 'Drive cache and SLC behaviour change long runs. Note the test size.'],
  },
  {
    key: 'storage.seq_write_mbs',
    label: 'Storage sequential write',
    category: 'storage',
    metric: 'Sequential write bandwidth',
    unit: 'MB/s',
    direction: 'higher',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'device', hint: 'Device tested.' }, { key: 'filesystem', hint: 'Filesystem, or "raw block device".' }, { key: 'block_size_kb', hint: 'Request size in KB.' }, { key: 'queue_depth', hint: 'Queue depth.' }, { key: 'file_size_gb', hint: 'Test file size in GB.' }],
    procedure: ['Write a fresh test file large enough to exceed any cache.', 'Run the recorded write workload three times on a fresh file.', 'Record the median and keep the tool output.'],
    validRun: 'Three runs on fresh files, same size and queue depth; median reported.',
    caveats: ['Write results fall once the SLC cache fills. A short run overstates sustained speed.', 'Full drives write slower. Record free space.'],
  },
  {
    key: 'storage.rand_4k_read_iops',
    label: 'Storage random 4K read',
    category: 'storage',
    metric: 'Random 4K read input/output operations per second',
    unit: 'IOPS',
    direction: 'higher',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'device', hint: 'Device tested.' }, { key: 'filesystem', hint: 'Filesystem, or "raw block device".' }, { key: 'block_size_kb', hint: 'Request size in KB; 4 for this test.' }, { key: 'queue_depth', hint: 'Queue depth.' }, { key: 'runtime_s', hint: 'Run duration in seconds.' }],
    procedure: ['Run the recorded random-read workload for the recorded duration.', 'Use the same block size, queue depth and job count each time.', 'Run three times and record the median IOPS.'],
    validRun: 'Three runs of the same duration and configuration; median reported.',
    caveats: ['Queue depth changes IOPS by a large factor. It is part of the test definition.', 'Do not compare SATA and NVMe at the same queue depth and call it a fair fight.'],
  },
  {
    key: 'storage.rand_4k_write_iops',
    label: 'Storage random 4K write',
    category: 'storage',
    metric: 'Random 4K write input/output operations per second',
    unit: 'IOPS',
    direction: 'higher',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'device', hint: 'Device tested.' }, { key: 'filesystem', hint: 'Filesystem, or "raw block device".' }, { key: 'block_size_kb', hint: 'Request size in KB; 4 for this test.' }, { key: 'queue_depth', hint: 'Queue depth.' }, { key: 'runtime_s', hint: 'Run duration in seconds.' }],
    procedure: ['Run the recorded random-write workload for the recorded duration.', 'Use the same block size, queue depth and job count each time.', 'Run three times and record the median IOPS.'],
    validRun: 'Three runs of the same duration and configuration; median reported.',
    caveats: ['Write caches and SLC behaviour can make short runs look far faster than sustained use.', 'Write endurance is not measured by this test.'],
  },
  {
    key: 'ai.prompt_eval_tokens_per_s',
    label: 'Local LLM prompt processing speed',
    category: 'ai_inference',
    metric: 'Prompt evaluation throughput',
    unit: 'tokens/s',
    direction: 'higher',
    extraEnv: ['gpu_vram_gb'],
    config: [TOOL, TOOL_VERSION, { key: 'runtime', hint: 'Runtime name, e.g. "llama.cpp" or "Ollama".' }, { key: 'model', hint: 'Exact model and file, e.g. "Qwen2.5-Coder-14B Q4_K_M".' }, { key: 'quantisation', hint: 'Quantisation, e.g. "Q4_K_M".' }, { key: 'context_length', hint: 'Context length in tokens.' }, { key: 'gpu_layers', hint: 'Number of layers offloaded to the GPU, or "all"/"none".' }],
    procedure: ['Load the recorded model and context size.', 'Run the runtime\'s own benchmark mode with the recorded prompt length.', 'Record the prompt-processing rate and keep the full log.'],
    validRun: 'The model, quantisation, context length and runtime version are all recorded; the raw log is attached.',
    caveats: ['Numbers move with context length and quantisation. A different quantisation is a different test.', 'Short prompts are dominated by overhead.'],
  },
  {
    key: 'ai.generation_tokens_per_s',
    label: 'Local LLM generation speed',
    category: 'ai_inference',
    metric: 'Token generation throughput',
    unit: 'tokens/s',
    direction: 'higher',
    extraEnv: ['gpu_vram_gb'],
    config: [TOOL, TOOL_VERSION, { key: 'runtime', hint: 'Runtime name.' }, { key: 'model', hint: 'Exact model and file.' }, { key: 'quantisation', hint: 'Quantisation.' }, { key: 'context_length', hint: 'Context length in tokens.' }, { key: 'gpu_layers', hint: 'Layers offloaded to the GPU, or "all"/"none".' }],
    procedure: ['Load the recorded model and context size.', 'Run the runtime\'s generation benchmark with the recorded output length.', 'Record generation throughput and keep the full log.'],
    validRun: 'Model, quantisation, context length, output length and runtime version recorded; raw log attached.',
    caveats: ['Generation speed is memory-bandwidth bound on most GPUs.', 'Do not mix CPU-only and GPU-offloaded results in one number.'],
  },
  {
    key: 'ai.time_to_first_token_ms',
    label: 'Local LLM time to first token',
    category: 'ai_inference',
    metric: 'Time from request to first generated token',
    unit: 'ms',
    direction: 'lower',
    extraEnv: ['gpu_vram_gb'],
    config: [TOOL, TOOL_VERSION, { key: 'runtime', hint: 'Runtime name.' }, { key: 'model', hint: 'Exact model and file.' }, { key: 'quantisation', hint: 'Quantisation.' }, { key: 'context_length', hint: 'Context length in tokens.' }, { key: 'prompt_tokens', hint: 'Prompt length in tokens.' }, { key: 'gpu_layers', hint: 'Layers offloaded to the GPU.' }],
    procedure: ['Load the recorded model and context size.', 'Send the same recorded prompt three times and time the first token.', 'Record the median latency and keep the logs.'],
    validRun: 'Three requests with the same prompt and context; median reported and raw logs attached.',
    caveats: ['Includes prompt processing. A long prompt makes this number larger.', 'First request after load can include model paging. Record whether the model was warm.'],
  },
  {
    key: 'ai.peak_vram_gb',
    label: 'Local LLM peak memory use',
    category: 'ai_inference',
    metric: 'Peak GPU memory allocated while running the recorded model',
    unit: 'GB',
    direction: 'neutral',
    extraEnv: ['gpu_vram_gb'],
    config: [TOOL, TOOL_VERSION, { key: 'runtime', hint: 'Runtime name.' }, { key: 'model', hint: 'Exact model and file.' }, { key: 'quantisation', hint: 'Quantisation.' }, { key: 'context_length', hint: 'Context length in tokens.' }, { key: 'gpu_layers', hint: 'Layers offloaded to the GPU.' }, { key: 'measurement_tool', hint: 'What reported the peak, e.g. "nvidia-smi", "rocm-smi" or runtime log.' }],
    procedure: ['Load the recorded model and context size.', 'Run the recorded generation workload while sampling memory use.', 'Record the peak and keep the sampler output.'],
    validRun: 'The model, quantisation, context length and measurement tool are recorded; sampler output attached.',
    caveats: ['Peak memory differs between runtimes for the same model.', 'This is a measured value, not a recommendation.'],
  },
  {
    key: 'ai.image_inference_seconds',
    label: 'Local image model inference time',
    category: 'ai_inference',
    metric: 'Median wall-clock time to process one image at the recorded input size',
    unit: 's',
    direction: 'lower',
    extraEnv: ['gpu_vram_gb'],
    config: [
      TOOL,
      TOOL_VERSION,
      { key: 'runtime', hint: 'Runtime name, e.g. "PyTorch" or "ONNX Runtime".' },
      { key: 'model', hint: 'Exact model name and weights file.' },
      { key: 'model_sha256', hint: 'SHA-256 of the weights file used.' },
      { key: 'backend', hint: 'Inference backend, e.g. "pytorch" or "onnx".' },
      { key: 'device', hint: 'Device used, e.g. "cpu" or "cuda".' },
      { key: 'input_size', hint: 'Model input resolution, e.g. "1024x1024".' },
      { key: 'image', hint: 'Test image identifier and pixel dimensions.' },
      { key: 'warmup_runs', hint: 'Untimed warm-up runs before measurement.' },
      { key: 'runs', hint: 'Timed runs included in the median.' },
    ],
    procedure: [
      'Load the recorded model and weights on the recorded device and backend.',
      'Run one or more untimed warm-up inferences on the recorded test image.',
      'Time at least three single-image inferences, record the median in seconds and keep the full log.',
    ],
    validRun: 'Model checksum, backend, device, input size, test image, warm-up count and run count are recorded; raw log attached.',
    caveats: [
      'Time depends on the input resolution, CPU threads and background load. A different image or size is a different test.',
      'Single-image wall time includes preprocessing and postprocessing. It is not a pure model FLOPs measurement.',
    ],
  },
  {
    key: 'ai.peak_rss_gb',
    label: 'Local model peak process memory',
    category: 'ai_inference',
    metric: 'Peak resident or working-set memory of the inference process',
    unit: 'GB',
    direction: 'neutral',
    extraEnv: ['gpu_vram_gb'],
    config: [
      TOOL,
      TOOL_VERSION,
      { key: 'runtime', hint: 'Runtime name.' },
      { key: 'model', hint: 'Exact model name and weights file.' },
      { key: 'backend', hint: 'Inference backend.' },
      { key: 'device', hint: 'Device used.' },
      { key: 'input_size', hint: 'Model input resolution.' },
      { key: 'measurement_tool', hint: 'What reported the peak, e.g. "Windows GetProcessMemoryInfo PeakWorkingSetSize" or "/usr/bin/time -v".' },
    ],
    procedure: [
      'Start a fresh inference process and load the recorded model.',
      'Run the recorded inference workload while the named tool records the process peak memory.',
      'Record the peak in GB and keep the tool output.',
    ],
    validRun: 'Model, backend, device, input size and measurement tool are recorded; the peak is taken from a fresh process and the raw output is attached.',
    caveats: [
      'Peak process memory includes the runtime, libraries and model weights. It is not the model file size.',
      'Operating-system accounting differs between Windows working set and Linux resident set size. Record the tool.',
    ],
  },
  {
    key: 'ai.video_frames_per_s',
    label: 'Local video model processing speed',
    category: 'ai_inference',
    metric: 'Frames processed per second for video segmentation',
    unit: 'fps',
    direction: 'higher',
    extraEnv: ['gpu_vram_gb'],
    config: [
      TOOL,
      TOOL_VERSION,
      { key: 'runtime', hint: 'Runtime name.' },
      { key: 'model', hint: 'Exact model name and weights file.' },
      { key: 'backend', hint: 'Inference backend.' },
      { key: 'device', hint: 'Device used.' },
      { key: 'input_size', hint: 'Model input resolution.' },
      { key: 'resolution', hint: 'Source video resolution, e.g. "640x360".' },
      { key: 'batch', hint: 'Frames per inference batch.' },
      { key: 'frames', hint: 'Total source frames processed.' },
      { key: 'runs', hint: 'Timed runs included in the median.' },
    ],
    procedure: [
      'Use the recorded source video, resolution and frame count.',
      'Run the recorded video segmentation command with the recorded batch size three times.',
      'Record the median frames per second and keep the full log and output file.',
    ],
    validRun: 'Source video, resolution, frame count, batch size, backend and device are recorded; median of three runs reported and raw log attached.',
    caveats: [
      'Video speed depends on resolution, batch size and frame count. A different clip is a different test.',
      'Encoding and disk writes are included in wall time. A faster encoder or drive changes the result.',
    ],
  },
  {
    key: 'software.build_time_seconds',
    label: 'Project build time',
    category: 'software',
    metric: 'Wall-clock time to build a named project from clean',
    unit: 's',
    direction: 'lower',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'project', hint: 'Project name and commit or tag.' }, { key: 'build_command', hint: 'Exact command.' }, { key: 'toolchain', hint: 'Compiler or runtime version.' }, { key: 'cores_used', hint: 'Parallelism.' }, { key: 'cache_state', hint: 'e.g. "clean, cold cache".' }],
    procedure: ['Start from a clean checkout with the recorded cache state.', 'Run the recorded build command.', 'Time the build three times and record the median.'],
    validRun: 'Three clean builds of the same revision and command; median reported.',
    caveats: ['Cache state and storage speed change the result. Both are recorded.', 'Not a general measure of software quality.'],
  },
  {
    key: 'software.gzip_compress_mbs',
    label: 'gzip compression throughput',
    category: 'software',
    metric: 'Compression throughput at the recorded gzip level',
    unit: 'MB/s',
    direction: 'higher',
    extraEnv: [],
    config: [
      TOOL,
      TOOL_VERSION,
      { key: 'level', hint: 'gzip compression level (1-9).' },
      { key: 'input_bytes', hint: 'Exact size of the input file in bytes.' },
      { key: 'input_generator', hint: 'How the deterministic input file is produced.' },
    ],
    procedure: [
      'Generate the recorded input file and keep its size and generation method.',
      'Compress it three times with the recorded gzip version and level, timing each run on a fresh output file.',
      'Record the median throughput in MB/s and keep the archive size and the full log.',
    ],
    validRun: 'Three runs on the same input file and level, median reported, input size and generator recorded.',
    caveats: [
      'Compression ratio depends on the input. A different generator or file is a different test.',
      'gzip is single-threaded, so this is a single-core software measurement, not a whole-machine score.',
    ],
  },
  {
    key: 'software.gzip_decompress_mbs',
    label: 'gzip decompression throughput',
    category: 'software',
    metric: 'Decompression throughput for the recorded gzip archive',
    unit: 'MB/s',
    direction: 'higher',
    extraEnv: [],
    config: [
      TOOL,
      TOOL_VERSION,
      { key: 'level', hint: 'gzip compression level used to create the archive.' },
      { key: 'input_bytes', hint: 'Exact size of the uncompressed input file in bytes.' },
      { key: 'input_generator', hint: 'How the deterministic input file is produced.' },
    ],
    procedure: [
      'Generate the recorded input file and compress it once at the recorded level.',
      'Decompress the archive to the null device three times, timing each run.',
      'Record the median uncompressed throughput in MB/s and keep the full log.',
    ],
    validRun: 'Three decompressions of the same archive, median reported, input size and generator recorded.',
    caveats: [
      'Decompression is faster than compression and depends less on input content, but the archive must be the same.',
      'Output written to the null device excludes final storage writes; a real file extract is a different test.',
    ],
  },
  {
    key: 'software.startup_time_seconds',
    label: 'Application cold start time',
    category: 'software',
    metric: 'Time from launch to a usable window',
    unit: 's',
    direction: 'lower',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'application', hint: 'Application name.' }, { key: 'application_version', hint: 'Version.' }, { key: 'command', hint: 'Exact command or shortcut used.' }, { key: 'state', hint: 'e.g. "cold, first launch after boot".' }, { key: 'measurement', hint: 'How the end point was defined and timed.' }],
    procedure: ['Define the end point in advance (window shown, first frame, prompt ready).', 'Run the recorded command from the recorded state three times.', 'Record the median and keep the timings.'],
    validRun: 'Three runs from the same state with the end point defined; median reported.',
    caveats: ['Cold and warm starts are different tests.', 'Small differences are noise. Do not over-read them.'],
  },
  {
    key: 'software.render_fps',
    label: 'Rendered workload frame rate',
    category: 'software',
    metric: 'Average frames per second in a recorded workload',
    unit: 'fps',
    direction: 'higher',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'application', hint: 'Application or game.' }, { key: 'scene', hint: 'Named scene, route or built-in benchmark.' }, { key: 'resolution', hint: 'e.g. "1920x1080".' }, { key: 'graphics_api', hint: 'e.g. Vulkan, DX12, OpenGL.' }, { key: 'preset', hint: 'Quality preset.' }],
    procedure: ['Use the named scene or built-in benchmark with the recorded settings.', 'Run three passes and record the average frame rate for each.', 'Report the median and keep the logs.'],
    validRun: 'Three passes with the same scene, resolution, API and preset; median reported.',
    caveats: ['Average frame rate hides stutter. Frame-time data is a separate measurement.', 'Driver versions move results. Record the driver.'],
  },
  {
    key: 'power.idle_watts',
    label: 'Idle power draw at the wall',
    category: 'power',
    metric: 'Average power draw at the wall while idle',
    unit: 'W',
    direction: 'lower',
    extraEnv: ['power_meter'],
    config: [TOOL, TOOL_VERSION, { key: 'meter', hint: 'Meter model or sensor.' }, { key: 'sample_window_s', hint: 'Averaging window in seconds.' }, { key: 'load_state', hint: 'What "idle" means here, e.g. "desktop, no apps, 10 min after boot".' }],
    procedure: ['Connect the device to the recorded meter at the wall.', 'Wait for the recorded idle period, then average over the sample window.', 'Record the average and keep the meter readings.'],
    validRun: 'Wall meter recorded, sample window and idle definition stated; one average per run.',
    caveats: ['A software sensor is not a wall measurement. Say which one was used.', 'Peripherals and chargers change the number. Record what was connected.'],
  },
  {
    key: 'power.load_watts',
    label: 'Sustained load power draw at the wall',
    category: 'power',
    metric: 'Average power draw at the wall under a recorded sustained load',
    unit: 'W',
    direction: 'lower',
    extraEnv: ['power_meter'],
    config: [TOOL, TOOL_VERSION, { key: 'meter', hint: 'Meter model or sensor.' }, { key: 'load', hint: 'Load tool and settings.' }, { key: 'duration_s', hint: 'Sustained load duration in seconds.' }, { key: 'sample_window_s', hint: 'Averaging window.' }],
    procedure: ['Apply the recorded sustained load for the recorded duration.', 'Average the meter reading over the recorded window after the load stabilises.', 'Record the average and keep the readings.'],
    validRun: 'Wall meter recorded, load and duration stated; one average per run.',
    caveats: ['Short peaks are not sustained power.', 'A software sensor can misreport board power.'],
  },
  {
    key: 'power.energy_per_task_wh',
    label: 'Energy per completed task',
    category: 'power',
    metric: 'Energy used to complete one recorded task',
    unit: 'Wh',
    direction: 'lower',
    extraEnv: ['power_meter'],
    config: [TOOL, TOOL_VERSION, { key: 'meter', hint: 'Meter model or sensor.' }, { key: 'task', hint: 'The task, e.g. one build or one inference run.' }, { key: 'result_value', hint: 'The task result achieved, with its unit.' }],
    procedure: ['Reset the meter, run the recorded task once, and read the energy used.', 'Repeat three times and record the median.', 'Record the task result so efficiency can be compared.'],
    validRun: 'Three runs of the same task; median reported, result recorded.',
    caveats: ['A faster part can use more energy. Speed and efficiency are separate numbers.', 'Meter granularity limits precision on short tasks.'],
  },
  {
    key: 'system.cold_boot_seconds',
    label: 'Cold boot to usable desktop',
    category: 'system',
    metric: 'Time from power-on to a usable desktop or shell prompt',
    unit: 's',
    direction: 'lower',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'end_point', hint: 'What counts as ready, e.g. "desktop shown" or "login prompt".' }, { key: 'state', hint: 'e.g. "cold, after full shutdown".' }, { key: 'measurement', hint: 'How it was timed.' }],
    procedure: ['Define the end point in advance.', 'Cold boot the machine three times and time each boot.', 'Record the median and keep the timings.'],
    validRun: 'Three cold boots with a defined end point; median reported.',
    caveats: ['Firmware settings, fast boot and attached devices all change the result.', 'Resume from sleep is a different test.'],
  },
  {
    key: 'system.suspend_resume_seconds',
    label: 'Suspend to resume time',
    category: 'system',
    metric: 'Time from wake request to usable state',
    unit: 's',
    direction: 'lower',
    extraEnv: [],
    config: [TOOL, TOOL_VERSION, { key: 'state', hint: 'e.g. "S3 sleep" or "s2idle".' }, { key: 'end_point', hint: 'What counts as resumed.' }, { key: 'measurement', hint: 'How it was timed.' }],
    procedure: ['Put the machine into the recorded sleep state.', 'Wake it and time until the recorded end point.', 'Repeat three times and record the median.'],
    validRun: 'Three suspend/resume cycles in the same state; median reported.',
    caveats: ['Some hardware fails to resume correctly. A failed wake is recorded as a failure, not a time.', 'Sleep states differ in what they save.'],
  },
];

const TEST_BY_KEY = new Map(LAB_TESTS.map((test) => [test.key, test]));

export function labTest(key: string): LabTestDef | null {
  return TEST_BY_KEY.get(key) ?? null;
}

export function testsByCategory(): { category: TestCategory; label: string; tests: LabTestDef[] }[] {
  const order = Object.keys(CATEGORY_LABELS) as TestCategory[];
  return order
    .map((category) => ({
      category,
      label: CATEGORY_LABELS[category],
      tests: LAB_TESTS.filter((test) => test.category === category),
    }))
    .filter((group) => group.tests.length > 0);
}

/** Fields a test requires: the base set plus anything the test adds. */
export function requiredEnvFor(test: LabTestDef): string[] {
  return [...BASE_REQUIRED_ENV, ...test.extraEnv];
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export interface RawAttachmentInput {
  path?: unknown;
  media_type?: unknown;
  sha256?: unknown;
}

export interface RawRunInput {
  test_key?: unknown;
  product_slug?: unknown;
  experiment_slug?: unknown;
  value?: unknown;
  unit?: unknown;
  recorded_at?: unknown;
  run_count?: unknown;
  environment?: unknown;
  config?: unknown;
  raw_attachment?: unknown;
  notes?: unknown;
}

export interface ValidationContext {
  /** Product slugs that exist in the catalogue. When given, the product must be in it. */
  products?: ReadonlySet<string>;
  /** Experiment slugs that exist in the catalogue. */
  experiments?: ReadonlySet<string>;
  /** Current time, for the future-date check. */
  now?: Date;
}

export type EnvValue = string | number;
export type ConfigValue = string | number | boolean;

export interface NormalisedRun {
  index: number;
  testKey: string;
  test: LabTestDef;
  productSlug: string;
  experimentSlug: string | null;
  value: number;
  unit: string;
  recordedAt: string;
  runCount: number;
  environment: Record<string, EnvValue>;
  config: Record<string, ConfigValue>;
  attachment: { path: string; mediaType: string; sha256: string | null } | null;
  notes: string | null;
  machineId: string;
  /** Hash of the normalised environment (everything, including machine_id). */
  environmentHash: string;
  /** Hash of the hardware/software identity, without machine_id. Used to match reproductions. */
  hardwareKey: string;
  /** Hash of the test key, unit and configuration. */
  configKey: string;
}

export interface RunValidation {
  ok: boolean;
  errors: string[];
  run: NormalisedRun | null;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const KEY_RE = /^[a-z0-9_]{1,40}$/;
const PLACEHOLDER_RE = /^(?:todo|tbd|tba|placeholder|example|example value|changeme|change me|xxx+|\.\.\.|<[^>]*>)$/i;

function isPlaceholder(value: string): boolean {
  return PLACEHOLDER_RE.test(value.trim());
}

function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Deterministic JSON so the same content always hashes the same way. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalJson(entry)).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const view = new Uint8Array(bytes);
  const buffer = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const HARDWARE_FIELDS = [
  'cpu',
  'cpu_cores',
  'cpu_threads',
  'ram_gb',
  'ram_type',
  'ram_speed_mt',
  'gpu',
  'gpu_vram_gb',
  'gpu_driver',
  'os',
  'kernel',
  'firmware',
  'storage_device',
] as const;

/**
 * Validate one run without touching a database. All structural problems are
 * returned together so an owner can fix the whole file in one pass.
 */
export async function validateRun(raw: RawRunInput, index: number, ctx: ValidationContext = {}): Promise<RunValidation> {
  const errors: string[] = [];
  const label = `Run ${index + 1}`;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: [`${label}: not an object.`], run: null };
  }

  const testKey = typeof raw.test_key === 'string' ? raw.test_key.trim() : '';
  const test = labTest(testKey);
  if (!test) {
    errors.push(`${label}: unknown test_key "${testKey || '(missing)'}". Run with --list-tests to see the catalogue.`);
  }

  const productSlug = typeof raw.product_slug === 'string' ? raw.product_slug.trim() : '';
  if (!SLUG_RE.test(productSlug)) errors.push(`${label}: product_slug is missing or not a valid slug.`);
  else if (ctx.products && !ctx.products.has(productSlug)) errors.push(`${label}: product "${productSlug}" is not in the catalogue.`);

  let experimentSlug: string | null = null;
  if (raw.experiment_slug !== undefined && raw.experiment_slug !== null && raw.experiment_slug !== '') {
    if (typeof raw.experiment_slug !== 'string' || !SLUG_RE.test(raw.experiment_slug.trim())) {
      errors.push(`${label}: experiment_slug is not a valid slug.`);
    } else {
      experimentSlug = raw.experiment_slug.trim();
      if (ctx.experiments && !ctx.experiments.has(experimentSlug)) errors.push(`${label}: experiment "${experimentSlug}" does not exist.`);
    }
  }

  const value = parseNumber(raw.value);
  if (value === null) errors.push(`${label}: value must be a finite number.`);
  else if (value <= 0) errors.push(`${label}: value must be greater than zero.`);
  else if (value > 1e12) errors.push(`${label}: value looks implausible (above 1e12).`);

  if (!test) {
    // Cannot check unit, environment or config without the test definition.
    return { ok: false, errors, run: null };
  }

  const suppliedUnit = typeof raw.unit === 'string' ? raw.unit.trim() : '';
  if (suppliedUnit.toLowerCase() !== test.unit.toLowerCase()) {
    errors.push(`${label}: unit must be "${test.unit}" for ${test.key} (got "${suppliedUnit || '(missing)'}").`);
  }

  let recordedAt = '';
  if (typeof raw.recorded_at !== 'string' || raw.recorded_at.trim() === '') {
    errors.push(`${label}: recorded_at is required (ISO 8601 date/time).`);
  } else {
    const parsed = new Date(raw.recorded_at);
    if (Number.isNaN(parsed.getTime())) errors.push(`${label}: recorded_at is not a valid date.`);
    else {
      const now = ctx.now ?? new Date();
      if (parsed.getTime() > now.getTime() + 24 * 60 * 60 * 1000) errors.push(`${label}: recorded_at is in the future.`);
      if (parsed.getUTCFullYear() < 2000) errors.push(`${label}: recorded_at is before 2000.`);
      recordedAt = parsed.toISOString();
    }
  }

  let runCount = 1;
  if (raw.run_count === undefined || raw.run_count === null || raw.run_count === '') {
    errors.push(`${label}: run_count is required (how many runs the reported value summarises, at least 1).`);
  } else {
    const parsed = parseNumber(raw.run_count);
    if (parsed === null || !Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
      errors.push(`${label}: run_count must be a whole number between 1 and 1000.`);
    } else {
      runCount = parsed;
    }
  }

  // Environment
  const environment: Record<string, EnvValue> = {};
  const rawEnv = raw.environment;
  if (!rawEnv || typeof rawEnv !== 'object' || Array.isArray(rawEnv)) {
    errors.push(`${label}: environment object is required.`);
  } else {
    const envRecord = rawEnv as Record<string, unknown>;
    for (const fieldKey of requiredEnvFor(test)) {
      const def = ENV_BY_KEY.get(fieldKey);
      if (!def) continue;
      const entry = envRecord[fieldKey];
      if (entry === undefined || entry === null || entry === '') {
        errors.push(`${label}: environment.${fieldKey} (${def.label}) is required for ${test.key}.`);
        continue;
      }
      const parsed = normaliseEnvValue(def, entry, `${label}: environment.${fieldKey}`, errors);
      if (parsed !== null) environment[fieldKey] = parsed;
    }
    // Optional environment fields are validated only when supplied.
    for (const def of ENV_FIELDS) {
      if (requiredEnvFor(test).includes(def.key)) continue;
      const entry = envRecord[def.key];
      if (entry === undefined || entry === null || entry === '') continue;
      const parsed = normaliseEnvValue(def, entry, `${label}: environment.${def.key}`, errors);
      if (parsed !== null) environment[def.key] = parsed;
    }
    // Reject unknown keys so a typo does not silently drop a recorded field.
    for (const key of Object.keys(envRecord)) {
      if (!ENV_BY_KEY.has(key)) errors.push(`${label}: environment.${key} is not a recognised environment field.`);
    }
  }

  // Config
  const config: Record<string, ConfigValue> = {};
  const rawConfig = raw.config;
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    errors.push(`${label}: config object is required.`);
  } else {
    const configRecord = rawConfig as Record<string, unknown>;
    const requiredConfig = [TOOL.key, TOOL_VERSION.key, ...test.config.map((entry) => entry.key)];
    const uniqueRequired = [...new Set(requiredConfig)];
    const keys = Object.keys(configRecord);
    if (keys.length > 30) errors.push(`${label}: config has too many keys (maximum 30).`);
    for (const configKey of uniqueRequired) {
      const entry = configRecord[configKey];
      if (entry === undefined || entry === null || entry === '') {
        errors.push(`${label}: config.${configKey} is required for ${test.key}.`);
        continue;
      }
      const parsed = normaliseConfigValue(entry, `${label}: config.${configKey}`, errors);
      if (parsed !== null) config[configKey] = parsed;
    }
    for (const key of keys) {
      if (!KEY_RE.test(key)) {
        errors.push(`${label}: config key "${key}" must use lowercase letters, digits and underscores only.`);
        continue;
      }
      if (uniqueRequired.includes(key)) continue;
      const entry = configRecord[key];
      if (entry === undefined || entry === null || entry === '') continue;
      const parsed = normaliseConfigValue(entry, `${label}: config.${key}`, errors);
      if (parsed !== null) config[key] = parsed;
    }
  }

  // Raw attachment description. The file itself is checked and copied at import.
  let attachment: NormalisedRun['attachment'] = null;
  const rawAttachment = raw.raw_attachment;
  if (rawAttachment !== undefined && rawAttachment !== null) {
    if (typeof rawAttachment !== 'object' || Array.isArray(rawAttachment)) {
      errors.push(`${label}: raw_attachment must be an object with a path.`);
    } else {
      const att = rawAttachment as RawAttachmentInput;
      const attPath = typeof att.path === 'string' ? att.path.trim() : '';
      if (attPath === '' || isPlaceholder(attPath)) errors.push(`${label}: raw_attachment.path is required when raw_attachment is present.`);
      const mediaType = typeof att.media_type === 'string' && att.media_type.trim() !== '' ? att.media_type.trim() : 'application/octet-stream';
      let sha: string | null = null;
      if (att.sha256 !== undefined && att.sha256 !== null && att.sha256 !== '') {
        if (typeof att.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(att.sha256.trim())) {
          errors.push(`${label}: raw_attachment.sha256 must be a 64-character hex digest.`);
        } else {
          sha = att.sha256.trim().toLowerCase();
        }
      }
      if (errors.length === 0 || (attPath !== '' && !isPlaceholder(attPath))) {
        attachment = { path: attPath, mediaType, sha256: sha };
      }
    }
  }

  let notes: string | null = null;
  if (raw.notes !== undefined && raw.notes !== null && raw.notes !== '') {
    if (typeof raw.notes !== 'string') errors.push(`${label}: notes must be text.`);
    else if (raw.notes.length > 2000) errors.push(`${label}: notes is longer than 2000 characters.`);
    else notes = raw.notes.trim() || null;
  }

  if (errors.length > 0 || value === null) return { ok: false, errors, run: null };

  const machineId = String(environment.machine_id ?? '');
  const environmentHash = await sha256Hex(canonicalJson(environment));
  const hardwareSubset: Record<string, EnvValue> = {};
  for (const key of HARDWARE_FIELDS) if (environment[key] !== undefined) hardwareSubset[key] = environment[key]!;
  const hardwareKey = await sha256Hex(canonicalJson(hardwareSubset));
  const configKey = await sha256Hex(canonicalJson({ test_key: test.key, unit: test.unit, config }));

  return {
    ok: true,
    errors: [],
    run: {
      index,
      testKey: test.key,
      test,
      productSlug,
      experimentSlug,
      value,
      unit: test.unit,
      recordedAt,
      runCount,
      environment,
      config,
      attachment,
      notes,
      machineId,
      environmentHash,
      hardwareKey,
      configKey,
    },
  };
}

function normaliseEnvValue(def: EnvFieldDef, entry: unknown, where: string, errors: string[]): EnvValue | null {
  if (def.kind === 'text') {
    const text = typeof entry === 'string' ? entry.trim() : typeof entry === 'number' ? String(entry) : '';
    if (text === '') {
      errors.push(`${where} must be non-empty text.`);
      return null;
    }
    if (isPlaceholder(text)) {
      errors.push(`${where} is still a placeholder.`);
      return null;
    }
    if (text.length > 300) {
      errors.push(`${where} is longer than 300 characters.`);
      return null;
    }
    return text;
  }
  const parsed = parseNumber(entry);
  if (parsed === null) {
    errors.push(`${where} must be a number.`);
    return null;
  }
  if (def.kind === 'integer' && !Number.isInteger(parsed)) {
    errors.push(`${where} must be a whole number.`);
    return null;
  }
  if (parsed < 0) {
    errors.push(`${where} cannot be negative.`);
    return null;
  }
  if (parsed === 0 && def.kind === 'integer') {
    errors.push(`${where} must be greater than zero.`);
    return null;
  }
  return parsed;
}

function normaliseConfigValue(entry: unknown, where: string, errors: string[]): ConfigValue | null {
  if (typeof entry === 'number') {
    if (!Number.isFinite(entry)) {
      errors.push(`${where} must be a finite number.`);
      return null;
    }
    return entry;
  }
  if (typeof entry === 'boolean') return entry;
  if (typeof entry === 'string') {
    const text = entry.trim();
    if (text === '') {
      errors.push(`${where} must be non-empty.`);
      return null;
    }
    if (isPlaceholder(text)) {
      errors.push(`${where} is still a placeholder.`);
      return null;
    }
    if (text.length > 500) {
      errors.push(`${where} is longer than 500 characters.`);
      return null;
    }
    return text;
  }
  errors.push(`${where} must be text, a number or true/false.`);
  return null;
}

/** Validate the whole file shape, then every run. */
export interface FileValidation {
  ok: boolean;
  errors: string[];
  runs: NormalisedRun[];
}

export async function validateResultsFile(payload: unknown, ctx: ValidationContext = {}): Promise<FileValidation> {
  const errors: string[] = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, errors: ['The results file must be a JSON object.'], runs: [] };
  }
  const file = payload as { schema?: unknown; runs?: unknown; submitted_by?: unknown };
  if (file.schema !== LABS_SCHEMA) {
    errors.push(`schema must be "${LABS_SCHEMA}".`);
  }
  if (!Array.isArray(file.runs)) {
    return { ok: false, errors: [...errors, 'runs must be an array.'], runs: [] };
  }
  if (file.runs.length === 0) errors.push('runs is empty. A results file with no runs imports nothing.');
  if (file.runs.length > 200) errors.push('runs has more than 200 entries. Split the file.');
  const runs: NormalisedRun[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < file.runs.length; index += 1) {
    const result = await validateRun(file.runs[index] as RawRunInput, index, ctx);
    errors.push(...result.errors);
    if (!result.run) continue;
    const fingerprint = canonicalJson({
      test: result.run.testKey,
      product: result.run.productSlug,
      recorded_at: result.run.recordedAt,
      value: result.run.value,
      unit: result.run.unit,
      environment: result.run.environment,
      config: result.run.config,
    });
    if (seen.has(fingerprint)) {
      errors.push(`Run ${index + 1}: duplicates another run in the same file.`);
      continue;
    }
    seen.add(fingerprint);
    runs.push(result.run);
  }
  return { ok: errors.length === 0, errors, runs };
}

/** A blank template for one test. Empty values, never example measurements. */
export function blankTemplate(testKey: string): Record<string, unknown> | null {
  const test = labTest(testKey);
  if (!test) return null;
  const environment: Record<string, string> = {};
  for (const def of ENV_FIELDS) {
    if (requiredEnvFor(test).includes(def.key)) environment[def.key] = '';
  }
  const config: Record<string, string> = {};
  for (const entry of [TOOL, TOOL_VERSION, ...test.config]) config[entry.key] = '';
  return {
    schema: LABS_SCHEMA,
    submitted_by: '',
    runs: [
      {
        test_key: test.key,
        product_slug: '',
        experiment_slug: '',
        value: null,
        unit: test.unit,
        recorded_at: '',
        run_count: null,
        environment,
        config,
        raw_attachment: { path: '', media_type: '', sha256: '' },
        notes: '',
      },
    ],
    _procedure: test.procedure,
    _valid_run: test.validRun,
    _caveats: test.caveats,
  };
}

/** Stable id for a run. The same file imported twice produces the same id. */
export async function runIdFor(run: NormalisedRun): Promise<string> {
  const fingerprint = canonicalJson({
    test: run.testKey,
    product: run.productSlug,
    recorded_at: run.recordedAt,
    value: run.value,
    unit: run.unit,
    environment: run.environment,
    config: run.config,
    machine: run.machineId,
  });
  return `lab_${(await sha256Hex(fingerprint)).slice(0, 24)}`;
}

/**
 * Honest verification label for a freshly imported result: preliminary, or
 * reproduced when an independent machine already submitted the same test and
 * configuration. There is no path here to `internal_verified`.
 */
export function verificationFor(hasIndependentReproduction: boolean): 'preliminary' | 'reproduced' {
  return hasIndependentReproduction ? 'reproduced' : 'preliminary';
}

export const VERIFICATION_LABELS: Record<string, string> = {
  internal_verified: 'Potato Labs verified',
  reproduced: 'Reproduced on a second machine',
  preliminary: 'Preliminary (one machine)',
  third_party_reported: 'Third-party reported',
  failed: 'Failed run',
};

// ---------------------------------------------------------------------------
// Schema extensions (additive, idempotent)
// ---------------------------------------------------------------------------

const ADDED_COLUMNS: [string, string][] = [
  ['lab_run_id', 'TEXT'],
  ['environment_json', 'TEXT'],
  ['config_key', 'TEXT'],
  ['hardware_key', 'TEXT'],
  ['machine_id', 'TEXT'],
  ['procedure_version', 'TEXT'],
  ['run_count', 'INTEGER'],
  ['submitted_by', 'TEXT'],
  ['attachment_path', 'TEXT'],
  ['attachment_sha256', 'TEXT'],
  ['attachment_media_type', 'TEXT'],
  ['notes', 'TEXT'],
];

const ALTERS = ADDED_COLUMNS.map(([name, type]) => `ALTER TABLE benchmarks ADD COLUMN ${name} ${type}`);

const ready = new WeakMap<object, Promise<void>>();

/** Adds the framework columns to benchmarks once. Existing rows are untouched. */
export function ensureLabsSchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = ready.get(key);
  if (existing) return existing;
  const promise = (async () => {
    // Cheap path: when the benchmarks table already has every added column,
    // the index exists too, so one PRAGMA ends the check.
    const columns = await tableColumns(db, 'benchmarks');
    if (columns.size > 0 && ADDED_COLUMNS.every(([name]) => columns.has(name))) return;
    if (columns.size > 0) {
      for (const [name, type] of ADDED_COLUMNS) {
        if (columns.has(name)) continue;
        await exec(db, `ALTER TABLE benchmarks ADD COLUMN ${name} ${type}`);
      }
    } else {
      for (const statement of ALTERS) {
        try {
          await exec(db, statement);
        } catch (error) {
          const message = String((error as Error)?.message ?? error).toLowerCase();
          if (message.includes('duplicate column')) continue;
          throw error;
        }
      }
    }
    try {
      await exec(
        db,
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_bench_lab_run ON benchmarks(lab_run_id) WHERE lab_run_id IS NOT NULL',
      );
    } catch {
      // D1 supports partial indexes; if a host does not, idempotency is still
      // enforced in code by the lab_run_id lookup before insert.
    }
  })().catch((error) => {
    ready.delete(key);
    throw error;
  });
  ready.set(key, promise);
  return promise;
}
