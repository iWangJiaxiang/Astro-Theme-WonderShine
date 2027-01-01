import { isPublishedContent } from '../src/thread-detail.js';
import { isAccentColor } from '../../../packages/theme/src/lib/accent.js';
import { siteBanner, validateSiteAddress, validateSiteTimezone } from './site-settings.js';
import { dependencyResolutionHint, checkPackageRevision, readThemePackage, themePackageWrites } from './theme-package.js';
import { channelPath, pinPath, versionPath, themePin, themeChannel, resolveThemeVersion } from './theme-channel.js';
import { saveBatch, validateSaveMode } from './save.js';
import { translationReviewChanges } from './translation-review.js';
import { posix, revisionOf } from './portable.js';
import { parse } from 'smol-toml';
import type { Article, ArticleSummary, ContentLanguages, DocumentVersion, Json, Settings, Field } from '../shared/types.js';
import {
  settingsSchemas, legacyAppearance, documentFields, homeThreadLimitError, geoRecommendationsPath,
  threadPrefixPath, threadLengthPath, threadTitleError, affectedThreadTitles, legacyAuthorProfiles,
} from '../shared/settings.js';
import { validatePromotion, promotionSettings, type Promotion, type StoredPromotion } from '../../../packages/theme/src/lib/promotion.js';
import { shortLinkScriptReady } from '../../../packages/theme/src/lib/analytics.js';
import { localizedSettings, normalizeLayout, publicProfileUrl } from '../../../packages/theme/src/lib/site-config.js';
import { defaultThreadTitleLength, feedFilenames } from '../../../packages/theme/src/lib/feed-config.js';
import { subscriptionChannels, subscriptionFeedUrls } from '../../../packages/theme/src/lib/subscription-channels.js';
import { getValue, patchToml, splitDocument, updateDocument, formDocumentMetadata, removeTomlFields } from './content.js';
import { type Repository, type RepositoryWrite, validatePath } from '../shared/repository.js';
import { StudioError } from './errors.js';
import { articleBundle, articleFolderOccupied, isArticlePath } from '../shared/library.js';
import { articleRoutes, preparePageAddresses, checkPromotionAddresses, generateArticlePath, preserveArticleAddresses } from './article-path.js';
import { analyticsScriptError, analyticsScriptPath, dateParts, entryAddressError, settingsFieldErrors } from '../shared/form-fields.js';
import { isPublicImageValue } from '../shared/media.js';
import { addedSettingsImages } from './settings-media.js';
import { fillFieldDefaults } from '../shared/form-defaults.js';
import { prepareThreadTaxonomies, validateThreadTaxonomies, prepareLocalizedTaxonomies, validateLocalizedTaxonomies } from './thread-taxonomies.js';
import { confirmedTopicWrites, publicationTopics } from './publication-topics.js';
import { topicIds, validateContentRelations } from './content-relations.js';
import { topicChanges } from './topics.js';
import { threadLanguages, threadWriteGuard, threadRouteChanges } from './threads.js';
import { channelIssue, legacySubscriptionFields, pageSettingsSchemas, subscriptionChannelsPath } from '../shared/page-settings.js';
import { translationLocation } from '../shared/translation.js';
import { contentLanguages, localeSectionWrites } from './content-locales.js';
import { guardTermRemoval, prepareDocumentTerms } from './taxonomy-terms.js';
import { settingsSource } from './localized-settings.js';
import { geoSettings, oldSocialTheme, prepareSocialChanges, socialSettings } from './social-settings.js';
import { contentSummarySteps, createContentSummaryContext, readContentSummaryFacts } from './content-summary.js';
import { listRepositoryText } from './repository-text.js';
import { pageLink } from '../shared/content-links.js';
import { stringValues } from '../shared/choices.js';
import { aliasPath } from '../../../packages/theme/src/lib/content-paths.js';

const allSettingsSchemas = [...settingsSchemas, legacyAppearance, ...pageSettingsSchemas];

export const asJson = (value: unknown): Json => JSON.parse(JSON.stringify(value)) as Json;

// Count unchanged URLs across groups so reordering an old file never forces a migration.
function entryAddresses(groups: unknown, childKey: string, equipment: boolean) {
  const addresses: unknown[] = [];
  if (!Array.isArray(groups)) return addresses;
  const menu = childKey === 'menus';
  for (const group of groups) {
    const children = getValue(group, childKey);
    const entries = Array.isArray(children) ? [...children] : [];
    if (menu) entries.push(group);
    for (const entry of entries) {
      addresses.push(equipment ? getValue(entry, 'button_url')
        : getValue(entry, 'url') ?? (menu ? getValue(entry, 'href') : undefined));
      if (!menu && !equipment) {
        const logo = getValue(entry, 'logo');
        if (logo && !isPublicImageValue(logo)) addresses.push(logo);
      }
    }
  }
  return addresses;
}

