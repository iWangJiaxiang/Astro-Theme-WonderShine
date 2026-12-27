import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createImages, seed } from './performance-fixture.mjs';

assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
const [stage, run] = process.argv.slice(2);
if (stage === 'fixture') {
  const images = 'temp/fixture-images';
  await createImages(images);
  await seed('temp/repo', images);
  const tree = execFileSync('git', ['-C', 'temp/repo', 'rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim();
  assert.equal(tree, 'd7a1b29c15e31ecbb4944f4ef0725e686b00fd8a', 'The Linux reference fixture changed');
  execFileSync('tar', ['-cf', 'temp/fixture.tar', '-C', 'temp', 'repo']);
  console.log('Fixture Git tree', tree);
} else {
  assert.equal(stage, 'apple');
  const { build } = await import('esbuild');
  const client = 'apps/studio/dist/client';
  const index = readFileSync(client + '/index.html', 'utf8');
  const entry = index.match(/<script type="module"[^>]* src="([^"]+)"/);
  assert.ok(entry, 'Missing Studio entry point');
  await build({
    entryPoints: ['apps/studio/tests/native/performance-apple.mjs'],
    outfile: client + '/benchmark.js',
    bundle: true, format: 'esm', target: 'safari16',
    define: { STUDIO_ENTRY: JSON.stringify(entry[1]), STUDIO_RUN: JSON.stringify(run) },
  });
  writeFileSync(client + '/index.html', index.replace(entry[0], '<script type="module" src="/benchmark.js"'));
  const file = 'apps/studio/src-tauri/tauri.conf.json';
  const config = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(config.build.beforeBuildCommand, 'npm run build:app');
  delete config.build.beforeBuildCommand;
  writeFileSync(file, JSON.stringify(config, null, 2));
}
