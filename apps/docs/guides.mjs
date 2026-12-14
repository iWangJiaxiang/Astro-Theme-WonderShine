import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repository } from '../public-sites.mjs';

export const groups = [
  {
    label: '开始使用',
    items: [
      { slug: 'getting-started', label: '从零搭建', description: '复制 Starter，安装主题，预览你的第一篇文章。' },
      { slug: 'migration', label: '从 Zola 迁移', description: '在新目录转换旧站，核对图片、内容和历史链接。' },
    ],
  },
  {
    label: '用 Studio 写作',
    items: [
      { slug: 'studio-first-article', label: '第一篇文章', description: '在编辑器里写正文、预览和保存草稿。' },
      { slug: 'studio-workspaces', label: '工作区与保存', description: '了解文件保存、分支提交和远端同步的区别。' },
    ],
  },
  {
    label: '管理博客',
    items: [
      { slug: 'configuration', label: '配置与内容格式', description: '配置导航、文章、动态、多语言内容和订阅。' },
      { slug: 'deployment', label: '独立部署', description: '分别部署静态博客和创作中心，检查生产构建。' },
      { slug: 'upgrading', label: '主题升级与回退', description: '升级主题依赖，保留博客内容和配置。' },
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
  if (value.startsWith('#') || /^(https?:\/\/|mailto:)/i.test(value)) return value;
  if (!value || /^[a-z][a-z\d+.-]*:/i.test(value) || value.startsWith('//')) {
    throw new Error('Invalid guide link: ' + value);
  }
  const [, encoded, suffix] = /^([^?#]*)(.*)$/.exec(value);
  const relative = decodeURIComponent(encoded);
  const file = path.posix.join(relative.startsWith('/') ? '' : 'docs', relative.replace(/^\//, ''));
  if (file.startsWith('../') || file === '..' || /[\\\0]/.test(file) || !existsSync(path.join(repoRoot, file))) {
    throw new Error('Missing or invalid guide reference: ' + value);
  }
  const target = guides.find(guide => file === 'docs/' + guide.slug + '.md');
  if (!target) return sourceRoot + file.split('/').map(encodeURIComponent).join('/') + suffix;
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
