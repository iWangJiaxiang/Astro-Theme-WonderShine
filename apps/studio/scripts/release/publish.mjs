import { updaterPlatforms } from './updater-manifest.mjs';
import { readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { distributionVersion } from './context.mjs';
import { originalRelease, publicName, replaceInitialRelease } from './initial-100.mjs';

const repository = process.env.GITHUB_REPOSITORY;
const { version, tag, prerelease } = distributionVersion(process.env.STUDIO_VERSION);
if (prerelease && process.env.STUDIO_REPLACE_100 === 'true') throw new Error('A beta cannot replace a stable release.');
const channelFlags = prerelease ? ['--prerelease'] : [];
const original = process.env.STUDIO_REPLACE_100 === 'true' ? originalRelease() : null;
const root = 'temp/studio-artifacts';
const expected = ['linux-x64', 'linux-arm64', 'macos-x64', 'macos-arm64', 'windows-x64', 'windows-arm64', 'android', 'ios'];
const entries = await readdir(root);
const assets = [];
const replacementFiles = [];
const platforms = {};
const desktopSigning = {
  windows: process.env.STUDIO_WINDOWS_SIGNING || 'off',
  macos: process.env.STUDIO_MACOS_SIGNING || 'off',
};
if (!['off', 'signpath', 'azure', 'sslcom'].includes(desktopSigning.windows) || !['off', 'developer-id'].includes(desktopSigning.macos)) {
  throw new Error('Cannot publish rehearsal or unknown signing modes');
}
for (const platform of expected) {
  const manifest = JSON.parse(await readFile(join(root, `${platform}.json`), 'utf8'));
  if (manifest.platform !== platform || manifest.version !== version || manifest.source !== process.env.STUDIO_SOURCE || !manifest.files.length) throw new Error(`Inconsistent ${platform} artifact`);
  const system = platform.split('-')[0];
  if (Object.hasOwn(desktopSigning, system) && manifest.signing !== desktopSigning[system]) {
    throw new Error(`Unexpected signing mode for ${platform}`);
  }
  for (const file of manifest.files) {
    if (!/^[a-zA-Z0-9._-]+$/.test(file.name) || !entries.includes(file.name)) throw new Error('Unsafe or missing asset');
    const digest = createHash('sha256').update(await readFile(join(root, file.name))).digest('hex');
    if (digest !== file.sha256) throw new Error(`Checksum mismatch: ${file.name}`);
    if (original) {
      const name = publicName(original, platform, file.name);
      await rename(join(root, file.name), join(root, name));
      file.name = name;
      // The original release also exposed detached signatures directly.
      replacementFiles.push(name);
    }
    if (!file.name.endsWith('.sig')) assets.push({ ...file, platform });
  }
  if (platform.includes('-')) Object.assign(platforms, await updaterPlatforms(manifest.files, root, platform, `https://github.com/${repository}/releases/download/${tag}/`));
  if (platform === 'android' && manifest.files.filter(file => /\.apk$/.test(file.name) && file.size > 0).length !== 1) throw new Error('Expected one universal Android APK');
}
await writeFile(join(root, 'studio-updater.json'), JSON.stringify({ version, platforms }, null, 2));
await writeFile(join(root, 'SHA256SUMS'), assets.map(file => `${file.sha256}  ${file.name}\n`).join(''));
const signingNotes = [
  desktopSigning.windows === 'off' ? 'Windows 直装包未做系统代码签名。' : 'Windows 直装包已通过 Authenticode 签名和时间戳验证。',
  desktopSigning.macos === 'off' ? 'macOS 直装包未做 Developer ID 签名和公证。' : 'macOS 应用和磁盘映像均已使用 Developer ID 签名并通过 Apple 公证。',
].join('');
const policy = `[Code signing policy](https://github.com/${repository}/blob/${process.env.STUDIO_SOURCE}/docs/studio-code-signing.md)`;
const attribution = desktopSigning.windows === 'signpath'
  ? ' — Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).'
  : '';
const signingInfo = `<!-- studio-signing -->\n${signingNotes}\n\n${policy}${attribution}\n<!-- /studio-signing -->`;
await writeFile(join(root, 'studio-release.json'), JSON.stringify({ schema: 1, version, tag, source: process.env.STUDIO_SOURCE, desktopSigning, assets }, null, 2));
if (original) {
  replaceInitialRelease(original, root, replacementFiles, signingInfo);
  process.exit(0);
}
const gh = args => execFileSync('gh', [...args, '--repo', repository], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const api = path => {
  try { return JSON.parse(execFileSync('gh', ['api', `repos/${repository}/${path}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); }
  catch (error) { if (String(error.stderr).includes('HTTP 404')) return null; throw error; }
};
const tagRef = api(`git/ref/tags/${tag}`);
const commit = tagRef ? api(`commits/${tag}`) : null;
if (commit && commit.sha !== process.env.STUDIO_SOURCE) throw new Error('Release tag moved to another source commit');
const existing = api(`releases/tags/${tag}`);
if (existing && existing.target_commitish !== 'main') throw new Error('Existing Studio Release must target main');
if (existing && existing.prerelease !== prerelease) throw new Error('Existing release channel does not match the Studio version.');
let release = existing ? { isDraft: existing.draft } : null;
const notes = 'temp/studio-release-notes.md';
const notesFlags = [];
if (release) {
  const details = JSON.parse(gh(['release', 'view', tag, '--json', 'assets']));
  if (details.assets.some(asset => asset.name === 'studio-release.json')) throw new Error('This version is complete and immutable; publish a new version');
  // A maintainer can start a stable build by publishing their own release notes.
  // Keep those notes intact and update only our section on incomplete retries.
  const body = existing.body || '';
  const section = /<!-- studio-signing -->[\s\S]*?<!-- \/studio-signing -->/;
  const updated = section.test(body)
    ? body.replace(section, signingInfo)
    : [body, signingInfo].filter(Boolean).join('\n\n');
  if (updated !== body) {
    await writeFile(notes, updated);
    notesFlags.push('--notes-file', notes);
  }
} else {
  const channelNotes = prerelease
    ? '这是 Beta 预发布版，需手动下载安装。它与正式版使用相同的应用标识和原生版本号，安装前请备份本机草稿和未推送的改动。可在 Studio 的更新设置中核对 Beta 版本号和源码提交号。'
    : '桌面及 Android 支持在应用内下载并确认安装。';
  await writeFile(notes, `WonderShine Studio ${version}\n\n${channelNotes}\n\nWindows / macOS / Linux / Android 安装包见下方附件。iOS IPA 需要通过 TestFlight / App Store 分发，不能直接安装。\n\n${signingInfo}\n\n安装前请核对 SHA256SUMS。\n\nSource: ${process.env.STUDIO_SOURCE}\n`);
  if (!tagRef) {
    execFileSync('gh', ['api', '--method', 'POST', `repos/${repository}/git/refs`, '-f', `ref=refs/tags/${tag}`, '-f', `sha=${process.env.STUDIO_SOURCE}`], { stdio: 'pipe' });
  }
  gh(['release', 'create', tag, '--verify-tag', '--target', 'main', '--title', `WonderShine Studio ${version}`, '--notes-file', notes, '--draft', ...channelFlags]);
  release = { isDraft: true };
}
// Incomplete runs may be retried; the completion marker must always be uploaded last.
gh(['release', 'upload', tag, ...assets.map(file => join(root, file.name)), join(root, 'studio-updater.json'), join(root, 'SHA256SUMS'), '--clobber']);
gh(['release', 'edit', tag, '--title', `WonderShine Studio ${version}`, ...channelFlags, ...notesFlags, ...(release.isDraft ? ['--draft=false', '--latest=false'] : [])]);
gh(['release', 'upload', tag, join(root, 'studio-release.json')]);
console.log(`Published ${tag} with ${assets.length} assets`);
