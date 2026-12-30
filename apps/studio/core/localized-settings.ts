import { supportsLanguageSettings } from '../shared/settings.js';
import { parse } from 'smol-toml';
import type { FileSnapshot, SettingsSchema } from '../shared/types.js';
import { getValue } from './content.js';
import { threadLanguages } from './threads.js';
import { socialLabelFields } from './social-settings.js';
import type { Repository, WriteGuard } from '../shared/repository.js';
import { StudioError } from './errors.js';
import { friendFiles, localizedSettings, mergeData, wechatDefaults } from '../../../packages/theme/src/lib/site-config.js';

const parseFile = (file: FileSnapshot | null): Record<string, unknown> => file ? file.path.endsWith('.json') ? JSON.parse(file.text) : parse(file.text) : {};

async function friendSources(repository: Repository, language: string, languages: string[]) {
  const [current, legacy] = friendFiles(language);
  const shared = await repository.read(current.shared);
  const localized = await repository.read(current.localized);
  if (shared) return { shared, localized, paths: current };

  const legacyShared = await repository.read(legacy.shared);
  const legacyLocalized = await repository.read(legacy.localized);
  // Creating public/data/friends.json would hide existing translations under static/.
  let paths = legacyShared || legacyLocalized ? legacy : current;
  if (paths === current) {
    for (const other of languages) {
      if (other === language) continue;
      const legacyPath = friendFiles(other)[1].localized;
      if (await repository.read(legacyPath)) {
        paths = legacy;
        break;
      }
    }
  }
  return {
    shared: legacyShared, localized: localized ?? legacyLocalized, paths,
    shadowed: Boolean(localized && legacyLocalized),
  };
}

function languageField(field: string, language: string) {
  if (field.startsWith('extra.')) return `extra.locale.${language}.${field.slice('extra.'.length)}`;
  return `languages.${language}.${field}`;
}

export async function settingsSource(repository: Repository, schema: SettingsSchema, language?: string) {
  const needsConfig = language || ['geo', 'promotion', 'friends', 'navigation'].includes(schema.id) || schema.file === 'config.toml';
  const config = needsConfig ? await repository.read('config.toml') : null;
  const siteConfig = parseFile(config);
  const languages = threadLanguages(siteConfig);
  if (schema.id === 'friends') language ||= languages.defaultLanguage;
  if (language && (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(language) || !languages.languages.includes(language))) throw new StudioError(400, '目标语言未在站点中配置');
  const friends = schema.id === 'friends' && language ? await friendSources(repository, language, languages.languages) : null;
  const base = friends ? friends.shared : schema.file === 'config.toml' ? config : await repository.read(schema.file);
  const baseData = schema.file === 'config.toml' ? siteConfig : parseFile(base);
  let fields = schema.fields;
  if (schema.id === 'social') fields = [...fields, ...socialLabelFields(baseData)];
  if (schema.id === 'page-wechat') {
    const defaults: Record<string, string> = wechatDefaults(language || languages.defaultLanguage);
    fields = fields.map(field => ({
      ...field, default: defaults[field.path.slice('extra.wechat.'.length)] ?? field.default,
    }));
  }
  const localizedFields = schema.id === 'site'
    ? fields.filter(field => [
      'title', 'description', 'author', 'extra.site.author.alternate_name', 'extra.site.author.bio',
      'extra.site.seo', 'extra.site.logo', 'extra.site.favicon', 'extra.site.default_cover',
      'extra.site.author.avatar', 'extra.site.author.about_image',
      'extra.post.copyrights.enable', 'extra.post.copyrights.content', 'extra.post.copyrights.reprintContent',
    ].includes(field.path))
    : fields.map(field => {
      // The theme reads this override, but the publisher uses the global switch.
      if (field.path !== 'extra.activity.enable') return field;
      return { ...field, hint: '仅影响当前语言的首页动态和自动导航。能否发布动态由默认语言的全站设置决定。' };
    });
  if (!language) return {
    fields, path: schema.file, file: base, data: baseData, siteConfig, revision: base?.revision ?? '',
    mapPath: (path: string) => path, revisionAfter: (revision: string) => revision,
    guard: undefined as WriteGuard | undefined,
  };
  if (language === languages.defaultLanguage) {
    const file = friends?.localized ?? base;
    const path = file?.path ?? friends?.paths.shared ?? schema.file;
    const identity = (revision: string | null) => JSON.stringify(['settings-v2', language, path, revision, path === 'config.toml' ? revision : config?.revision ?? null]);
    const revision = identity(file?.revision ?? null);
    const otherLanguages = languages.languages.filter(code => code !== language);
    const inheritedBy = schema.file === 'config.toml' && otherLanguages.length
      ? Object.fromEntries(localizedFields.map(({ path }) => [
          path, otherLanguages.filter(code =>
            getValue(baseData, languageField(path, code)) === undefined &&
            getValue(baseData, `languages.${code}.${path}`) === undefined),
        ]))
      : undefined;
    return {
      fields, path, file, data: file === base ? baseData : parseFile(file), siteConfig, revision, inheritedBy,
      mapPath: (path: string) => path, revisionAfter: (next: string) => identity(next),
      guard: async (current: Repository) => {
        if ((await settingsSource(current, schema, language)).revision !== revision) throw new StudioError(409, '文件已更新，请重新加载并合并修改');
      },
    };
  }
  if (!schema.id.startsWith('page-') && !supportsLanguageSettings(schema.id)) throw new StudioError(400, '此配置分组使用全站设置，不支持单独语言覆盖');
  const inheritedPath = friends?.paths.localized ?? (schema.file === 'config.toml' ? schema.file : `data.${language}.toml`);
  const path = friends?.localized?.path ?? inheritedPath;
  const file = friends ? friends.localized : path === schema.file ? base : await repository.read(path);
  const mapPath = (field: string) => {
    if (schema.file !== 'config.toml') return field;
    return languageField(field, language);
  };
  const target = path === schema.file ? baseData : parseFile(file);
  // The reader selects a complete JSON document. A missing groups key is also an empty list.
  if (friends && file && !Array.isArray(target.groups)) target.groups = [];
  const overrides = localizedFields.map(field => field.path).filter(field => getValue(target, mapPath(field)) !== undefined);
  const { data, inherited } = path === 'config.toml'
    ? localizedSettings(baseData, language)
    : { data: mergeData(baseData, target), inherited: baseData };
  const identity = (targetRevision: string | null) => JSON.stringify([
    'settings-v2', language, targetRevision === null ? inheritedPath : path, targetRevision,
    schema.file === path ? targetRevision : base?.revision ?? null,
    path === 'config.toml' ? targetRevision : config?.revision ?? null,
    ...(friends?.shadowed ? ['shadowed'] : []),
  ]);
  const revision = await identity(file?.revision ?? null);
  return {
    path, file, data, revision, fields: localizedFields, mapPath, siteConfig,
    localization: { defaultLanguage: languages.defaultLanguage, baseData: inherited, overrides, shadowed: friends?.shadowed },
    revisionAfter: (next: string) => identity(next || null),
    guard: async (current: Repository) => {
      const latest = await settingsSource(current, schema, language);
      if (latest.revision !== revision) throw new StudioError(409, '文件已更新，请重新加载并合并修改');
    },
  };
}
