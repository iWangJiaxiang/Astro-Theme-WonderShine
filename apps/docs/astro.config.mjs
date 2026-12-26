import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import starlight from '@astrojs/starlight';
import { docsRoot, repository, siteOptions } from '../public-sites.mjs';
import { groups, guideLinks } from './guides.mjs';

export default defineConfig({
  ...siteOptions(docsRoot),
  trailingSlash: 'always',
  markdown: { processor: unified({ remarkPlugins: [guideLinks] }) },
  integrations: [
    starlight({
      title: 'WonderShine',
      components: {
        SiteTitle: './src/SiteTitle.astro',
        PageTitle: './src/GuideTitle.astro',
      },
      locales: { root: { label: '简体中文', lang: 'zh-CN' } },
      social: [{ icon: 'github', label: 'GitHub', href: repository }],
      customCss: ['./src/docs.css'],
      expressiveCode: {
        defaultProps: { wrap: true },
      },
      sidebar: [
        { label: '作者指南', slug: '' },
        ...groups.map(group => ({
          label: group.label,
          items: group.items.map(({ slug, label }) => ({ slug, label })),
        })),
      ],
    }),
  ],
});
