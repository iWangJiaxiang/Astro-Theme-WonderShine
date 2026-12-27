// This exception is bound to the original public build, never just a version number.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const repository = 'iWangJiaxiang/WonderShine';
const tag = 'studio-v1.0.0';
const originalSource = '8b856898467177ce66b5cb98381f6a7a5f0d4e7d';
const archive = 'studio-archive-1.0.0-8b856898';
const source = process.env.STUDIO_SOURCE;

function api(path, method = 'GET', data) {
  const args = ['api', 'repos/' + repository + '/' + path, '--method', method];
  if (data) args.push('--input', '-');
  return JSON.parse(execFileSync('gh', args, { encoding: 'utf8', input: JSON.stringify(data) }));
}

export function originalRelease() {
  const env = process.env;
  if (env.STUDIO_REPLACE_100 !== 'true' || env.GITHUB_REPOSITORY !== repository ||
      env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_REF !== 'refs/heads/main' ||
      env.STUDIO_VERSION !== '1.0.0' || !/^[a-f0-9]{40}$/.test(source) ||
      env.GITHUB_SHA !== source || source === originalSource) {
    throw new Error('Only a new, manually verified main build can replace the original Studio 1.0.0.');
  }
  const release = api('releases/tags/' + tag);
  const marker = release.assets.find(asset => asset.name === 'studio-release.json');
  if (release.id !== 476489396 || release.draft || release.prerelease || release.immutable ||
      release.target_commitish !== 'main' || release.tag_name !== tag ||
      marker?.digest !== 'sha256:7de9c575cd5710d69db87375840966b8d77310845788e8dd5768fa3b1f0efebf' ||
      api('git/ref/tags/' + tag).object.sha !== originalSource ||
      api('git/ref/heads/main').object.sha !== source) {
    throw new Error('Original Studio 1.0.0 or main changed. Refusing replacement.');
  }
  return release;
}

// Keep download URLs used by the website, older clients and existing bookmarks.
export function publicName(release, platform, name) {
  const prefix = 'WonderShine-Studio-' + platform + '-1.0.0';
  const extension = name.slice(prefix.length);
  const matches = release.assets.filter(asset => asset.name.startsWith(platform + '-') && asset.name.endsWith(extension));
  if (!name.startsWith(prefix + '.') || matches.length !== 1 || !/^[a-zA-Z0-9._-]+$/.test(matches[0].name)) {
    throw new Error('No unique original download for ' + name);
  }
  return matches[0].name;
}

function updateTag(expected, next) {
  const ref = 'refs/tags/' + tag;
  execFileSync('git', ['-c', 'credential.helper=!gh auth git-credential', 'push',
    '--force-with-lease=' + ref + ':' + expected, 'origin', next + ':' + ref], { stdio: 'inherit' });
}

export function replaceInitialRelease(original, root, assets) {
  const stagingTag = 'studio-candidate-1.0.0-' + process.env.GITHUB_RUN_ID + '-' + process.env.GITHUB_RUN_ATTEMPT;
  const files = [...assets.map(asset => asset.name), 'studio-updater.json', 'SHA256SUMS', 'studio-release.json'];
  const previous = original.assets.filter(asset => !asset.name.endsWith('.sig'));
  if (files.length !== previous.length || previous.some(asset => !files.includes(asset.name))) {
    throw new Error('Replacement must preserve every original download.');
  }
  const candidate = api('releases', 'POST', {
    tag_name: stagingTag, target_commitish: 'main', draft: true, name: 'WonderShine Studio 1.0.0',
    body: [
      '桌面版可接入 Git、打开本地博客或从零新建。中文系统显示「奇光Studio」，英文显示「WonderShine Studio」。',
      'macOS 的 Apple 芯片请选择 arm64，Intel 请选择 x64。Windows 和 macOS 直装包未做系统代码签名，macOS 未公证。iOS 请使用 TestFlight 或 App Store。',
      '本次替换了首发前的 1.0.0，旧版不会收到同版本更新提示。请先备份未同步内容，下载对应安装包并核对本页 SHA256SUMS 后覆盖安装。',
      'Source: ' + source,
    ].join('\n\n'),
  });
  if (!candidate.draft || candidate.tag_name !== stagingTag) throw new Error('Expected a private candidate draft');
  console.log('Staging release ' + candidate.id + ' as ' + stagingTag);
  execFileSync('gh', ['release', 'upload', stagingTag, ...files.map(name => join(root, name)), '--repo', repository]);
  const staged = api('releases/' + candidate.id);
  if (!staged.draft || staged.assets.length !== files.length) throw new Error('Incomplete candidate draft');
  for (const name of files) {
    const remote = staged.assets.find(asset => asset.name === name);
    const digest = createHash('sha256').update(readFileSync(join(root, name))).digest('hex');
    if (remote?.state !== 'uploaded' || remote.digest !== 'sha256:' + digest) {
      throw new Error('Draft upload failed verification: ' + name);
    }
  }

  // Revalidate after uploading. An ordinary tag push refuses to overwrite a different archive.
  originalRelease();
  execFileSync('git', ['-c', 'credential.helper=!gh auth git-credential', 'push',
    'origin', originalSource + ':refs/tags/' + archive], { stdio: 'inherit' });
  try {
    api('releases/' + original.id, 'PATCH', {
      tag_name: archive, name: 'Studio 1.0.0 (archived, pre-launch)', prerelease: true, make_latest: 'false',
    });
    updateTag(originalSource, source);
    api('releases/' + candidate.id, 'PATCH', { tag_name: tag, draft: false, make_latest: 'false' });
  } catch (error) {
    // An API timeout can occur after a successful write. Only restore while the candidate is still private.
    const current = api('releases/' + candidate.id);
    if (current.draft && api('releases/' + original.id).tag_name === archive) {
      const liveSource = api('git/ref/tags/' + tag).object.sha;
      if (liveSource === source) updateTag(source, originalSource);
      else if (liveSource !== originalSource) throw new Error('Tag changed during replacement. Inspect before restoring.');
      api('releases/' + original.id, 'PATCH', {
        tag_name: tag, name: original.name, prerelease: false, make_latest: 'false',
      });
    }
    throw error;
  }
  const live = api('releases/tags/' + tag);
  if (live.id !== candidate.id || live.draft || live.prerelease || api('git/ref/tags/' + tag).object.sha !== source) {
    throw new Error('Inspect the public release and tag before taking further action.');
  }
  console.log('Published ' + tag + ' from ' + source + '. Previous release retained at ' + archive);
}
