import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
import { build } from 'esbuild';
import { mkdir, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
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
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
});
for(const name of ['base','fancybox','global','index','post','about','archive','equipment','friend','collection','taxonomy','wechat','404-page']) {
  const result=spawnSync(process.execPath,['node_modules/@tailwindcss/cli/dist/index.mjs','-i','packages/theme/styles/'+name+'.css','-o','packages/theme/assets/dist/css/'+(name==='404-page'?'404':name)+'.css','--minify'],{stdio:'inherit'});
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`CSS build failed for ${name}: ${result.signal ?? result.status}`);
}
