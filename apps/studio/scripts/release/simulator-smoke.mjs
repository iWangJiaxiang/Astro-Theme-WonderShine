import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { validateIOSLocalizations } from './verify-ios-sdk.mjs';

function run(args, timeout = 120_000) {
  const started = Date.now();
  try {
    return execFileSync('xcrun', args, { encoding: 'utf8', timeout });
  } finally {
    console.log(`simctl ${args[1]}: ${Date.now() - started} ms`);
  }
}

// Retry only operations that can safely be repeated after a CoreSimulator timeout.
function runSetup(args, timeout) {
  try {
    return run(args, timeout);
  } catch (error) {
    if (error.code !== 'ETIMEDOUT') throw error;
    console.warn(`simctl ${args[1]} timed out; retrying once`);
    return run(args, timeout);
  }
}
const output = resolve('apps/studio/test-results/ios-simulator');
await mkdir(output, { recursive: true });
async function findApp(directory) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    if (!item.isDirectory() || item.isSymbolicLink()) continue;
    const path = join(directory, item.name);
    if (item.name.endsWith('.app')) return path;
    const found = await findApp(path); if (found) return found;
  }
}
const bundleDirectory = process.argv[2];
const app = await findApp(resolve(bundleDirectory || 'apps/studio/src-tauri/gen/apple/build'));
assert.ok(app, 'Simulator .app must exist');
const plist = JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', join(app, 'Info.plist')], { encoding: 'utf8' }));
assert.equal(plist.CFBundleIdentifier, 'wang.jiaxiang.wondershine-studio');
validateIOSLocalizations(plist, resource => existsSync(join(app, resource)));
for (const [language, name] of [['en', 'WonderShine Studio'], ['zh-Hans', '奇光Studio']]) {
  const strings = join(app, language + '.lproj', 'InfoPlist.strings');
  const displayName = execFileSync('plutil', ['-extract', 'CFBundleDisplayName', 'raw', strings], { encoding: 'utf8' });
  assert.equal(displayName.trim(), name);
}
assert.equal(plist.CFBundleIcons?.CFBundlePrimaryIcon?.CFBundleIconName, 'AppIcon');
const icons = plist.CFBundleIcons.CFBundlePrimaryIcon.CFBundleIconFiles;
assert.ok(icons?.length, 'Compiled app must reference icon files');
const files = await readdir(app);
const compiledIcon = files.find(file => /AppIcon.*\.png$/.test(file));
assert.ok(compiledIcon, 'Compiled icon resources must be present');
const runtime = process.env.STUDIO_IOS_RUNTIME;
const name = process.env.STUDIO_IOS_DEVICE;
const extended = process.env.STUDIO_IOS_ACCESSIBILITY === 'true';
const listing = JSON.parse(runSetup(['simctl', 'list', 'devices', 'available', '-j'], 240_000));
const device = listing.devices[runtime]?.find(entry => entry.name === name && entry.isAvailable);
assert.ok(device, `Missing ${name} on ${runtime}; available runtimes: ${Object.keys(listing.devices).join(', ')}`);
console.log(`Launching ${plist.DTSDKName} build on ${name} (${runtime}, ${device.udid})`);
await writeFile(join(output, 'device.json'), JSON.stringify({ runtime, name, udid: device.udid }));
try {
  runSetup(['simctl', 'bootstatus', device.udid, '-b'], 240_000);
  if (extended) {
    // Configure first-use keyboard tips before any WebView loads the input service.
    runSetup(['simctl', 'spawn', device.udid, 'defaults', 'write', 'com.apple.keyboard.preferences', 'DidShowContinuousPathIntroduction', '-bool', 'true']);
  }
  try {
    run(['simctl', 'status_bar', device.udid, 'override', '--time', '9:41', '--dataNetwork', 'wifi', '--wifiMode', 'active', '--wifiBars', '3', '--batteryState', 'charged', '--batteryLevel', '100'], 10_000);
  } catch (error) {
    console.warn(`::warning::Using the simulator's original status bar: ${error.message}`);
  }
  run(['simctl', 'install', device.udid, app]);
  const launchArgs = ['simctl', 'launch', device.udid, plist.CFBundleIdentifier];
  run(['simctl', 'ui', device.udid, 'appearance', 'light']);
  let launch;
  try {
    launch = run(launchArgs, 60_000);
  } catch (error) {
    if (error.code !== 'ETIMEDOUT') throw error;
    // On a new runtime FrontBoard may leave the first open request pending
    // without spawning the app. Keep the installed binary and restart the simulator.
    console.log('The simulator did not complete its launch request. Restarting the installed simulator once.');
    run(['simctl', 'shutdown', device.udid]);
    run(['simctl', 'bootstatus', device.udid, '-b'], 240000);
    launch = run(launchArgs);
  }
  for (const appearance of extended ? ['light', 'dark'] : ['light']) {
    const dark = appearance === 'dark';
    if (dark) {
      run(['simctl', 'terminate', device.udid, plist.CFBundleIdentifier]);
      run(['simctl', 'ui', device.udid, 'appearance', 'dark']);
      run(launchArgs);
    }
    const capture = join(output, dark ? 'studio-launch-dark.png' : 'studio-launch.png');
    const deadline = Date.now() + 60_000;
    let painted = false;
    do {
      await new Promise(resolve => setTimeout(resolve, 2000));
      run(['simctl', 'io', device.udid, 'screenshot', capture]);
      const { data, info } = await sharp(capture).resize({ width: 160 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      // Look for the flat blue fill of the submit button. The coastal scene
      // during startup can also have wide blue rows, but its pixels vary.
      for (let y = Math.floor(info.height * 0.20); y < info.height * 0.90 && !painted; y++) {
        let width = 0;
        let start = 0;
        for (let x = 0; x < info.width; x++) {
          const offset = (y * info.width + x) * info.channels;
          const [red, green, blue] = data.subarray(offset, offset + 3);
          if (blue - red <= 75 || blue - green <= 45) {
            width = 0;
            continue;
          }
          if (!width || Math.abs(red - data[start]) > 10 ||
              Math.abs(green - data[start + 1]) > 10 || Math.abs(blue - data[start + 2]) > 10) {
            start = offset;
            width = 0;
          }
          width++;
          if (width > info.width * 0.55) { painted = true; break; }
        }
      }
      if (painted) {
        const edge = y => (Math.floor(info.height * y) * info.width + 2) * info.channels;
        const middle = edge(0.50), bottom = edge(0.94);
        assert.ok([0, 1, 2].every(c => Math.abs(data[middle + c] - data[bottom + c]) <= 3),
          'The connection background must fill the bottom of the screen');
      }
      if (painted && dark) {
        // Sample the connection-page gutter, outside the card and system bars.
        const gutter = (Math.floor(info.height / 2) * info.width + 2) * info.channels;
        const rgb = [...data.subarray(gutter, gutter + 3)];
        assert.ok(rgb.every(channel => channel < 55), `Dark launch painted a light background: ${rgb}`);
      }
    } while (!painted && Date.now() < deadline);
    assert.ok(painted, `The workspace connection screen must appear after a ${appearance} launch`);
  }
  console.log(`Verified ${plist.CFBundleIdentifier}, launch: ${launch.trim()}`);
  if (extended) {
    run(['simctl', 'terminate', device.udid, plist.CFBundleIdentifier]);
    run(['simctl', 'ui', device.udid, 'appearance', 'light']);
  }
} catch (error) {
  const predicate = `process == "${plist.CFBundleExecutable}" OR (process == "com.apple.WebKit.WebContent" AND messageType == error) OR eventMessage CONTAINS[c] "${plist.CFBundleIdentifier}"`;
  try {
    const diagnostics = run(['simctl', 'spawn', device.udid, 'log', 'show', '--last', '3m', '--style', 'compact', '--predicate', predicate], 30_000);
    await writeFile(join(output, 'launch-diagnostics.log'), diagnostics);
  } catch (diagnosticError) {
    console.warn('Simulator log collection failed:', diagnosticError.message);
  }
  throw error;
}
