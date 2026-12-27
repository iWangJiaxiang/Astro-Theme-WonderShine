import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, cpus, release } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { createImages, fixture, profile, seed, workspaceId } from './performance-fixture.mjs';
import { firstRun, measure, observe } from './performance-flow.mjs';

const output = resolve('temp/studio-native-performance');
const packages = resolve('temp/studio-performance-packages');
const webdriver = 'http://127.0.0.1:9515';
const runs = process.env.STUDIO_PERFORMANCE_RUNS?.split(',') || [];
assert.ok(runs.length >= 1 && runs.length <= 2 && runs.every(run => /^[0-9]+$/.test(run)));
await mkdir(output, { recursive: true });

async function command(method, path, body) {
  const response = await fetch(webdriver + path, {
    method, signal: AbortSignal.timeout(90_000),
    ...(body && { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
  });
  const { value } = await response.json();
  if (!response.ok) throw new Error(path + ': ' + (value?.message || response.status));
  return value;
}

function procStat(pid) {
  const line = readFileSync('/proc/' + pid + '/stat', 'utf8');
  return line.slice(line.lastIndexOf(') ') + 2).split(' ');
}

const ticks = Number(execFileSync('getconf', ['CLK_TCK'], { encoding: 'utf8' }));
function sampleProcesses(binary) {
  const samples = [];
  let rootPid;
  const started = Date.now();
  const timer = setInterval(() => {
    const at = Date.now();
    const stats = new Map();
    for (const pid of readdirSync('/proc').filter(name => /^\d+$/.test(name))) {
      try {
        const fields = procStat(pid);
        if (!rootPid && readlinkSync('/proc/' + pid + '/exe') === binary) rootPid = pid;
        stats.set(pid, fields);
      } catch { /* A process can exit between listing and reading. */ }
    }
    if (!rootPid || !stats.has(rootPid)) return;
    const app = new Set([rootPid]);
    for (let count = 0; count !== app.size;) {
      count = app.size;
      for (const [pid, fields] of stats) if (app.has(fields[1])) app.add(pid);
    }
    const processes = [];
    for (const pid of app) {
      const fields = stats.get(pid);
      try {
        const pss = Number(/^Pss:\s+(\d+)/m.exec(readFileSync('/proc/' + pid + '/smaps_rollup', 'utf8'))?.[1]);
        if (Number.isFinite(pss)) processes.push({ pid, cpuMs: (Number(fields[11]) + Number(fields[12])) / ticks * 1000, pssKiB: pss });
      } catch { /* WebKit may replace child processes between samples. */ }
    }
    const uptime = Number(readFileSync('/proc/uptime', 'utf8').split(' ')[0]);
    samples.push({ at, processes, launchAt: at - uptime * 1000 + Number(stats.get(rootPid)[19]) / ticks * 1000 });
  }, 200);
  return {
    samples,
    get launchAt() { return samples[0]?.launchAt ?? started; },
    stop() { clearInterval(timer); },
  };
}

function cpuBetween(previous, current) {
  return current.processes.reduce((sum, process) => {
    const before = previous.processes.find(entry => entry.pid === process.pid);
    return sum + Math.max(0, process.cpuMs - (before?.cpuMs ?? 0));
  }, 0);
}
function usage(samples) {
  const intervals = samples.slice(1).map((sample, index) => ({
    ms: sample.at - samples[index].at, cpuMs: cpuBetween(samples[index], sample),
  }));
  const pss = samples.map(sample => sample.processes.reduce((sum, process) => sum + process.pssKiB, 0) / 1024);
  return {
    cpuMs: Math.round(intervals.reduce((sum, value) => sum + value.cpuMs, 0)),
    meanCpuPercentOfCore: Math.round(100 * intervals.reduce((sum, value) => sum + value.cpuMs, 0) /
      Math.max(1, intervals.reduce((sum, value) => sum + value.ms, 0))),
    peakCpuPercentOfCore: Math.round(Math.max(0, ...intervals.map(value => 100 * value.cpuMs / value.ms))),
    peakPssMiB: Math.round(Math.max(0, ...pss)),
  };
}

const imageDirectory = join(output, '../studio-performance-images');
await createImages(imageDirectory);
const executableStat = packagePath => join(packagePath, 'app/usr/bin/wondershine-studio');

const processes = [];
function stop(child, signal = 'SIGTERM') {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise(resolve => {
    const timer = setTimeout(() => child.kill('SIGKILL'), 4_000);
    child.once('exit', () => { clearTimeout(timer); resolve(); });
    child.kill(signal);
  });
}

async function session(binary, kind, tag, body) {
  const sampler = kind === 'seed' ? undefined : sampleProcesses(binary);
  const video = kind === 'seed' ? null : spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'x11grab', '-draw_mouse', '0',
    '-framerate', '30', '-video_size', '1440x1000', '-i', process.env.DISPLAY, '-threads', '1',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '27', join(output, tag + '.mp4')], { stdio: 'inherit' });
  const videoAt = Date.now();
  let sid;
  try {
    const { sessionId } = await command('POST', '/session', { capabilities: { alwaysMatch: {
      'webkitgtk:browserOptions': { binary },
    } } });
    sid = '/session/' + sessionId;
    await command('POST', sid + '/timeouts', { script: 65_000 });
    const call = (fn, ...args) => command('POST', sid + '/execute/sync', { script: 'return (' + fn + ')(...arguments)', args });
    async function step(name, input) {
      const result = await command('POST', sid + '/execute/async', { script: '(' + measure + ')(...arguments)', args: [{ name, ...input }] });
      assert.ok(!result.error, result.error);
      if (name === 'media-list') assert.equal(result.images, fixture.images, 'Missing images in the media listing');
      if (name === 'media-viewport') assert.deepEqual(result.failedPaths ?? [], [], 'Visible thumbnails must load');
      console.log(tag, name, result.ms + ' ms');
      return result;
    }
    try {
      await call(observe);
      // Comparisons can include older binaries that still start at the chooser.
      const startup = await step('connection-visible', { ready: '.native-connect h1, .studio-shell main h1' });
      if (kind !== 'seed') {
        const needsSelection = await call(() => !!document.querySelector('.workspace-record'));
        if (needsSelection) {
          await step('select-workspace', {
            action: 'click',
            target: '.workspace-record button',
            targetText: '选择工作区',
            ready: '.native-connect button[type=submit]',
          });
        }
        await step('workspace-open', {
          action: needsSelection ? 'click' : undefined,
          target: '.native-connect button[type=submit]',
          ready: 'main h1',
          readyText: '今天，写点什么？',
        });
      }
      const result = await body({ call, step, sid });
      const page = await call(() => ({
        ...window.studioPerformance,
        navigationAt: performance.timeOrigin,
        paints: performance.getEntriesByType('paint').map(entry => ({ name: entry.name, ms: Math.round(entry.startTime) })),
        editorResources: performance.getEntriesByType('resource')
          .filter(entry => /vditor|lute/.test(new URL(entry.name).pathname))
          .map(entry => ({ path: new URL(entry.name).pathname, start: entry.startTime, responseEnd: entry.responseEnd })),
        loadDiagnostics: JSON.parse(localStorage.getItem('wondershine.native.load-diagnostics.v1') || 'null'),
      }));
      if (!sampler) return result;
      assert.ok(sampler.samples.length >= 2, 'No App process tree samples');
      const launchAt = sampler.launchAt;
      const data = { startupMs: Math.round(startup.at + startup.ms - launchAt), startupReadyAt: startup.at + startup.ms,
        launchAt, videoAt, ...page, resourceUsage: usage(sampler.samples), samples: sampler.samples };
      await writeFile(join(output, tag + '.json'), JSON.stringify(data, null, 2));
      return data;
    } catch (error) {
      console.error('Native performance session failed', tag, error);
      await command('GET', sid + '/screenshot').then(data =>
        writeFile(join(output, tag + '-failure.png'), Buffer.from(data, 'base64'))).catch(() => {});
      throw error;
    }
  } finally {
    sampler?.stop();
    if (video) await stop(video, 'SIGINT');
    if (sid) await command('DELETE', sid).catch(error => console.error(error));
  }
}

