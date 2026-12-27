// Runs in its own process with no real Git, token or network requests.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import childProcess from 'node:child_process';

const originalSource = '8b856898467177ce66b5cb98381f6a7a5f0d4e7d';
const tag = 'studio-v1.0.0';
const marker = 'studio-release.json';
const mac = 'macos-arm64-WonderShine-Studio_1.0.0_aarch64.dmg';
const updater = 'macos-arm64-WonderShine-Studio.app.tar.gz';
const signature = updater + '.sig';
const original = {
  id: 476489396, tag_name: tag, target_commitish: 'main', name: 'WonderShine Studio 1.0.0',
  assets: [mac, updater, signature, 'studio-updater.json', 'SHA256SUMS', marker].map(name => ({ name })),
};
original.assets.at(-1).digest = 'sha256:7de9c575cd5710d69db87375840966b8d77310845788e8dd5768fa3b1f0efebf';
for (const asset of original.assets) writeFileSync(asset.name, 'fixture ' + asset.name);
let liveSource = originalSource;
let candidate;
let failure;
childProcess.execFileSync = (program, args, options) => {
  if (program === 'git') {
    assert.ok(args.includes('push'));
    if (args.at(-1).includes('studio-archive-')) return;
    assert.ok(args.includes('--force-with-lease=refs/tags/' + tag + ':' + liveSource));
    liveSource = args.at(-1).split(':')[0];
    return;
  }
  assert.equal(program, 'gh');
  if (args[0] === 'release') {
    assert.equal(args[1], 'upload');
    assert.equal(args[2], candidate.tag_name);
    assert.equal(candidate.draft, true);
    candidate.assets = args.slice(3, -2).map(file => ({
      name: basename(file), state: 'uploaded',
      digest: 'sha256:' + createHash('sha256').update(readFileSync(file)).digest('hex'),
    }));
    if (failure === 'checksum') candidate.assets[0].digest = 'wrong';
    return;
  }
  const path = args[1].split('/').slice(3).join('/');
  const data = options.input && JSON.parse(options.input);
  if (path === 'git/ref/heads/main') return JSON.stringify({ object: { sha: process.env.GITHUB_SHA } });
  if (path === 'git/ref/tags/' + tag) return JSON.stringify({ object: { sha: liveSource } });
  if (path === 'releases/tags/' + tag) return JSON.stringify(original.tag_name === tag ? original : candidate);
  if (path === 'releases') candidate = { ...data, id: 42 };
  if (path === 'releases/' + original.id) return JSON.stringify(Object.assign(original, data));
  if (path === 'releases/42' && data?.draft === false && failure === 'publish') throw new Error('publish failed');
  assert.ok(path === 'releases' || path === 'releases/42');
  return JSON.stringify(Object.assign(candidate, data));
};
syncBuiltinESMExports();

const { originalRelease, publicName, replaceInitialRelease } = await import('../scripts/release/initial-100.mjs');
const baseline = originalRelease();
assert.equal(publicName(baseline, 'macos-arm64', 'WonderShine-Studio-macos-arm64-1.0.0.dmg'), mac);
assert.throws(() => publicName(baseline, 'macos-x64', 'WonderShine-Studio-macos-x64-1.0.0.dmg'));
assert.equal(publicName(baseline, 'macos-arm64', 'WonderShine-Studio-macos-arm64-1.0.0.app.tar.gz.sig'), signature);
assert.throws(() => replaceInitialRelease(baseline, '.', [mac, updater]), /preserve every original download/);
const replace = () => replaceInitialRelease(baseline, '.', [mac, updater, signature]);
for (failure of ['checksum', 'publish']) {
  assert.throws(replace, failure === 'checksum' ? /failed verification/ : /publish failed/);
  assert.equal(liveSource, originalSource);
  assert.equal(original.tag_name, tag);
  assert.equal(candidate.draft, true);
}
failure = null;
replace();
assert.equal(liveSource, process.env.GITHUB_SHA);
assert.equal(candidate.draft, false);
assert.equal(candidate.tag_name, tag);
assert.ok(candidate.assets.some(asset => asset.name === signature));
assert.equal(original.prerelease, true);
assert.throws(originalRelease, /Refusing replacement/);
