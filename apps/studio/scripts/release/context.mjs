import { appleChecks, desktopMatrix, studioWorkflow } from './apple-checks.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, appendFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

export function stableVersion(value) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)) throw new Error('Use a stable version such as 0.2.0');
  // Tauri Android derives versionCode from these components.
  const [major, minor, patch] = value.split('.').map(Number);
  if (major + minor + patch === 0 || major > 2000 || minor > 99 || patch > 99) throw new Error('Version exceeds mobile version limits (major <= 2000, minor/patch <= 99)');
  return value;
}

// The stores and Android versionCode use the numeric version committed on main.
// Keep the full version for artifacts, release tags and the in-app build label.
export function distributionVersion(version) {
  const beta = /^(\d+\.\d+\.\d+)-beta\.[1-9]\d*$/.exec(version);
  const nativeVersion = stableVersion(beta ? beta[1] : version);
  return { version, nativeVersion, tag: `studio-v${version}`, prerelease: Boolean(beta) };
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

// scripts/theme-version.mjs updates five local pins after Studio starts its build.
// Compare every other lock entry, including the dependencies of those workspaces.
export function onlyThemeCanaryBump(before, after) {
  const version = after.packages?.['packages/theme']?.version;
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+-canary\.[1-9]\d*$/.test(version)) return false;
  const expected = structuredClone(before);
  const packages = expected.packages;
  const previous = packages?.['packages/theme']?.version;
  if (typeof previous !== 'string' || previous === version) return false;
  const fields = [
    [packages['packages/theme'], 'version'],
    [packages['packages/cli'], 'version'],
    [packages['examples/demo']?.dependencies, '@wondershine/theme'],
    [packages['examples/starter']?.dependencies, '@wondershine/theme'],
    [packages['examples/starter']?.dependencies, '@wondershine/cli'],
  ];
  for (const [entry, key] of fields) {
    if (entry?.[key] !== previous) return false;
    entry[key] = version;
  }
  return isDeepStrictEqual(expected, after);
}