function validateChanges(changes: unknown, fields: Field[]): asserts changes is Record<string, Json> {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new StudioError(400, '修改内容必须是字段对象');
  for (const [path, value] of Object.entries(changes)) {
    const field = fields.find(f => f.path === path);
    if (!field) throw new StudioError(400, '不允许修改字段：{path}', { path });
    if (path === geoRecommendationsPath) {
      if (value === 'home' || (Array.isArray(value) && value.every(item => typeof item === 'string'))) continue;
      throw new StudioError(400, '字段“{path}”的格式不正确', { path });
    }
    if (path === 'extra.site.author.same_as' && (!Array.isArray(value) || value.some(item => !publicProfileUrl(item)))) {
      throw new StudioError(400, '作者资料请填写不含登录凭据的完整 HTTP 或 HTTPS 网址。');
    }
    const valid = field.kind === 'structured' ? Array.isArray(field.default) ? Array.isArray(value) : value !== null && typeof value === 'object' && !Array.isArray(value)
      : field.kind === 'boolean' ? typeof value === 'boolean' : field.kind === 'number' ? typeof value === 'number' && Number.isFinite(value) : typeof value === 'string';
    if (!valid && !(path === 'generate_feeds' && field.default === null && value === null)) throw new StudioError(400, '字段“{path}”的格式不正确', { path });
    if (path === subscriptionChannelsPath) {
      for (const channel of value) {
        const issue = channelIssue(channel);
        if (issue) throw new StudioError(400, issue.message);
      }
    }
    const threadLimitError = homeThreadLimitError(path, value);
    if (threadLimitError) throw new StudioError(400, threadLimitError);
    if (path === 'timezone') validateSiteTimezone(String(value));
    if (path === 'base_url') validateSiteAddress(String(value));
    if (path.endsWith('_skin') && !isAccentColor(String(value))) throw new StudioError(400, '主题色需要使用六位十六进制颜色');
    if (path.endsWith('color_scheme') && !['system', 'dark', 'light'].includes(String(value))) throw new StudioError(400, '颜色模式应为 system、light 或 dark');
    if ((path === 'date' || path === 'updated') && value !== '' && !dateParts(String(value))) throw new StudioError(400, '请选择有效的日期和时间');
  }
}
function threadTitleOverrides(config: Record<string, unknown>, language?: string) {
  const { defaultLanguage, languages } = threadLanguages(config);
  if (language && language !== defaultLanguage) return;
  // Without the two defaults, the theme's normal resolver returns only explicit overrides,
  // including the older languages.<lang>.extra layout.
  const overrides: NonNullable<Settings['threadTitleOverrides']> = {};
  const localizedOnly = {
    languages: config.languages,
    extra: { locale: getValue(config, 'extra.locale') },
  };
  for (const target of languages) {
    if (target === defaultLanguage) continue;
    const { data } = localizedSettings(localizedOnly, target);
    const prefix = getValue(data, threadPrefixPath);
    const length = getValue(data, threadLengthPath);
    overrides[target] = {
      prefix: typeof prefix === 'string' ? prefix : undefined,
      length: typeof length === 'number' ? length : undefined,
    };
  }
  return overrides;
}

function documentPath(path: string) { validatePath(path); if (!path.startsWith('content/')) throw new StudioError(400, '请选择文章或页面路径'); }

async function hasCollectionParent(repository: Repository, path: string, languages: ContentLanguages) {
  const directory = posix.dirname(path);
  const isIndex = /\/_?index(?:\.[A-Za-z0-9-]+)?\.md$/.test(path);
  const parent = isIndex ? posix.dirname(directory) : directory;
  const sections = await Promise.all(languages.languages.map(language => {
    const section = translationLocation(`${parent}/_index.md`, language, languages);
    return repository.read(section.path);
  }));
  return sections.some(Boolean);
}

// Match the theme's sitePageUrl order: translation, direct route, alias, then layout.
function publicPagePath(pages: ArticleSummary[], name: string, language: string, defaultLanguage: string) {
  const standard = '/' + name + '/';
  const path = language === defaultLanguage ? standard : '/' + language + standard;
  const original = pages.find(item => item.lang === defaultLanguage && item.publicPath === standard);
  const localized = pages.filter(item => item.lang === language);
  const page = localized.find(item => original?.translationKey && item.translationKey === original.translationKey)
    ?? localized.find(item => item.publicPath === path)
    ?? localized.find(item => item.aliases?.includes(path))
    ?? localized.find(item => normalizeLayout(item.layout) === name);
  return page?.publicPath;
}

