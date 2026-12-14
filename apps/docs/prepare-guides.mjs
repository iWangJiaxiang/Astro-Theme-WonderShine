import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { guides, repoRoot, sourceRoot } from './guides.mjs';

const destination = new URL('./src/content/docs/', import.meta.url);
await mkdir(destination, { recursive: true });
await mkdir('public', { recursive: true });
await copyFile(path.join(repoRoot, 'assets/readme/logo.svg'), 'public/favicon.svg');

for (const guide of guides) {
  const file = 'docs/' + guide.slug + '.md';
  let markdown = (await readFile(path.join(repoRoot, file), 'utf8')).replaceAll('\r\n', '\n');
  let source = sourceRoot + file;
  if (guide.slug === 'studio-workspaces') {
    // The rest of this file is an engineering reference, excluded from public search.
    const start = markdown.indexOf('## 保存方式与默认值\n');
    const end = markdown.indexOf('\nAPI：', start);
    if (start < 0 || end < 0) throw new Error('Review excerpt boundaries in ' + file);
    markdown = markdown.slice(start + 1, end);
    source += '#保存方式与默认值';
  }
  const heading = /^# (.+)\n/.exec(markdown);
  if (!heading) throw new Error('Missing guide title in ' + file);
  const metadata = [
    '---',
    'title: ' + JSON.stringify(heading[1]),
    'description: ' + JSON.stringify(guide.description),
    '---',
  ];
  const body = markdown.slice(heading[0].length).trim();
  const output = metadata.join('\n') + '\n\n' + body + '\n\n---\n\n[在 GitHub 阅读原文](' + source + ')\n';
  await writeFile(new URL(guide.slug + '.md', destination), output);
}
