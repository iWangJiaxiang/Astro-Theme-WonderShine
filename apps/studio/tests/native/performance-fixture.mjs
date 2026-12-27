import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const workspaceId = '0db26f9a-a18e-4e71-9a15-3bf4100f9f7e';
export const profile = { id: workspaceId, label: 'Performance fixture', provider: 'generic',
  url: 'https://example.invalid/blog.git', branch: 'main', username: 'fixture',
  authorName: 'Fixture', authorEmail: 'fixture@example.invalid' };
export const fixture = { articles: 300, threads: 180, images: 384 };

export async function createImages(imageDirectory) {
  await mkdir(imageDirectory, { recursive: true });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1600x1000:rate=10',
    '-frames:v', '12', '-threads', '1', '-q:v', '3', join(imageDirectory, '%02d.jpg')]);
}

export async function seed(root, imageDirectory) {
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  await mkdir(root, { recursive: true });
  await writeFile(join(root, 'config.toml'), 'title="Studio performance fixture"\nbase_url="https://example.invalid"\ndefault_language="zh-CN"\n');
  await writeFile(join(root, 'data.toml'), '');
  for (const [kind, count] of [['articles', fixture.articles], ['threads', fixture.threads]]) {
    await mkdir(join(root, 'content', kind), { recursive: true });
    for (let index = 0; index < count; index++) {
      const name = 'Core ' + (kind === 'articles' ? 'article' : 'thread') + ' ' + String(index).padStart(3, '0');
      const directory = join(root, 'content', kind, String(index).padStart(3, '0'));
      await mkdir(directory);
      const body = kind === 'articles' ? ('## Fixture heading\n\nA deterministic article for the native editor. **Formatted text**.\n\n').repeat(24)
        : 'A deterministic thread for reading and navigation.\n';
      await writeFile(join(directory, 'index.md'), '+++\ntitle="' + name + '"\ndate="2026-11-20T10:00:00+08:00"\ndraft=true\n+++\n' + body);
    }
  }
  for (let index = 0; index < fixture.images; index++) {
    const directory = join(root, 'public/photos', String(Math.floor(index / 16)).padStart(2, '0'));
    await mkdir(directory, { recursive: true });
    await copyFile(join(imageDirectory, String(index % 12 + 1).padStart(2, '0') + '.jpg'),
      join(directory, String(index).padStart(3, '0') + '.jpg'));
  }
  git('init', '-b', 'main');
  git('add', '.');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-m', 'Seed isolated fixture');
  git('remote', 'add', 'origin', profile.url);
  git('update-ref', 'refs/remotes/origin/main', git('rev-parse', 'HEAD').trim());
  return root;
}
