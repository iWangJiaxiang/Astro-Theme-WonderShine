// Only for disposable CI runners. Every pair shares hardware and gets a fresh workspace.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir, release } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { build } from 'esbuild';
import puppeteer from 'puppeteer-core';
import { fixture, profile } from './performance-fixture.mjs';
import { webViewForward } from './webview-forward.mjs';

assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');
const platform = process.env.STUDIO_PLATFORM;
const android = platform === 'android';
const ios = platform === 'ios';
const windows = platform === 'windows-x64';
const apple = ios || platform === 'macos-arm64';
const web = platform === 'web';
assert.ok(android || windows || apple || web);
const app = android ? 'wang.jiaxiang.wondershine_studio' : 'wang.jiaxiang.wondershine-studio';
const output = resolve('temp/performance');
const archive = resolve('temp/fixture.tar');
const deviceArchive = '/data/local/tmp/studio-performance.tar';
const versions = process.env.STUDIO_PERFORMANCE_RUNS.split(',');
const packages = run => resolve('temp/packages', run);
mkdirSync(output, { recursive: true });
const command = (file, ...args) => execFileSync(file, args, { encoding: 'utf8', timeout: 240_000 }).trim();
const adb = (...args) => command('adb', ...args);
const simulator = (...args) => command('xcrun', 'simctl', ...args);
const forward = webViewForward(adb);
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const record = (name, data) => writeFileSync(join(output, name + '.json'), JSON.stringify(data, null, 2));
const environment = { platform, os: release(), fixture, archive: digest(archive), versions: {} };
const script = await build({
  entryPoints: ['apps/studio/tests/native/performance-flow.mjs'],
  bundle: true, write: false, format: 'iife', globalName: 'studioFlow',
});
let device;
if (ios) {
  const { devices } = JSON.parse(simulator('list', 'devices', 'available', '-j'));
  const runtime = 'com.apple.CoreSimulator.SimRuntime.iOS-26-2';
  device = devices[runtime]?.find(entry => entry.name === 'iPhone 17 Pro' && entry.isAvailable)?.udid;
  assert.ok(device, 'Missing iPhone 17 Pro running iOS 26.2');
  simulator('bootstatus', device, '-b');
  environment.device = runtime;
}
for (const run of versions) {
  const directory = packages(run);
  const source = readFileSync(join(directory, 'source'), 'utf8').trim();
  const info = environment.versions[run] = { source };
  if (web) {
    info.executable = join(directory, 'server.mjs');
    info.sha256 = digest(info.executable);
    continue;
  }
  if (apple) {
    info.executable = join(directory, ios ? 'Studio.app' : 'Studio');
    continue;
  }
  const manifest = JSON.parse(readFileSync(join(directory, platform + '.json')));
  assert.equal(manifest.platform, platform);
  const installer = manifest.files.find(item => item.name.endsWith(android ? '.apk' : '.exe'));
  info.executable = join(directory, installer.name);
  info.build = manifest.source;
  info.sha256 = digest(info.executable);
  assert.equal(info.sha256, installer.sha256);
  if (windows) {
    const target = resolve('temp/install');
    command(info.executable, '/S', '/D=' + target);
    const [binary] = readdirSync(target).filter(name => /\.exe$/i.test(name) && !/uninstall/i.test(name));
    info.executable = join(directory, binary);
    copyFileSync(join(target, binary), info.executable);
  }
}
record('environment', environment);

async function waitUntil(read, label, timeout = 60_000) {
  const deadline = Date.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await delay(200);
  } while (Date.now() < deadline);
  throw Error('Timed out waiting for ' + label);
}

