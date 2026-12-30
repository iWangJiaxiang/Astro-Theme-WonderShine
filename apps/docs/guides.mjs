import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repository, websiteRoot } from '../public-sites.mjs';

export const groups = [
  {
    id: 'start',
    label: '建站与迁移',
    items: [
      { slug: 'getting-started', label: '新建博客', description: '使用 WonderShine 建站包或 Starter 源码搭建博客，预览并发布第一篇文章。' },
      { slug: 'migration', label: '从 Zola 迁移', description: '把 Zola 版博客迁到 Astro，核对旧网址和订阅地址。' },
    ],
  },
  {
    id: 'studio',
    label: '用 Studio 写作',
    items: [
      { slug: 'studio-first-article', label: '写文章', description: '编辑和发布文章' },
      { slug: 'studio-first-thread', label: '发布动态', description: '发布文字和图片动态' },
      { slug: 'studio-workspaces', label: '工作区与保存', description: '保存草稿与同步仓库' },
    ],
  },
  {
    id: 'theme',
    label: '博客与读者',
    items: [
      { slug: 'configuration', label: '配置与内容格式', description: '站点配置与 Markdown 格式' },
      { slug: 'reader-access', label: '订阅与抓取许可', description: '设置订阅页、分享 RSS 和 Atom 地址、添加二维码渠道，管理内容的公开范围。' },
    ],
  },
  {
    id: 'deployment',
    label: '部署与维护',
    items: [
      { slug: 'deployment', label: '静态部署与自建服务', description: '部署博客或自建 Studio' },
      { slug: 'ai-deployment', label: 'AI 首次部署', description: '从 Studio 建站到首次上线的提示词与操作步骤' },
      { slug: 'on-demand', label: '按需渲染', description: '用 EdgeOne 按需渲染' },
      { slug: 'blog-ci', label: '博客自动检查', description: '用 CI 检查链接和订阅源' },
      { slug: 'upgrading', label: '主题升级与回退', description: '升级或回退主题版本' },
    ],
  },
];

export const guides = groups.flatMap(group => group.items);
export const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const revision = process.env.GITHUB_SHA;
const sourceRef = /^[a-f0-9]{40}$/i.test(revision) ? revision : 'main';
export const sourceRoot = repository + '/blob/' + sourceRef + '/';

// Resolve repository links on the Markdown tree, leaving code blocks and inline code intact.
function resolveLink(value) {
  if (value === 'https://wondershine.jiaxiang.wang/#get-starter') return websiteRoot + '#get-starter';
  if (value.startsWith('#') || /^(https?:\/\/|mailto:)/i.test(value)) return value;
  if (!value || /^[a-z][a-z\d+.-]*:/i.test(value) || value.startsWith('//')) {
    throw new Error('Invalid guide link: ' + value);
  }
  const [, encoded, suffix] = /^([^?#]*)(.*)$/.exec(value);
  const relative = decodeURIComponent(encoded);
  const file = path.posix.join(relative.startsWith('/') ? '' : 'docs', relative.replace(/^\//, ''));
  if (file.startsWith('../') || file === '..' || /[\\\0]/.test(file)) {
    throw new Error('Missing or invalid guide reference: ' + value);
  }
  const entry = statSync(path.join(repoRoot, file), { throwIfNoEntry: false });
  if (!entry) throw new Error('Missing guide reference: ' + value);

  const target = guides.find(guide => file === 'docs/' + guide.slug + '.md');
  if (!target) {
    const root = entry.isDirectory() ? repository + '/tree/' + sourceRef + '/' : sourceRoot;
    const encodedPath = file.split('/').map(encodeURIComponent).join('/');
    return root + encodedPath + suffix;
  }
  if (target.slug === 'studio-workspaces' && suffix) {
    if (decodeURIComponent(suffix) === '#保存方式与默认值') return '../studio-workspaces/';
    return sourceRoot + file + suffix;
  }
  return '../' + target.slug + '/' + suffix;
}

export function guideLinks() {
  function rewrite(node) {
    if (node.type === 'link' || node.type === 'definition') node.url = resolveLink(node.url);
    for (const child of node.children ?? []) rewrite(child);
  }
  return rewrite;
}
