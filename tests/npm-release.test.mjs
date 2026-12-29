import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { themeVersion, themeReleaseContext } from '../scripts/npm-release.mjs';
import { nextCanary } from '../scripts/theme-version.mjs';
import { artifactManifest, verifyArtifact } from '../scripts/npm-artifact.mjs';
import { onlyPublicSiteChanges } from '../scripts/public-site-changes.mjs';
import { onlyStarterCanaryBump } from '../scripts/public-site-inputs.mjs';

const repository = 'fixture/theme', sha = 'a'.repeat(40);
const pkg = { name: '@wondershine/theme', version: '0.2.0', repository: { url: `https://github.com/${repository}.git` } };
const release = (tag_name, prerelease = false) => ({ release: { tag_name, prerelease, target_commitish: 'main' } });

test('site builds and docs skip product builds and canaries unless a product input changes too', () => {
  const before = {
    manifest: { scripts: { build: 'npm run build:theme' } },
    lock: { lockfileVersion: 3, packages: { 'node_modules/astro': { version: '7.5.0', dev: true } } },
  };
  const after = structuredClone(before);
  after.manifest.scripts['build:docs'] = 'npm run build -w @wondershine/docs';
  after.lock.packages['apps/docs'] = { name: '@wondershine/docs' };
  after.lock.packages['node_modules/@wondershine/docs'] = { resolved: 'apps/docs', link: true };
  after.lock.packages['apps/docs/node_modules/@astrojs/starlight'] = { version: '0.43.3' };
  const paths = [
    'apps/docs/package.json', 'apps/website/src/pages/index.astro', 'apps/public-sites.css',
    'apps/Coastline.astro', 'apps/publishing/Flow.astro', 'assets/readme/theme-home.png',
    'apps/studio/README.md', 'packages/theme/README.md', 'packages/cli/README.md',
    'package-lock.json', 'package.json', 'tests/npm-release.test.mjs',
    '.github/workflows/studio.yml', '.github/workflows/npm-publish.yml', 'scripts/public-site-changes.mjs',
  ];
  assert.equal(onlyPublicSiteChanges(paths, before, after), true);
  assert.equal(onlyPublicSiteChanges(['package.json'], before, { ...before, manifest: after.manifest }), true);
  assert.equal(onlyPublicSiteChanges(['package-lock.json'], before, { ...before, lock: after.lock }), true);
  assert.equal(onlyPublicSiteChanges(['.github/workflows/studio.yml'], before, before), false);
  for (const product of ['apps/studio/App.tsx', 'packages/theme/src/site.ts', 'packages/cli/package.json']) {
    assert.equal(onlyPublicSiteChanges([...paths, product], before, after), false);
  }
  const changedBuild = structuredClone(after);
  changedBuild.manifest.scripts.build = 'npm run build:cli';
  assert.equal(onlyPublicSiteChanges(paths, before, changedBuild), false);
  const changedScope = structuredClone(after);
  delete changedScope.lock.packages['node_modules/astro'].dev;
  assert.equal(onlyPublicSiteChanges(paths, before, changedScope), false);
  after.lock.packages['node_modules/astro'].version = '7.5.1';
  assert.equal(onlyPublicSiteChanges(paths, before, after), false);
});

test('only a synchronized newer Canary can supersede a queued Starter archive', () => {
  const starter = version => ({
    dependencies: { '@wondershine/theme': version, '@wondershine/cli': version, astro: '7.5.0' },
  });
  const previous = starter('1.0.1-canary.99');
  const current = starter('1.0.1-canary.100');
  assert.equal(onlyStarterCanaryBump(previous, current), true);
  assert.equal(onlyStarterCanaryBump(starter('1.0.0'), current), true);
  assert.equal(onlyStarterCanaryBump(current, previous), false);
  assert.equal(onlyStarterCanaryBump(previous, starter('1.0.1')), false);
  assert.equal(onlyStarterCanaryBump(previous, starter('1.1.0-canary.100')), false);
  assert.equal(onlyStarterCanaryBump(previous, { ...current, scripts: { build: 'other' } }), false);
  current.dependencies['@wondershine/cli'] = '1.0.1-canary.99';
  assert.throws(() => onlyStarterCanaryBump(previous, current), /matching theme and CLI/);
});

test('theme versions reject unsafe and noncanonical values; prereleases never become latest', () => {
  for (const version of ['1.2', '01.2.3', '1.2.3+build', '1.2.3-beta.01', '1.2.3\nmalicious', '1.2.3\n', '../0.2.0', '1.2.3-', undefined]) assert.throws(() => themeVersion(version));
  assert.equal(themeVersion('0.2.0').distTag, 'latest');
  assert.equal(themeVersion('0.2.0-beta.1').distTag, 'next');
  assert.equal(themeVersion('0.2.0-rc.2').distTag, 'next');
  assert.equal(themeVersion('0.2.0-canary.321').distTag, 'canary');
  for (const value of ['1.2.3-0', '1.2.3-canary', '1.2.3-alpha.1', '1.2.3-canary.1.extra']) assert.throws(() => themeVersion(value));
});