async function attach() {
  if (android) {
    const pid = await waitUntil(() => adb('shell', 'pidof ' + app + ' || true'), 'Studio process');
    forward.bind(pid);
  }
  const browser = await waitUntil(() => puppeteer.connect({
    browserURL: forward.url, defaultViewport: null, protocolTimeout: 360_000,
    _isPageTarget: target => ['webview', 'page'].includes(target.type()) || target.url().includes('tauri.localhost'),
  }).catch(() => undefined), 'WebView');
  try {
    const target = await browser.waitForTarget(target => /^https?:\/\/tauri\.localhost(\/|$)/.test(target.url()));
    // The target can report its destination while still on the opaque initial page.
    const page = await target.asPage();
    await page.waitForFunction(() => document.body && location.hostname === 'tauri.localhost' && !!window.__TAURI_INTERNALS__);
    return page;
  } catch (error) {
    browser.disconnect();
    throw error;
  }
}

async function launchWeb(executable, tag, userData, runSession) {
  const { hashPassword } = await import('../../server/password.ts');
  const origin = 'http://127.0.0.1:5199';
  const password = randomUUID();
  const server = spawn(process.execPath, [executable], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      ...process.env, STUDIO_ORIGIN: origin, STUDIO_HOST: '127.0.0.1', PORT: '5199',
      STUDIO_STATE: 'file', STUDIO_STATE_DIR: join(userData, 'state'),
      STUDIO_GIT_WORKSPACE: join(userData, 'repo'), STUDIO_GIT_URL: profile.url, STUDIO_GIT_BRANCH: profile.branch,
      STUDIO_ADMIN_USER: 'owner', STUDIO_ADMIN_PASSWORD_HASH: await hashPassword(password),
      STUDIO_SESSION_SECRET: randomUUID(),
    },
  });
  let browser;
  let page;
  try {
    await once(server.stdout, 'data', { signal: AbortSignal.timeout(15000) });
    // Authenticate before navigation so credential verification isn't part of the dashboard measurement.
    const login = await fetch(origin + '/api/auth/login', {
      method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'owner', password }),
    });
    assert.equal(login.status, 200);
    const [name, value] = login.headers.get('set-cookie').split(';')[0].split('=');
    browser = await puppeteer.launch({ executablePath: process.env.STUDIO_TEST_BROWSER, userDataDir: join(userData, 'browser') });
    await browser.setCookie({ name, value, domain: '127.0.0.1', path: '/', httpOnly: true, sameSite: 'Lax' });
    page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 1000 });
    await page.evaluateOnNewDocument(() => localStorage.setItem('studio-language', 'zh-CN'));
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    return await runSession(page);
  } catch (error) {
    if (page) await page.screenshot({ path: join(output, tag + '.png') }).catch(() => {});
    throw error;
  } finally {
    await browser?.close();
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
  }
}

async function launch(executable, tag, userData, runSession) {
  if (web) return launchWeb(executable, tag, userData, runSession);
  let child;
  let page;
  let offline = false;
  try {
    if (android) adb('shell', 'monkey', '-p', app, '1');
    else if (ios) {
      try { simulator('launch', device, app); }
      catch (error) {
        // As in simulator-smoke, recover a stuck first launch before timing begins.
        if (tag !== 'setup' || error.code !== 'ETIMEDOUT') throw error;
        console.warn('Restarting CoreSimulator after a setup launch timeout.');
        simulator('shutdown', device);
        simulator('bootstatus', device, '-b');
        simulator('launch', device, app);
      }
    } else {
      child = spawn(executable, [], { stdio: 'inherit', env: {
        ...process.env, WEBVIEW2_USER_DATA_FOLDER: userData,
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9222 --remote-debugging-address=127.0.0.1',
      } });
    }
    if (!apple) page = await attach();
    return await runSession(page);
  } catch (error) {
    const capture = join(output, tag + '.png');
    if (ios) simulator('io', device, 'screenshot', capture);
    if (android) {
      offline = spawnSync('adb', ['get-state'], { timeout: 5000 }).status !== 0;
      if (!offline) {
        writeFileSync(capture, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 10_000_000 }));
      }
    }
    if (windows && page) await page.screenshot({ path: capture }).catch(() => {});
    throw error;
  } finally {
    page?.browser().disconnect();
    if (android && !offline) {
      forward.remove();
      adb('shell', 'am', 'force-stop', app);
    } else if (ios) simulator('terminate', device, app);
    else if (child?.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    await delay(500);
  }
}

