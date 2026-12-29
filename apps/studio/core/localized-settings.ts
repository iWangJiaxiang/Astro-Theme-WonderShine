import { supportsLanguageSettings } from '../shared/settings.js';
import { parse } from 'smol-toml';
import type { FileSnapshot, SettingsSchema } from '../shared/types.js';
import { getValue } from './content.js';
import { threadLanguages } from './threads.js';
import { socialLabelFields } from './social-settings.js';
import type { Repository, WriteGuard } from '../shared/repository.js';
import { StudioError } from './errors.js';
import { localizedSettings, mergeData } from '../../../packages/theme/src/lib/site-config.js';

const parseFile = (file: FileSnapshot | null): Record<string, unknown> => file ? file.path.endsWith('.json') ? JSON.parse(file.text) : parse(file.text) : {};

export async function settingsSource(repository: Repository, schema: SettingsSchema, language?: string) {
  const base = await repository.read(schema.file);
  const baseData = parseFile(base);
  const fields = schema.id === 'social' ? [...schema.fields, ...socialLabelFields(baseData)] : schema.fields;
  const needsConfig = language || schema.id === 'geo' || schema.id === 'promotion';
  const config = needsConfig ? schema.file === 'config.toml' ? base : await repository.read('config.toml') : null;
  const siteConfig = parseFile(config);
  const languages = threadLanguages(siteConfig);
  if (language && (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(language) || !languages.languages.includes(language))) throw new StudioError(400, '目标语言未在站点中配置');
  if (!language) return {
    fields, path: schema.file, file: base, data: baseData, siteConfig, revision: base?.revision ?? '',
    mapPath: (path: string) => path, revisionAfter: (revision: string) => revision,
    guard: undefined as WriteGuard | undefined,
  };
  if (language === languages.defaultLanguage) {
    const identity = (revision: string | null) => JSON.stringify(['settings-v2', language, schema.file, revision, schema.file === 'config.toml' ? revision : config?.revision ?? null]);
    const revision = await identity(base?.revision ?? null);
    return {
      fields, path: schema.file, file: base, data: baseData, siteConfig, revision,
      mapPath: (path: string) => path, revisionAfter: (next: string) => identity(next),
      guard: async (current: Repository) => {
        if ((await settingsSource(current, schema, language)).revision !== revision) throw new StudioError(409, '文件已更新，请重新加载并合并修改');
      },
    };
  }
  if (!schema.id.startsWith('page-') && !supportsLanguageSettings(schema.id)) throw new StudioError(400, '此配置分组使用全站设置，不支持单独语言覆盖');
  const path = schema.file === 'config.toml' ? schema.file : schema.file === 'data.toml' ? `data.${language}.toml` : `public/data/friends.${language}.json`;
  const file = path === schema.file ? base : await repository.read(path);
  const localizedFields = schema.id === 'site'
    ? fields.filter(field => ['title', 'description', 'extra.site.seo', 'extra.site.author.bio'].includes(field.path))
    : fields.map(field => {
      // The theme reads this override, but the publisher uses the global switch.
      if (field.path !== 'extra.activity.enable') return field;
      return { ...field, hint: '仅影响当前语言的首页动态和自动导航。能否发布动态由默认语言的全站设置决定。' };
    });
  function mapPath(field: string) {
    if (schema.file !== 'config.toml') return field;
    if (field.startsWith('extra.')) return `extra.locale.${language}.${field.slice('extra.'.length)}`;
    return `languages.${language}.${field}`;
  }
  const target = path === schema.file ? baseData : parseFile(file);
  const overrides = localizedFields.map(field => field.path).filter(field => getValue(target, mapPath(field)) !== undefined);
  const { data, inherited } = path === 'config.toml'
    ? localizedSettings(baseData, language)
    : { data: mergeData(baseData, target), inherited: baseData };
  const identity = (targetRevision: string | null) => JSON.stringify([
    'settings-v2', language, path, targetRevision, schema.file === path ? targetRevision : base?.revision ?? null,
    path === 'config.toml' ? targetRevision : config?.revision ?? null,
  ]);
  const revision = await identity(file?.revision ?? null);
  return {
    path, file, data, revision, fields: localizedFields, mapPath, siteConfig,
    localization: { defaultLanguage: languages.defaultLanguage, baseData: inherited, overrides },
    revisionAfter: (next: string) => identity(next || null),
    guard: async (current: Repository) => {
      const latest = await settingsSource(current, schema, language);
      if (latest.revision !== revision) throw new StudioError(409, '文件已更新，请重新加载并合并修改');
    },
  };
}
