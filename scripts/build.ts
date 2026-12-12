import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';

/**
 * Produces the deployable Worker bundle and the Sites deployment manifest.
 * Only the bundle output is uploaded; no source maps, no secrets.
 */

const compatibilityDate = '2025-09-01';

await mkdir('dist', { recursive: true });

const result = await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  platform: 'neutral',
  outfile: 'dist/worker.js',
  minify: false,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info',
  mainFields: ['module', 'main'],
  conditions: ['worker', 'browser'],
});

if (result.errors.length > 0) {
  console.error('Build failed');
  process.exit(1);
}

const manifest = {
  entrypoint: 'dist/worker.js',
  compatibilityDate,
  modules: [{ name: 'worker.js', type: 'esm', path: 'dist/worker.js' }],
  assetsDirectory: 'public',
  spa: false,
};

await writeFile('dist/manifest.json', JSON.stringify(manifest, null, 2));
console.log('Wrote dist/worker.js and dist/manifest.json');
console.log('Deploy only after the owner approves production hosting (see DEPLOYMENT.md).');
