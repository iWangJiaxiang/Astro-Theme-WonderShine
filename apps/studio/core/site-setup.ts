import { stringify } from 'smol-toml';
import { z } from 'zod';
import { pendingSiteAddress, type SiteSetup } from '../shared/site-setup.js';
import { siteBanner, validateSiteAddress, validateSiteTimezone } from './site-settings.js';
import { StudioError } from './errors.js';

const publicName = z.string().trim().min(1).max(100).regex(/^[^\x00-\x1f\x7f]+$/);
const setupSchema = z.strictObject({
  title: publicName,
  author: publicName,
  description: z.string().trim().max(500),
  address: z.string().trim().max(2048),
  language: z.enum(['zh-CN', 'en']),
  timezone: z.string().trim().min(1).max(100),
  navigation: z.enum(['basic', 'activity', 'all']),
});

export function validateSiteSetup(input: unknown): SiteSetup {
  const result = setupSchema.safeParse(input);
  if (!result.success) throw new StudioError(400, '请填写站点名称和作者，并检查建站选项。');
  const site = result.data;
  validateSiteTimezone(site.timezone);
  if (site.address) {
    const url = validateSiteAddress(site.address);
    if (url.pathname !== '/' || /[?#\\]/.test(site.address)) {
      throw new StudioError(400, '请使用域名根地址，暂不支持部署在子路径下。');
    }
    site.address = url.origin;
  }
  return site;
}

export function newSiteFiles(template: Record<string, string>, site: SiteSetup) {
  const files = { ...template };
  const chinese = site.language === 'zh-CN';
  const menu = [{ name: chinese ? '文章' : 'Articles', href: '/articles/', icon: 'icon-book' }];
  if (site.navigation === 'all') {
    menu.push(
      { name: chinese ? '系列' : 'Series', href: '/collections/', icon: 'icon-folder' },
      { name: chinese ? '话题' : 'Topics', href: '/topics/', icon: 'icon-hashtag' },
    );
  }
  const about = chinese ? '关于' : 'About';
  menu.push({ name: about, href: '/about/', icon: 'icon-user' });
  files['data.toml'] = stringify({ menu: { nav_menu: menu } });
  files['content/pages/about.md'] = '+++\n' + stringify({ title: about, layout: 'about', path: 'about' }) + '\n+++\n';
  if (chinese) {
    const labels: Record<string, string> = {
      Home: '首页', Articles: '文章', Pages: '页面', Threads: '动态',
      Timeline: '时间线', Series: '系列', Topics: '话题',
    };
    for (const path of Object.keys(files)) {
      if (!path.endsWith('/_index.md')) continue;
      files[path] = files[path].replace(/^title = "([^"]+)"$/m, (line, title: string) =>
        labels[title] ? 'title = "' + labels[title] + '"' : line,
      );
    }
  }

  files['config.toml'] = stringify({
    title: site.title,
    author: site.author,
    description: site.description,
    base_url: site.address || pendingSiteAddress,
    default_language: site.language,
    timezone: site.timezone,
    generate_feeds: true,
    taxonomies: [{ name: 'tags' }, { name: 'categories' }],
    extra: {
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
