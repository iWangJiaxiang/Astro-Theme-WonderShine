import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { themeVersion } from './npm-release.mjs';
import { nextCanary } from './theme-version.mjs';

const workspaceFile = 'docs/studio-workspaces.md';
const starterFile = 'examples/starter/package.json';

// The guide and CI must use the same excerpt of the internal workspace reference.
export function workspaceGuide(markdown) {
  const source = markdown.replaceAll('\r\n', '\n');
  const start = source.indexOf('## 保存方式与默认值\n');
  const end = source.indexOf('\nAPI：', start);
  if (start < 0 || end < 0) throw new Error('Review excerpt boundaries in ' + workspaceFile);
  return source.slice(start + 1, end);
}

// Use the runner's yq to read the same paths GitHub filtered on, before npm ci.
// Keep these paths literal or ending in /** so Git and Actions match them alike.
function publicSitePaths() {
  const paths = execFileSync('yq', ['-o=json', '.on.push.paths', '.github/workflows/site.yml'], { encoding: 'utf8' });
  const sources = [];
  const checks = [];
  for (const path of JSON.parse(paths)) {
    if (/^(apps|assets|docs|examples)\//.test(path)) sources.push(path);
    else checks.push(path);
  }
  return { sources, checks };
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' });
}

function starterAt(revision) {
  return JSON.parse(git('show', revision + ':' + starterFile));
}

function starterVersion(manifest) {
  const version = manifest.dependencies['@wondershine/theme'];
  assert.equal(manifest.dependencies['@wondershine/cli'], version, 'Starter must use matching theme and CLI versions.');
  return themeVersion(version);
}

// Only the two pins written by scripts/theme-version.mjs can hand off an upload.
export function onlyStarterCanaryBump(previous, current) {
  const before = starterVersion(previous);
  const after = starterVersion(current);
  if (after.distTag !== 'canary') return false;
  const runId = after.version.split('.').at(-1);
  if (runId === '0') return false;
  if (nextCanary(before.version, runId) !== after.version) return false;
  if (before.distTag === 'canary' && BigInt(runId) <= BigInt(before.version.split('.').at(-1))) return false;
  const expected = structuredClone(previous);
  expected.dependencies['@wondershine/theme'] = after.version;
  expected.dependencies['@wondershine/cli'] = after.version;
  return isDeepStrictEqual(current, expected);
}

function siteInputsChanged(before, after, paths) {
  if (!paths.length) return false;
  const changes = git('diff', '--name-only', '--no-renames', '-z', before, after, '--', ...paths);
  if (!changes) return false;
  if (changes !== workspaceFile + '\0') return true;
  const previous = git('show', before + ':' + workspaceFile);
  const current = git('show', after + ':' + workspaceFile);
  return workspaceGuide(previous) !== workspaceGuide(current);
}

async function checkScope() {
  const { guides } = await import('../apps/docs/guides.mjs');
  const { sources, checks } = publicSitePaths();
  // GitHub evaluates paths before checking out the repo. Catch a missing trigger when adding a guide.
  const guidePaths = guides.map(guide => 'docs/' + guide.slug + '.md');
  const workflowGuides = sources.filter(path => path.startsWith('docs/'));
  assert.deepEqual(workflowGuides.sort(), guidePaths.sort(), 'Keep site.yml in sync with apps/docs/guides.mjs.');

  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const before = event.pull_request?.base.sha ?? event.before;
  const after = process.env.GITHUB_SHA;
  let verify = true;
  let changed = false;
  if (process.env.GITHUB_EVENT_NAME === 'repository_dispatch') {
    const starter = starterVersion(starterAt(after));
    assert.equal(event.action, 'theme-canary');
    assert.equal(starter.distTag, 'canary');
    assert.equal(starter.version, process.env.PUBLISHED_CANARY, 'Starter must match the published Canary.');
    assert.equal(starter.version, event.client_payload.version);
    changed = true;
  } else if (before && !event.forced && !event.deleted && !/^0+$/.test(before)) {
    changed = siteInputsChanged(before, after, sources);
    verify = changed || siteInputsChanged(before, after, checks);
  }
  if (!verify) console.log('No public content or verification inputs changed. Skipping the site builds.');
  appendFileSync(process.env.GITHUB_OUTPUT, `verify=${verify}\nchanged=${changed}\n`);
}

function checkDeploySource() {
  // A queued upload must not replace a later site revision. Ignore unrelated product commits.
  const commit = process.env.GITHUB_SHA;
  git('merge-base', '--is-ancestor', commit, 'origin/main');
  const { sources } = publicSitePaths();
  if (siteInputsChanged(commit, 'origin/main', [
    ...sources.filter(path => path !== starterFile),
    '.github/workflows/site.yml', 'scripts/deploy-public-sites.mjs', 'scripts/public-site-inputs.mjs',
    'scripts/npm-release.mjs', 'scripts/theme-version.mjs', '.github/workflows/npm-publish.yml',
    'apps/studio/scripts/release/edgeone-cli.mjs', 'apps/studio/scripts/release/edgeone-network.mjs',
  ])) {
    throw new Error('The sites or deployment code have changed. Deploy the current main revision.');
  }

  const starter = starterAt(commit);
  if (siteInputsChanged(commit, 'origin/main', [starterFile])) {
    const automatic = ['push', 'repository_dispatch'].includes(process.env.GITHUB_EVENT_NAME);
    const latest = starterAt('origin/main');
    if (!automatic || !onlyStarterCanaryBump(starter, latest)) {
      throw new Error('The Starter has changed. Deploy the current main revision.');
    }
    const version = starterVersion(latest).version;
    for (const name of ['theme', 'cli']) {
      const manifest = JSON.parse(git('show', 'origin/main:packages/' + name + '/package.json'));
      assert.equal(manifest.version, version, 'Starter pins must match the corresponding Canary packages on main.');
    }
    const message = 'Skipping the older site. The npm workflow will deploy Starter ' + version + '.';
    console.log('::notice::' + message);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + '\n');
    appendFileSync(process.env.GITHUB_OUTPUT, 'current=false\n');
    return;
  }
  const { version, distTag } = starterVersion(starter);
  appendFileSync(process.env.GITHUB_OUTPUT, 'current=true\n');
  if (distTag === 'canary') appendFileSync(process.env.GITHUB_OUTPUT, 'canary=' + version + '\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--scope') await checkScope();
  else if (process.argv[2] === '--check-source') checkDeploySource();
  else throw new Error('Expected --scope or --check-source.');
}
