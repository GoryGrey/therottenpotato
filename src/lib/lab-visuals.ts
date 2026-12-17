/**
 * Approved original visual evidence for Potato Labs experiments.
 *
 * Every chart listed here is an original Rotten Potato graphic drawn from the
 * benchmark rows on file for that experiment (or, for CyberGeek, from the 12
 * rows imported on 15 December 2026). No stock images or invented numbers.
 * Planned experiments have no entry: a missing result stays visibly missing.
 */
export interface LabChart {
  url: string;
  alt: string;
  chartLabel: string;
}

export const LAB_EXPERIMENT_CHARTS: Record<string, LabChart> = {
  'ben3-background-erase-network': {
    url: '/img/editorial/charts/ben3-labs-benchmarks-2026.svg',
    alt: 'Original Potato Labs chart of the five BEN3 benchmark rows: single-image inference 14.80 s in PyTorch and 11.51 s in ONNX Runtime, peak working set 2.46 GB and 2.84 GB, and video 0.0956 fps. Preliminary, one machine.',
    chartLabel: 'Original chart · drawn from the five benchmark rows below',
  },
  'cybergeek-l1-platform-baseline-2026-12': {
    url: '/img/editorial/charts/cybergeek-l1-benchmarks-2026.svg',
    alt: 'Original Potato Labs chart of the twelve CyberGeek Nano L1 benchmark rows: memory Copy 12.718 GB/s and Triad 15.952 GB/s, pointer-chase latency 112.4 ns, SHA-256 275.9 MB/s single thread and 1370.1 MB/s on 16 threads, gzip 74.7 MB/s compress and 218.4 MB/s decompress, clean release build 4.14 s, storage sequential read 5353 MB/s and write 35.2 MB/s, random 4K read 144,963 IOPS and write 138,577 IOPS. Preliminary, one machine.',
    chartLabel: 'Original chart · drawn from the twelve benchmark rows below',
  },
};

export function labChartFor(slug: string): LabChart | null {
  return LAB_EXPERIMENT_CHARTS[slug] ?? null;
}
