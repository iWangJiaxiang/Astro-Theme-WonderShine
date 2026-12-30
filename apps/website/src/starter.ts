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

export function downloadStarter(
  name: string,
  repository: string,
  drafts?: Drafts,
  language: 'en' | 'zh-CN' = 'en',
  imagePaths: string[] = [],
) {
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
    '# WonderShine 博客',
    '',
    '这个目录包含博客的配置、示例内容和主题依赖清单。你可以直接编辑 `content/` 中的 Markdown 文件，也可以用 Studio 写作。',
    '',
    '## 本地预览',
    '',
    '本地预览需要 Node.js 22.23.4+ 和 npm。在 `package.json` 所在目录运行以下命令。',
    '',
    '    npm install',
    '    npm run dev',
    '',
    '终端显示的预览地址默认打开英文首页。要浏览中文首页，在预览地址后加上 `/zh-CN/`。',
    '',
  ];
  if (drafts) {
    const additions = draftFiles(drafts, language);
    Object.assign(files, additions);
    guide.push(
      '## 试写草稿',
      '',
      ...Object.keys(additions).map(path => '- ' + path),
      '',
      language === 'zh-CN' ? '在 Studio 选择「简体中文」查看试写草稿。动态引用中的 `index.md` 表示文章的所有语言版本，请保留这个文件名。' :
        '在 Studio 选择「英语」查看试写草稿。',
      '每次下载都会生成新编号。同一篇稿件要加译文，请在 Studio 打开原稿，点「添加语言」，再点「创建译文」。文章和动态分别操作。',
      '预览页只显示公开内容，准备发布时请核对两份文件的 `date`，再将 `draft` 改为 `false`。',
      '',
      '如果更改了文章目录，请同步修改动态中的 `extra.references[].path`，以免引用失效。',
      '',
    );
    if (imagePaths.length) {
      guide.push(
        '### 待补的本地图片',
        '',
        '试写只保存图片路径。发布前请在 Studio 的文章或动态中重新插入图片，或将图片放到对应路径。相对路径从各自的草稿目录算起。',
        '',
        ...imagePaths.map(path => '    ' + path.replace(/[\r\n]/g, ' ')),
        '',
      );
    }
  }
  guide.push(
    '## 发布博客',
    '',
    '替换 `content/` 中的示例内容，在 `config.toml` 中填写作者和简介，并把 `base_url` 改成博客的正式地址。',
    '',
    '运行 `npm run build` 后，把生成的 `dist/` 目录中的文件上传到服务器或静态托管平台。以后更新文章时，需要重新构建并部署。',
    '',
    '主题版本 `@wondershine/theme@' + manifest.dependencies['@wondershine/theme'] + '`',
    '',
    '[Starter 源码](' + repository + '/tree/main/examples/starter)',
    '[AGPL-3.0-or-later](' + repository + '/blob/main/LICENSE)',
    '',
  );
  files['README.md'] = guide.join('\n');
  let filename = 'my-blog-template.zip';
  if (drafts) filename = language === 'zh-CN' ? 'my-blog-zh-CN.zip' : 'my-blog.zip';
  downloadArchive(filename, files);
  return filename;
}
