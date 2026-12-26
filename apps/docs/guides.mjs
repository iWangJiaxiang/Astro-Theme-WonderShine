import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repository } from '../public-sites.mjs';

export const groups = [
  {
    id: 'start',
    label: '开始建站',
    items: [
      { slug: 'getting-started', label: '从零搭建', description: 'Starter 模板与本地预览' },
      { slug: 'migration', label: '从 Zola 迁移', description: 'Zola 站点迁移与旧链接兼容' },
    ],
  },
  {
    id: 'studio',
    label: 'Studio 编辑器',
    items: [
      { slug: 'studio-first-thread', label: '动态与引用', description: '动态中的文章引用' },
      { slug: 'studio-first-article', label: '文章编辑', description: '文章编辑与发布' },
      { slug: 'studio-workspaces', label: '工作区与保存', description: '不同工作区的保存方式' },
    ],
  },
  {
    id: 'theme',
    label: '博客主题与订阅',
    items: [
      { slug: 'configuration', label: '配置与内容格式', description: '主题配置、内容格式与多语言' },
      { slug: 'reader-access', label: '订阅与公开范围', description: 'RSS 订阅和抓取许可' },
    ],
  },
  {
    id: 'deployment',
    label: '部署与维护',
    items: [
      { slug: 'deployment', label: '静态部署与自建服务', description: '静态博客和自建 Studio 服务' },
      { slug: 'ai-deployment', label: 'AI 首次部署', description: '从 Studio 建站到首次上线的提示词与操作步骤' },
      { slug: 'on-demand', label: '按需渲染', description: 'EdgeOne 按需渲染' },
      { slug: 'blog-ci', label: '博客自动检查', description: '博客的持续集成' },
      { slug: 'upgrading', label: '主题升级与回退', description: '主题版本升级与回退' },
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
