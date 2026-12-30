import { appleChecks, desktopMatrix } from '../scripts/release/apple-checks.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { generateKeyPairSync } from 'node:crypto';
import { appStoreConnectClient } from '../scripts/release/app-store-connect.mjs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { buildPlan, desktopSigning, stableVersion, releaseContext, onlyThemeCanaryBump } from '../scripts/release/context.mjs';
import { checkWithCleanup } from './check-with-cleanup.mjs';
import { validateIOSSdk, validateIOSExportCompliance } from '../scripts/release/verify-ios-sdk.mjs';
import { validateSigningConfiguration } from '../scripts/release/signing-preflight.mjs';
import { checkTestFlight, testFlightBuildStatus } from '../scripts/release/testflight-status.mjs';
import { nextTestFlightBuildNumber } from '../scripts/release/testflight-build-number.mjs';

const script = name => fileURLToPath(new URL(`../scripts/release/${name}.mjs`, import.meta.url));
test('only stable Studio release events publish; pushes and PRs never publish', () => {
  for (const value of ['0.0.0', '1.2.3-beta', '1.2.3\nmalicious', '1.2', '01.2.3', '2.100.0', '2001.0.0']) assert.throws(() => stableVersion(value));
  assert.equal(stableVersion('0.2.0'), '0.2.0');
  assert.throws(() => releaseContext('workflow_dispatch', { ref: 'refs/heads/main', inputs: { version: '1.0.0', publish: 'true' } }, '0.2.0', 'abc'), /committed/);
  assert.throws(() => releaseContext('release', { release: { tag_name: 'studio-v0.2.0', target_commitish: 'feature' } }, '0.2.0', 'abc'), /target main/);
  for (const event of ['push', 'pull_request']) assert.equal(releaseContext(event, {}, '0.1.0', 'abc').release, 'false');
  assert.equal(releaseContext('workflow_dispatch', { ref: 'refs/heads/main', inputs: { version: '0.2.0', publish: 'true' } }, '0.2.0', 'abc').tag, 'studio-v0.2.0');
  assert.equal(releaseContext('release', { release: { tag_name: 'studio-v0.3.0', target_commitish: 'main' } }, '0.3.0', 'abc').version, '0.3.0');
  assert.throws(() => releaseContext('release', { release: { tag_name: 'theme-v1.0.0' } }, '0.1.0', 'abc'));
  assert.throws(() => releaseContext('release', { release: { tag_name: 'studio-v1.0.0', prerelease: true } }, '0.1.0', 'abc'));
});

test('a beta has a separate release tag and cannot request stable replacement', () => {
  const inputs = { version: '1.0.0-beta.1', target: 'all', publish: 'true' };
  const dispatch = overrides => releaseContext('workflow_dispatch', {
    ref: 'refs/heads/main', inputs: { ...inputs, ...overrides },
  }, '1.0.0', 'abc');
  const beta = dispatch({});
  assert.equal(beta.version, '1.0.0');
  assert.equal(beta.releaseVersion, '1.0.0-beta.1');
  assert.equal(beta.tag, 'studio-v1.0.0-beta.1');
  assert.equal(beta.release, 'true');
  assert.equal(dispatch({ publish: 'false' }).release, 'false');
  assert.throws(() => dispatch({ replace_initial_100: 'true' }));
  assert.throws(() => dispatch({ target: 'ios' }));
  assert.throws(() => dispatch({ version: '1.0.1-beta.1' }));
  assert.throws(() => dispatch({ version: '1.0.0-beta.0' }));
});

