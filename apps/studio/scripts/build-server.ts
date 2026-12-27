import { readStarterFiles } from '../server/starter-files.js';
import { copyEditorAssets } from '../server/vendor.js';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'esbuild';
import { mkdir, cp, readFile, writeFile, rm } from 'node:fs/promises';

const excludeInProcessTransport: Plugin = {
  name: 'exclude-native-transport',
  setup(builder) {
    const forbidden = fileURLToPath(new URL('../core/transport.ts', import.meta.url));
    builder.onLoad({ filter: /[/\\]core[/\\]transport\.ts$/ }, ({ path }) => {
      if (path === forbidden) return { errors: [{ text: 'The in-process workspace transport cannot be included in an HTTP deployment.' }] };
    });
  },
};

// Bundle JS libraries; Node built-ins remain external. The createRequire banner supports CommonJS dependencies.
const shared = { bundle: true, platform: 'node' as const, target: 'node20', plugins: [excludeInProcessTransport], format: 'esm' as const,
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" } };
await build({
  ...shared,
  define: { __STUDIO_STARTER__: JSON.stringify(readStarterFiles()) },
  entryPoints: ['server/standalone.ts'],
  outfile: 'dist/server.mjs',
});
await copyEditorAssets('dist/client/vendor/vditor');
await rm('dist/makers', { recursive: true, force: true });
await mkdir('dist/makers/cloud-functions/api', { recursive: true });
await cp('dist/client', 'dist/makers', { recursive: true });
await build({ ...shared, entryPoints: ['cloud-functions/api/[[default]].ts'], outfile: 'dist/makers/cloud-functions/api/[[default]].js' });
await writeFile('dist/makers/package.json', JSON.stringify({ private: true, type: 'module', engines: { node: '>=20.19' } }, null, 2));
const deployment = JSON.parse(await readFile('edgeone.json', 'utf8'));
await writeFile('dist/makers/edgeone.json', JSON.stringify({
  headers: deployment.headers, cloudFunctions: deployment.cloudFunctions,
}, null, 2));
console.log('Built standalone server and Makers artifact in dist/makers.');