async function prepare(run, executable, workspace, userData) {
  if (web) return dirname(userData);
  if (android) {
    adb('install', '--no-incremental', executable);
  }
  if (ios) simulator('install', device, executable);
  return launch(executable, 'setup', userData, async page => {
    if (apple) {
      const container = ios ? simulator('get_app_container', device, app, 'data') : join(homedir(), 'Library/Application Support', app);
      const marker = 'ready-' + run + '.json';
      const ready = await waitUntil(() => {
        if (!existsSync(container)) return;
        return command('find', container, '-name', marker, '-print', '-quit');
      }, 'WebKit bootstrap in ' + container);
      unlinkSync(ready);
      return dirname(ready);
    }
    await page.evaluate(item => {
      localStorage.setItem('wondershine.native.workspaces.v1', JSON.stringify([item]));
      localStorage.setItem('studio-language', 'zh-CN');
    }, workspace);
    await delay(1400);
    // Query BaseDirectory.AppData from the installed Tauri runtime.
    const base = await page.evaluate(() =>
      window.__TAURI_INTERNALS__.invoke('plugin:path|resolve_directory', { directory: 14 }));
    console.log('Studio data directory', base);
    return join(base, 'workspaces');
  });
}

function seed(directory) {
  const root = join(directory, 'repo');
  if (android) {
    adb('shell', 'run-as', app, 'mkdir', '-p', directory);
    // exec-in can finish sending while tar is still extracting. Use the shell
    // protocol so the next read waits for tar's exit status. The shell feeds
    // the verified archive to run-as without sharing the app's private files.
    assert.match(directory, /^\/data\/(?:user\/0|data)\/[\w.]+\/workspaces\/[\da-f-]+$/);
    adb('shell', '-T', 'cat', deviceArchive, '|', 'run-as', app, 'tar', '-xf', '-', '-C', directory);
    return;
  }
  mkdirSync(directory, { recursive: true });
  command('tar', '-xf', archive, '-C', directory);
  if (windows) {
    command('git', '-C', root, 'config', 'core.autocrlf', 'false');
    command('git', '-C', root, 'config', 'core.filemode', 'false');
  }
  command('git', '-C', root, 'update-index', '--refresh');
}

async function readWorkspace(root, path) {
  const file = join(root, path);
  if (!android) return readFileSync(file);
  // ADB sometimes closes a binary shell stream early, even with the emulator
  // still online. Discard partial output. Never retry a failed comparison.
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return execFileSync('adb', ['shell', '-n', '-T', 'run-as', app, 'cat', file], { timeout: 30_000 });
    } catch (error) {
      if (error.status !== 255 || error.stderr?.length || attempt >= 3) throw error;
      console.warn('Interrupted ADB read, requesting the full file again', { path, attempt, bytes: error.stdout?.length });
      await delay(250);
    }
  }
}