export class ContentService {
  constructor(private repository: Repository, private now: () => Date = () => new Date(), private themeFetch: typeof fetch = fetch) {}
  async settings(id: string, language?: string, legacyShortcode = false): Promise<Settings> {
    const schema = allSettingsSchemas.find(s => s.id === id);
    if (!schema) throw new StudioError(404, '未找到配置分组');
    const source = await settingsSource(this.repository, schema, language);
    const { defaultLanguage } = threadLanguages(source.siteConfig);
    const pageLanguage = language || defaultLanguage;
    let activityNavigation: Settings['activityNavigation'];
    if (id === 'navigation') {
      activityNavigation = [];
      if (localizedSettings(source.siteConfig, pageLanguage).data.extra?.activity?.enable !== false) {
        const now = this.now().getTime();
        const timeZone = typeof source.siteConfig.timezone === 'string' ? source.siteConfig.timezone : undefined;
        const pages = (await this.list('navigation')).filter(item => item.publicPath && isPublishedContent(item, now, timeZone));
        const chinese = pageLanguage.toLowerCase().startsWith('zh');
        const destinations = [
          { key: 'threads', name: chinese ? '动态' : 'Threads' },
          { key: 'timeline', name: chinese ? '时间线' : 'Timeline' },
        ];
        for (const { key, name } of destinations) {
          const href = publicPagePath(pages, key, pageLanguage, defaultLanguage);
          if (href) activityNavigation.push({ name, href });
        }
      }
    }
    // Resetting just the channel list still keeps language-specific legacy links.
    const inheritedData = source.localization?.overrides.includes(subscriptionChannelsPath)
      ? source.localization.baseData : source.data;
    const inheritedChannels = getValue(inheritedData, subscriptionChannelsPath);
    let wechatPage: string | undefined;
    if (id === 'page-subscribe' && legacyShortcode &&
        !Array.isArray(inheritedChannels) &&
        getValue(source.data, 'extra.subscribe.wechat_url') === undefined) {
      const now = this.now().getTime();
      const timeZone = typeof source.data.timezone === 'string' ? source.data.timezone : undefined;
      const pages = (await this.list()).filter(item => item.kind === 'page' && isPublishedContent(item, now, timeZone));
      wechatPage = publicPagePath(pages, 'wechat', pageLanguage, defaultLanguage);
    }
    function valuesFrom(data: Record<string, unknown>) {
      return Object.fromEntries(source.fields.map(field => {
        if (field.path === subscriptionChannelsPath) {
          // A language-specific legacy URL is part of the default list until channels is set.
          const channels = data === source.data ? getValue(data, field.path) : inheritedChannels;
          const links = getValue(source.data, 'extra.subscribe') as Record<string, unknown> | undefined;
          const channelData = { ...source.data, extra: { subscribe: { ...links, channels } } };
          return [field.path, asJson(subscriptionChannels(channelData, pageLanguage, legacyShortcode, wechatPage))];
        }
        if (field.path === 'shortlinks') {
          return [field.path, asJson(promotionSettings(data.shortlinks as StoredPromotion))];
        }
        const value = asJson(getValue(data, field.path) ?? field.default);
        return [field.path, fillFieldDefaults(field.path, value, field.default)];
      }));
    }
    const localization = source.localization;
    const values = valuesFrom(source.data);
    const social = id === 'social' ? socialSettings(source.data, values) : undefined;
    if (social) social.oldVersion = await oldSocialTheme(this.repository, source.data);
    let inactiveFriendList: boolean | undefined;
    if (id === 'friends' || id === 'page-friends-static') {
      const settings = localizedSettings(source.siteConfig, pageLanguage).data;
      const usingStatic = settings.extra?.friend?.dynamic_render === false;
      inactiveFriendList = usingStatic !== (id === 'page-friends-static');
    }
    return {
      ...schema, fields: source.fields, file: source.path, values, social, revision: source.revision,
      inactiveFriendList,
      inheritedBy: source.inheritedBy,
      threadTitleOverrides: source.fields.some(field => field.path === threadLengthPath)
        ? threadTitleOverrides(source.siteConfig, language) : undefined,
      activityNavigation,
      shortLinkTrackingReady: id === 'promotion'
        ? shortLinkScriptReady(getValue(source.siteConfig, 'extra.site.analytics.custom'))
        : undefined,
      geo: id === 'geo' ? geoSettings(source.siteConfig, language) : undefined,
      contentLanguages: id === 'site' && !language ? contentLanguages(source.data) : undefined,
      // Include configured files so the editor can reflect a toggle before saving.
      subscription: id === 'page-subscribe' ? {
        language: pageLanguage,
        baseUrl: String(source.data.base_url || ''),
        feeds: subscriptionFeedUrls(source.data, pageLanguage, feedFilenames(source.data, pageLanguage)),
      } : undefined,
      localization: localization && {
        defaultLanguage: localization.defaultLanguage,
        inherited: valuesFrom(localization.baseData),
        overrides: localization.overrides,
      },
    };
  }
  async saveSettings(id: string, changes: unknown, revision: string | null, language?: string,
    saveMode?: unknown, retryPackage?: unknown, resetFields: unknown = []) {
    validateSaveMode(this.repository, saveMode);
    const schema = allSettingsSchemas.find(s => s.id === id);
    if (!schema) throw new StudioError(404, '未找到配置分组');
    const source = await settingsSource(this.repository, schema, language);
    // Older clients can still submit legacy fields within the original settings group.
    const fields = [...source.fields];
    if (id === 'site' && !source.localization) {
      fields.push(legacyAuthorProfiles);
    }
    if (id === 'page-subscribe') fields.push(...legacySubscriptionFields);
    validateChanges(changes, fields);
    if (!Array.isArray(resetFields) || resetFields.some(path =>
      typeof path !== 'string' || !source.localization?.overrides.includes(path) || Object.hasOwn(changes, path))) {
      throw new StudioError(400, '只能恢复当前语言已独立配置且未同时修改的字段');
    }
    if ((source.revision || null) !== (revision || null)) throw new StudioError(409, '文件已更新，请重新加载并合并修改');
    const effectiveChanges = { ...changes };
    for (const path of resetFields) {
      const field = source.fields.find(field => field.path === path)!;
      effectiveChanges[path] = asJson(getValue(source.localization!.baseData, path) ?? field.default);
    }
    const enableScript = 'extra.site.analytics.custom.enable';
    if (Object.hasOwn(effectiveChanges, analyticsScriptPath) || effectiveChanges[enableScript] === true) {
      const enabled = effectiveChanges[enableScript] ?? getValue(source.data, enableScript);
      const script = effectiveChanges[analyticsScriptPath] ?? getValue(source.data, analyticsScriptPath);
      const issue = analyticsScriptError(script, enabled === true);
      if (issue) throw new StudioError(400, issue);
    }
    if (Object.hasOwn(effectiveChanges, threadPrefixPath) || Object.hasOwn(effectiveChanges, threadLengthPath)) {
      const prefix = effectiveChanges[threadPrefixPath] ?? getValue(source.data, threadPrefixPath) ?? '';
      const length = effectiveChanges[threadLengthPath] ?? getValue(source.data, threadLengthPath) ?? defaultThreadTitleLength;
      const titleLanguage = language || threadLanguages(source.data).defaultLanguage;
      const error = threadTitleError(String(prefix), Number(length), titleLanguage);
      if (error) throw new StudioError(400, error);
      const affected = affectedThreadTitles(threadTitleOverrides(source.siteConfig, language),
        effectiveChanges, String(prefix), Number(length));
      if (affected.length) throw new StudioError(400,
        '以下语言继承后将无法显示前缀。请缩短前缀、增加总长度或单独配置这些语言。{languages}',
        { languages: affected.join(', ') });
    }
    for (const [path, value] of Object.entries(changes)) {
      const menu = id === 'navigation' && path.startsWith('menu.');
      const equipment = path === 'equipment.groups';
      const errors = settingsFieldErrors(path, value, getValue(source.data, path),
        effectiveChanges.timezone ?? source.siteConfig.timezone);
      const first = Object.values(errors)[0];
      if (first) throw new StudioError(400, first);
      if (!menu && !equipment && path !== 'groups' && path !== 'friend.groups') continue;
      const childKey = menu ? 'menus' : path === 'groups' ? 'links' : 'items';
      const previous = entryAddresses(getValue(source.data, path), childKey, equipment);
      for (const address of entryAddresses(value, childKey, equipment)) {
        const error = entryAddressError(address, menu || equipment);
        if (!error) continue;
        const existing = previous.indexOf(address);
        if (existing < 0) throw new StudioError(400, error);
        previous.splice(existing, 1);
      }
    }
    const images = addedSettingsImages(changes, source.data);
    const mapped = Object.fromEntries(Object.entries(changes).map(([path, value]) => [source.mapPath(path), value]));
    // Only update generated banner text. Respect custom HTML and language overrides.
    if (id === 'site' && !source.localization && getValue(source.data, 'extra.top.banner_left.follow_site_info') === true) {
      const title = String(source.data.title ?? '');
      const description = String(source.data.description ?? '');
      const current = siteBanner(title, description);
      const next = siteBanner(String(changes.title ?? title), String(changes.description ?? description));
      for (const key of ['title_big', 'title_small'] as const) {
        const path = 'extra.top.banner_left.' + key;
        if (next[key] !== current[key] && getValue(source.data, path) === current[key]) mapped[path] = next[key];
      }
    }
    // Keep existing tables, comments and unedited sections when only one setting changes.
    let promotionToCheck: Promotion | undefined;
    if (id === 'promotion' && mapped.shortlinks) {
      const settings = mapped.shortlinks as StoredPromotion;
      const current = source.data.shortlinks as StoredPromotion | undefined;
      let next: Promotion;
      const config = await this.repository.read('config.toml');
      const baseUrl = config && parse(config.text).base_url;
      try {
        // Resolve legacy modes before validating, including fields omitted by a partial update.
        next = promotionSettings({ ...current, ...settings });
        validatePromotion(next, typeof baseUrl === 'string' ? baseUrl : undefined);
      } catch (error) {
        throw new StudioError(400, error instanceof Error ? error.message : '推广设置无效');
      }
      const codes = new Set(next.links.map(link => link.code));
      if (current?.links?.some(link => !codes.has(link.code))) {
        throw new StudioError(400, '已保存的短码不能更改或移除，请停用对应短链');
      }
      promotionToCheck = next;
      delete mapped.shortlinks;
      // Only write link-level modes. Leave any old site records and comments untouched.
      for (const key of Object.keys(next) as (keyof Promotion)[]) {
        if (Object.hasOwn(settings, key)) mapped['shortlinks.' + key] = next[key];
      }
      if (settings.sites && !settings.links) mapped['shortlinks.links'] = next.links;
    }
    if (id === 'social') prepareSocialChanges(source.data, mapped);
    if (Object.hasOwn(mapped, 'extra.site.author.same_as') && Array.isArray(getValue(source.data, 'extra.social.links'))) {
      throw new StudioError(400, '请在社交媒体中管理作者本人主页。');
    }
    let pinnedThemeVersion: string | null | undefined;
    let packages: RepositoryWrite[] = [];
    let dependencyHint: string | undefined;
    let original = source.file?.text ?? '';
    const isTheme = id === 'theme' || id === 'appearance';
    const selecting = isTheme && [channelPath, pinPath, versionPath].some(path => Object.hasOwn(changes, path));
    const retrying = isTheme && saveMode === 'branch' && typeof retryPackage === 'string';
    const site = selecting || retrying ? await readThemePackage(this.repository) : null;
    if (retrying && (!site || await revisionOf(JSON.stringify([site.file.text, site.lockFile?.text ?? null])) !== retryPackage)) {
      throw new StudioError(409, '文件已更新，请重新加载并合并修改');
    }
    if (selecting) {
      pinnedThemeVersion = await themePin(source.data, changes, this.themeFetch);
      if (site) {
        const channel = themeChannel(changes[channelPath] ?? getValue(source.data, channelPath));
        const target = pinnedThemeVersion ?? await resolveThemeVersion(channel, this.themeFetch);
        const writes = await themePackageWrites(site, target, this.themeFetch);
        if (writes === null) dependencyHint = dependencyResolutionHint(site);
        else packages = writes;
      }
      if (pinnedThemeVersion) mapped[versionPath] = pinnedThemeVersion;
      else {
        delete mapped[versionPath];
        original = removeTomlFields(original, [versionPath]);
      }
    }
    let text: string | null;
    if (source.path.endsWith('.json')) {
      const friends = original ? JSON.parse(original) : {};
      if (resetFields.length && source.localization?.shadowed) {
        throw new StudioError(400, 'public 和 static 目录里都有此语言的友链。请先合并两份清单，再恢复继承。');
      }
      if (resetFields.length && Object.keys(friends).some(key => key !== 'groups')) {
        throw new StudioError(400, '此语言的友链文件还包含自定义字段，无法安全移除文件来恢复继承。');
      }
      // The theme selects the language file by existence, even when its groups are empty.
      const removeLocale = source.localization && (resetFields.length || (!source.file && !Object.keys(mapped).length));
      text = removeLocale ? null : JSON.stringify({ ...friends, ...mapped }, null, 2) + '\n';
    } else {
      const withoutOverrides = removeTomlFields(original, resetFields.map(source.mapPath));
      text = patchToml(withoutOverrides, mapped);
    }
    if (site && saveMode === 'branch') {
      for (const file of [site.file, site.lockFile]) {
        if (file && !packages.some(entry => entry.path === file.path)) packages.push({ path: file.path, text: file.text, expectedRevision: file.revision });
      }
    }
    const saved = await saveBatch(this.repository, [{ path: source.path, text, expectedRevision: source.file?.revision ?? null }, ...packages], async current => {
      await source.guard?.(current);
      // A different tab can remove a selected image before the settings are saved.
      for (const [path, imageField] of images) {
        if (!await current.readMedia(path)) {
          throw new StudioError(409, '找不到图片“{path}”。请重新选择或上传图片后再保存。', { path, imageField });
        }
      }
      if (promotionToCheck) {
        const previous = promotionSettings(source.data.shortlinks as StoredPromotion);
        await checkPromotionAddresses(current, promotionToCheck, previous);
      }
      if (id === 'taxonomies') await guardTermRemoval(current, source.data, effectiveChanges, language);
      if (selecting || retrying) await checkPackageRevision(current, site);
    }, saveMode);
    const themeBranchRevision = saved.branchPending && site ? await revisionOf(JSON.stringify(
      ['package.json', 'package-lock.json'].map(path => packages.find(entry => entry.path === path)?.text ?? null),
    )) : undefined;
    return { ...saved, dependencyHint, themeBranchRevision, ...(pinnedThemeVersion !== undefined && { pinnedThemeVersion }), revision: await source.revisionAfter(saved.revision) };
  }
  async languages(repository = this.repository) {
    const file = await repository.read('config.toml');
    return contentLanguages(file ? parse(file.text) : {});
  }
  async list(scope: 'library' | 'navigation' = 'library'): Promise<ArticleSummary[]> {
    // Timeline and custom sections can be public without being editable in the library.
    const [files, configFile] = await Promise.all([
      scope === 'navigation' && this.repository.listContentForValidation
        ? this.repository.listContentForValidation()
        : listRepositoryText(this.repository),
      this.repository.read('config.toml'),
    ]);
    const config = configFile ? asJson(parse(configFile.text)) as Record<string, Json> : {};
    const context = createContentSummaryContext(config);
    // Timer tasks (not microtasks) let the native WebView handle input and paint.
    let sliceStarted = performance.now(), sliceItems = 0;
    const shouldYield = () => ++sliceItems >= 32 || performance.now() - sliceStarted >= 8;
    const yieldToUI = async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      sliceStarted = performance.now(); sliceItems = 0;
    };
    // Parse lazily so timer slices still cover document parsing, not only projection.
    const facts = function* () { for (const file of files) yield readContentSummaryFacts(file); };
    const steps = contentSummarySteps(facts(), context);
    let step = steps.next();
    while (!step.done) {
      if (shouldYield()) await yieldToUI();
      step = steps.next();
    }
    return step.value;
  }
  async document(path: string): Promise<Article> {
    documentPath(path);
    const file = await this.repository.read(path);
    if (!file) throw new StudioError(404, '未找到文章');
    const doc = splitDocument(file.text);
    const metadata = asJson(formDocumentMetadata(doc.header, doc.metadata)) as Record<string, Json>;
    const article: Article = { ...file, body: doc.body, metadata };
    if (!isArticlePath(path) && !path.startsWith('content/pages/')) return article;
    try {
      const source = await this.repository.readHeadingAliases?.();
      if (!source) return article;
      const mappings = JSON.parse(source.text);
      if (!mappings || typeof mappings !== 'object' || Array.isArray(mappings)) throw new Error();
      // Return only this language version's bookmarks, including any previous URLs.
      const { publicPath } = pageLink(path, metadata, await this.languages());
      const previous = stringValues(metadata.aliases).map(aliasPath);
      for (const address of [publicPath, ...previous]) {
        if (!address || !Object.hasOwn(mappings, address)) continue;
        const entries = mappings[address];
        if (!entries || typeof entries !== 'object' || Array.isArray(entries)
          || Object.values(entries).some(id => typeof id !== 'string' || !id)) throw new Error();
        if (!Object.keys(entries).length) continue;
        article.headingAliases ??= {};
        article.headingAliases[address] = entries;
      }
    } catch {
      // Invalid compatibility data must not block editing the source document.
      article.headingAliases = null;
    }
    return article;
  }
  async reviewTopics(path: string, topics: string[]) {
    documentPath(path);
    const ids = topicIds(path, { extra: { topics } });
    return (await publicationTopics(this.repository, path, ids)).topics;
  }
  async saveDocument(
    path: string, changes: unknown, body: string, revision: string | null,
    saveMode?: unknown, newTerms?: unknown, approvedTopics?: unknown,
    retryTopics?: Record<string, string>, persist: typeof saveBatch = saveBatch,
  ) {
    validateSaveMode(this.repository, saveMode);
    documentPath(path); validateChanges(changes, documentFields);
    if (typeof body !== 'string') throw new StudioError(400, '正文必须是文本');
    const current = await this.repository.read(path);
    if (current && !revision) {
      const destination = articleBundle(path);
      if (destination) {
        const { year, folder } = destination;
        throw new StudioError(409, articleFolderOccupied, { year, folder });
      }
    }
    if ((current?.revision ?? null) !== (revision || null)) throw new StudioError(409, '文件已更新，请重新加载并合并修改');
    const isCollectionPage = path.startsWith('content/collections/');
    const needsParent = !current && isCollectionPage
      && !/^content\/collections\/_index(?:\.[A-Za-z0-9-]+)?\.md$/.test(path);
    if (needsParent) {
      const languages = await this.languages();
      const parentExists = await hasCollectionParent(this.repository, path, languages);
      if (!parentExists) throw new StudioError(400, '请先创建上级专栏或合集');
    }
    const isSection = /\/_index(?:\.[^.]+)?\.md$/.test(path);
    const storedPath = current && isArticlePath(path) ? splitDocument(current.text).metadata.path : undefined;
    const bundle = articleBundle(path, storedPath);
    if (bundle && (changes.path !== undefined || (changes.slug !== undefined && !path.endsWith('/index.md')))) {
      throw new StudioError(400, '不允许修改字段：{path}', { path: changes.path !== undefined ? 'path' : 'slug' });
    }
    if (!bundle && changes.slug !== undefined) {
      if (!current || !isCollectionPage) {
        throw new StudioError(400, '不允许修改字段：{path}', { path: 'slug' });
      }
      const slug = String(changes.slug);
      if (slug !== slug.trim() || slug === '.' || slug === '..' || /[\\/<>:"|?*#%\u0000-\u001f]/.test(slug)) {
        throw new StudioError(400, '请输入单个有效的网址标识，例如 first-song');
      }
    }
    const isThread = path.startsWith('content/threads/') && !isSection;
    const isTopic = path.startsWith('content/topics/') && !isSection;
    const threadTaxonomies = isThread ? await prepareThreadTaxonomies(this.repository, path, current, changes) : !isTopic ? await prepareLocalizedTaxonomies(this.repository, path, current, changes) : undefined;
    const contentChanges = isTopic ? await topicChanges(this.repository, path, current, changes, this.now()) : threadTaxonomies?.changes ?? changes;
    const effectiveChanges = translationReviewChanges(current?.text, contentChanges, body);
    if (isThread) {
      Object.assign(effectiveChanges, threadRouteChanges(path, current?.text, contentChanges, await this.languages()));
      delete effectiveChanges.aliases;
      delete effectiveChanges['extra.comment_path'];
    }
    const now = this.now().toISOString();
    const defaults = { draft: true, ...(path.startsWith('content/pages/') ? { layout: 'empty', 'extra.type': 'page' } : {}), ...(isSection && path.startsWith('content/collections/') ? { 'extra.cover': '/img/default-cover.svg', 'extra.tags': [] } : {}), ...(isSection ? {} : { date: now, ...(isTopic ? {} : threadTaxonomies?.defaults ?? { 'taxonomies.tags': [], 'taxonomies.categories': [] }) }) };
    let base = threadTaxonomies?.base ?? current?.text ?? `+++\n${patchToml('', defaults)}+++\n`;
    if (isThread && current) {
      const document = splitDocument(base);
      base = base.slice(0, document.start) + removeTomlFields(document.header, ['aliases', 'extra.comment_path', 'extra.thread_root', 'extra.reply_to']) + base.slice(document.end);
    }
    // Only the collection editor uses an empty slug to remove the override.
    const documentChanges = isCollectionPage && effectiveChanges.slug === ''
      ? { ...effectiveChanges, slug: null }
      : effectiveChanges;
    let text = updateDocument(base, documentChanges, body);
    const { metadata, header, start, end } = splitDocument(text);
    if (!isThread && !isTopic && (typeof metadata.title !== 'string' || !metadata.title.trim())) {
      throw new StudioError(400, '请填写标题');
    }
    let articleDate: string | undefined;
    let articlePath: string | undefined;
    let routes: Awaited<ReturnType<typeof articleRoutes>> | undefined;
    if (isArticlePath(path)) {
      const updates: Record<string, string> = {};
      const storedDate = metadata.date instanceof Date ? metadata.date.toISOString() : metadata.date;
      if (typeof effectiveChanges.date === 'string' && effectiveChanges.date) {
        articleDate = effectiveChanges.date;
      } else if (!current || typeof storedDate !== 'string' || !dateParts(storedDate)) {
        // Ordinary edits and branch retries must preserve an existing publication date.
        articleDate = now;
        updates.date = now;
        metadata.date = now;
      }
      if (bundle && (!current || effectiveChanges.slug !== undefined)) {
        routes = await articleRoutes(this.repository, path, metadata.slug, await this.languages());
        articlePath = routes.path;
        updates.path = routes.path;
        if (routes.slug) updates.slug = routes.slug;
      } else if (!current && (metadata.path === undefined || (typeof metadata.path === 'string' && !metadata.path.trim()))) {
        // Legacy posts already have a public URL derived from their file location.
        const languages = await this.languages();
        const locale = translationLocation(path, languages.defaultLanguage, languages);
        const translated = locale.sourceLanguage !== languages.defaultLanguage;
        const original = translated && await this.repository.read(locale.translationKey);
        if (original) {
          const route = splitDocument(original.text).metadata.path;
          if (typeof route === 'string' && route) articlePath = locale.sourceLanguage + '/' + route.replace(/^\/+/, '');
        } else {
          const route = await generateArticlePath(this.repository, articleDate ?? String(storedDate), languages.timezone);
          articlePath = translated ? locale.sourceLanguage + '/' + route : route;
        }
        if (articlePath) updates.path = articlePath;
      }
      if (Object.keys(updates).length) {
        const originalHeader = routes && !routes.slug ? removeTomlFields(header, ['slug']) : header;
        text = text.slice(0, start) + patchToml(originalHeader, updates) + text.slice(end);
      }
    }
    const needsDate = (!isSection && !path.startsWith('content/pages/')) || ['post', 'collection-content'].includes(String(metadata.layout)) || (isSection && !!metadata.updated);
    if (needsDate && !metadata.date && (effectiveChanges.date === '' || (isSection && !!effectiveChanges.updated))) throw new StudioError(400, '这类内容需要发布时间，请选择日期后保存');
    const sections = await localeSectionWrites(this.repository, path);
    const retry = saveMode === 'branch' ? retryTopics : undefined;
    const publishTopics = !metadata.draft && (approvedTopics !== undefined || retry !== undefined);
    const topics = publishTopics
      ? await confirmedTopicWrites(this.repository, path, metadata, approvedTopics ?? [], retry)
      : { entries: [], branchFiles: [] };
    const document = { path, text, expectedRevision: revision || null };
    const changingAddress = isArticlePath(path) && (current
      ? effectiveChanges.path !== undefined || effectiveChanges.slug !== undefined
      : typeof effectiveChanges.path === 'string' && !!effectiveChanges.path.trim());
    const checkPageRoute = (isCollectionPage || path.startsWith('content/pages/'))
      && (!current || effectiveChanges.path !== undefined || effectiveChanges.slug !== undefined);
    const pageRoutes = checkPageRoute ? await preparePageAddresses(this.repository, document) : undefined;
    const checkAddresses = changingAddress
      ? await preserveArticleAddresses(this.repository, [document, ...(routes?.entries ?? [])])
      : undefined;
    const documents = [document, ...sections.entries, ...topics.entries];
    const terms = await prepareDocumentTerms(this.repository, [...documents, ...topics.branchFiles], newTerms, saveMode === 'branch');
    const saved = await persist(this.repository, [...documents, ...(routes?.entries ?? []), ...(pageRoutes?.entries ?? []), ...terms.entries], async repository => {
      await terms.guard?.(repository);
      await sections.guard(repository);
      await routes?.guard(repository);
      await checkAddresses?.(repository);
      await pageRoutes?.guard(repository);
      const configFile = await repository.read('config.toml');
      const config = configFile ? parse(configFile.text) : {};
      // Recheck under the write lock in case the parent disappeared after preflight.
      if (needsParent) {
        const parentExists = await hasCollectionParent(repository, path, threadLanguages(config));
        if (!parentExists) throw new StudioError(409, '上级内容已更新，请重新加载后保存');
      }
      validateLocalizedTaxonomies(path, text, config);
      if (isThread) {
        validateThreadTaxonomies(path, text, config);
        await threadWriteGuard(path, text)(repository);
      }
      if (publishTopics) {
        await confirmedTopicWrites(repository, path, metadata, approvedTopics ?? [], retry);
        for (const topic of topics.entries) await validateContentRelations(repository, topic.path, topic.text);
      }
      await validateContentRelations(repository, path, document.text);
    }, saveMode, [...terms.branchFiles, ...topics.branchFiles]);
    const pendingTopics: Record<string, string> = {};
    if (saved.branchPending) {
      for (const topic of [...topics.entries, ...topics.branchFiles]) {
        if (topic.text !== null) pendingTopics[topic.path] = await revisionOf(topic.text);
      }
    }
    return {
      ...saved,
      ...(Object.keys(pendingTopics).length && { pendingTopics }),
      ...((changingAddress || checkPageRoute) && !saved.branchPending && {
        aliases: readContentSummaryFacts(document).fields?.aliases ?? [],
      }),
      ...(articleDate && { articleDate }),
      ...(articlePath && { articlePath }),
      ...(routes?.slug && { articleSlug: routes.slug }),
    };
  }
  async documentVersions(path: string, repository = this.repository): Promise<DocumentVersion[]> {
    documentPath(path);
    const config = await this.languages(repository);
    if (config.languages.some(language => !/^[A-Za-z0-9-]+$/.test(language))) throw new StudioError(400, '内容语言代码无效，请检查站点语言配置。');
    const versions = await Promise.all(config.languages.map(async language => {
      const candidate = translationLocation(path, language, config).path;
      const file = await repository.read(candidate);
      return file && { path: candidate, language, revision: file.revision };
    }));
    return versions.filter((version): version is DocumentVersion => version !== null);
  }
  async removeDocumentVersions(path: string, revisions: unknown) {
    const versions = await this.documentVersions(path);
    const conflict = () => new StudioError(409, '语言版本已变化，请重新打开删除窗口。');
    if (!revisions || typeof revisions !== 'object' || Array.isArray(revisions)
      || !Object.hasOwn(revisions, path) || !versions.some(version => version.path === path)) throw conflict();
    const matches = (current: DocumentVersion[]) => current.length === Object.keys(revisions).length
      && current.every(version => (revisions as Record<string, unknown>)[version.path] === version.revision);
    if (!matches(versions)) throw conflict();
    const paths = new Set(versions.map(version => version.path));
    return this.repository.writeBatch(versions.map(version => ({
      path: version.path, text: null, expectedRevision: version.revision,
    })), async repository => {
      // A new translation invalidates the preview even if all selected revisions still match.
      if (!matches(await this.documentVersions(path, repository))) throw conflict();
      await validateContentRelations(repository, path, null, paths);
    });
  }
  async removeDocument(path: string, revision: string) {
    documentPath(path);
    return this.repository.write(path, null, revision, repository => validateContentRelations(repository, path, null));
  }
}