test('manual validation cannot publish; theme releases must match version, prerelease state and provenance source', () => {
  assert.equal(themeReleaseContext('workflow_dispatch', { inputs: { publish: 'true' } }, pkg, repository, sha).publish, 'false');
  assert.equal(themeReleaseContext('release', release('theme-v0.2.0'), pkg, repository, sha).publish, 'true');
  const preview = { ...pkg, version: '0.3.0-beta.1' };
  assert.equal(themeReleaseContext('release', release('theme-v0.3.0-beta.1', true), preview, repository, sha).distTag, 'next');
  for (const event of [release('studio-v0.2.0'), release('theme-v0.3.0'), release('theme-v0.2.0', true), { release: { tag_name: 'theme-v0.2.0', draft: true } }]) {
    assert.throws(() => themeReleaseContext('release', event, pkg, repository, sha));
  }
  assert.throws(() => themeReleaseContext('release', release('theme-v0.3.0-beta.1'), preview, repository, sha));
  assert.throws(() => themeReleaseContext('push', {}, pkg, repository, sha));
  assert.throws(() => themeReleaseContext('workflow_dispatch', {}, { ...pkg, private: true }, repository, sha));
  assert.throws(() => themeReleaseContext('workflow_dispatch', {}, pkg, 'other/repo', sha));
  assert.throws(() => themeReleaseContext('workflow_dispatch', {}, pkg, repository, 'HEAD'));
});

test('publishing verifies the exact tested package bytes, version, repository and source', () => {
  const bytes = Buffer.from('isolated install-tested package');
  const expected = { version: '0.2.0', repository, source: sha };
  const manifest = artifactManifest(bytes, expected.version, repository, sha);
  assert.deepEqual(verifyArtifact(manifest, bytes, expected), manifest);
  assert.throws(() => verifyArtifact(manifest, Buffer.from('changed'), expected), /sha256/);
  for (const [key, value] of Object.entries({ version: '0.3.0', repository: 'another/repo', source: 'b'.repeat(40) })) {
    assert.throws(() => verifyArtifact(manifest, bytes, { ...expected, [key]: value }));
  }
  assert.throws(() => verifyArtifact({ ...manifest, filename: '../package.tgz' }, bytes, expected), /filename/);
  assert.throws(() => verifyArtifact({ ...manifest, distTag: 'next' }, bytes, expected), /distTag/);
});

test('Studio distribution and isolated acceptance identifiers stay separate and agree with their fixture path', () => {
  const config = JSON.parse(readFileSync(new URL('../apps/studio/src-tauri/tauri.conf.json', import.meta.url)));
  const rust = readFileSync(new URL('../apps/studio/src-tauri/src/native_smoke.rs', import.meta.url), 'utf8');
  const runner = readFileSync(new URL('../apps/studio/tests/native/macos.mjs', import.meta.url), 'utf8');
  assert.equal(config.identifier, 'wang.jiaxiang.wondershine-studio');
  assert.ok(rust.includes(`"${config.identifier}.acceptance"`));
  assert.ok(runner.includes(`${config.identifier}.acceptance/workspaces`));
});


test('canary dispatch must match the committed canary version', () => {
  const candidate = { ...pkg, version: '0.3.0-canary.123' };
  const event = { action: 'theme-canary', client_payload: { version: candidate.version } };
  const context = themeReleaseContext('repository_dispatch', event, candidate, repository, sha);
  assert.equal(context.distTag, 'canary');
  assert.throws(() => themeReleaseContext('release', release('theme-v' + candidate.version, true), candidate, repository, sha), /directly from main/);
  assert.equal(context.publish, 'true');
  assert.throws(() => themeReleaseContext('repository_dispatch', event, pkg, repository, sha));
  assert.throws(() => themeReleaseContext('repository_dispatch', { ...event, action: 'other' }, candidate, repository, sha));
  assert.throws(() => themeReleaseContext('repository_dispatch', event, { ...candidate, version: '0.3.0-canary.124' }, repository, sha));
  assert.throws(() => themeReleaseContext('release', { release: { ...release('theme-v0.2.0').release, target_commitish: 'feature' } }, pkg, repository, sha));
  assert.equal(themeReleaseContext('workflow_dispatch', { inputs: { bootstrap: 'true' } }, pkg, repository, sha).publish, 'false');
});

test('automatic canaries increment the patch after stable and retain the current prerelease base', () => {
  assert.equal(nextCanary('0.3.9', '123'), '0.3.10-canary.123');
  for (const suffix of ['canary.122', 'beta.1', 'rc.2']) {
    assert.equal(nextCanary('0.4.0-' + suffix, '124'), '0.4.0-canary.124');
  }
  assert.throws(() => nextCanary('0.3.0', '01'));
});
