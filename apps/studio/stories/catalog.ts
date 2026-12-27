import { parse } from 'smol-toml';
import defaults from '../../../packages/theme/defaults/config.toml?raw';
import demoConfig from '../../../examples/demo/config.toml?raw';
import demoData from '../../../examples/demo/data.toml?raw';
import { settingsSchemas, documentFields, supportsLanguageSettings } from '../shared/settings';
import { pageSettingsSchemas } from '../shared/page-settings';
import { settingsDestination, type Destination } from './catalog-navigation';

export type CatalogEntry = {
  path: string;
  label: string;
  file: string;
  sources: string[];
  destination: Destination;
  hint: string;
  localized: boolean;
  kind: string;
};

const entries = new Map<string, CatalogEntry>();
for (const group of [...settingsSchemas, ...pageSettingsSchemas]) {
  for (const field of group.fields) {
    const localized = group.id === 'site'
      ? ['title', 'description', 'extra.site.seo', 'extra.site.author.bio'].includes(field.path)
      : group.id.startsWith('page-') || supportsLanguageSettings(group.id);
    const key = group.file + '/' + field.path;
    const source = group.title + (localized ? ' / 可按语言覆盖' : ' / 全站');
    const existing = entries.get(key);
    if (existing) {
      existing.sources.push(source);
      existing.localized ||= localized;
      continue;
    }
    entries.set(key, {
      path: field.path, label: field.label, file: group.file, sources: [source],
      destination: settingsDestination(group.id, field.path),
      hint: field.hint || group.description, localized, kind: field.kind,
    });
  }
}

export const studioFields = [...entries.values()];

function themeDestination(path: string): Destination {
  if (path.startsWith('extra.locale.')) {
    return themeDestination('extra.' + path.split('.').slice(3).join('.'));
  }
  if (/^(generate_feeds|feed_|languages\.[^.]+\.(generate_feeds|feed_))/.test(path)) return 'feeds';
  if (path.startsWith('taxonomies') || path.includes('.taxonomies')) return 'taxonomies';
  if (/^extra\.(top|layout\.navs)/.test(path)) return 'recommendations';
  if (/^extra\.(nav\.right\.search|search|comments|site\.analytics)/.test(path)) return 'integrations';
  if (/^extra\.(nav\.right\.nav_music|tool\.nav_music)/.test(path)) return 'music';
  if (/^extra\.(social|footer\.social_media|sidebar\.profile\.socialMedia)/.test(path)) return 'social';
  if (/^extra\.(nav|footer)/.test(path)) return 'navigation';
  if (/^extra\.sidebar/.test(path)) return 'sidebar';
  if (/^extra\.(layout|post|code)/.test(path)) return 'post';
  if (/^extra\.style/.test(path)) return 'style';
  if (/^extra\.(lib|tool|other)/.test(path)) return 'tools';
  if (/^extra\.feed/.test(path)) return 'feeds';
  if (/^extra\.about/.test(path)) return 'about';
  if (/^extra\.equipment/.test(path)) return 'equipment';
  if (/^extra\.friend/.test(path)) return 'friends';
  if (/^extra\.activity/.test(path)) return 'activity';
  if (/^extra\.robots/.test(path)) return 'robots';
  if (/^extra\.theme/.test(path)) return 'version';
  if (/^extra\.wechat/.test(path)) return 'wechat';
  if (/^extra\.subscribe/.test(path)) return 'subscribe';
  return 'site';
}

// Only index paths, never display site values or credentials in Storybook.
function indexConfig(value: unknown, file: string, path = '') {
  if (entries.has(file + '/' + path)) return;
  if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length) {
    for (const [name, child] of Object.entries(value)) {
      indexConfig(child, file, path ? path + '.' + name : name);
    }
    return;
  }
  entries.set(file + '/' + path, {
    path, label: path.split('.').at(-1)!, file, destination: themeDestination(path),
    sources: ['主题文件或渲染器可选配置'], hint: '在文件内核对。此路径未单独登记为 Studio 表单字段。',
    localized: false, kind: 'file',
  });
}
indexConfig(parse(defaults), 'config.toml');
indexConfig(parse(demoConfig), 'config.toml');
indexConfig(parse(demoData), 'data.toml');

// Optional paths read by the renderer that need not appear in the demo.
const optionalPaths = [
  'feed_filenames', 'feed_limit', 'languages.*.generate_feeds', 'languages.*.feed_filenames',
  'markdown.strict_content_links', 'extra.i18n.catalog_path', 'extra.i18n.activity_catalog_path',
  'translations.theme_*', 'translations.activity_*', 'languages.*.translations.theme_*',
  'languages.*.translations.activity_*', 'taxonomies[].paginate_by', 'taxonomies[].paginate_path',
  'taxonomies[].feed',
];
for (const path of optionalPaths) {
  indexConfig(null, 'config.toml', path);
}

export const catalog = [...entries.values()];
export const metadata = documentFields.map(field => ({
  path: field.path, label: field.label, file: 'Markdown', sources: ['正文与属性'],
  destination: 'article' as const, hint: field.hint || '按文稿类型显示。', localized: false, kind: field.kind,
}));