const versions = [];
for (const run of runs) {
  const directory = join(packages, run);
  const pkg = JSON.parse(await readFile(join(directory, 'linux-x64.json'), 'utf8'));
  const binary = executableStat(directory);
  versions.push({ run, sha: pkg.source, binary, sha256: createHash('sha256').update(await readFile(binary)).digest('hex') });
}
const results = [];
await writeFile(join(output, 'environment.json'), JSON.stringify({
  versions, fixture, os: release(), logicalCores: availableParallelism(), cpu: cpus()[0]?.model,
  webkit: execFileSync('dpkg-query', ['-W', '-f=${Version}', 'libwebkit2gtk-4.1-0'], { encoding: 'utf8' }),
  desktop: { width: 1440, height: 1000, videoFramesPerSecond: 30 },
}, null, 2));

let fixtureTree;
try {
  for (let repeat = 0; repeat < 3; repeat++) {
    const order = repeat % 2 ? [...versions].reverse() : versions;
    for (const { run, binary } of order) {
      const data = join(output, '../studio-performance-fixture', run + '-' + repeat);
      const root = join(data, 'wang.jiaxiang.wondershine-studio/workspaces', workspaceId, 'repo');
      await seed(root, imageDirectory);
      const tree = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim();
      fixtureTree ??= tree;
      assert.equal(tree, fixtureTree, 'Every cold run must start from identical tracked paths and bytes');
      const indexBefore = readFileSync(join(root, '.git/index'));
      const driver = spawn('WebKitWebDriver', ['--port=9515'], { stdio: 'inherit', env: {
        ...process.env, TAURI_WEBVIEW_AUTOMATION: 'true', XDG_DATA_HOME: data, XDG_CACHE_HOME: join(data, 'cache'),
        XDG_CONFIG_HOME: join(data, 'config'), XDG_STATE_HOME: join(data, 'state'),
      } });
      processes.push(driver);
      try {
        for (let retry = 0; ; retry++) {
          try { await command('GET', '/status'); break; }
          catch (error) { if (retry >= 50 || driver.exitCode !== null) throw error; await delay(100); }
        }
        await session(binary, 'seed', run + '-seed-' + repeat, async ({ call }) => {
          await call(item => {
            localStorage.setItem('wondershine.native.workspaces.v1', JSON.stringify([item]));
            localStorage.setItem('studio-language', 'zh-CN');
          }, profile);
        });
        const cold = await session(binary, 'cold', run + '-cold-' + repeat, async ({ call, step, sid }) => {
          for (const [name, input] of firstRun) await step(name, input);
          const document = readdirSync(join(root, 'content/articles')).flatMap(directory => {
            const file = join(root, 'content/articles', directory, 'index.md');
            return readFileSync(file, 'utf8').includes('Core Flow edit.') ? [file] : [];
          });
          assert.equal(document.length, 1, 'The editor did not write the fixture article');
          const status = await call(() => ({
            counts: Array.from(document.querySelectorAll('.workspace-panel .workspace-status-grid dd'), item => Number(item.textContent)),
            paths: Array.from(document.querySelectorAll('.workspace-panel .workspace-file-list li'), item => item.textContent),
          }));
          assert.deepEqual(status.counts, [1, 0, 0], 'Expected one edit and matching local and remote tips');
          assert.deepEqual(status.paths, [document[0].slice(root.length + 1)], 'The managed path must match the saved article');
          assert.ok(readFileSync(join(root, '.git/index')).equals(indexBefore), 'Reading status changed the Git index');
          console.log('Verified fixture', tree, status);
          await command('POST', sid + '/window/rect', { width: 650, height: 900 });
          await step('more-page', {
            action: 'click', target: '.mobile-tabbar button[data-destination=more]',
            ready: '.more-page .more-groups button[data-view=workspace]', readyText: '工作区同步',
          });
          await call(() => window.scrollTo(0, 0));
        });
        const warm = await session(binary, 'warm', run + '-warm-' + repeat, async ({ step }) => {
          for (const [name, input] of firstRun.filter(([name]) => ['dashboard-articles',
            'media-list', 'media-first-image', 'media-viewport', 'media-preview', 'media-preview-close'].includes(name))) await step(name, input);
        });
        results.push({ run, repeat, tree, cold: [cold.startupMs, cold.resourceUsage], warm: [warm.startupMs, warm.resourceUsage] });
        await writeFile(join(output, 'runs.json'), JSON.stringify(results, null, 2));
      } finally {
        await stop(driver);
        // WebKit helpers can finish writing to XDG_CACHE_HOME after the driver exits.
        await rm(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 });
      }
    }
  }
} finally {
  for (const child of processes) await stop(child);
}
