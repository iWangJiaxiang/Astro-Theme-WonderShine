import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
import { build } from 'esbuild';
import { mkdir, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { promisify } from 'node:util';

const execute = promisify(execFile);

// Remove only generated output so previous builds cannot leak files into npm packs.
await rm('packages/theme/dist', {recursive:true, force:true});
await rm('packages/theme/assets/dist', {recursive:true, force:true});
await mkdir('packages/theme/dist', {recursive:true});
await build({
  // npm pack starts in packages/theme. Resolve entries from the repository root.
  absWorkingDir: process.cwd(),
  entryPoints: {
    assets: 'packages/theme/scripts/astro-assets.ts',
    publish: 'packages/theme/scripts/publish.ts',
    site: 'packages/theme/scripts/site-output.ts',
  },
  outdir: 'packages/theme/dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  splitting: true,
  chunkNames: 'shared/[hash]',
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
});

// The split stylesheets and the combined stylesheet read the same sources,
// but write separate files. Bound both child processes and their Rust pools.
const stylesheets = [
  'global', 'base', 'fancybox', 'index', 'post', 'about', 'archive',
  'equipment', 'friend', 'collection', 'taxonomy', 'wechat', '404-page',
];
const workers = Math.min(availableParallelism(), 3);
async function compileStylesheets() {
  while (stylesheets.length) {
    const name = stylesheets.shift();
    const output = name === '404-page' ? '404' : name;
    const result = await execute(process.execPath, [
      'node_modules/@tailwindcss/cli/dist/index.mjs',
      '-i', `packages/theme/styles/${name}.css`,
      '-o', `packages/theme/assets/dist/css/${output}.css`,
      '--minify',
    ], { env: { ...process.env, RAYON_NUM_THREADS: '1' } });
    // prepack runs under npm pack --json. Keep stdout machine-readable.
    process.stderr.write(result.stdout);
    process.stderr.write(result.stderr);
  }
}

const started = performance.now();
await Promise.all(Array.from({ length: workers }, compileStylesheets));
console.error('Theme CSS finished in ' + Math.round(performance.now() - started) + ' ms');
