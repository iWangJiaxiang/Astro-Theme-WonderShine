import { readFileSync, writeFileSync } from 'node:fs';
import { stableVersion } from './context.mjs';

const version = stableVersion(process.env.STUDIO_VERSION);
const macStore = process.env.STUDIO_PLATFORM === 'macos';
let buildNumber = macStore ? process.env.STUDIO_MACOS_BUILD_NUMBER : process.env.STUDIO_IOS_BUILD_NUMBER;
if (buildNumber !== undefined) {
  if (!/^[1-9]\d{0,3}$/.test(buildNumber)) throw new Error('Invalid TestFlight build number');
} else if (process.env.GITHUB_RUN_NUMBER) {
  const run = Number(process.env.GITHUB_RUN_NUMBER), attempt = Number(process.env.GITHUB_RUN_ATTEMPT || '1');
  if (!Number.isInteger(run) || run < 1 || run > 9999 || !Number.isInteger(attempt) || attempt < 1 || attempt > 99) {
    throw new Error('Invalid Apple build number');
  }
  buildNumber = `${run}.${attempt}`;
}
for (const file of ['apps/studio/package.json', 'apps/studio/src-tauri/tauri.conf.json']) {
  const json = JSON.parse(readFileSync(file, 'utf8'));
  if (process.env.STUDIO_RELEASE === 'true' && json.version !== version) throw new Error('Commit the Studio version in ' + file);
  json.version = version;
  if (file.endsWith('tauri.conf.json') && buildNumber) {
    json.bundle ??= {};
    const platform = macStore ? 'macOS' : 'iOS';
    json.bundle[platform] ??= {};
    json.bundle[platform].bundleVersion = buildNumber;
    if (macStore) json.bundle.category = 'Productivity';
  }
  writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
}
const lockFile = 'package-lock.json';
const lock = JSON.parse(readFileSync(lockFile, 'utf8'));
if (process.env.STUDIO_RELEASE === 'true' && lock.packages['apps/studio'].version !== version) throw new Error('Commit the Studio version in ' + lockFile);
lock.packages['apps/studio'].version = version;
writeFileSync(lockFile, `${JSON.stringify(lock, null, 2)}\n`);
for (const file of ['apps/studio/src-tauri/Cargo.toml', 'apps/studio/src-tauri/Cargo.lock']) {
  const text = readFileSync(file, 'utf8');
  const pattern = /(name = "wondershine-studio"\s+version = ")[^"]+(")/;
  if (!pattern.test(text)) throw new Error(`Studio version not found in ${file}`);
  const stamped = text.replace(pattern, (_, before, after) => `${before}${version}${after}`);
  if (process.env.STUDIO_RELEASE === 'true' && stamped !== text) throw new Error('Commit the Studio version in ' + file);
  writeFileSync(file, stamped);
}