function webInputsChanged(paths, before, after) {
  const sourceChanged = paths.some(path =>
    studioWorkflow(path) || path === 'package.json' ||
    path === 'docs/ai-deployment.md' ||
    (path.startsWith('examples/starter/') && path !== 'examples/starter/package.json') ||
    (/^packages\/theme\/(src\/lib|assets)\//.test(path) && !path.endsWith('.md')) ||
    (path.startsWith('apps/studio/') && !path.endsWith('.md') && !/^apps\/studio\/(tests|src-tauri|stories)\//.test(path)));
  if (sourceChanged || !paths.includes('package-lock.json')) {
    return sourceChanged || paths.includes('examples/starter/package.json');
  }
  if (!before || !after || /^0+$/.test(before) || !paths.includes('packages/theme/package.json')) return true;
  function lockAt(revision) {
    const contents = execFileSync('git', ['show', revision + ':package-lock.json'], {
      encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
    });
    return JSON.parse(contents);
  }
  return !onlyThemeCanaryBump(lockAt(before), lockAt(after));
}

export function checkCanarySource(sha) {
  const newerPaths = readPaths(['diff', '--name-only', '--no-renames', '-z', sha, 'origin/main']);
  if (webInputsChanged(newerPaths, sha, 'origin/main')) {
    throw new Error('Studio inputs have changed on main. Run Canary from the current main commit.');
  }
}

export function releaseContext(eventName, event, fallback, sha, uploadTestflight = false, changedPaths = [], uploadMacTestflight) {
  const manual = eventName === 'workflow_dispatch';
  const target = manual ? event.inputs?.target || 'all' : 'all';
  if (!['all', 'ios', 'macos', 'studio', 'verify', 'custom'].includes(target)) throw new Error('Unsupported Studio distribution target');
  const publish = eventName === 'release' || (manual && String(event.inputs?.publish) === 'true');
  if (manual && target !== 'custom' && event.inputs?.platforms) {
    throw new Error('Only target custom accepts platforms.');
  }
  if (['verify', 'custom'].includes(target) && publish) {
    throw new Error('Partial builds cannot publish.');
  }
  if (target === 'studio' && (event.ref !== 'refs/heads/main' || publish || event.inputs?.version)) {
    throw new Error('Run target studio from main with publish unchecked and version empty');
  }
  if (manual && publish && event.ref !== 'refs/heads/main') throw new Error('Dispatch Studio publishing from main');
  const studioPush = eventName === 'push' && event.ref === 'refs/heads/main' && !event.deleted &&
    changedPaths.some(path => path.startsWith('apps/studio/') && !path.endsWith('.md') && !path.includes('/tests/'));
  const release = publish && target === 'all';
  if (String(event.inputs?.replace_initial_100) === 'true' &&
      (!manual || !release || fallback !== '1.0.0' || event.inputs.upgrade_from)) {
    throw new Error('Replacing Studio 1.0.0 requires a manual full release of 1.0.0 without a separate upgrade baseline.');
  }
  const iosTestflight = (publish && target === 'ios') || (uploadTestflight && (studioPush || release));
  // On main, follow iOS unless explicitly overridden. Stable releases still need a Mac opt-in.
  const macCanary = studioPush && (uploadMacTestflight ?? uploadTestflight);
  const macTestflight = (publish && target === 'macos') || macCanary || (release && uploadMacTestflight === true);
  const tag = eventName === 'release' ? event.release?.tag_name : '';
  if (eventName === 'release' && (!tag?.startsWith('studio-v') || event.release?.prerelease || event.release?.draft)) throw new Error('Only stable studio-vX.Y.Z releases are supported');
  if (eventName === 'release' && event.release.target_commitish !== 'main') throw new Error('Studio Release must target main');
  const distribution = distributionVersion(tag ? tag.slice(8) : (manual && event.inputs?.version) || fallback);
  if (distribution.prerelease && (!manual || target !== 'all' || String(event.inputs.replace_initial_100) === 'true')) {
    throw new Error('Studio beta builds require a manual full build without stable replacement.');
  }
  if (publish && distribution.nativeVersion !== fallback) throw new Error('Publish the Studio version committed on main');
  return {
    version: distribution.nativeVersion, releaseVersion: distribution.version, tag: distribution.tag,
    release: String(release), sha, target,
    webChanged: webInputsChanged(changedPaths, event.before, sha),
    iosRelease: String(release || iosTestflight),
    testflight: String(iosTestflight),
    macTestflight: String(macTestflight),
  };
}

// Only main releases, upgrade checks and explicit trusted rehearsals use publisher identities.
export function desktopSigning(event, context, env) {
  const inputs = event.inputs ?? {};
  const rehearsal = inputs.desktop_signing || 'none';
  const disabled = { windowsSigning: 'off', macSigning: 'off' };
  const platforms = (inputs.platforms || '').split(',').map(platform => platform.trim());
  const windows = context.target === 'all' || platforms.some(platform => platform.startsWith('windows-'));
  const mac = context.target === 'all' || platforms.some(platform => platform.startsWith('macos-'));
  if (rehearsal !== 'none') {
    if (context.target !== 'custom' || !['test', 'signpath-test', 'trusted'].includes(rehearsal) ||
        inputs.version || inputs.upgrade_from || inputs.upgrade_run || inputs.performance_runs ||
        platforms.some(platform => !/^(windows|macos)-(arm64|x64)$/.test(platform))) {
      throw new Error('Signing rehearsals require custom Windows or macOS targets and no version, upgrade or performance inputs.');
    }
    if (rehearsal === 'test') {
      return { windowsSigning: windows ? 'test' : 'off', macSigning: mac ? 'test' : 'off' };
    }
    if (rehearsal === 'signpath-test') {
      if (mac) throw new Error('Select only Windows platforms for a SignPath rehearsal.');
      return { windowsSigning: 'signpath-test', macSigning: 'off' };
    }
  } else if (context.release !== 'true' && !inputs.upgrade_from) {
    return disabled;
  }

  const windowsSigning = windows ? env.STUDIO_WINDOWS_SIGNING || 'off' : 'off';
  const macSigning = mac ? env.STUDIO_MACOS_SIGNING || 'off' : 'off';
  if (!['off', 'signpath', 'sslcom', 'azure'].includes(windowsSigning) || !['off', 'developer-id'].includes(macSigning)) {
    throw new Error('Invalid STUDIO_WINDOWS_SIGNING or STUDIO_MACOS_SIGNING. Check the desktop signing guide.');
  }
  if (rehearsal === 'trusted' && ((windows && windowsSigning === 'off') || (mac && macSigning === 'off'))) {
    throw new Error('Enable a signing provider for each selected platform before a trusted rehearsal.');
  }
  // A published release uses a tag ref. The prepare job checks its commit against
  // main, the prior full verification and the GitHub release before signing.
  const publishedTag = context.release === 'true' && event.release?.target_commitish === 'main' &&
    event.release.tag_name === context.tag && event.ref === `refs/tags/${context.tag}`;
  if ((windowsSigning !== 'off' || macSigning !== 'off') && event.ref !== 'refs/heads/main' && !publishedTag) {
    throw new Error('Sign from main or a matching Studio release targeting main.');
  }
  return { windowsSigning, macSigning };
}

export function buildPlan(context, paths, platforms, signing = {}) {
  const checks = appleChecks(paths);
  const matrix = desktopMatrix(checks.mac);
  let android = context.target === 'all';
  let iosChecks = context.target === 'ios' || (context.target === 'all' && (checks.ios || context.iosRelease === 'true'));
  if (context.target === 'custom') {
    const requested = new Set((platforms ?? '').split(',').map(value => value.trim()));
    const allowed = new Set(['ios', 'android', ...matrix.include.map(entry => entry.platform)]);
    for (const platform of requested) {
      if (!allowed.has(platform)) throw new Error('Select at least one valid Studio platform.');
    }
    matrix.include = matrix.include.filter(entry => requested.has(entry.platform));
    android = requested.has('android');
    iosChecks = requested.has('ios');
  } else if (context.target !== 'all') {
    matrix.include = [];
  }
  const providers = { windows: signing.windowsSigning, macos: signing.macSigning };
  for (const entry of matrix.include) {
    const system = entry.platform.split('-')[0];
    const provider = providers[system];
    if (!provider || provider === 'off') continue;
    entry.signing = provider;
    if (provider !== 'test' && provider !== 'signpath-test') entry.signingEnvironment = `studio-${system}-signing`;
  }
  const macStoreInputsChanged = (paths ?? []).some(path =>
    studioWorkflow(path) || path === 'apps/studio/platform/NativeShell.tsx' ||
    /^apps\/studio\/(scripts\/release|src-tauri)\//.test(path));
  const macStoreChecks = context.target === 'macos' || context.macTestflight === 'true' ||
    (context.target === 'all' && macStoreInputsChanged);
  const clients = [];
  if (matrix.include.length) clients.push('desktop');
  if (iosChecks || android) clients.push('mobile');
  if (macStoreChecks) clients.push('mac-store');
  return {
    clients: JSON.stringify(clients),
    desktop: matrix.include.length > 0,
    desktopMatrix: JSON.stringify(matrix),
    android,
    iosChecks,
    macStoreChecks,
    webview: checks.webview,
    accessibility: checks.accessibility,
    full: context.target === 'all' && matrix.include.length === 6 && android && iosChecks,
  };
}

if (process.argv[1]?.endsWith('/context.mjs')) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const pkg = JSON.parse(readFileSync('apps/studio/package.json', 'utf8'));
  const { GITHUB_EVENT_NAME: name, GITHUB_REF: ref, GITHUB_SHA: sha } = process.env;
  const uploadTestflight = process.env.STUDIO_UPLOAD_TESTFLIGHT === 'true';
  const macSetting = process.env.STUDIO_UPLOAD_MACOS_TESTFLIGHT;
  const uploadMacTestflight = macSetting ? macSetting === 'true' : undefined;
  let paths = null;
  if (name === 'push' && !event.deleted) paths = pushPaths(event.before, sha, event.forced);
  if (name === 'pull_request') {
    const { base, head } = event.pull_request;
    paths = readPaths(['diff', '--name-only', '--no-renames', '-z', base.sha + '...' + head.sha]);
  }
  const context = releaseContext(name, { ...event, ref }, pkg.version, sha, uploadTestflight, paths ?? [], uploadMacTestflight);
  const signing = desktopSigning({ ...event, ref }, context, process.env);
  const plan = buildPlan(context, paths, event.inputs?.platforms, signing);
  const outputs = { ...context, ...plan, ...signing };
  for (const [key, value] of Object.entries(outputs)) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
  }
  const platforms = JSON.parse(plan.desktopMatrix).include.map(entry => entry.platform);
  if (plan.android) platforms.push('android');
  if (plan.iosChecks) platforms.push('ios');
  if (plan.macStoreChecks) platforms.push('macos');
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
      `### Studio ${context.releaseVersion} / ${context.target}`,
      `Commit ${sha}`,
      `Platforms: ${platforms.join(', ') || 'verification only'}`,
      `Desktop signing: Windows ${signing.windowsSigning}, macOS ${signing.macSigning}`,
      `Full matrix: ${plan.full} / iOS TestFlight: ${context.testflight} / Mac TestFlight: ${context.macTestflight} / Release: ${context.release}`,
    ].join('\n\n') + '\n');
  }
}
