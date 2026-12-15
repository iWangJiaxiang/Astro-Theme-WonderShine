import { appleChecks, desktopMatrix } from './apple-checks.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, appendFileSync } from 'node:fs';

export function stableVersion(value) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)) throw new Error('Use a stable version such as 0.2.0');
  // Tauri Android derives versionCode from these components.
  const [major, minor, patch] = value.split('.').map(Number);
  if (major + minor + patch === 0 || major > 2000 || minor > 99 || patch > 99) throw new Error('Version exceeds mobile version limits (major <= 2000, minor/patch <= 99)');
  return value;
}

function pushPaths(before, after, forced) {
  if (forced && spawnSync('git', ['cat-file', '-e', before + '^{commit}']).status !== 0) {
    console.log('Previous main commit is unavailable after the history rewrite. Skipping automatic TestFlight upload.');
    return null;
  }
  const args = /^0+$/.test(before) ? ['ls-tree', '-r', '--name-only', '-z', after]
    : ['diff', '--name-only', '--no-renames', '-z', before, after];
  return readPaths(args);
}

function readPaths(args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).split('\0').filter(Boolean);
}

function webInputsChanged(paths) {
  return paths.some(path =>
    ['package.json', 'package-lock.json', '.github/workflows/studio.yml'].includes(path) ||
    (path.startsWith('apps/studio/') && !path.endsWith('.md') && !/^apps\/studio\/(tests|src-tauri|stories)\//.test(path)));
}

export function checkCanarySource(sha) {
  const newerPaths = readPaths(['diff', '--name-only', '--no-renames', '-z', sha, 'origin/main']);
  if (webInputsChanged(newerPaths)) {
    throw new Error('Studio inputs have changed on main. Run Canary from the current main commit.');
  }
}

export function releaseContext(eventName, event, fallback, sha, uploadTestflight = false, changedPaths = []) {
  const manual = eventName === 'workflow_dispatch';
  const target = manual ? event.inputs?.target || 'all' : 'all';
  if (!['all', 'ios', 'studio'].includes(target)) throw new Error('Unsupported Studio distribution target');
  const publish = eventName === 'release' || (manual && String(event.inputs?.publish) === 'true');
  if (target === 'studio' && (event.ref !== 'refs/heads/main' || publish || event.inputs?.version)) {
    throw new Error('Run target studio from main with publish unchecked and version empty');
  }
  if (manual && publish && event.ref !== 'refs/heads/main') throw new Error('Dispatch Studio publishing from main');
  const autoTestflight = eventName === 'push' && event.ref === 'refs/heads/main' && !event.deleted && uploadTestflight &&
    changedPaths.some(path => path.startsWith('apps/studio/') && !path.endsWith('.md') && !path.includes('/tests/'));
  const release = publish && target === 'all';
  const tag = eventName === 'release' ? event.release?.tag_name : '';
  if (eventName === 'release' && (!tag?.startsWith('studio-v') || event.release?.prerelease || event.release?.draft)) throw new Error('Only stable studio-vX.Y.Z releases are supported');
  if (eventName === 'release' && event.release.target_commitish !== 'main') throw new Error('Studio Release must target main');
  const version = stableVersion(tag ? tag.slice(8) : (manual && event.inputs?.version) || fallback);
  if (publish && version !== fallback) throw new Error('Publish the Studio version committed on main');
  return { version, tag: `studio-v${version}`, release: String(release), sha, target,
    webChanged: webInputsChanged(changedPaths),
    iosRelease: String(publish || autoTestflight), testflight: String(autoTestflight || (publish && (target === 'ios' || uploadTestflight))) };
}

if (process.argv[1]?.endsWith('/context.mjs')) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const pkg = JSON.parse(readFileSync('apps/studio/package.json', 'utf8'));
  const { GITHUB_EVENT_NAME: name, GITHUB_REF: ref, GITHUB_SHA: sha } = process.env;
  const uploadTestflight = process.env.STUDIO_UPLOAD_TESTFLIGHT === 'true';
  let paths = null;
  if (name === 'push' && !event.deleted) paths = pushPaths(event.before, sha, event.forced);
  if (name === 'pull_request') {
    const { base, head } = event.pull_request;
    paths = readPaths(['diff', '--name-only', '--no-renames', '-z', base.sha + '...' + head.sha]);
  }
  const context = releaseContext(name, { ...event, ref }, pkg.version, sha, uploadTestflight, paths ?? []);
  const checks = appleChecks(paths);
  context.desktopMatrix = JSON.stringify(desktopMatrix(checks.mac));
  context.iosChecks = context.target !== 'studio' && (checks.ios || context.iosRelease === 'true');
  context.webview = checks.webview;
  context.accessibility = checks.accessibility;
  for (const [key, value] of Object.entries(context)) appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
}
