/**
 * Print (or write) a blank Potato Labs environment sheet for the current
 * machine. It reads basic system facts with Node's `os` module and leaves
 * everything it cannot know (RAM type and speed, storage model, BIOS version,
 * power meter) blank for the owner to fill in.
 *
 *   bun run scripts/labs-export-env.ts
 *   bun run scripts/labs-export-env.ts --out data/labs/environment.json
 *
 * This does not run a test and does not claim that any result exists.
 */

import os from 'node:os';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { ENV_FIELDS, BASE_REQUIRED_ENV } from '../src/lib/labs';

const args = process.argv.slice(2);
const value = (flag: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};

const cpus = os.cpus();
const cpuModel = cpus[0]?.model?.trim() ?? '';
const logicalThreads = cpus.length;
const ramGb = Math.round((os.totalmem() / 1024 ** 3) * 10) / 10;

const environment: Record<string, string | number | null> = {};
for (const field of ENV_FIELDS) {
  environment[field.key] = null;
}
environment.machine_id = null;
environment.cpu = cpuModel || null;
environment.cpu_threads = logicalThreads;
environment.cpu_cores = null; // Node reports logical processors, not physical cores.
environment.ram_gb = ramGb;
environment.os = `${os.type()} ${os.release()}`;
environment.kernel = os.release();
environment.ram_type = null;
environment.ram_speed_mt = null;
environment.gpu = null;
environment.gpu_driver = null;
environment.firmware = null;
environment.storage_device = null;
environment.software_versions = null;
environment.thermal_note = null;

const sheet = {
  schema: 'potato-labs-environment-1',
  note:
    'Blank environment sheet. Detected values are marked below. Fields with null must be filled by the owner before a run can be imported. This is not a test result.',
  detected: {
    cpu: Boolean(cpuModel),
    cpu_threads: true,
    ram_gb: true,
    os: true,
    kernel: true,
  },
  required_fields: BASE_REQUIRED_ENV,
  field_hints: Object.fromEntries(ENV_FIELDS.map((field) => [field.key, field.hint])),
  environment,
};

const output = `${JSON.stringify(sheet, null, 2)}\n`;
const outPath = value('--out');
if (outPath) {
  const target = resolve(outPath);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, output, 'utf8');
  console.log(`Wrote blank environment sheet to ${outPath}`);
  console.log('Fill every null field, then paste the environment block into a results file. No test has been run.');
} else {
  process.stdout.write(output);
}
