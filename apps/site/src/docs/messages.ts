import type { Locale } from '../lib/i18n';
import type { GuideId } from './catalog';

interface DocsMessages {
  index: string;
  intro: string;
  all: string;
  contents: string;
  source: string;
  previous: string;
  next: string;
  search: string;
  placeholder: string;
  empty: string;
  results: string;
  guides: Partial<Record<GuideId, { label: string; description: string }>>;
}
const copy: Record<Locale, DocsMessages> = {
  'zh-CN': {
    index: '作者指南', intro: '从搭建第一篇文章的写作环境，到维护已经上线的博客。', all: '全部指南', contents: '本页目录', source: '在仓库中阅读原文', previous: '上一篇', next: '下一篇',
    search: '搜索指南', placeholder: '搜索导航、订阅、Git 分支…', empty: '没有找到匹配的指南。试试更短的词，或清空搜索查看全部指南。', results: '匹配指南：{count} 篇',
    guides: {
      'getting-started': { label: '从零搭建', description: '复制最小 Starter，安装主题，连接创作中心并预览第一篇文章。' },
      migration: { label: '从 Zola 迁移', description: '在新目录转换旧站，逐项核对内容、资源和历史链接。' },
      'studio-first-article': { label: '用 Studio 写第一篇文章', description: '已经有站点？新建文章、预览正文、保存草稿，再重新打开继续写。' },
      configuration: { label: '配置与内容格式', description: '设置导航、多语言内容、动态与订阅，找到对应的 TOML 字段。' },
      'studio-workspaces': { label: '工作区与保存', description: '按当前连接选择保存目的地，区分写入文件、分支提交与同步。' },
      deployment: { label: '独立部署', description: '分别部署静态博客和 Studio，并选择生产构建使用的主题版本。' },
      upgrading: { label: '主题升级与回退', description: '更新已有 Astro 站点的主题依赖，保留自己的配置与内容。' },
    },
  },
  en: {
    index: 'Author guides', intro: 'Browse the English guides for your WonderShine blog.', all: 'All guides', contents: 'On this page', source: 'Read the source on GitHub', previous: 'Previous', next: 'Next',
    search: 'Search guides', placeholder: 'Search by keyword…', empty: 'No matching guides. Try a shorter keyword or clear your search to see all guides.', results: 'Matching guides: {count}',
    guides: { 'getting-started': { label: 'Getting started', description: 'Preview the starter and explore the English test guide.' } },
  },
};
export const docsMessages = (locale: Locale) => copy[locale];