async function benchmark(run, round) {
  const { executable } = environment.versions[run];
  const workspace = { ...profile, id: randomUUID() };
  const userData = resolve('temp', workspace.id);
  console.log('Preparing', platform, run, round);
  const parent = await prepare(run, executable, workspace, userData);
  const directory = join(parent, workspace.id);
  const root = join(directory, 'repo');
  seed(directory);
  const index = await readWorkspace(root, '.git/index');
  assert.ok(index.length > 1000 && index.subarray(0, 4).toString() === 'DIRC');
  if (android) {
    const reference = execFileSync('tar', ['-xOf', archive, 'repo/.git/index']);
    assert.ok(index.equals(reference), 'Android checkout differs from the reference Git index');
  }
  for (const kind of ['cold', 'warm']) {
    const tag = [run, kind, round].join('-');
    const request = join(parent, 'request-' + run + '.json');
    if (apple) writeFileSync(request, JSON.stringify({ tag, kind, profile: workspace }));
    await launch(executable, tag, userData, async page => {
      let result;
      if (apple) {
        const file = join(parent, tag + '.json');
        result = await waitUntil(() => {
          if (!existsSync(file)) return;
          try { return JSON.parse(readFileSync(file)); } catch { /* file write in progress */ }
        }, tag, 360_000);
        unlinkSync(request);
      } else {
        await page.evaluate(script.outputFiles[0].text);
        result = await page.evaluate(kind => window.studioFlow.runFlow(kind), kind);
      }
      record(tag, result);
      console.log(tag, result.metrics?.map(item => [item.name, item.ms]), result.counts, result.paths);
      assert.ok(!result.error, result.error);
      assert.equal(result.metrics.find(item => item.name === 'media-list').images, fixture.images);
      assert.deepEqual(result.metrics.find(item => item.name === 'media-viewport').failedPaths ?? [], []);
      assert.deepEqual(result.failedImages, []);
      if (kind === 'cold') {
        assert.deepEqual(result.counts, [1, 0, 0]);
        assert.equal(result.paths.length, 1);
        const [path] = result.paths;
        assert.match(path, /^content\/articles\/\d{3}\/index\.md$/);
        const article = await readWorkspace(root, path);
        assert.ok(article.includes('Core Flow edit.'));
        if (!android) assert.equal(command('git', '-C', root, 'diff', '--name-only'), path);
      }
      const currentIndex = await readWorkspace(root, '.git/index');
      assert.ok(currentIndex.equals(index), 'Status modified the Git index');
    });
  }
}

// The first APK after boot pays for Android's background initialization.
// Start both versions under the same conditions on the same host. Only the
// cold and warm sessions of a single APK share a device.
async function benchmarkAndroid(run, round) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const emulator = spawn(join(process.env.ANDROID_HOME, 'emulator/emulator'), [
      '-avd', 'studio', '-port', '5554', '-wipe-data', '-no-snapshot', '-memory', '3072', '-cores', '2',
      '-no-window', '-gpu', 'swiftshader', '-feature', '-Vulkan', '-noaudio', '-no-boot-anim',
    ], { stdio: 'inherit' });
    const exited = once(emulator, 'exit');
    console.log('Starting a clean Android emulator', { run, round, attempt });
    try {
      await waitUntil(() => {
        if (emulator.exitCode !== null || emulator.signalCode) throw Error('Android emulator exited during boot');
        const boot = spawnSync('adb', ['shell', 'getprop', 'sys.boot_completed'], { encoding: 'utf8', timeout: 5000 });
        return boot.stdout?.trim() === '1';
      }, 'Android boot', 150_000);
      for (const setting of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) {
        adb('shell', 'settings', 'put', 'global', setting, '0');
      }
      adb('shell', 'settings', 'put', 'secure', 'show_ime_with_hard_keyboard', '0');
      adb('push', archive, deviceArchive);
      assert.equal(adb('shell', 'sha256sum', deviceArchive).split(/\s/)[0], environment.archive);
      // Give system services a fixed settling period, outside the recorded session.
      await delay(10_000);
      await benchmark(run, round);
      return;
    } catch (error) {
      const state = spawnSync('adb', ['get-state'], { encoding: 'utf8', timeout: 5000 });
      console.error({ run, round, attempt, exitCode: emulator.exitCode, signal: emulator.signalCode,
        device: state.stdout?.trim(), reason: state.stderr?.trim() });
      // Never retry a product assertion, a slow operation or a WebView crash
      // with the device still online. A lost emulator invalidates both sessions.
      if (attempt === 3 || error.code === 'ERR_ASSERTION' || error.code === 'ETIMEDOUT' ||
          state.stdout?.trim() === 'device') throw error;
      console.warn('Android device lost, restarting this APK from a clean boot.', error);
    } finally {
      if (emulator.exitCode === null && !emulator.signalCode) {
        spawnSync('adb', ['emu', 'kill'], { timeout: 5000 });
        const deadline = setTimeout(() => emulator.kill('SIGKILL'), 10_000);
        await exited;
        clearTimeout(deadline);
      }
    }
  }
}

for (const round of [0, 1, 2]) {
  for (const run of round === 1 ? versions.toReversed() : versions) {
    if (android) await benchmarkAndroid(run, round);
    else await benchmark(run, round);
  }
}
