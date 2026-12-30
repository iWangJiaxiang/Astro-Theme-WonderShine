import { stringify } from 'smol-toml';
import { z } from 'zod';
import { pendingSiteAddress, type SiteSetup } from '../shared/site-setup.js';
import { siteBanner, newSiteAddress, validateSiteTimezone } from './site-settings.js';
import { StudioError } from './errors.js';

const publicName = z.string().trim().min(1).max(100).regex(/^[^\x00-\x1f\x7f]+$/);
const setupSchema = z.strictObject({
  title: publicName,
  author: publicName,
  description: z.string().trim().max(500),
  address: z.string().trim().max(2048),
  language: z.enum(['zh-CN', 'en']),
  bilingual: z.boolean().optional(),
  timezone: z.string().trim().min(1).max(100),
  navigation: z.enum(['basic', 'activity', 'all']),
});

export function validateSiteSetup(input: unknown): SiteSetup {
  const result = setupSchema.safeParse(input);
  if (!result.success) throw new StudioError(400, '请填写站点名称和作者，并检查建站选项。');
  const site = result.data;
  validateSiteTimezone(site.timezone);
  site.address = newSiteAddress(site.address);
  return site;
}

function initialPages(template: Record<string, string>, site: SiteSetup, language: SiteSetup['language']) {
  const chinese = language === 'zh-CN';
  const suffix = language === site.language ? '' : '.' + language;
  const prefix = language === site.language ? '' : language + '/';
  const menu = [{ name: chinese ? '文章' : 'Articles', href: '/' + prefix + 'articles/', icon: 'icon-book' }];
  if (site.navigation === 'all') {
    menu.push(
      { name: chinese ? '系列' : 'Series', href: '/' + prefix + 'collections/', icon: 'icon-folder' },
      { name: chinese ? '话题' : 'Topics', href: '/' + prefix + 'topics/', icon: 'icon-hashtag' },
    );
  }
  const about = chinese ? '关于' : 'About';
  menu.push({ name: about, href: '/' + prefix + 'about/', icon: 'icon-user' });
  const pages: Record<string, string> = {};
  pages['data' + suffix + '.toml'] = stringify({ menu: { nav_menu: menu } });
  const aboutPage = stringify({ title: about, layout: 'about', path: prefix + 'about' });
  pages['content/pages/about' + suffix + '.md'] = '+++\n' + aboutPage + '\n+++\n';
  const labels: Record<string, string> = {
    Home: '首页', Articles: '文章', Pages: '页面', Threads: '动态',
    Timeline: '时间线', Series: '系列', Topics: '话题',
  };
  for (const [path, text] of Object.entries(template)) {
    if (!path.endsWith('/_index.md')) continue;
    const localized = path.slice(0, -3) + suffix + '.md';
    pages[localized] = chinese ? text.replace(/^title = "([^"]+)"$/m, (line, title: string) =>
      labels[title] ? 'title = "' + labels[title] + '"' : line,
    ) : text;
  }
  return pages;
}

export function newSiteFiles(template: Record<string, string>, site: SiteSetup) {
  const files = { ...template, ...initialPages(template, site, site.language) };
  const chinese = site.language === 'zh-CN';
  const secondLanguage = chinese ? 'en' : 'zh-CN';
  const taxonomies = [{ name: 'tags' }, { name: 'categories' }];
  if (site.bilingual) Object.assign(files, initialPages(template, site, secondLanguage));

  files['config.toml'] = stringify({
    title: site.title,
    author: site.author,
    description: site.description,
    base_url: site.address || pendingSiteAddress,
    default_language: site.language,
    timezone: site.timezone,
    generate_feeds: true,
    taxonomies,
    ...(site.bilingual && {
      languages: { [secondLanguage]: { title: site.title, description: site.description, taxonomies } },
    }),
    extra: {
      ...(site.bilingual && {
        locale: { [secondLanguage]: { about: { hello: chinese ? 'Hello' : '你好' } } },
      }),
      site: { start_year: new Intl.DateTimeFormat('en', { timeZone: site.timezone, year: 'numeric' }).format() },
      // The theme inserts localized Threads and Timeline links when enabled.
      activity: { enable: site.navigation !== 'basic' },
      style: { package_type: 'split' },
      top: {
        banner_left: {
          ...siteBanner(site.title, site.description),
          follow_site_info: true,
          category_groups: [],
        },
      },
      sidebar: { profile: { profile_desc: '', socialMedia: [] } },
      footer: { copyright: false, feedback: false, social_media: { left: [], right: [] } },
      post: { copyrights: { enable: false }, post_edit: { enable: false } },
      about: { hello: chinese ? '你好' : 'Hello', widget_list: ['hello-about'], content: '', idea: '' },
    },
  });
  return files;
}
