import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repository } from '../public-sites.mjs';

export const groups = [
  {
    label: '建站',
    items: [
      { slug: 'getting-started', label: '从零搭建', description: '从模板建站，在本机打开博客首页。' },
      { slug: 'migration', label: '从 Zola 迁移', description: '把旧站转到新目录，检查图片和旧网址。' },
    ],
  },
  {
    label: '用 Studio 写作',
    items: [
      { slug: 'studio-first-article', label: '写第一篇文章', description: '新建文章，把草稿存下来，下次接着写。' },
      { slug: 'studio-first-thread', label: '发动态', description: '给动态配图，附上自己写过的文章。' },
      { slug: 'studio-workspaces', label: '工作区与保存', description: '草稿存在哪里，换设备前怎么同步。' },
    ],
  },
  {
    label: '管理博客',
    items: [
      { slug: 'configuration', label: '配置与内容格式', description: '修改菜单、首页推荐、动态和订阅设置。' },
      { slug: 'deployment', label: '独立部署', description: '发布静态博客，或在服务器上运行 Studio。' },
      { slug: 'upgrading', label: '主题升级与回退', description: '更新主题，必要时退回上一个版本。' },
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
