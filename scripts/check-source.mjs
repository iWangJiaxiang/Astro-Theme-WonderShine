import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const files = execFileSync('git', ['ls-files', '--cached', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
// A merge can restore old commits even if its final tree omits the directory.
const contextHistory = execFileSync('git', [
  'rev-list', '-1', '--full-history', 'HEAD', '--', 'artifacts/agent-context',
], { encoding: 'utf8' }).trim();
assert.equal(contextHistory, '', 'Agent context found in commit history: ' + contextHistory);

// Search tracked text only. Binary assets can contain the same byte sequence by chance.
const middleDot = spawnSync('git', ['grep', '-IlF', String.fromCodePoint(0x00b7)], { encoding: 'utf8' });
assert.equal(middleDot.status, 1, middleDot.stderr || 'Remove U+00B7 from these files:\n' + middleDot.stdout);

const lockfiles = new Set(['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb']);
assert.deepEqual(files.filter(file => lockfiles.has(basename(file))), ['package-lock.json'], 'Keep one npm workspace lockfile');
for (const file of files) {
  assert.doesNotMatch(file, /^artifacts\/agent-context(?:\/|$)/, 'Keep agent context outside Git: ' + file);
  assert.doesNotMatch(file, /^(?:artifacts\/ui-ux|plan\/performance-screenshots[^/]*|apps\/studio\/test-results|test-results)\//, 'Keep QA captures outside Git: ' + file);
  assert.doesNotMatch(file, /(?:^|\/)(?:dist|\.astro|\.astro-assets)\/|^apps\/studio\/src-tauri\/(?:target|gen)\//, 'Generated output in Git: ' + file);
}
for (const directory of ['', 'packages/theme/', 'packages/cli/']) {
  const manifest = JSON.parse(readFileSync(directory + 'package.json', 'utf8'));
  assert.equal(manifest.license, 'AGPL-3.0-or-later');
  for (const name of ['LICENSE', 'NOTICE.md']) assert.ok(files.includes(directory + name), 'Missing ' + directory + name);
}
assert.deepEqual(readFileSync('LICENSE'), readFileSync('packages/theme/LICENSE'), 'Distributed license differs from root');

const workflow = readFileSync('.github/workflows/repo-assist.md', 'utf8');
const body = /^---\r?\n[\s\S]*?\r?\n---\r?\n([\s\S]*)$/.exec(workflow);
assert.ok(body, 'Missing gh-aw frontmatter');
const header = readFileSync('.github/workflows/repo-assist.lock.yml', 'utf8').split('\n', 1)[0];
const metadata = JSON.parse(header.replace(/^# gh-aw-metadata: /, ''));
assert.equal(createHash('sha256').update(body[1].trim()).digest('hex'), metadata.body_hash, 'Recompile the Repo Assist workflow');

const [base, head] = process.argv.slice(2);
if (base && head) {
  const subjects = execFileSync('git', ['log', '--no-merges', '--format=%s', base + '..' + head], { encoding: 'utf8' });
  for (const subject of subjects.split('\n').filter(Boolean)) {
    assert.match(subject, /^[a-z][a-z0-9-]*(?:\([^()]+\))?!?: \S/u, 'Expected a Conventional Commit: ' + subject);
  }
}
