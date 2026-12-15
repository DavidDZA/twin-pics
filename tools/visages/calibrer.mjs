/**
 * Lance `calibrer.ts` (construit par esbuild, comme `tools/inutiles`) :
 *   node tools/visages/calibrer.mjs ["photos test"] [auraface.onnx]   groupes de visages → test-results/visages.png
 */
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const out = join(import.meta.dirname, '..', '..', 'test-results', 'visages.mjs');
await build({
  entryPoints: [join(import.meta.dirname, 'calibrer.ts')],
  outfile: out,
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['onnxruntime-node', 'sharp', 'exifr'],
  logLevel: 'warning',
  define: { 'import.meta.dirname': JSON.stringify(import.meta.dirname) },
});
const r = spawnSync(process.execPath, [out, ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(r.status ?? 1);
