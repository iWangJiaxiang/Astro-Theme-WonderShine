import { stringify } from 'smol-toml';
import { downloadArchive, draftFiles, type Drafts } from './drafts';

// Only these files are public. Never glob a directory containing local drafts or credentials.
const template = import.meta.glob<string>([
  './.gitignore',
  './astro.config.mjs',
  './config.toml',
  './content/_index.md',
  './content/_index.zh-CN.md',
  './content/articles/_index.md',
  './content/articles/_index.zh-CN.md',
  './content/articles/welcome/cover.svg',
  './content/articles/welcome/index.md',
  './content/articles/welcome/index.zh-CN.md',
  './content/collections/_index.md',
  './content/collections/_index.zh-CN.md',
  './content/collections/field-notes/_index.md',
  './content/collections/field-notes/_index.zh-CN.md',
  './content/collections/field-notes/first.md',
  './content/collections/field-notes/first.zh-CN.md',
  './content/pages/_index.md',
  './content/pages/_index.zh-CN.md',
  './content/pages/about.md',
  './content/pages/about.zh-CN.md',
  './content/threads/11111111-2222-4333-8444-555555555555/index.md',
  './content/threads/11111111-2222-4333-8444-555555555555/index.zh-CN.md',
  './content/threads/_index.md',
  './content/threads/_index.zh-CN.md',
  './content/timeline/_index.md',
  './content/timeline/_index.zh-CN.md',
  './content/topics/_index.md',
  './content/topics/_index.zh-CN.md',
  './content/topics/t_design/index.md',
  './content/topics/t_design/index.zh-CN.md',
  './data.toml',
  './data.zh-CN.toml',
  './package.json',
  './public/css/custom.css',
  './public/data/friends.json',
  './scripts/install-stable.mjs',
  './scripts/theme-channel.mjs',
  './src/env.d.ts',
  './tsconfig.json',
], {
  base: '../../../examples/starter',
  eager: true,
  query: '?raw',
  import: 'default',
  exhaustive: true, // Include .gitignore.
});

export function downloadStarter(name: string, repository: string, drafts?: Drafts) {
  const files: Record<string, string> = {};
  for (const [path, contents] of Object.entries(template)) {
    files[path.slice(2)] = contents;
  }
  if (Object.keys(files).length !== 39 || !files['.gitignore']) {
    throw new Error('Missing Starter files');
  }

  const manifest = JSON.parse(files['package.json']);
  manifest.name = 'my-blog';
  files['package.json'] = JSON.stringify(manifest, null, 2) + '\n';

  // Replace both locale titles while preserving comments and literal $ characters.
  const title = stringify({ title: name }).trimEnd();
  files['config.toml'] = files['config.toml'].replaceAll('title = "WonderShine"', () => title);

  const guide = [
    '# 在本地预览博客',
    '',
    '安装 Node.js 22.23.4+ 和 npm，在 package.json 所在目录执行',
    '',
    '    npm install',
    '    npm run dev',
    '',
    '打开终端输出的地址。默认语言是英语，中文示例在 /zh-CN/。',
    '发布前，在 config.toml 里修改域名、作者和简介，替换 content/ 下的示例内容。',
    '',
  ];
  if (drafts) {
    const additions = draftFiles(drafts);
    Object.assign(files, additions);
    guide.push(
      '## 试写草稿',
      '',
      ...Object.keys(additions).map(path => '- ' + path),
      '',
      '这两份草稿使用站点默认语言。核对日期和正文后，把 draft 改为 false。',
      '文章和动态都公开后，文末会显示这条动态。修改文章路径时，同步更新动态里的 extra.references。',
      '',
    );
  }
  guide.push(
    '主题版本为 @wondershine/theme@' + manifest.dependencies['@wondershine/theme'] + '。',
    '[Starter 源码](' + repository + '/tree/main/examples/starter)',
    '[AGPL-3.0-or-later](' + repository + '/blob/main/LICENSE)',
    '',
  );
  files['README.md'] = guide.join('\n');
  downloadArchive('my-blog.zip', files);
}
