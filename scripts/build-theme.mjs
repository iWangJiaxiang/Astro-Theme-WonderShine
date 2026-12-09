import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../', import.meta.url)));
import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
// Remove only generated output so previous builds cannot leak files into npm packs.
await rm('packages/theme/dist', {recursive:true, force:true});
await rm('packages/theme/assets/dist', {recursive:true, force:true});
await mkdir('packages/theme/dist', {recursive:true});
await build({absWorkingDir:process.cwd(),entryPoints:['packages/theme/scripts/astro-assets.ts'],outfile:'packages/theme/dist/assets.mjs',bundle:true,platform:'node',format:'esm',target:'node22',packages:'external'});
// Only the comment form and recent comments are part of the theme's browser API.
await build({
  absWorkingDir: process.cwd(),
  stdin: { contents: "export { init, RecentComments } from '@waline/client/full'", resolveDir: fileURLToPath(new URL('../packages/theme/', import.meta.url)) },
  outfile: 'packages/theme/assets/dist/js/waline.js',
  bundle: true,
  minify: true,
  format: 'iife',
  globalName: 'Waline',
  platform: 'browser',
});
const walineRoot = new URL('.', import.meta.resolve('@waline/client/package.json'));
await mkdir('packages/theme/assets/dist/css', {recursive:true});
await copyFile(new URL('dist/waline.css', walineRoot), 'packages/theme/assets/dist/css/waline.css');
await copyFile(new URL('LICENSE', walineRoot), 'packages/theme/assets/dist/js/waline.LICENSE');
for(const name of ['base','fancybox','global','index','post','about','archive','equipment','friend','collection','taxonomy','wechat','404-page']) {
  const result=spawnSync(process.execPath,['node_modules/@tailwindcss/cli/dist/index.mjs','-i','packages/theme/styles/'+name+'.css','-o','packages/theme/assets/dist/css/'+(name==='404-page'?'404':name)+'.css','--minify'],{stdio:'inherit'});
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`CSS build failed for ${name}: ${result.signal ?? result.status}`);
}