test('only a manual full 1.0.0 release can replace the original and failed switches retain the original', async () => {
  const inputs = { replace_initial_100: 'true', target: 'all', publish: 'true' };
  const event = { ref: 'refs/heads/main', inputs };
  assert.equal(releaseContext('workflow_dispatch', event, '1.0.0', 'abc').release, 'true');
  for (const override of [{ target: 'ios' }, { publish: 'false' }, { upgrade_from: '0.2.0' }]) {
    assert.throws(() => releaseContext('workflow_dispatch', { ...event, inputs: { ...inputs, ...override } }, '1.0.0', 'abc'));
  }
  assert.throws(() => releaseContext('workflow_dispatch', event, '1.0.1', 'abc'));
  const root = await mkdtemp(join(tmpdir(), 'studio-initial-100-'));
  const source = '1'.repeat(40);
  try {
    execFileSync(process.execPath, [fileURLToPath(new URL('./initial-release-fixture.mjs', import.meta.url))], {
      cwd: root,
      env: {
        PATH: root, GITHUB_REPOSITORY: 'iWangJiaxiang/WonderShine', GITHUB_REF: event.ref,
        GITHUB_SHA: source, GITHUB_EVENT_NAME: 'workflow_dispatch', STUDIO_SOURCE: source,
        STUDIO_REPLACE_100: 'true', STUDIO_VERSION: '1.0.0',
      },
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Studio partial builds cannot authorize publication or full verification', () => {
  for (const target of ['verify', 'custom']) {
    const event = { ref: 'refs/heads/main', inputs: { target, publish: 'true' } };
    assert.throws(() => releaseContext('workflow_dispatch', event, '1.0.0', 'abc'), /cannot publish/);
  }
  const custom = buildPlan({ target: 'custom' }, null, 'windows-x64, android');
  assert.deepEqual(JSON.parse(custom.desktopMatrix).include.map(entry => entry.platform), ['windows-x64']);
  assert.equal(custom.android, true);
  assert.equal(custom.iosChecks, false);
  assert.equal(custom.full, false);
  assert.throws(() => buildPlan({ target: 'custom' }, null, 'unknown'));
  assert.equal(buildPlan({ target: 'verify' }, null).clients, '[]');
  assert.equal(buildPlan({ target: 'all' }, ['.github/workflows/studio-verify.yml']).full, true);
});

test('iOS-only distribution signs and uploads without publishing a GitHub Release', () => {
  const context = releaseContext('workflow_dispatch', { ref: 'refs/heads/main', inputs: { target: 'ios', version: '0.2.0', publish: 'true' } }, '0.2.0', 'abc');
  assert.equal(context.target, 'ios');
  assert.equal(context.iosRelease, 'true');
  assert.equal(context.testflight, 'true');
  assert.equal(context.release, 'false');
  assert.equal(context.version, '0.2.0');
  const preview = releaseContext('workflow_dispatch', { ref: 'refs/heads/main', inputs: { target: 'ios', publish: 'false' } }, '0.1.0', 'abc', true);
  assert.equal(preview.target, 'ios');
  assert.equal(preview.iosRelease, 'false');
  assert.equal(preview.testflight, 'false');
  assert.equal(preview.release, 'false');
});

test('full releases retain optional TestFlight while push and PR cannot opt in', () => {
  const event = { ref: 'refs/heads/main', inputs: { target: 'all', publish: 'true' } };
  for (const enabled of [false, true]) {
    const context = releaseContext('workflow_dispatch', event, '0.1.0', 'abc', enabled);
    assert.equal(context.release, 'true');
    assert.equal(context.iosRelease, 'true');
    assert.equal(context.testflight, String(enabled));
    assert.equal(context.macTestflight, 'false');
    const tag = releaseContext('release', { release: { tag_name: 'studio-v0.2.0', target_commitish: 'main' } }, '0.2.0', 'abc', enabled);
    assert.equal(tag.target, 'all');
    assert.equal(tag.testflight, String(enabled));
  }
  for (const name of ['push', 'pull_request']) {
    const context = releaseContext(name, { inputs: { target: 'ios', publish: 'true' } }, '0.1.0', 'abc', true);
    assert.equal(context.target, 'all');
    assert.equal(context.release, 'false');
    assert.equal(context.iosRelease, 'false');
    assert.equal(context.testflight, 'false');
  }
  assert.throws(() => releaseContext('workflow_dispatch', { ref: 'refs/heads/main', inputs: { target: 'unknown' } }, '0.1.0', 'abc'), /target/);
});

test('automatic TestFlight signs only main Studio changes and leaves public releases manual', () => {
  const main = { ref: 'refs/heads/main' }, feature = { ref: 'refs/heads/feature' };
  const code = ['apps/studio/src/App.tsx'];
  const context = releaseContext('push', main, '0.2.0', 'abc', true, code);
  assert.equal(context.iosRelease, 'true');
  assert.equal(context.testflight, 'true');
  assert.equal(context.macTestflight, 'true');
  assert.equal(buildPlan(context, code).macStoreChecks, true);
  assert.equal(releaseContext('push', main, '0.2.0', 'abc', true, code, false).macTestflight, 'false');
  assert.equal(context.release, 'false');
  for (const [name, event, enabled, paths] of [
    ['push', feature, true, code], ['pull_request', main, true, code],
    ['push', { ...main, deleted: true }, true, code], ['push', main, false, code],
    ['push', main, true, ['packages/theme/index.ts', 'apps/studio/README.md', 'apps/studio/tests/a.ts', 'apps/studio/src-tauri/tests/a.rs']],
  ]) {
    const skipped = releaseContext(name, event, '0.2.0', 'abc', enabled, paths);
    assert.equal(skipped.iosRelease, 'false');
    assert.equal(skipped.testflight, 'false');
    assert.equal(skipped.macTestflight, 'false');
  }
  assert.throws(() => releaseContext('workflow_dispatch', { ...feature, inputs: { target: 'ios', publish: 'true' } }, '0.2.0', 'abc'), /from main/);
});

test('desktop signing accepts the matching published tag on main and rejects other tag refs', () => {
  const env = { STUDIO_WINDOWS_SIGNING: 'azure', STUDIO_MACOS_SIGNING: 'developer-id' };
  const event = {
    ref: 'refs/tags/studio-v1.0.1',
    release: { tag_name: 'studio-v1.0.1', target_commitish: 'main' },
  };
  const context = releaseContext('release', event, '1.0.1', 'abc');
  assert.deepEqual(desktopSigning(event, context, env), { windowsSigning: 'azure', macSigning: 'developer-id' });
  assert.throws(() => desktopSigning({ ...event, ref: 'refs/tags/other' }, context, env), /matching Studio release/);
  assert.throws(() => desktopSigning({ ref: event.ref }, context, env), /matching Studio release/);
});

test('desktop signing separates rehearsal builds from publisher credentials', () => {
  const env = { STUDIO_WINDOWS_SIGNING: 'sslcom', STUDIO_MACOS_SIGNING: 'developer-id' };
  const context = { target: 'custom', release: 'false' };
  const inputs = { platforms: 'macos-arm64,windows-x64', desktop_signing: 'test' };
  const event = { ref: 'refs/heads/feature', inputs };
  assert.deepEqual(desktopSigning({}, { target: 'all', release: 'false' }, env), { windowsSigning: 'off', macSigning: 'off' });
  const rehearsal = desktopSigning(event, context, env);
  const plan = buildPlan(context, null, inputs.platforms, rehearsal);
  for (const entry of JSON.parse(plan.desktopMatrix).include) {
    assert.equal(entry.signing, 'test');
    assert.equal(entry.signingEnvironment, undefined);
  }
  inputs.desktop_signing = 'signpath-test';
  assert.throws(() => desktopSigning(event, context, env), /only Windows/);
  inputs.platforms = 'windows-arm64,windows-x64';
  const signPath = desktopSigning(event, context, env);
  const signPathPlan = buildPlan(context, null, inputs.platforms, signPath);
  for (const entry of JSON.parse(signPathPlan.desktopMatrix).include) {
    assert.equal(entry.signing, 'signpath-test');
    assert.equal(entry.signingEnvironment, undefined);
  }
  inputs.desktop_signing = 'trusted';
  assert.throws(() => desktopSigning(event, context, env), /main/);
  event.ref = 'refs/heads/main';
  assert.throws(() => desktopSigning(event, context, {}), /Enable a signing provider/);
  inputs.platforms = 'windows-x64';
  const trusted = desktopSigning(event, context, env);
  assert.deepEqual(trusted, { windowsSigning: 'sslcom', macSigning: 'off' });
  const signedPlan = buildPlan(context, null, inputs.platforms, trusted);
  assert.equal(JSON.parse(signedPlan.desktopMatrix).include[0].signingEnvironment, 'studio-windows-signing');
  env.STUDIO_WINDOWS_SIGNING = 'signpath';
  assert.deepEqual(desktopSigning(event, context, env), { windowsSigning: 'signpath', macSigning: 'off' });
});

test('iOS signing and TestFlight preflight require only Apple credentials and never disclose values', () => {
  const env = { APPLE_DEVELOPMENT_TEAM: 'private-team-fixture', IOS_CERTIFICATE: 'certificate-fixture', IOS_CERTIFICATE_PASSWORD: 'password-fixture', IOS_MOBILE_PROVISION: 'profile-fixture' };
  assert.doesNotThrow(() => validateSigningConfiguration('ios', env));
  const upload = { ...env, STUDIO_UPLOAD_TESTFLIGHT: 'true' };
  assert.throws(() => validateSigningConfiguration('ios', upload), error => {
    assert.match(error.message, /APPLE_API_ISSUER/);
    assert.match(error.message, /APPLE_API_KEY_BASE64/);
    assert.doesNotMatch(error.message, /ANDROID_|private-team-fixture|password-fixture/);
    return true;
  });
  Object.assign(upload, { APPLE_API_ISSUER: 'issuer-fixture', APPLE_API_KEY: 'key-fixture', APPLE_API_KEY_BASE64: 'p8-fixture' });
  assert.doesNotThrow(() => validateSigningConfiguration('ios', upload));
  assert.throws(() => validateSigningConfiguration('ios', { ...upload, APPLE_DEVELOPMENT_TEAM: '' }), /APPLE_DEVELOPMENT_TEAM/);
  assert.throws(() => validateSigningConfiguration('android', upload), /ANDROID_KEYSTORE_BASE64/);
  assert.doesNotThrow(() => validateSigningConfiguration('android', { ANDROID_KEYSTORE_BASE64: 'keystore', ANDROID_STORE_PASSWORD: 'password', ANDROID_KEY_ALIAS: 'alias', ANDROID_KEY_PASSWORD: 'password', STUDIO_UPLOAD_TESTFLIGHT: 'true' }));
  assert.throws(() => validateSigningConfiguration('unknown', env), /platform/);
});

test('App Store Connect retries a temporary server failure and stops on an authorization error', async t => {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const get = appStoreConnectClient({ id: 'test', issuer: 'test', pem: privateKey });
  const responses = [
    new Response(null, { status: 500 }), Response.json({ data: [] }), new Response(null, { status: 403 }),
  ];
  const fetch = t.mock.method(globalThis, 'fetch', () => responses.shift());
  assert.deepEqual(await get('apps', {}), { data: [] });
  await assert.rejects(get('apps', {}), /HTTP 403/);
  assert.equal(fetch.mock.callCount(), 3);
});

test('TestFlight build numbers are scoped to the iOS version and include pending uploads', async () => {
  const bundle = 'studio.fixture';
  const previous = '0.2.0';
  const next = '0.2.1';
  const nextPage = 'https://api.appstoreconnect.apple.com/v1/builds?cursor=second';
  const builds = versions => ({ data: versions.map(version => ({ attributes: { version } })) });
  const get = async (resource, params) => {
    if (resource === 'apps') {
      assert.equal(params['filter[bundleId]'], bundle);
      return { data: [{ id: 'app' }] };
    }
    if (resource === nextPage) return builds(['299.1']);
    if (resource === 'builds') {
      assert.equal(params['filter[app]'], 'app');
      assert.equal(params['filter[preReleaseVersion.platform]'], 'IOS');
      assert.ok([previous, next].includes(params['filter[preReleaseVersion.version]']));
      return params['filter[preReleaseVersion.version]'] === previous
        ? { ...builds(['98', '280.9']), links: { next: nextPage } }
        : builds([]);
    }
    assert.equal(resource, 'apps/app/buildUploads');
    assert.equal(params['filter[platform]'], 'IOS');
    assert.ok([previous, next].includes(params['filter[cfBundleShortVersionString]']));
    return { data: [] };
  };
  assert.equal(await nextTestFlightBuildNumber(get, bundle, previous), '300');
  assert.equal(await nextTestFlightBuildNumber(get, bundle, next), '1');
  const getPending = async (resource, params) => resource === 'apps/app/buildUploads'
    ? { data: [{ attributes: { cfBundleVersion: '300' } }] }
    : get(resource, params);
  assert.equal(await nextTestFlightBuildNumber(getPending, bundle, previous), '301');
  const getUnavailable = async (resource, params) => {
    if (resource === 'apps/app/buildUploads') throw new Error('Apple unavailable');
    return get(resource, params);
  };
  await assert.rejects(nextTestFlightBuildNumber(getUnavailable, bundle, next), /Apple unavailable/);
  await assert.rejects(nextTestFlightBuildNumber(async () => ({ data: [] }), bundle, next), /could not find/);
  await assert.rejects(nextTestFlightBuildNumber(
    (resource, params) => resource === 'builds' ? builds(['unexpected']) : get(resource, params), bundle, previous,
  ), /invalid iOS build number/);
});

test('version injection changes only Studio versions in runner fixtures', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studio-release-version-'));
  try {
    await mkdir(join(root, 'apps/studio/src-tauri'), { recursive: true });
    for (const file of ['apps/studio/package.json', 'apps/studio/src-tauri/tauri.conf.json']) await writeFile(join(root, file), JSON.stringify({ version: '0.1.0', ...(file.endsWith('tauri.conf.json') ? { bundle: { iOS: { infoPlist: 'Info.ios.plist' } } } : {}) }));
    await writeFile(join(root, 'package-lock.json'), JSON.stringify({ version: '9.9.9', packages: { 'apps/studio': { version: '0.1.0' }, 'packages/theme': { version: '9.9.9' } } }));
    for (const file of ['Cargo.toml', 'Cargo.lock']) await writeFile(join(root, 'apps/studio/src-tauri', file), 'name = "wondershine-studio"\nversion = "0.1.0"\n\nname = "other"\nversion = "2.0.0"\n');
    const env = { ...process.env, STUDIO_VERSION: '10.2.3', GITHUB_RUN_NUMBER: '123', GITHUB_RUN_ATTEMPT: '2' };
    delete env.STUDIO_IOS_BUILD_NUMBER;
    const stamp = () => execFileSync(process.execPath, [script('version')], { cwd: root, env, stdio: 'pipe' });
    const iosConfig = async () => JSON.parse(await readFile(join(root, 'apps/studio/src-tauri/tauri.conf.json'))).bundle.iOS;
    stamp();
    for (const file of ['apps/studio/package.json', 'apps/studio/src-tauri/tauri.conf.json']) assert.equal(JSON.parse(await readFile(join(root, file))).version, '10.2.3');
    assert.equal((await iosConfig()).bundleVersion, '123.2');
    env.STUDIO_IOS_BUILD_NUMBER = '1';
    stamp();
    assert.deepEqual(await iosConfig(), { bundleVersion: '1', infoPlist: 'Info.ios.plist' });
    env.STUDIO_IOS_BUILD_NUMBER = '0';
    assert.throws(stamp, /Invalid TestFlight build number/);
    const lock = JSON.parse(await readFile(join(root, 'package-lock.json')));
    assert.equal(lock.packages['apps/studio'].version, '10.2.3');
    assert.equal(lock.packages['packages/theme'].version, '9.9.9');
    assert.match(await readFile(join(root, 'apps/studio/src-tauri/Cargo.lock'), 'utf8'), /version = "10.2.3"/);
    assert.match(await readFile(join(root, 'apps/studio/src-tauri/Cargo.lock'), 'utf8'), /version = "2.0.0"/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('collector refuses empty outputs and debug Android artifacts for a release', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studio-release-artifacts-'));
  try {
    await mkdir(join(root, 'bundle'));
    const env = { ...process.env, STUDIO_PLATFORM: 'android', STUDIO_RELEASE: 'true', STUDIO_VERSION: '0.2.0', STUDIO_SOURCE: 'abc', STUDIO_BUNDLE_DIR: 'bundle' };
    const collect = () => execFileSync(process.execPath, [script('collect')], { cwd: root, env, stdio: 'pipe' });
    assert.throws(collect, /No installable output/);
    await writeFile(join(root, 'bundle/app-debug.apk'), 'debug');
    assert.throws(collect, /signed APK/);
    await rm(join(root, 'bundle/app-debug.apk'));
    await writeFile(join(root, 'bundle/app-release.apk'), 'signed fixture apk');
    // Ignore stale App Bundles even when present alongside an APK.
    await writeFile(join(root, 'bundle/app-release.aab'), 'not published');
    collect();
    const manifest = JSON.parse(await readFile(join(root, 'temp/studio-artifacts/android.json')));
    assert.equal(manifest.files.length, 1);
    assert.equal(manifest.files[0].name, 'WonderShine-Studio-android-0.2.0.apk');
    assert.match(manifest.files[0].sha256, /^[0-9a-f]{64}$/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('stable publication is recoverable and completed versions are immutable', () => verifyPublication('0.2.0', false));
test('beta publication stays on its own prerelease channel across retries', () => verifyPublication('1.0.0-beta.1', true));

async function verifyPublication(version, prerelease) {
  const root = await mkdtemp(join(tmpdir(), 'studio-release-publish-'));
  try {
    await mkdir(join(root, 'bin'));
    await mkdir(join(root, 'bundle'));
    const stateFile = join(root, 'github.json');
    await writeFile(stateFile, JSON.stringify({ sha: null, release: null, calls: [] }));
    const mock = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2), state = JSON.parse(fs.readFileSync(process.env.FAKE_GH_STATE));
state.calls.push(args);
const save = () => fs.writeFileSync(process.env.FAKE_GH_STATE, JSON.stringify(state));
const fail = text => { save(); console.error(text); process.exit(1); };
const result = value => { save(); console.log(JSON.stringify(value)); };
if (args[0] === 'api') {
  if (args.includes('--method') && args.includes('POST') && args.includes('ref=refs/tags/studio-v${version}')) { state.sha = args.at(-1).slice(4); result({}); }
  else if (args[1].includes('/git/ref/')) state.sha ? result({ object: { sha: state.sha } }) : fail('HTTP 404');
  else if (args[1].includes('/commits/')) state.sha ? result({ sha: state.sha }) : fail('HTTP 422');
  else if (args[1].includes('/releases/tags/')) state.release ? result(state.release) : fail('HTTP 404');
  else fail('unexpected API');
} else if (args[1] === 'create') {
  if (!state.sha || args[args.indexOf('--target') + 1] !== 'main') fail('wrong release source');
  state.release = { draft: args.includes('--draft'), prerelease: args.includes('--prerelease'), assets: [], target_commitish: 'main' };
  state.release.body = fs.readFileSync(args[args.indexOf('--notes-file') + 1], 'utf8');
  save();
} else if (args[1] === 'edit') {
  if (state.release.draft && !args.includes('--latest=false')) fail('must not change Latest');
  if (args.includes('--prerelease') !== state.release.prerelease) fail('changed release channel');
  if (args.includes('--notes-file')) state.release.body = fs.readFileSync(args[args.indexOf('--notes-file') + 1], 'utf8');
  state.release.draft = false;
  save();
}
else if (args[1] === 'view') result({ assets: state.release.assets });
else if (args[1] === 'upload') {
  for (const path of args.slice(3, args.indexOf('--repo')).filter(x => !x.startsWith('--'))) {
    const name = require('node:path').basename(path);
    if (name === 'studio-release.json' && !state.failedMarker) { state.failedMarker = true; fail('simulated upload interruption'); }
    if (!state.release.assets.some(a => a.name === name)) state.release.assets.push({ name });
  }
  save();
} else fail('unexpected gh invocation');
`;
    await writeFile(join(root, 'bin/gh'), mock, { mode: 0o755 });
    const env = { ...process.env, PATH: `${join(root, 'bin')}:${process.env.PATH}`, FAKE_GH_STATE: stateFile, GITHUB_REPOSITORY: 'fixture/studio', STUDIO_VERSION: version, STUDIO_SOURCE: 'abc123', STUDIO_RELEASE: 'true', STUDIO_BUNDLE_DIR: 'bundle', STUDIO_UPLOAD_TESTFLIGHT: 'false' };
    for (const key of ['ANDROID_KEYSTORE_BASE64', 'ANDROID_STORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD', 'IOS_CERTIFICATE', 'IOS_CERTIFICATE_PASSWORD', 'IOS_MOBILE_PROVISION', 'APPLE_DEVELOPMENT_TEAM']) env[key] = 'fixture';
    const run = name => execFileSync(process.execPath, [script(name)], { cwd: root, env, stdio: 'pipe' });
    // An absent tag must use the refs endpoint, not /commits which returns 422 for unknown refs.
    run('preflight');
    await mkdir(join(root, 'apps/studio/src-tauri'), { recursive: true });
    await writeFile(join(root, 'apps/studio/src-tauri/tauri.conf.json'), JSON.stringify({ plugins: { updater: { pubkey: '' } } }));
    const platforms = ['linux-x64', 'linux-arm64', 'macos-x64', 'macos-arm64', 'windows-x64', 'windows-arm64', 'android', 'ios'];
    const expectedInstallers = [];
    for (const platform of platforms) {
      await rm(join(root, 'bundle'), { recursive: true });
      await mkdir(join(root, 'bundle'));
      const files = platform === 'android' ? ['app-release.apk'] : platform === 'ios' ? ['app.ipa'] : platform.startsWith('linux') ? ['app.deb', 'app.rpm', 'app.AppImage'] : platform.startsWith('macos') ? ['app.dmg', 'app.app.tar.gz'] : ['app.exe'];
      for (const file of files) {
        const extension = file.slice(file.indexOf('.'));
        expectedInstallers.push(`WonderShine-Studio-${platform}-${version}${extension}`);
        const bundle = platform.startsWith('linux') ? file.split('.').pop().toLowerCase() : '';
        const directory = join(root, 'bundle', bundle);
        await mkdir(directory, { recursive: true });
        await writeFile(join(directory, file), `${platform} fixture`);
        if (/\.(deb|rpm|AppImage|exe|gz)$/.test(file)) {
          await writeFile(join(directory, file + '.sig'), 'fixture signature');
        }
      }
      if (platform.startsWith('linux')) {
        const tools = join(root, 'bundle/appimage/tools');
        await mkdir(tools);
        await writeFile(join(tools, 'linuxdeploy-plugin-appimage.AppImage'), 'packaging tool');
      }
      env.STUDIO_PLATFORM = platform;
      run('collect');
    }
    env.STUDIO_WINDOWS_SIGNING = 'azure';
    assert.throws(() => run('publish'), /Unexpected signing mode for windows-x64/);
    delete env.STUDIO_WINDOWS_SIGNING;
    assert.throws(() => run('publish'));
    let state = JSON.parse(await readFile(stateFile));
    assert.equal(state.release.draft, false);
    assert.equal(state.release.prerelease, prerelease);
    const updater = JSON.parse(await readFile(join(root, 'temp/studio-artifacts/studio-updater.json')));
    assert.equal(Object.keys(updater.platforms).length, 10);
    assert.equal(updater.platforms['linux-aarch64-rpm'].url, `https://github.com/fixture/studio/releases/download/studio-v${version}/WonderShine-Studio-linux-arm64-${version}.rpm`);
    assert.equal(updater.platforms['darwin-x86_64-app'].signature, 'fixture signature');
    assert.equal(state.release.assets.some(a => a.name === 'studio-release.json'), false);
    assert.match(state.release.body, /Code signing policy/);
    if (!prerelease) {
      state.release.body = 'Maintainer release notes';
      await writeFile(stateFile, JSON.stringify(state));
    }
    run('preflight');
    run('publish');
    state = JSON.parse(await readFile(stateFile));
    if (!prerelease) assert.ok(state.release.body.startsWith('Maintainer release notes'));
    assert.equal(state.release.body.match(/Code signing policy/g).length, 1);
    const expectedAssets = [...expectedInstallers, 'studio-updater.json', 'studio-release.json', 'SHA256SUMS'];
    assert.deepEqual(state.release.assets.map(asset => asset.name).sort(), expectedAssets.sort());
    const published = JSON.parse(await readFile(join(root, 'temp/studio-artifacts/studio-release.json')));
    assert.equal(published.tag, 'studio-v' + version);
    assert.equal(published.version, version);
    assert.deepEqual(published.assets.map(asset => asset.name).sort(), expectedInstallers.sort());
    const checksums = await readFile(join(root, 'temp/studio-artifacts/SHA256SUMS'), 'utf8');
    assert.deepEqual(checksums.trim().split('\n').map(line => line.split('  ')[1]).sort(), expectedInstallers);
    assert.throws(() => run('preflight'), /already complete/);
    assert.throws(() => run('publish'), /complete and immutable/);
    state.sha = 'another-source';
    await writeFile(stateFile, JSON.stringify(state));
    assert.throws(() => run('publish'), /another source commit/);
  } finally { await rm(root, { recursive: true, force: true }); }
}


test('signed IPA SDK validation rejects old, simulator and missing metadata', () => {
  for (const value of [undefined, '', 'iphoneos18.5', 'iphoneos26.2', 'iphoneos26.5', 'iphonesimulator27.2', 'iphoneos27junk', '27']) assert.throws(() => validateIOSSdk(value));
  for (const value of ['iphoneos27', 'iphoneos27.0', 'iphoneos27.2', 'iphoneos28.0']) assert.equal(validateIOSSdk(value), value);
});

test('signed IPA export declaration must be the boolean false', () => {
  for (const value of [undefined, null, true, 'false', 'NO', 0]) {
    assert.throws(() => validateIOSExportCompliance({ ITSAppUsesNonExemptEncryption: value }), /ITSAppUsesNonExemptEncryption/);
  }
  assert.throws(() => validateIOSExportCompliance({}), /ITSAppUsesNonExemptEncryption/);
  assert.doesNotThrow(() => validateIOSExportCompliance({ ITSAppUsesNonExemptEncryption: false }));
});

test('TestFlight checks tool failures and removes API keys before processing verification', async () => {
  const root = await mkdtemp(join(tmpdir(), 'studio-testflight-'));
  try {
    await mkdir(join(root, 'bin'));
    await mkdir(join(root, 'temp/studio-artifacts'), { recursive: true });
    await writeFile(join(root, 'temp/studio-artifacts/ios.json'), JSON.stringify({ files: [{ name: 'fixture.ipa' }] }));
    const env = { ...process.env, PATH: `${join(root, 'bin')}:${process.env.PATH}`, RUNNER_TEMP: root,
      APPLE_API_KEY: 'FIXTUREKEY', APPLE_API_ISSUER: 'private-issuer-fixture', APPLE_API_KEY_BASE64: Buffer.from('private-p8-fixture').toString('base64') };
    for (const fixture of [
      { output: 'UPLOAD FAILED with 1 error: SDK version issue. private-issuer-fixture', exit: 0, success: false },
      { output: 'No confirmation from Apple. private-issuer-fixture', exit: 0, success: true },
      { output: '{"product-errors":[{"code":-19000}]}', exit: 0, success: false, json: true },
      { output: 'Diagnostic ERROR: telemetry unavailable. private-issuer-fixture', exit: 0, success: true },
      { output: 'UPLOAD SUCCEEDED', exit: 1, success: false },
      { output: 'UPLOAD SUCCEEDED but Validation failed', exit: 0, success: false },
      { output: 'UPLOAD SUCCEEDED', exit: 0, success: true },
      { output: 'No errors uploading', exit: 0, success: true },
    ]) {
      await writeFile(join(root, 'bin/xcrun'), `#!/usr/bin/env node\nconsole.${fixture.json ? 'log' : 'error'}(${JSON.stringify(fixture.output)});process.exit(${fixture.exit});\n`, { mode: 0o755 });
      const result = spawnSync(process.execPath, [script('testflight')], { cwd: root, env, encoding: 'utf8' });
      assert.equal(result.status === 0, fixture.success);
      assert.doesNotMatch(result.stdout + result.stderr, /private-issuer-fixture|private-p8-fixture|FIXTUREKEY/);
      await assert.rejects(readFile(join(root, 'studio-appstore/private_keys/AuthKey_FIXTUREKEY.p8')), { code: 'ENOENT' });
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('TestFlight distinguishes absent builds from unmatched releases while waiting for an exact match', () => {
  const inspect = (data, included) => testFlightBuildStatus({ data, included }, '65', '1.0.0', 'IOS');
  const record = { attributes: { version: '65', processingState: 'VALID' }, relationships: { preReleaseVersion: { data: { id: 'ios' } } } };
  const release = { type: 'preReleaseVersions', id: 'ios', attributes: { version: '1.0.0', platform: 'IOS' } };
  assert.deepEqual(inspect([]), { status: 'waiting for build to appear (no results)' });
  assert.deepEqual(inspect([{ attributes: { version: '64' } }]), { status: 'no matching build number' });
  assert.deepEqual(inspect([record]), { status: 'missing pre-release version relationship' });
  const mac = { ...record, relationships: { preReleaseVersion: { data: { id: 'mac' } } } };
  const included = [release, { ...release, id: 'mac', attributes: { version: '1.0.0', platform: 'MAC_OS' } }];
  assert.deepEqual(inspect([mac], included), { status: 'pre-release version or platform mismatch' });
  assert.deepEqual(inspect([mac, record], included), { record, status: 'VALID' });
});

test('TestFlight requires Apple to validate the exact version and build', async () => {
  const metadata = { CFBundleIdentifier: 'fixture.app', CFBundleShortVersionString: '1.0.0', CFBundleVersion: '1' };
  const get = state => async (resource, params) => {
    if (resource === 'apps') {
      assert.equal(params['filter[bundleId]'], metadata.CFBundleIdentifier);
      return { data: [{ id: 'app' }] };
    }
    assert.equal(params['filter[app]'], 'app');
    assert.equal(params['filter[preReleaseVersion.version]'], '1.0.0');
    assert.equal(params['filter[version]'], '1');
    return {
      data: [{ attributes: { version: '1', processingState: state }, relationships: { preReleaseVersion: { data: { id: 'release' } } } }],
      included: [{ type: 'preReleaseVersions', id: 'release', attributes: { version: '1.0.0' } }],
    };
  };
  await checkTestFlight(metadata, get('VALID'));
  await assert.rejects(checkTestFlight(metadata, get('INVALID')), /Apple processing INVALID/);
});

test('Apple CI selects build and interaction coverage from changed paths', () => {
  const none = { mac: false, ios: false, webview: false, accessibility: false };
  const full = { mac: true, ios: true, webview: true, accessibility: true };
  assert.deepEqual(appleChecks(['packages/theme/styles/home.css', 'apps/studio/README.md']), none);
  assert.deepEqual(appleChecks(['apps/studio/core/topics.ts']), { ...none, ios: true, mac: true });
  assert.equal(appleChecks(['apps/studio/src/workspace.css']).accessibility, true);
  assert.deepEqual(appleChecks(['apps/studio/platform/git-engine.ts']), { ...none, mac: true, ios: true, webview: true });
  assert.deepEqual(appleChecks(['apps/studio/tests/native/macos-ui.js']), { ...none, mac: true, webview: true });
  assert.deepEqual(appleChecks(['apps/studio/tests/native/ios-accessibility/run.sh']), { ...none, ios: true, accessibility: true });
  for (const paths of [null, ['package-lock.json'], ['apps/studio/platform/NativeConnection.tsx'], ['.github/workflows/studio.yml']]) {
    assert.deepEqual(appleChecks(paths), full);
  }
  assert.equal(desktopMatrix(true).include.length, 6);
  assert.equal(desktopMatrix(false).include.length, 4);
});

test('Studio accepts a theme canary stamp but rejects changed build dependencies', () => {
  function lock(version) {
    return { packages: {
      'packages/theme': { version },
      'packages/cli': { version },
      'examples/demo': { dependencies: { '@wondershine/theme': version } },
      'examples/starter': { dependencies: { '@wondershine/theme': version, '@wondershine/cli': version } },
      'node_modules/react': { version: '19.3.0' },
    } };
  }
  const previous = lock('1.0.0');
  const current = lock('1.0.1-canary.123');
  assert.equal(onlyThemeCanaryBump(previous, current), true);
  assert.equal(onlyThemeCanaryBump(previous, lock('1.0.1')), false);
  const partial = structuredClone(current);
  partial.packages['packages/cli'].version = '1.0.0';
  assert.equal(onlyThemeCanaryBump(previous, partial), false);
  assert.equal(onlyThemeCanaryBump(partial, current), false);
  current.packages['node_modules/react'].version = '19.3.1';
  assert.equal(onlyThemeCanaryBump(previous, current), false);
  const changedSource = ['packages/theme/src/lib/content.ts', 'packages/theme/package.json', 'package-lock.json'];
  assert.equal(releaseContext('push', {}, '1.0.0', 'head', false, changedSource).webChanged, true);
});

test('native acceptance preserves the first error and still attempts every cleanup', async () => {
  const original = new Error('keyboard assertion');
  const disconnect = new Error('WebView disconnected');
  const restore = new Error('adb closed');
  const actions = [];
  function inspect() {
    throw original;
  }
  await assert.rejects(checkWithCleanup(inspect, () => {}), error => error === original);
  const check = () => checkWithCleanup(inspect, async () => {
    actions.push('disconnect');
    throw disconnect;
  });
  await assert.rejects(checkWithCleanup(
    check,
    () => {
      actions.push('font');
      throw restore;
    },
    () => actions.push('keyboard'),
    () => actions.push('stop'),
  ), error => {
    assert.deepEqual(error.cause.errors, [original, disconnect]);
    assert.equal(error.errors[1], restore);
    return true;
  });
  assert.deepEqual(actions, ['disconnect', 'font', 'keyboard', 'stop']);
});

test('Makers poll timeouts require a known deployment and consistent diagnostics', async () => {
  const { canVerifyAfterPollTimeout, diagnoseMakersLine } = await import('../scripts/release/edgeone-cli.mjs');
  const timeout = {
    stage: 'poll deployment',
    details: new Set(['HTTP 522']),
    createdId: 'dp123456',
    projectId: 'project',
    report: { status: 'error' },
  };
  assert.equal(canVerifyAfterPollTimeout(timeout), true);
  assert.equal(canVerifyAfterPollTimeout({ ...timeout, details: new Set(['HTTP 524']) }), true);
  for (const conflict of [
    { stage: 'create deployment' },
    { createdId: 'invalid' },
    { report: undefined },
    { report: { status: 'error', projectId: 'other' } },
    { report: { status: 'error', deploymentId: 'dp654321' } },
    { details: new Set(['HTTP 522', 'platform deployment failed']) },
    { details: new Set(diagnoseMakersLine('HTTP 522 and HTTP 403')) },
  ]) {
    assert.equal(canVerifyAfterPollTimeout({ ...timeout, ...conflict }), false);
  }
});

test('Makers diagnostics never forward signed URLs, token values or arbitrary CLI text', async () => {
  const { diagnoseMakersLine, canRetryMakers } = await import('../scripts/release/edgeone-cli.mjs');
  const line = 'Error uploading to COS: ECONNRESET https://example.com/?signature=private\n::warning::token';
  const details = diagnoseMakersLine(line);
  assert.deepEqual(details, ['ECONNRESET', 'COS transfer failed']);
  assert.deepEqual(diagnoseMakersLine('SECRET_12345678'), []);
  assert.equal(canRetryMakers('COS upload', details), true);
  assert.equal(canRetryMakers('create deployment', details), false);
  assert.equal(canRetryMakers('poll deployment', details), false);
  assert.equal(canRetryMakers('link', ['HTTP 403', 'project lookup failed']), false);
  const timeout = diagnoseMakersLine('Request failed with status code 522');
  assert.deepEqual(timeout, ['HTTP 522']);
  assert.equal(canRetryMakers('link', [...timeout, 'no JSON report']), true);
  assert.equal(canRetryMakers('create deployment', timeout), false);
  assert.equal(canRetryMakers('poll deployment', timeout), false);
});
