import { useStudioPrompt } from './design/Prompt';
import { isAccentColor } from '../../../../packages/theme/src/lib/accent';
import { StatusBadge, type StatusLabel } from './design/StatusBadge';
import { ContentGroupSummary } from './ContentGroup';
import { Action, SettingsSection, SwitchField } from './design/Controls';
import { SectionNav, scrollInSection } from './SectionNav';
import { usePageSection } from '../page-sections';
import { NavigationRefresh, PageActionHost, PageActions } from '../navigation-refresh';
import type { ReactNode } from 'react';
import { Toast } from './Toast';
import { ErrorNotice } from './ErrorNotice';
import { GitFailure } from '../../platform/GitFailure';
import { isMergeConflict, WorkspaceMerge } from '../../platform/WorkspaceMerge';
import Modal from './Modal';
import type { WorkspaceStatus } from '../../shared/workspace';
import SaveButton from './SaveButton';
import PageBackButton, { type PageBackAction } from './PageBackButton';
import { branchForRevision, documentOwner, rememberBranch, saveContext, saveModeLabel } from '../save-preferences';
import type { SaveMode } from '../../shared/save';
import type { Choice } from '../../shared/choices';
import { localizedPostChoices } from '../recommendations';
import { isPublishedContent } from '../thread-detail';
import { navigationMenus, type NavigationMenu } from '../../../../packages/theme/src/lib/navigation';
import { subscriptionChannelsPath, subscriptionPromptPath } from '../../shared/page-settings';
import {
  geoRecommendationsPath,
  homeThreadFields,
  homeThreadLimitError,
  legacyAuthorProfiles,
  threadLengthPath,
  threadPrefixPath,
  threadTitleError,
  affectedThreadTitles,
} from '../../shared/settings';
import {
  automaticThreadTitle,
  defaultThreadTitleLength,
  limitThreadText,
  threadSummaryLength,
  usesEnglishWords,
} from '../../../../packages/theme/src/lib/feed-config';
import type { ArticleSummary, ContentLanguages, Field, Json, SaveResult, Settings } from '../../shared/types';
import {
  api,
  apiTransportGeneration,
  authenticationEpoch,
  errorMessage,
  identityEpoch,
  session,
} from '../api';
import { siteAddressIssue, siteTimezoneIssue } from '../../core/site-settings';
import { isPublicRoot } from '../../shared/site-address.mjs';
import { aboutWidgets, analyticsScriptError, analyticsScriptPath, fieldChoices, fieldControl, settingsFieldErrors } from '../../shared/form-fields';
import { fieldValidation, formContext } from '../form-context';
import { languageName, locale, t, type Message } from '../i18n';
import { invalidateMediaImages, invalidateMediaListing } from '../media-store';
import { classes } from '../ui';
import { isRevisionConflict, useApiState, subscribeConnection } from '../api';
import { useTranslation, subscribeLocale } from '../i18n';
import { useContext, useRef, useState, useLayoutEffect, Fragment } from 'react';
import FormField from './FormField';
import PromotionSettings from './PromotionSettings';
import { promotionSettings, type Promotion } from '../../../../packages/theme/src/lib/promotion';
import LoadingState from './LoadingState';
import ValueEditor from './ValueEditor';
import RecommendationField from './RecommendationField';
import SocialLinksField from './SocialLinksField';
import GeoOnlineLinks from './GeoOnlineLinks';
import type { ThemeUpdateCheck, ThemeUpdateResult } from '../../shared/theme-update';
import { notifyWorkspaceChanged } from '../workspace-events';
type Props = {
  group: string;
  onNavigate?(group: string, field?: string): void;
  focusField?: React.RefObject<string>;
  focusAfterSwitch?: React.RefObject<'language' | 'group' | null>;
  onBackAction?(action: PageBackAction | null): void;
  embedded?: boolean;
  contentDirty?: boolean;
  singleGroup?: boolean;
  legacyShortcode?: boolean;
  groupLabel?: string;
  language?: string;
  initialMode?: SaveMode;
  languages?: ContentLanguages;
  headingControl?: ReactNode;
  discardHint?: ReactNode;
  onDirty?(value: boolean): void;
  onExit?(): void;
  onSaved?(): void;
  onChangeLanguage?(language: string, mode: SaveMode, receipt?: Message): void;
  onDefaultLanguageChanged?(): void;
};
const themeFields = ['extra.theme.channel', 'extra.theme.pinned', 'extra.theme.version'];
const threadTitleGroup = {
  title: '动态订阅标题',
  paths: [threadPrefixPath, threadLengthPath],
};
const subscriptionFeedGroup = {
  title: 'RSS 和 Atom 输出设置',
  paths: ['generate_feeds', 'extra.feed.full_content_in_feed', subscriptionPromptPath, ...threadTitleGroup.paths],
};
// A pair of cards shares one place in the layout. Put its switch by the first field.
const aboutWidgetFields: Record<string, { widget: string; label: string }> = {
  'extra.about.hello': { widget: 'hello-about', label: '显示问候语' },
  'extra.about.content': { widget: 'content-idea', label: '显示个人介绍和创作方向' },
  'extra.about.careers': { widget: 'author-career', label: '显示职业与技能' },
  'extra.about.map': { widget: 'statistics-map', label: '显示统计与个人信息' },
  'extra.about.photos': { widget: 'personalities-photo', label: '显示性格与照片' },
  'extra.about.hobbies': { widget: 'hobby', label: '显示兴趣爱好' },
  'extra.about.like': { widget: 'like-music', label: '显示关注和音乐偏好' },
  'extra.about.textarea_left': { widget: 'textarea', label: '显示文字卡片' },
};

function sitePathKey(path: string) {
  const withoutSuffix = path.split(/[?#]/, 1)[0].replace(/^\/+|\/+$/g, '');
  try {
    return decodeURI(withoutSuffix);
  } catch {
    return withoutSuffix;
  }
}

function aboutOrderWithHidden(visible: Json[], previous: Json[]) {
  const order = [...visible];
  // The editor owns the visible order. Insert hidden cards before their old neighbors,
  // starting at the end so consecutive hidden cards retain their relative positions.
  for (let index = previous.length - 1; index >= 0; index--) {
    const widget = previous[index];
    if (order.includes(widget)) continue;
    const neighbor = order.indexOf(previous[index + 1]);
    order.splice(neighbor < 0 ? order.length : neighbor, 0, widget);
  }
  return order;
}

function previewMenus(entries: Json[]): NavigationMenu[] {
  return entries.flatMap(entry => {
    if (!entry || Array.isArray(entry) || typeof entry !== 'object') return [];
    return [{
      name: typeof entry.name === 'string' ? entry.name : '',
      href: typeof entry.href === 'string' ? entry.href : undefined,
      menus: Array.isArray(entry.menus) ? previewMenus(entry.menus) : undefined,
    }];
  });
}

export default function SettingsView(props: Props) {
  const pageActionHost = useContext(PageActionHost);
  useApiState();
  useTranslation();
  const { prompt, showPrompt } = useStudioPrompt();
  const [initial] = useState(() => ({
    identityEpoch: identityEpoch.value,
    transport: apiTransportGeneration.value,
    identity: session.value
      ? {
          id: session.value.identity.id,
          method: session.value.identity.method,
        }
      : null,
    group: props.group,
    language: props.language,
  }));
  const {
    identityEpoch: initialIdentityEpoch,
    transport: initialTransportGeneration,
    identity: initialIdentity,
    group: initialGroup,
    language: initialLanguage,
  } = initial;
  const mountedProps = useRef(props);
  const runtime = useRef({
    alive: true,
    observedAuthenticationEpoch: authenticationEpoch.value,
    requestId: 0,
    mainPending: false,
    relationsRequestId: 0,
    relationsRefreshPending: false,
    relationsAuthenticationEpoch: authenticationEpoch.value,
    activeSave: null as {
      authentication: number;
      initiated: boolean;
    } | null,
    themeBranchRevision: undefined as string | undefined,
  }).current;
  const [snapshot, setSnapshot] = useState(() => ({
    retired: initialIdentity === null,
    mainNeedsReload: false,
    relationsNeedsRetry: false,
    unknownSaveObligation: false,
    ready: false,
    busy: false,
    error: '' as Message,
    message: '' as Message,
    saved: false,
    themeCheck: null as ThemeUpdateCheck | null,
    themeOperation: null as 'check' | 'apply' | null,
    dependencyHint: '',
    themeLog: [] as Message[],
    themeStage: '' as Message,
    showThemeLog: false,
    pendingThemeCommit: '',
    saveMode: props.initialMode ?? (saveContext.value.defaultMode as SaveMode),
    branchPending: false,
    savedBranch: '',
    settings: null as Settings | null,
    values: {} as Record<string, Json>,
    baseline: {} as Record<string, Json>,
    unresolvedItems: [] as ArticleSummary[],
    postItems: [] as ArticleSummary[],
    onlineItems: [] as ArticleSummary[],
    links: [] as Choice[],
    knownPaths: new Set<string>(),
    unavailablePaths: new Set<string>(),
    relationsLoading: false,
    relationsError: '' as Message,
    overrideModes: {} as Record<string, boolean>,
    previousOverrides: {} as Record<string, Json>,
    pendingLanguage: '',
  }));
  const live = useRef(snapshot);
  // A floating receipt outlives the hidden settings pane unless we clear it on tab changes.
  useLayoutEffect(() => {
    if (props.embedded && pageActionHost === null && snapshot.message) update({ message: '' });
  }, [props.embedded, pageActionHost, snapshot.message]);
  const editPosition = useRef<{ field: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const position = editPosition.current;
    if (!position) return;
    editPosition.current = null;
    // Measure after onDirty also updates the parent editor's language hint.
    queueMicrotask(() => {
      if (document.activeElement !== position.field) return;
      const shift = position.field.getBoundingClientRect().top - position.top;
      if (Math.abs(shift) >= 1) window.scrollBy({ top: shift, behavior: 'instant' });
    });
  }, [snapshot.values, snapshot.busy]);
  function update(patch: Partial<typeof snapshot>) {
    if (live.current.ready && (patch.values || patch.busy !== undefined)) {
      const field = document.activeElement;
      if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) &&
          field.closest('.settings-page') && !field.closest('dialog')) {
        editPosition.current = { field, top: field.getBoundingClientRect().top };
      }
    }
    const next = {
      ...live.current,
      ...patch,
    };
    if (patch.values && !patch.message && !next.busy && !next.branchPending) next.message = '';
    if (patch.values && typeof next.error === 'object' && next.error.params?.imageField) next.error = '';
    if (patch.values || patch.busy || !next.message) next.saved = false;
    live.current = next;
    setSnapshot(next);
  }
  const derived = {
    get unresolved() {
      return live.current.unresolvedItems.map((item) => `${item.title}: ${t(item.linkWarning)}`);
    },
    get posts(): Choice[] {
      if (initialGroup === 'recommendations') {
        const today = String(live.current.values['post.today_recommend.post_path'] || '');
        const choices = localizedPostChoices(live.current.postItems, recommendationLanguage, props.languages?.timezone);
        const options = choices.options(today);
        if (today && !choices.resolve(today)) options.unshift({ value: today, label: today });
        return options;
      }
      return live.current.postItems.map((item) => ({
        value: item.path.replace(/^content\//, ''),
        label: `${item.title} (${t('文件位置')}：${item.path.replace(/^content\//, '')})`,
      }));
    },
    get siteLinks() {
      const languages = props.languages;
      const homes = (languages?.languages ?? ['']).map(language => {
        const value = !language || language === languages?.defaultLanguage ? '/' : '/' + language + '/';
        return { value, label: t('首页') + ' (' + value + ')' };
      });
      const links: Choice[] = [...homes, ...live.current.links.filter(item => !homes.some(home => home.value === item.value))];
      // Show the same name as the reader menu, but keep the source title and aliases searchable.
      for (const { name, href } of live.current.settings?.activityNavigation ?? []) {
        const index = links.findIndex(item => item.value === href);
        const label = name + ' (' + href + ')';
        if (index < 0) {
          links.push({ value: href, label });
        } else {
          const source = links[index];
          links[index] = { ...source, label, searchTerms: [source.label, ...(source.searchTerms ?? [])] };
        }
      }
      return links;
    },
    get fieldGroups() {
      const fields = (live.current.settings?.fields || []).filter(field => !field.path.endsWith('.social.labels'));
      const definitions = groupDefinitions[initialGroup] || [];
      const used = new Set<string>(),
        groups: {
          title: string;
          fields: Field[];
        }[] = [];
      for (const definition of definitions) {
        const members = definition.paths.flatMap((path) => {
          const field = fields.find((field) => field.path === path);
          return field ? [field] : [];
        });
        if (!members.length) continue;
        members.forEach((field) => used.add(field.path));
        groups.push({
          title: definition.title,
          fields: members,
        });
      }
      const remaining = fields.filter((field) => !used.has(field.path));
      if (remaining.length)
        groups.push({
          title: '',
          fields: remaining,
        });
      return groups;
    },
    get localization() {
      return live.current.settings?.localization;
    },
    get resetFields() {
      return derived.localization?.overrides.filter((path) => !isOverridden(path)) ?? [];
    },
    get changes() {
      return Object.fromEntries(
        Object.entries(live.current.values).filter(([key, value]) => {
          if (derived.localization) {
            if (!isOverridden(key)) return false;
            if (!derived.localization.overrides.includes(key)) return true;
          }
          return JSON.stringify(value) !== JSON.stringify(live.current.baseline[key]);
        }),
      );
    },
    get dirty() {
      return derived.resetFields.length > 0 || Object.keys(derived.changes).length > 0;
    },
    get themeDirty() {
      return themeFields.some((path) => Object.hasOwn(derived.changes, path));
    },
  };
  const query = new URLSearchParams();
  if (initialLanguage) query.set('language', initialLanguage);
  if (props.legacyShortcode) query.set('legacyShortcode', '1');
  const parameters = query.toString();
  const endpoint = `/settings/${initialGroup}${parameters ? '?' + parameters : ''}`;
  const [owner] = useState(() => initialIdentity ? documentOwner(initialIdentity) : '');
  const storageKey = `studio-settings:${owner}:${initialGroup === 'theme' ? 'appearance' : initialGroup}:${initialLanguage || 'default'}`;
  const widgetPositionsKey = `studio-about-order:${owner}:${initialLanguage || 'default'}`;
  function ownsInstance() {
    return (
      runtime.alive &&
      !live.current.retired &&
      initialIdentity !== null &&
      session.value !== null &&
      identityEpoch.value === initialIdentityEpoch &&
      apiTransportGeneration.value === initialTransportGeneration &&
      mountedProps.current.group === initialGroup &&
      mountedProps.current.language === initialLanguage
    );
  }
  function reconcileBoundary() {
    if (!runtime.alive || live.current.retired) return;
    const owns = ownsInstance(),
      authentication = authenticationEpoch.value;
    if (owns && authentication === runtime.observedAuthenticationEpoch) return;
    // Revoke tokens before publishing reactive state or notifying parents.
    runtime.observedAuthenticationEpoch = authentication;
    runtime.requestId++;
    runtime.relationsRequestId++;
    const abandonedMain = runtime.mainPending;
    runtime.mainPending = false;
    if (!owns) update({ retired: true });
    update({
      dependencyHint: '',
      showThemeLog: false,
      pendingThemeCommit: '',
    });
    if (abandonedMain) update({ mainNeedsReload: true });
    if (live.current.relationsLoading) update({ relationsNeedsRetry: true });
    update({
      relationsLoading: false,
      themeCheck: null,
    });
    if (runtime.activeSave?.initiated) update({ unknownSaveObligation: true });
  }
  function canInteract() {
    reconcileBoundary();
    return ownsInstance();
  }
  function exit() {
    reconcileBoundary();
    if (runtime.alive) props.onExit?.();
  }
  const promotionForm = useRef<{ reportValidity(): boolean }>(null);
  const settingsHeading = useRef<HTMLDivElement>(null);
  const settingsCard = useRef<HTMLDivElement>(null);
  const buttonBeforeSave = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (snapshot.busy) return;
    const button = buttonBeforeSave.current;
    buttonBeforeSave.current = null;
    if (button?.isConnected && !button.disabled && document.activeElement === document.body) {
      button.focus({ preventScroll: true });
    }
  }, [snapshot.busy]);
  const retryButton = useRef<HTMLButtonElement>(null);
  const reviewHeading = useRef<HTMLElement>(null);
  const focusAfterReload = useRef(false);
  useLayoutEffect(() => {
    const switched = props.focusAfterSwitch?.current;
    if (!switched && !focusAfterReload.current) return;
    if (!snapshot.ready) {
      if (document.activeElement === document.body) retryButton.current?.focus();
      return;
    }
    if (props.focusAfterSwitch) props.focusAfterSwitch.current = null;
    focusAfterReload.current = false;
    if (document.activeElement !== document.body) return;
    const heading = settingsHeading.current;
    const currentSection = '.section-nav button[aria-current="true"]';
    let target: HTMLElement | null = reviewHeading.current ?? heading;
    if (switched === 'language') {
      target = heading?.querySelector<HTMLElement>(
        '.settings-languages button[aria-pressed="true"], .settings-languages select',
      ) ?? heading;
    } else if (switched === 'group') {
      target = heading?.querySelector<HTMLElement>(currentSection) ?? heading;
    } else if (!reviewHeading.current) {
      // Embedded settings can have a hidden heading and group tabs outside the form.
      const group = heading?.closest('.template-settings-layout') ?? heading;
      target = settingsCard.current?.querySelector<HTMLElement>(currentSection)
        ?? group?.querySelector<HTMLElement>(currentSection)
        ?? settingsCard.current;
    }
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: switched || reviewHeading.current ? 'nearest' : 'center' });
  }, [snapshot.ready, snapshot.error, props.focusAfterSwitch]);
  const [selectedSection, selectSection] = usePageSection('settings:' + initialGroup);
  const isGeo = initialGroup === 'geo';
  const recommendationLanguage = initialGroup === 'recommendations' || isGeo
    ? initialLanguage || props.languages?.defaultLanguage
    : undefined;
  const imageField = typeof snapshot.error === 'object' ? snapshot.error.params?.imageField : undefined;
  useLayoutEffect(() => {
    const name = typeof imageField === 'string' ? imageField : props.focusField?.current;
    if (!name || !snapshot.settings) return;
    if (imageField) {
      invalidateMediaListing();
      invalidateMediaImages();
    }
    showFieldSection(name);
    setRevealField({ name });
    const frame = requestAnimationFrame(() => {
      if (!imageField && props.focusField?.current !== name) return;
      const entry = imageField ? name.slice(0, name.lastIndexOf('.')) : name.replace(/\.(?:href|url)$/, '');
      const input = document.getElementById('field-' + name)
        ?? document.querySelector<HTMLElement>(`.settings-page [name="${CSS.escape(name)}"]`)
        ?? document.querySelector<HTMLElement>(`.settings-page [data-edit-entry="${CSS.escape(entry)}"]`);
      if (!input) return;
      if (props.focusField?.current === name) props.focusField.current = '';
      input.focus({ preventScroll: true });
      input.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [snapshot.settings, props.focusField, imageField]);
  const previousGeoPicks = useRef<Json[] | undefined>(undefined);
  const widgetOrder = useRef<Json[]>([]);
  function navigationPreview() {
    const defaults = snapshot.settings?.activityNavigation;
    const configured = snapshot.values['menu.nav_menu'];
    if (!defaults?.length || !Array.isArray(configured) || !configured.length) return null;
    const manualMenus = previewMenus(configured);
    const menus = navigationMenus(manualMenus, defaults, props.languages?.languages);
    if (menus.length === manualMenus.length) return null;
    return (
      <div className="menu-order-preview full-width">
        <strong>{t('读者端顶部导航预览')}</strong>
        <ol>
          {menus.map((item, index) => (
            <li key={index}>
              {item.name || item.href || t('未命名内容')}
              {defaults.some(entry => entry === item) && <small>{t('自动加入')} {item.href}</small>}
            </li>
          ))}
        </ol>
        <p className="muted small">{t('动态功能会在第一项后补齐入口。手动添加同一链接即可指定位置，也可放进子菜单。')}</p>
      </div>
    );
  }
  function structuredControl(field: Field) {
    if (field.path === 'extra.social' && snapshot.settings) {
      return <SocialLinksField settings={snapshot.settings} values={snapshot.values} onChange={changes => {
        if (canInteract()) update({ values: { ...live.current.values, ...changes } });
      }} />;
    }
    const value = live.current.values[field.path];
    function change(next: Json) {
      if (!canInteract()) return;
      update({ values: { ...live.current.values, [field.path]: next } });
    }
    const isGeoList = field.path === geoRecommendationsPath;
    if (isGeoList || field.path === 'post.recommend_posts') {
      const config = snapshot.settings?.geo;
      const saved = snapshot.baseline[field.path];
      const ownsList = !derived.localization || derived.localization.overrides.includes(field.path);
      const hasSavedList = ownsList && Array.isArray(saved) && saved.length > 0;
      const reset = derived.resetFields.includes(field.path);
      const pendingPicks = previousGeoPicks.current;
      const canResumePicks = isGeoList && !reset && value === 'home' && Array.isArray(pendingPicks) &&
        JSON.stringify(pendingPicks) !== JSON.stringify(saved);
      const blocked = config && (!config.allow || !config.enabled);
      return (
        <div className="full-width recommendation-settings">
          {isGeoList && blocked && (
            <div className="row small notice" role="status">
              {config.allow ? t('GEO 已关闭。') : t('全站禁止抓取。')}
              {t('可预先选文，当前不会自动生成目录。')}
              {props.onNavigate && <Action tone="quiet" onClick={() => props.onNavigate?.('robots')}>{t('抓取许可')}</Action>}
            </div>
          )}
          {isGeoList && (
            <SwitchField name={field.path} label={t('单独选择 AI 索引推荐')}
              disabled={!!derived.localization && snapshot.busy}
              hint={Array.isArray(value)
                ? t('独立排序，不影响首页。留空只列最新内容。')
                : canResumePicks ? t('沿用首页手选列表。保存前重新打开此开关可继续编辑刚才的排序。') : t('沿用首页手选列表。')}
              checked={Array.isArray(value)}
              onChange={enabled => {
                if (Array.isArray(value)) previousGeoPicks.current = value;
                change(enabled ? previousGeoPicks.current ?? (Array.isArray(saved) ? saved : []) : 'home');
              }} />
          )}
          {hasSavedList && (reset || value === 'home') && (
            <div role="status" className="small notice row">
              {t('保存后会替换原来的 {count} 项独立推荐及顺序。', { count: saved.length })}
              <Action tone="quiet" disabled={!!derived.localization && snapshot.busy} onClick={() => {
                if (reset) toggleOverride(field.path);
                change(structuredClone(saved));
              }}>{t('恢复上次保存的名单和顺序')}</Action>
            </div>
          )}
          {Array.isArray(value) && !snapshot.relationsError && !snapshot.relationsNeedsRetry && (
            snapshot.relationsLoading ? <p className="muted small">{t('正在加载…')}</p> :
              <RecommendationField name={field.path} geo={isGeoList} posts={snapshot.postItems}
                paths={value.filter((path): path is string => typeof path === 'string')}
                language={recommendationLanguage} timezone={props.languages?.timezone} onChange={change} />
          )}
        </div>
      );
    }
    return (
      <div className="full-width">
        {field.hint && <p className="muted small">{t(field.hint)}</p>}
        <ValueEditor
          value={value}
          name={field.path}
          label={t(field.label)}
          subscription={snapshot.settings?.subscription && {
            ...snapshot.settings.subscription,
            generated: snapshot.values.generate_feeds === true,
            prompt: String(snapshot.values[subscriptionPromptPath] ?? ''),
          }}
          sprite={String(live.current.values['skill.svg_sprite'] || '')}
          onChange={(items) => change(items)}
        />
        {field.path === subscriptionChannelsPath && (
          <div className="subscription-scope">
            <small className="muted">{t(snapshot.settings?.description)}</small>
            {inheritanceControl(field)}
          </div>
        )}
      </div>
    );
  }
  function todayIssue() {
    const path = String(snapshot.values['post.today_recommend.post_path'] || '');
    if (!path || snapshot.relationsLoading || snapshot.relationsError) return;
    const choices = localizedPostChoices(snapshot.postItems, recommendationLanguage, props.languages?.timezone);
    if (!choices.byPath.has(path)) return t('找不到推荐内容 {path}', { path });
    const target = choices.resolve(path);
    if (!target) return t('缺少当前语言的译文 {path}', { path });
    if (!isPublishedContent(target, Date.now(), props.languages?.timezone)) {
      return t('当前语言版本尚未发布 {path}', { path });
    }
  }
  const [form] = useState(() => ({
    get unresolved() {
      return derived.unresolved;
    },
    get posts() {
      return derived.posts;
    },
    get links() {
      return derived.siteLinks;
    },
    linkWarning(value: string) {
      const address = value.trim();
      if (!address.startsWith('/') && !/^https?:\/\//i.test(address)) return;
      const state = live.current;
      if (state.relationsLoading || state.relationsError || !state.knownPaths.size) return;
      try {
        const site = new URL(saveContext.value.siteAddress || 'https://local.invalid/');
        const target = new URL(address, site);
        if (target.origin !== site.origin) return;
        const path = sitePathKey(target.pathname);
        if (state.knownPaths.has(path)) return;
        if (state.unavailablePaths.has(path)) return '此地址对应的内容当前不公开。请在发布前核对链接。';
        if (state.settings?.activityNavigation?.some(item => sitePathKey(item.href) === path)) return;
        // Static assets, plugin routes and external redirects may be absent from the content list.
        return '站内列表中没有这个地址。自定义路径可以保存，请在发布前确认读者能打开。';
      } catch {
        return;
      }
    },
    get values() {
      return live.current.values;
    },
    get loading() {
      return live.current.relationsLoading;
    },
    get error() {
      return live.current.relationsError;
    },
  }));
  async function loadRelations(refresh = false) {
    if (!canInteract() || initialGroup === 'social') return;
    const id = ++runtime.relationsRequestId,
      authentication = authenticationEpoch.value;
    const current = () =>
      ownsInstance() && authentication === authenticationEpoch.value && id === runtime.relationsRequestId;
    runtime.relationsAuthenticationEpoch = authentication;
    runtime.relationsRefreshPending = runtime.relationsRefreshPending || refresh;
    update({
      relationsLoading: true,
      relationsError: '',
      relationsNeedsRetry: false,
    });
    try {
      if (!current()) return;
      const listPath = initialGroup === 'navigation'
        ? '/content?scope=navigation'
        : '/content' + (runtime.relationsRefreshPending ? '?refresh=1' : '');
      const items = await api<ArticleSummary[]>(listPath);
      if (!current()) return;
      const nextUnresolved = items.filter((item) => item.linkWarning);
      const nextPosts = items.filter(
        (item) => !item.error && item.kind !== 'page' && !/\/_index(?:\.[^.]+)?\.md$/.test(item.path)
          && (!isGeo || item.kind === 'article' || item.kind === 'collection'),
      );
      const links = new Map<string, Choice>();
      const knownPaths = new Set(['', ...(props.languages?.languages ?? [])]);
      const unavailablePaths = new Set<string>();
      const now = Date.now();
      for (const item of items) {
        const path = item.publicPath;
        if (!path || links.has(path)) continue;
        if (!isPublishedContent(item, now, props.languages?.timezone)) {
          unavailablePaths.add(sitePathKey(path));
          continue;
        }
        knownPaths.add(sitePathKey(path));
        for (const alias of item.aliases ?? []) knownPaths.add(sitePathKey(alias));
        links.set(path, {
          value: path,
          label: item.title ? item.title + ' (' + path + ')' : path,
          searchTerms: item.aliases,
        });
      }
      if (!current()) return;
      update({
        unresolvedItems: nextUnresolved,
        postItems: nextPosts,
        onlineItems: isGeo ? items : [],
        links: [...links.values()],
        knownPaths,
        unavailablePaths,
      });
    } catch (e) {
      const notice = errorMessage(e);
      if (current()) update({ relationsError: notice });
    } finally {
      if (current()) {
        runtime.relationsRefreshPending = false;
        update({ relationsLoading: false });
      }
    }
  }
  useLayoutEffect(() => {
    mountedProps.current = props;
    reconcileBoundary();
  });
  useLayoutEffect(() => {
    const stop = subscribeConnection(reconcileBoundary);
    const stopLocale = subscribeLocale(() => {
      if (
        canInteract() &&
        live.current.relationsLoading &&
        runtime.relationsAuthenticationEpoch === authenticationEpoch.value
      )
        void loadRelations();
    });
    return () => {
      stop();
      stopLocale();
    };
  }, []);
  const threadLanguage = initialLanguage || props.languages?.defaultLanguage || 'en';
  const byWord = usesEnglishWords(threadLanguage);
  const threadLengthHint = byWord
    ? '按单词计数，包含前缀中的单词。空格和标点不计。'
    : '按字符计数，包含前缀、空格和标点，不含截断时追加的省略号。';
  function threadTitleControls() {
    const chinese = /^zh(?:-|$)/i.test(threadLanguage);
    const prefix = String(live.current.values[threadPrefixPath] ?? '');
    const length = Number(live.current.values[threadLengthPath] ?? defaultThreadTitleLength);
    const presets = [
      {
        id: 'plain',
        label: '正文开头',
        prefix: '',
        length: defaultThreadTitleLength,
      },
      {
        id: 'author',
        label: '作者说',
        prefix: chinese ? '作者说：' : 'Author says: ',
        length: 30,
      },
      {
        id: 'tag',
        label: '动态标签',
        prefix: chinese ? '【动态】' : '[Thread] ',
        length: 40,
      },
      {
        id: 'summary',
        label: '较长摘要',
        prefix: '',
        length: threadSummaryLength,
      },
    ];
    const selected = presets.find((preset) => preset.prefix === prefix && preset.length === length);
    const example = chinese
      ? '今天修好了订阅里的图片链接。以前在阅读器里看到照片时，总得点回博客才能看清细节。现在打开一条动态，就能看到原图和说明，连上周发的那组日落照片也可以直接看了。'
      : 'I fixed the image links in my feed today. Until now, I had to open the blog in a browser to see the photos that went with each post. ' +
        'Now I can read the caption and see the picture right there in my feed reader. I tried it with the pictures I took at sunset last week, ' +
        'and even the small details in the clouds came through on my phone when I opened the feed this morning.';
    const problem = threadTitleError(prefix, length, threadLanguage);
    const lengthLabel = (count: number) =>
      t(byWord ? '{count} 个单词' : '{count} 个字符', {
        count,
      });
    return (
      <>
        <label className="field field-inline">
          <span>{t('预设方案')}</span>
          <select
            name="thread-title-preset"
            value={selected?.id ?? 'custom'}
            onChange={(event) => {
              const preset = presets.find((item) => item.id === event.currentTarget.value);
              if (!preset || !canInteract()) return;
              update({
                values: {
                  ...live.current.values,
                  [threadPrefixPath]: preset.prefix,
                },
              });
              update({
                values: {
                  ...live.current.values,
                  [threadLengthPath]: preset.length,
                },
              });
            }}
          >
            <option value="custom" disabled>
              {t('自定义')}
            </option>
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {t(preset.label)} {lengthLabel(preset.length)}
              </option>
            ))}
          </select>
        </label>
        <div className="field field-stacked">
          <span>{t('标题预览')}</span>
          <output
            aria-live="polite"
            style={{
              overflowWrap: 'anywhere',
            }}
          >
            {problem && (changedPaths.has(threadLengthPath) || changedPaths.has(threadPrefixPath)) ? t(problem) :
              automaticThreadTitle(example, prefix, Number.isSafeInteger(length) && length > 0 ? length : defaultThreadTitleLength, threadLanguage)}
          </output>
          {problem && !changedPaths.has(threadPrefixPath) && !changedPaths.has(threadLengthPath) && (
            <small>{t('现有设置未给正文留出空间。预览按订阅源的实际回退规则显示。')}</small>
          )}
        </div>
        <details className="full-width summary-preview">
          <ContentGroupSummary>
            {t('摘要预览')} {lengthLabel(threadSummaryLength)}
          </ContentGroupSummary>
          <p className="small">{limitThreadText(example, threadSummaryLength, threadLanguage)}</p>
        </details>
      </>
    );
  }

  // Presentation groups only: schema keys and saved values remain unchanged.
  const groupDefinitions: Record<
    string,
    {
      title: string;
      paths: string[];
    }[]
  > = {
    navigation: [
      { title: '顶部导航', paths: ['menu.nav_menu'] },
      { title: '左侧折叠菜单', paths: ['menu.nav_left_menu'] },
      { title: '页脚菜单', paths: ['menu.footer_menu'] },
    ],
    taxonomies: [
      { title: '标签', paths: ['post.tags'] },
      { title: '分类', paths: ['post.categories'] },
    ],
    geo: [{ title: 'AI 索引推荐', paths: [geoRecommendationsPath] }],
    robots: [
      {
        title: '全站',
        paths: ['extra.robots.allow'],
      },
      {
        title: 'AI 搜索与训练',
        paths: ['extra.geo.enable', 'extra.robots.block_ai_training'],
      },
      {
        title: '内容与列表',
        paths: [
          'extra.robots.articles',
          'extra.robots.threads',
          'extra.robots.timeline',
          'extra.robots.topics',
          'extra.robots.taxonomies',
          'extra.robots.collections',
        ],
      },
      {
        title: '特殊页面',
        paths: [
          'extra.robots.friends',
          'extra.robots.index_friends',
          'extra.robots.about',
          'extra.robots.equipment',
          'extra.robots.music',
          'extra.robots.wechat',
        ],
      },
    ],
    activity: [
      {
        title: derived.localization ? '当前语言' : '全站',
        paths: ['extra.activity.enable'],
      },
      {
        title: '首页动态',
        paths: homeThreadFields.map((field) => field.path),
      },
      {
        title: '页面说明',
        paths: [
          'extra.activity.threads_intro',
          'extra.activity.topics_intro',
          'extra.activity.timeline_intro',
        ],
      },
      threadTitleGroup,
    ],
    'page-subscribe': [
      { title: '订阅渠道', paths: [subscriptionChannelsPath] },
      subscriptionFeedGroup,
    ],
    site: [
      {
        title: '基本信息',
        paths: [
          'title',
          'base_url',
          'default_language',
          'timezone',
          'description',
          'extra.site.seo',
        ],
      },
      {
        title: '作者身份',
        paths: ['author', 'extra.site.author.alternate_name', 'extra.site.author.bio', 'extra.site.author.same_as'],
      },
      {
        title: '文章版权',
        paths: ['extra.post.copyrights.enable', 'extra.post.copyrights.content', 'extra.post.copyrights.reprintContent'],
      },
      {
        title: '站点视觉',
        paths: [
          'extra.site.logo',
          'extra.site.favicon',
          'extra.site.default_cover',
          'extra.site.author.avatar',
          'extra.site.author.about_image',
        ],
      },
      {
        title: '联系与备案',
        paths: [
          'extra.site.email',
          'extra.site.start_year',
          'extra.site.compliance_icp',
          'extra.site.compliance_security',
          'extra.site.compliance_security_link',
        ],
      },
    ],
    theme: [
      {
        title: '主题版本',
        paths: themeFields,
      },
      {
        title: '博客样式',
        paths: [
          'extra.style.theme_light_skin',
          'extra.style.theme_dark_skin',
          'extra.style.color_scheme',
          'extra.style.font_family',
          'extra.style.universe',
        ],
      },
    ],
    recommendations: [
      {
        title: '推荐内容',
        paths: ['post.recommend_posts'],
      },
      {
        title: '今日推荐',
        paths: [
          'post.today_recommend.post_path',
          'post.today_recommend.title',
          'post.today_recommend.small_title',
          'post.today_recommend.url',
          'post.today_recommend.cover',
        ],
      },
    ],
    about: [
      {
        title: '个人介绍',
        paths: ['extra.about.hello', 'extra.about.content', 'extra.about.idea'],
      },
      {
        title: '个人标签与经历',
        paths: [
          'extra.about.author_info_left_tags',
          'extra.about.author_info_right_tags',
          'extra.about.careers',
          'extra.about.map',
        ],
      },
      {
        title: '生活与偏好',
        paths: ['extra.about.photos', 'extra.about.hobbies', 'extra.about.like', 'extra.about.music'],
      },
      {
        title: '页面布局',
        paths: ['extra.about.widget_list', 'extra.about.textarea_left', 'extra.about.textarea_right'],
      },
    ],
  };
  // These switches affect every section, so keep them visible when changing tasks.
  const general = initialGroup === 'robots' || initialGroup === 'activity'
    ? groupDefinitions[initialGroup][0].title : undefined;
  const fieldGroups = derived.fieldGroups;
  const sections = fieldGroups.filter(group => group.title && group.title !== general);
  const activeSection = sections.find(group => group.title === selectedSection)?.title ?? sections[0]?.title;
  const sectioned = sections.length > 1;
  const changes = derived.changes;
  const inheritedBy = snapshot.settings?.inheritedBy;
  const affectedLanguages = inheritedBy
    ? [...new Set(Object.keys(changes).flatMap(path => inheritedBy[path] ?? []))]
    : [];
  const changedPaths = new Set([...Object.keys(changes), ...derived.resetFields]);
  function showFieldSection(path: string) {
    const group = sections.find(section => section.fields.some(field =>
      path === field.path || path.startsWith(field.path + '.')));
    if (group) selectSection(group.title);
  }
  function isOverridden(path: string) {
    const localized = derived.localization;
    if (!localized) return false;
    const mode = live.current.overrideModes[path];
    if (mode === true) return true;
    if (mode === undefined && localized.overrides.includes(path)) return true;
    return JSON.stringify(live.current.values[path]) !== JSON.stringify(localized.inherited[path]);
  }
  function toggleOverride(path: string) {
    if (!canInteract() || !derived.localization || live.current.busy) return;
    const restore = isOverridden(path);
    const { values, baseline, overrideModes } = live.current;
    const previousOverrides = { ...live.current.previousOverrides };
    let next = values[path];
    if (restore) {
      previousOverrides[path] = values[path];
      next = derived.localization.inherited[path];
    } else {
      // The user may have edited the override before temporarily previewing inheritance.
      if (Object.hasOwn(previousOverrides, path)) next = previousOverrides[path];
      else if (derived.localization.overrides.includes(path)) next = baseline[path];
      delete previousOverrides[path];
    }
    update({
      values: { ...values, [path]: structuredClone(next) },
      overrideModes: { ...overrideModes, [path]: !restore },
      previousOverrides,
    });
  }
  const obligation = derived.dirty || live.current.branchPending || live.current.unknownSaveObligation;
  const lastObligation = useRef(false);
  useLayoutEffect(() => {
    if (lastObligation.current === obligation) return;
    lastObligation.current = obligation;
    reconcileBoundary();
    if (runtime.alive && (ownsInstance() || obligation)) props.onDirty?.(obligation);
  }, [obligation]);
  useLayoutEffect(() => {
    if (!canInteract() || !live.current.ready || !live.current.settings) return;
    try {
      const draft = derived.dirty
        ? JSON.stringify({
            values: live.current.values,
            baseline: live.current.baseline,
            ...(derived.localization && {
              overrideModes: live.current.overrideModes,
              previousOverrides: live.current.previousOverrides,
              resetFields: derived.resetFields,
            }),
            revision: live.current.settings.revision,
          })
        : null;
      if (!ownsInstance()) return;
      if (draft !== null) sessionStorage.setItem(storageKey, draft);
      else if (!live.current.unknownSaveObligation) sessionStorage.removeItem(storageKey);
    } catch {
      /* The mounted form remains available when tab storage is disabled. */
    }
  }, [snapshot.values, snapshot.baseline, snapshot.overrideModes, snapshot.settings?.revision]);
  async function load(discard = false) {
    if (
      !canInteract() ||
      live.current.ready ||
      live.current.busy ||
      live.current.unknownSaveObligation ||
      live.current.branchPending ||
      (derived.dirty && !discard)
    )
      return;
    const id = ++runtime.requestId,
      authentication = authenticationEpoch.value;
    const current = () =>
      ownsInstance() && authentication === authenticationEpoch.value && id === runtime.requestId;
    runtime.mainPending = true;
    update({
      ready: false,
      error: '',
      settings: null,
      message: '',
      themeCheck: null,
      mainNeedsReload: false,
    });
    try {
      if (!current()) return;
      const result = await api<Settings>(endpoint);
      if (!current()) return;
      previousGeoPicks.current = undefined;
      if (initialGroup === 'about') {
        widgetOrder.current = [];
        try {
          const saved = JSON.parse(localStorage.getItem(widgetPositionsKey) ?? sessionStorage.getItem(widgetPositionsKey) ?? '[]');
          if (Array.isArray(saved)) {
            widgetOrder.current = saved.filter(id => aboutWidgets.some(widget => widget.value === id));
          }
        } catch { /* The order in the site file remains usable without browser storage. */ }
      }
      let nextModes: Record<string, boolean> = {};
      let previousOverrides: Record<string, Json> = {};
      let nextValues = structuredClone(result.values),
        nextBaseline = structuredClone(result.values),
        nextRevision = result.revision,
        restored = false;
      try {
        let draft = discard ? null : JSON.parse(sessionStorage.getItem(storageKey) || 'null');
        if (!discard && !draft && initialIdentity) {
          const login = initialIdentity.method + ':' + initialIdentity.id;
          const legacy = storageKey.replace('studio-settings:' + owner + ':', 'studio-settings:' + login + ':');
          const previous = JSON.parse(sessionStorage.getItem(legacy) || 'null');
          if (previous && previous.revision === result.revision) {
            sessionStorage.setItem(storageKey, JSON.stringify(previous));
            sessionStorage.removeItem(legacy);
            draft = previous;
          }
        }
        if (draft?.values && draft?.baseline && typeof draft.revision === 'string') {
          if (initialGroup === 'analytics') {
            // A tab opened before an upgrade may still contain retired provider fields.
            for (const path of Object.keys(draft.values)) {
              if (Object.hasOwn(result.values, path)) continue;
              delete draft.values[path];
              delete draft.baseline[path];
            }
          }
          if (initialGroup === 'promotion') {
            // A restored tab can still contain settings from before modes moved to links.
            draft.values.shortlinks = promotionSettings(draft.values.shortlinks);
            draft.baseline.shortlinks = promotionSettings(draft.baseline.shortlinks);
          }
          nextModes = draft.overrideModes ?? {};
          previousOverrides = draft.previousOverrides ?? {};
          const profiles = legacyAuthorProfiles.path;
          if (initialGroup === 'site' && !result.localization && Array.isArray(draft.values[profiles])
            && JSON.stringify(draft.values[profiles]) !== JSON.stringify(draft.baseline[profiles])) {
            // Only expose the retired editor when an older tab still has unsaved profile edits.
            result.fields.push(legacyAuthorProfiles);
            nextValues[profiles] = draft.values[profiles];
            nextBaseline[profiles] = draft.baseline[profiles];
          }
          if (draft.revision === result.revision) {
            // Defaults can change between Studio releases without a change to the site file.
            // Reapply edits, not the defaults from the old tab.
            for (const path of Object.keys(result.values)) {
              // Editing after "Restore inheritance" leaves the last switch position unchanged.
              const resetting = draft.resetFields?.includes(path) ?? (nextModes[path] === false
                && JSON.stringify(draft.values[path]) === JSON.stringify(result.localization?.inherited[path]));
              if (resetting && result.localization) {
                nextValues[path] = structuredClone(result.localization.inherited[path]);
              } else if (Object.hasOwn(draft.values, path) && (nextModes[path] === true
                || JSON.stringify(draft.values[path]) !== JSON.stringify(draft.baseline[path]))) {
                nextValues[path] = draft.values[path];
              }
            }
          } else {
            nextValues = draft.values;
            nextBaseline = draft.baseline;
          }
          nextRevision = draft.revision;
          restored = true;
        }
      } catch {
        /* Invalid or unavailable tab storage does not block loading. */
      }
      if (!current()) return;
      runtime.mainPending = false;
      update({
        savedBranch: branchForRevision(storageKey, nextRevision),
        settings: {
          ...result,
          revision: nextRevision,
        },
        overrideModes: nextModes,
        previousOverrides,
        values: nextValues,
        baseline: nextBaseline,
        message: restored ? '已恢复当前标签页中的配置草稿；保存时仍会检查仓库版本。' : '',
        ready: true,
      });
    } catch (e) {
      const notice = errorMessage(e);
      if (current()) {
        runtime.mainPending = false;
        update({ error: notice });
      }
    } finally {
      if (current()) runtime.mainPending = false;
    }
  }
  useLayoutEffect(() => {
    runtime.alive = true;
    void loadRelations();
    void load();
    return () => {
      runtime.alive = false;
      runtime.requestId++;
      runtime.relationsRequestId++;
      props.onDirty?.(false);
    };
  }, []);
  function reload() {
    if (!canInteract() || live.current.busy) return;
    const authentication = authenticationEpoch.value;
    if (!live.current.settings && reviewChanges) {
      reloadSettings(authentication, true);
      return;
    }
    if (derived.dirty || live.current.branchPending || live.current.unknownSaveObligation) {
      showPrompt({
        title: t('有未保存的更改'),
        message: t('重新加载会丢弃当前未保存修改，继续吗？'),
        action: t('放弃更改并重新加载'),
        destructive: true,
        onConfirm: () => {
          focusAfterReload.current = true;
          reloadSettings(authentication);
        },
      });
      return;
    }
    reloadSettings(authentication);
  }
  function reloadSettings(authentication: number, keepDraft = false) {
    if (!canInteract() || live.current.busy || authentication !== authenticationEpoch.value) return;
    try {
      // A conflict review keeps its backup until the new revision actually loads.
      if (!keepDraft) sessionStorage.removeItem(storageKey);
    } catch {}
    // Storage hooks and parent notifications can synchronously change authority.
    if (!canInteract() || live.current.busy || authentication !== authenticationEpoch.value) return;
    update({
      ready: false,
      branchPending: false,
      unknownSaveObligation: false,
    });
    if (!ownsInstance() || authentication !== authenticationEpoch.value) return;
    void load(true);
    if (ownsInstance() && authentication === authenticationEpoch.value) void loadRelations(true);
  }
  const addressError = initialGroup === 'site' && Object.hasOwn(snapshot.values, 'base_url') &&
    (snapshot.values.base_url !== '/' || Object.hasOwn(derived.changes, 'base_url'))
    ? siteAddressIssue(String(snapshot.values.base_url))
    : undefined;
  const [revealAddress, setRevealAddress] = useState(false);
  const [revealField, setRevealField] = useState<{ name: string }>();
  const fieldIssues: Record<string, string> = {};
  // Check nested and collapsed controls too. Keep existing custom expressions
  // intact when the author only edits another field or reorders entries.
  function checkColors(path: string, value: Json, previous: unknown) {
    if (Array.isArray(value)) {
      const original = Array.isArray(previous) ? previous : [];
      const unchanged = new Set(original.map(item => JSON.stringify(item)));
      value.forEach((item, index) => {
        if (!unchanged.has(JSON.stringify(item))) checkColors(path + '.' + index, item, original[index]);
      });
    } else if (value && typeof value === 'object') {
      const original = previous && typeof previous === 'object' ? previous as Record<string, unknown> : {};
      for (const [key, item] of Object.entries(value)) checkColors(path + '.' + key, item, original[key]);
    } else if (typeof value === 'string' && value !== previous && fieldControl(path) === 'color') {
      if (path.endsWith('_skin') && !isAccentColor(value)) {
        fieldIssues[path] = '主题色需要六位十六进制值，例如 #425AEF。';
      } else if (value && !CSS.supports('color', value)) {
        fieldIssues[path] = '请输入有效的颜色，例如 #425AEF。';
      }
    }
  }
  for (const [path, value] of Object.entries(changes)) {
    Object.assign(fieldIssues, settingsFieldErrors(path, value, snapshot.baseline[path], snapshot.values.timezone));
    if (path === 'timezone') {
      const issue = siteTimezoneIssue(String(value));
      if (issue) fieldIssues[path] = issue;
    }
    const threadLimitError = homeThreadLimitError(path, value);
    if (threadLimitError) fieldIssues[path] = threadLimitError;
    checkColors(path, value, snapshot.baseline[path]);
  }
  const enableScript = 'extra.site.analytics.custom.enable';
  if (changedPaths.has(analyticsScriptPath) || changes[enableScript] === true) {
    const issue = analyticsScriptError(snapshot.values[analyticsScriptPath], snapshot.values[enableScript] === true);
    if (issue) fieldIssues[analyticsScriptPath] = issue;
  }
  if (changedPaths.has(threadPrefixPath) || changedPaths.has(threadLengthPath)) {
    const prefix = String(snapshot.values[threadPrefixPath] ?? '');
    const length = Number(snapshot.values[threadLengthPath] ?? defaultThreadTitleLength);
    const issue = threadTitleError(prefix, length, threadLanguage);
    if (issue) fieldIssues[threadLengthPath] = issue;
    else {
      const affected = affectedThreadTitles(snapshot.settings?.threadTitleOverrides, changes, prefix, length);
      if (affected.length) {
        fieldIssues[threadLengthPath] = t('以下语言继承后将无法显示前缀。请缩短前缀、增加总长度或单独配置这些语言。{languages}', {
          languages: affected.map(languageName).join(', '),
        });
      }
    }
  }
  // A missing file can be restored in another tab. Allow retrying the same values.
  const displayIssues = typeof imageField === 'string'
    ? { ...fieldIssues, [imageField]: t(snapshot.error) }
    : fieldIssues;
  const conflict = derived.dirty && isRevisionConflict(snapshot.error);
  const [reviewChanges, setReviewChanges] = useState<{
    edits: Record<string, Json>;
    resets: string[];
    baseline: Record<string, Json>;
    overrides: string[];
  }>();
  const updatedFields = reviewChanges && snapshot.settings
    ? snapshot.settings.fields.filter(field => {
        const { path } = field;
        const inheritedBefore = !reviewChanges.overrides.includes(path);
        const inheritedNow = !snapshot.settings?.localization?.overrides.includes(path);
        return inheritedBefore !== inheritedNow ||
          JSON.stringify(reviewChanges.baseline[path]) !== JSON.stringify(snapshot.baseline[path]);
      })
    : [];
  function keepChangesAndReload() {
    if (!canInteract() || live.current.busy || live.current.branchPending || live.current.unknownSaveObligation) return;
    const resets = derived.resetFields.map(path => [path, t('恢复继承')]);
    setReviewChanges({
      edits: { ...derived.changes, ...Object.fromEntries(resets) },
      resets: derived.resetFields,
      baseline: live.current.baseline,
      overrides: live.current.settings?.localization?.overrides ?? [],
    });
    focusAfterReload.current = true;
    reloadSettings(authenticationEpoch.value, true);
  }

  function reviewValue(path: string, value: Json) {
    if (typeof value === 'boolean') return t(value ? '开启' : '关闭');
    if (typeof value === 'string') return value;
    if (Array.isArray(value) && value.length && (path.startsWith('extra.sidebar.widgets.') || path === 'extra.about.widget_list')) {
      const order = value.map((entry, index) => {
        const widget = entry && typeof entry === 'object' && !Array.isArray(entry) ? entry.widget : entry;
        const key = typeof entry === 'string' ? path + '.' + index : path + '.' + index + '.widget';
        const choice = fieldChoices(key)?.find(option => option.value === widget);
        return choice && t(choice.label);
      });
      if (order.every(Boolean)) {
        const summary = order.join(' → ');
        return value.some(entry => typeof entry === 'object')
          ? summary + '\n' + JSON.stringify(value, null, 2)
          : summary;
      }
    }
    return JSON.stringify(value, null, 2);
  }

  function reapplyEdit(path: string, value: Json) {
    if (!canInteract() || !live.current.ready || live.current.busy || !reviewChanges) return;
    if (updatedFields.some(field => field.path === path) || changedPaths.has(path)) return;
    if (reviewChanges.resets.includes(path)) {
      if (isOverridden(path)) toggleOverride(path);
      return;
    }
    update({
      values: { ...live.current.values, [path]: structuredClone(value) },
      overrideModes: derived.localization
        ? { ...live.current.overrideModes, [path]: true }
        : live.current.overrideModes,
    });
  }
  async function save(approvedImpact?: string) {
    if (
      !canInteract() ||
      !live.current.ready ||
      !live.current.settings ||
      live.current.busy ||
      live.current.unknownSaveObligation
    )
      return;
    if (addressError && Object.hasOwn(derived.changes, 'base_url')) {
      setRevealAddress(true);
      showFieldSection('base_url');
      requestAnimationFrame(() => {
        if (!runtime.alive) return;
        const input = document.querySelector<HTMLInputElement>('.settings-page input[name="base_url"]');
        input?.focus({ preventScroll: true });
        input?.scrollIntoView({ block: 'center' });
      });
      return;
    }
    const firstError = Object.keys(fieldIssues)[0];
    if (firstError) {
      showFieldSection(firstError);
      setRevealField({ name: firstError });
      requestAnimationFrame(() => {
        if (!runtime.alive) return;
        const field = document.getElementById('field-' + firstError)
          ?? document.querySelector<HTMLElement>(`.settings-page [name="${CSS.escape(firstError)}"]`);
        field?.focus({ preventScroll: true });
        field?.scrollIntoView({ block: 'center' });
      });
      return;
    }
    if (promotionForm.current && !promotionForm.current.reportValidity()) return;
    if (initialGroup === 'promotion') {
      const before = live.current.baseline.shortlinks as Promotion;
      const after = live.current.values.shortlinks as Promotion;
      const removed = before.channels.filter(old => !after.channels.some(channel => channel.code === old.code));
      const links = before.links.filter(link => link.enabled);
      if (removed.length && links.length) {
        const impact = t('移除或改码后，{channels} 的链接和二维码将失效，涉及 {count} 条已启用短链。示例 {path}', {
          channels: removed.map(channel => channel.name + ' (' + channel.code + ')').join(', '),
          count: links.length,
          path: '/s/' + links[0].code + '/' + removed[0].code + '/',
        });
        if (impact !== approvedImpact) {
          showPrompt({
            title: t('确认更改已使用的渠道？'),
            message: impact,
            action: t('确认并保存'),
            destructive: true,
            onConfirm: () => void save(impact),
          });
          return;
        }
      }
    }
    const operation = {
      authentication: authenticationEpoch.value,
      initiated: false,
    };
    const submitted = JSON.parse(JSON.stringify(live.current.values));
    const defaultChanged = initialGroup === 'site' && Object.hasOwn(derived.changes, 'default_language');
    const submittedOverrides = derived.localization && Object.keys(submitted).filter(isOverridden);
    const input = {
      revision: live.current.settings.revision,
      changes: JSON.parse(JSON.stringify(derived.changes)),
      ...(derived.resetFields.length && {
        resetFields: [...derived.resetFields],
      }),
      saveMode: live.current.saveMode,
      retryPackage: live.current.branchPending ? runtime.themeBranchRevision : undefined,
    };
    const current = () =>
      ownsInstance() &&
      operation.authentication === authenticationEpoch.value &&
      runtime.activeSave === operation;
    runtime.activeSave = operation;
    // Inheritance controls and switches can lose focus when temporarily disabled.
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && settingsCard.current?.contains(active)) {
      buttonBeforeSave.current = active;
    }
    update({
      busy: true,
      error: '',
      message: '',
      themeCheck: null,
    });
    try {
      if (!current()) return;
      operation.initiated = true;
      const result = await api<
        SaveResult & {
          pinnedThemeVersion?: string | null;
          themeBranchRevision?: string;
          dependencyHint?: string;
        }
      >(endpoint, 'PUT', input);
      if (!current()) return;
      update({
        settings: {
          ...live.current.settings!,
          revision: result.revision,
        },
      });
      if (result.pinnedThemeVersion !== undefined) {
        update({ dependencyHint: result.dependencyHint ?? '' });
        const key = 'extra.theme.version';
        if (
          [key, 'extra.theme.channel', 'extra.theme.pinned'].every(
            (path) => live.current.values[path] === submitted[path],
          )
        ) {
          update({
            values: {
              ...live.current.values,
              [key]: result.pinnedThemeVersion ?? '',
            },
          });
        }
        submitted[key] = result.pinnedThemeVersion ?? '';
      }
      if (submittedOverrides && derived.localization) {
        update({
          settings: {
            ...live.current.settings!,
            localization: {
              ...derived.localization,
              overrides: submittedOverrides,
            },
          },
          overrideModes: {},
          previousOverrides: {},
        });
      }
      previousGeoPicks.current = undefined;
      const layout = submitted['extra.about.widget_list'];
      if (initialGroup === 'about' && Array.isArray(layout)) {
        widgetOrder.current = aboutOrderWithHidden(layout, widgetOrder.current);
        try {
          const knownWidgets = widgetOrder.current.filter(id => aboutWidgets.some(widget => widget.value === id));
          localStorage.setItem(widgetPositionsKey, JSON.stringify(knownWidgets));
          sessionStorage.removeItem(widgetPositionsKey);
        } catch { /* The saved layout is still authoritative. */ }
      }
      update({ baseline: submitted });
      const socialEdited = Object.keys(input.changes).some(path => path === 'extra.social' || path.endsWith('.social.labels'));
      if (live.current.settings?.social?.legacy && socialEdited && !result.branchPending) {
        const settings = live.current.settings!;
        update({ settings: { ...settings, social: { ...settings.social!, legacy: false } } });
      }
      runtime.themeBranchRevision = result.themeBranchRevision;
      rememberBranch(storageKey, result);
      update({
        branchPending: result.branchPending === true,
        savedBranch: result.branch || '',
        saved: !result.branchPending && !derived.dirty,
        message: result.branchPending ? '' : derived.dirty ? '上次修改已写入，当前更改仍待保存。' : result.message,
      });
      if (result.branchPending) update({ error: result.message });
      operation.initiated = false;
      if (current() && !result.branchPending) {
        if (!derived.dirty) setReviewChanges(undefined);
        props.onSaved?.();
        if (defaultChanged && !derived.dirty) props.onDefaultLanguageChanged?.();
        return true;
      }
    } catch (e) {
      const notice = errorMessage(e);
      if (current()) {
        operation.initiated = false;
        update({ error: notice });
      }
    } finally {
      // Settlement owns busy, even when this operation can no longer adopt data.
      reconcileBoundary();
      if (runtime.alive && runtime.activeSave === operation) {
        runtime.activeSave = null;
        update({ busy: false });
      }
    }
  }
  async function updateTheme(apply: boolean, retrySync = false) {
    if (
      !canInteract() ||
      !live.current.ready ||
      !live.current.settings ||
      live.current.busy ||
      derived.themeDirty ||
      live.current.branchPending ||
      live.current.unknownSaveObligation
    )
      return;
    const check = live.current.themeCheck;
    if (apply && !retrySync && (!check || (check.revision ?? '') !== live.current.settings.revision)) return;
    if (!apply) update({ themeCheck: null });
    const operation = {
      authentication: authenticationEpoch.value,
      initiated: false,
    };
    const current = () =>
      ownsInstance() &&
      operation.authentication === authenticationEpoch.value &&
      runtime.activeSave === operation;
    runtime.activeSave = operation;
    update({
      busy: true,
      themeOperation: apply ? 'apply' : 'check',
    });
    if (apply) {
      update({
        showThemeLog: true,
        themeStage: retrySync ? '正在检查工作区…' : '正在应用主题更新…',
        themeLog: retrySync ? ['已提交到工作区，尚未推送到远端。'] : [],
      });
    }
    update({
      error: '',
      message: '',
    });
    try {
      if (!current()) return;
      if (!apply) {
        const result = await api<ThemeUpdateCheck>('/theme-update');
        if (!current()) return;
        if ((result.revision ?? '') !== live.current.settings?.revision) {
          update({ error: '主题设置已变化，请重新加载后检查更新' });
        } else {
          update({ themeCheck: result });
          if (result.currentVersion === result.channelVersion && !result.requiresResolution)
            update({ dependencyHint: '' });
        }
        return;
      }
      if (!retrySync && check) {
        operation.initiated = true;
        const result = await api<ThemeUpdateResult>('/theme-update', 'POST', {
          revision: check.revision,
          packageRevision: check.packageRevision,
          channelVersion: check.channelVersion,
        });
        if (!current()) return;
        operation.initiated = false;
        update({
          settings: {
            ...live.current.settings!,
            revision: result.revision,
          },
        });
        if (result.pinnedThemeVersion) {
          const path = 'extra.theme.version';
          if (!derived.themeDirty)
            update({
              values: {
                ...live.current.values,
                [path]: result.pinnedThemeVersion,
              },
            });
          update({
            baseline: {
              ...live.current.baseline,
              [path]: result.pinnedThemeVersion,
            },
          });
        }
        update({
          themeCheck: null,
          dependencyHint: result.dependencyHint ?? '',
          themeLog: [result.message],
          pendingThemeCommit:
            check.destination === 'workspace' &&
            !result.localCommitPending &&
            saveContext.value.workspaceCanSync
              ? result.commit || ''
              : '',
        });
        if (result.localCommitPending) update({ error: result.message });
        else if (!live.current.pendingThemeCommit) update({ message: result.message });
        if (current() && check.destination === 'workspace') notifyWorkspaceChanged();
      }
      if (!current() || !live.current.pendingThemeCommit) return;
      update({ themeStage: '正在检查工作区…' });
      const review = await api<WorkspaceStatus>('/workspace/review', 'POST');
      if (!current()) return;
      if (!review.confirmation || (!retrySync && review.head !== live.current.pendingThemeCommit))
        throw new Error('工作区已变化，请刷新并重新确认提交范围');
      if (review.dirty) throw new Error('请先保存编辑并提交工作区更改，再同步 Git。');
      update({ themeStage: { key: '正在同步分支 {branch}…', params: { branch: review.branch } } });
      operation.initiated = true;
      try {
        await api('/workspace/sync', 'POST', {
          confirmation: review.confirmation,
        });
      } finally {
        if (current()) notifyWorkspaceChanged();
      }
      if (!current()) return;
      operation.initiated = false;
      update({ pendingThemeCommit: '' });
      update({
        message: live.current.dependencyHint
          ? '主题更新请求已推送'
          : '主题更新已推送。请在站点部署平台查看构建结果。',
      });
    } catch (reason) {
      if (current()) {
        operation.initiated = false;
        const failure = errorMessage(reason);
        update({
          error: failure,
          showThemeLog: live.current.showThemeLog || isMergeConflict(failure),
          themeLog: live.current.pendingThemeCommit ? ['已提交到工作区，尚未推送到远端。'] : [],
          themeCheck: null,
        });
      }
    } finally {
      reconcileBoundary();
      if (runtime.alive && runtime.activeSave === operation) {
        if (!live.current.pendingThemeCommit || !live.current.error) update({ showThemeLog: false });
        runtime.activeSave = null;
        update({
          busy: false,
          themeOperation: null,
          themeStage: '',
        });
      }
    }
  }
  function closeThemeLog() {
    update({ showThemeLog: false });
    if (!live.current.busy) update({ error: '' });
  }
  function themeFailure() {
    return (
      <GitFailure
        source="SettingsView"
        message={live.current.error}
        disabled={live.current.busy}
        onAuthorized={() => {
          if (!canInteract()) return;
          update({ error: '' });
          update({ themeLog: [...live.current.themeLog, '仓库授权已更新'] });
        }}
      />
    );
  }
  function themeUpdateControls() {
    const check = live.current.themeCheck;
    const disabled =
      live.current.busy ||
      derived.themeDirty ||
      live.current.branchPending ||
      live.current.unknownSaveObligation;
    const updatesVersion = check?.pinned || !!check?.packageRevision;
    const sameVersion =
      updatesVersion && !check?.requiresResolution && check?.currentVersion === check?.channelVersion;
    const destinationHint =
      check?.destination === 'workspace'
        ? saveContext.value.workspaceCanSync
          ? '提交后将同步当前分支，包括已有的待推送提交。'
          : '确认后将仅提交到本地 Git。'
        : check?.destination === 'remote'
          ? updatesVersion
            ? '确认后将提交并推送版本变更。'
            : '确认后将提交并推送重建请求。'
          : updatesVersion
            ? '确认后将写入版本设置。'
            : '确认后将写入重建注释，供你提交。';
    return (
      <div className="full-width theme-update-controls">
        {live.current.dependencyHint && (
          <p className="theme-dependency-hint">{t(live.current.dependencyHint)}</p>
        )}
        {derived.themeDirty ? (
          <p className="muted small">{t('保存版本设置后可检查更新。')}</p>
        ) : (
          check && (
            <div role="status" className="theme-version-result">
              {check.pinned && check.currentVersion && (
                <p>
                  {t('已固定版本 {version}', {
                    version: check.currentVersion,
                  })}
                </p>
              )}
              {!check.pinned && check.packageRevision && check.currentVersion && (
                <p>
                  {t('仓库主题版本 {version}', {
                    version: check.currentVersion ?? '',
                  })}
                </p>
              )}
              <p>
                <strong>
                  {t('渠道当前版本 {version}', {
                    version: check.channelVersion,
                  })}
                </strong>
              </p>
              {!updatesVersion && (
                <p className="muted">{t('已部署版本未知。重新构建时会使用渠道当时的版本。')}</p>
              )}
              <p className="muted">{t(sameVersion ? '已是该渠道当前版本' : destinationHint)}</p>
            </div>
          )
        )}
        <div className="row">
          <Action
            className="secondary"
            type="button"
            disabled={disabled}
            onClick={() => void updateTheme(false)}
          >
            {t(live.current.themeOperation === 'check' ? '正在检查更新' : '检查更新')}
          </Action>
          {check && !sameVersion && !live.current.pendingThemeCommit && (
            <Action tone="primary"
              className="primary"
              type="button"
              disabled={disabled}
              onClick={() => void updateTheme(true)}
            >
              {t(
                live.current.themeOperation === 'apply'
                  ? '正在应用主题更新…'
                  : updatesVersion
                    ? '更新到此版本'
                    : '请求重新构建',
              )}
            </Action>
          )}
          {live.current.pendingThemeCommit && (
            <Action
              className="secondary"
              type="button"
              disabled={disabled}
              onClick={() => void updateTheme(true, true)}
            >
              {t('重试同步')}
            </Action>
          )}
        </div>
        {live.current.showThemeLog && isMergeConflict(live.current.error) ? (
          <WorkspaceMerge onCancel={closeThemeLog} onMerged={() => {
            update({ error: '', themeLog: ['冲突已合并到本地，等待同步。'] });
          }} />
        ) : live.current.showThemeLog && (
          <Modal
            className="quick-sync-progress theme-progress"
            label={t('主题维护')}
            onCancel={closeThemeLog}
          >
            <h2>{t('主题维护')}</h2>
            {live.current.themeLog.length > 0 && (
              <ol role="status">
                {live.current.themeLog.map((step, index) => (
                  <li key={index}>{t(step)}</li>
                ))}
              </ol>
            )}
            {live.current.themeStage && <LoadingState layout="operation" label={live.current.themeStage} />}
            {live.current.error && themeFailure()}
            {live.current.pendingThemeCommit && !live.current.error && !live.current.busy && (
              <Action tone="primary" type="button" className="primary" onClick={() => void updateTheme(true, true)}>
                {t('重试同步')}
              </Action>
            )}
            <Action type="button" className="secondary" onClick={closeThemeLog}>
              {t('关闭')}
            </Action>
          </Modal>
        )}
      </div>
    );
  }
  const headerBack = props.onBackAction;
  // A retired form can only exit to the dashboard, even if its previous route belongs to the old workspace.
  useLayoutEffect(() => {
    if (!live.current.retired || !headerBack) return;
    headerBack({
      label: t('工作台'),
      className: 'settings-exit',
      onClick: exit,
    });
    return () => headerBack(null);
  }, [snapshot.retired, locale.value, headerBack]);
  function languageControls() {
    const options = props.languages?.languages;
    if (!options || options.length < 2) return null;
    const blocked = live.current.busy || live.current.unknownSaveObligation || live.current.branchPending;
    function choose(code: string) {
      if (blocked || !canInteract() || code === initialLanguage) return;
      if (derived.dirty) update({ pendingLanguage: code });
      else props.onChangeLanguage?.(code, live.current.saveMode);
    }
    return (
      <div className="settings-languages" role="group" aria-label={t('语言版本')}>
        {options.length <= 3 ? (
          options.map((code) => (
            <button
              type="button"
              key={code}
              disabled={blocked}
              aria-pressed={code === initialLanguage}
              data-language={code}
              onClick={() => choose(code)}
            >
              {languageName(code)}
            </button>
          ))
        ) : (
          <select
            aria-label={t('语言版本')}
            name={initialGroup + '-language'}
            disabled={blocked}
            value={initialLanguage}
            onChange={(event) => choose(event.currentTarget.value)}
          >
            {options.map((code) => (
              <option key={code} value={code}>
                {languageName(code)}
              </option>
            ))}
          </select>
        )}
      </div>
    );
  }
  async function finishSwitch(saveFirst: boolean) {
    const target = live.current.pendingLanguage;
    if (
      !target ||
      !canInteract() ||
      live.current.busy ||
      live.current.branchPending ||
      live.current.unknownSaveObligation
    )
      return;
    update({ pendingLanguage: '' });
    if (saveFirst && (!(await save()) || derived.dirty)) return;
    if (!canInteract()) return;
    // Switching unmounts this language before the post-save layout effect can run.
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      // A disabled storage backend has no restorable draft.
    }
    const receipt = saveFirst ? live.current.message : undefined;
    if (canInteract()) props.onChangeLanguage?.(target, live.current.saveMode, receipt);
  }
  function switchDialog() {
    if (!live.current.pendingLanguage) return null;
    const cancel = () => {
      update({ pendingLanguage: '' });
    };
    return (
      <Modal className="creation-modal" label={t('切换语言')} initialFocus=".settings-switch-actions button" onCancel={cancel}>
        <div className="modal">
          <h2>{t('切换语言')}</h2>
          <p>
            {t('切换到 {target} 前，是否保存 {current} 的修改？', {
              target: languageName(live.current.pendingLanguage),
              current: languageName(initialLanguage),
            })}
          </p>
          <div className="row settings-switch-actions">
            <Action className="secondary" type="button" onClick={cancel}>
              {t('取消')}
            </Action>
            <Action className="secondary" type="button" onClick={() => finishSwitch(false)}>
              {t('放弃并切换')}
            </Action>
            <Action tone="primary" className="primary" type="button" onClick={() => finishSwitch(true)}>
              {t('{mode}并切换', {
                mode: t(saveModeLabel[live.current.saveMode]),
              })}
            </Action>
          </div>
        </div>
      </Modal>
    );
  }
  function aboutWidgetSwitch(field: Field) {
    const item = aboutWidgetFields[field.path];
    if (!item || initialGroup !== 'about') return null;
    const layoutPath = 'extra.about.widget_list';
    const layout = snapshot.values[layoutPath];
    if (!Array.isArray(layout)) return null;
    const visible = layout.includes(item.widget);
    return (
      <SwitchField className="full-width" name={layoutPath + '.' + item.widget}
        label={t(item.label)} checked={visible} disabled={snapshot.busy}
        hint={!visible ? t('关闭时仍可保存内容。开启后可在「页面布局」调整顺序。') : undefined}
        onChange={enabled => {
          if (!canInteract()) return;
          const order = aboutOrderWithHidden(layout, widgetOrder.current);
          if (enabled && !order.includes(item.widget)) order.push(item.widget);
          widgetOrder.current = order;
          const next = order.filter(widget => widget === item.widget ? enabled : layout.includes(widget));
          update({ values: { ...live.current.values, [layoutPath]: next } });
        }}
      />
    );
  }
  function inheritanceControl(field: Field) {
    if (!derived.localization) return null;
    const overridden = isOverridden(field.path);
    const action = overridden ? t('恢复继承') : t('设为独立配置');
    return (
      <div className="settings-inheritance small">
        <span>
          {overridden
            ? t('独立配置')
            : t('继承自 {language}', {
                language: languageName(derived.localization.defaultLanguage),
              })}
        </span>
        <Action tone="quiet"
          type="button"
          className="text-button"
          aria-label={t(field.label) + ' ' + action}
          disabled={snapshot.busy}
          onClick={() => toggleOverride(field.path)}
        >
          {action}
        </Action>
        {!overridden && Object.hasOwn(snapshot.previousOverrides, field.path) && (
          <span role="status">{t('重新设为独立配置可找回刚才的内容。')}</span>
        )}
      </div>
    );
  }
  const exitControl = () =>
    !headerBack && <PageBackButton label={t('工作台')} className="settings-exit" onClick={exit} />;
  const Heading = props.singleGroup ? 'h2' : props.embedded ? 'h3' : 'h1';
  const settingsPending = derived.dirty || snapshot.branchPending || snapshot.unknownSaveObligation;
  const showInTitle = !props.embedded && !snapshot.busy && (settingsPending || snapshot.saved);
  let saveStatus: StatusLabel = props.embedded ? '设置已保存' : '已保存';
  if (snapshot.busy && !snapshot.themeOperation) {
    saveStatus = '正在保存…';
  } else if (settingsPending) {
    saveStatus = '有未保存的更改';
  } else if (props.contentDirty) {
    saveStatus = '正文与属性未保存';
  }
  return (
    <formContext.Provider value={form}>
      {ownsInstance() && prompt}
      {!props.embedded && ownsInstance() && (
        <NavigationRefresh
          label="刷新页面"
          busy={snapshot.busy || (!snapshot.settings && !snapshot.error && !snapshot.mainNeedsReload)}
          blocked={derived.dirty || snapshot.branchPending || snapshot.unknownSaveObligation}
          onRefresh={reload}
        />
      )}
      {!ownsInstance() ? (
        <section className="notice settings-retired" role="status">
          <p>{t('当前会话或连接已更换，此设置页已停用。')}</p>
          {exitControl()}
        </section>
      ) : snapshot.settings ? (
        <section
          data-settings-group={props.group}
          onFocus={event => {
            const target = event.target;
            if (target.tabIndex < 0 || target.closest('dialog, .section-nav, .page-heading')) return;
            if (target.matches(':focus-visible')) scrollInSection(target, 'nearest');
          }}
          className={classes('settings-page', {
            'embedded-settings': props.embedded,
          })}
        >
          <div className="page-heading" ref={settingsHeading} tabIndex={-1}>
            {initialGroup !== 'page-subscribe' && (
              <div>
                {(!props.embedded || props.singleGroup) && <Heading>{t(props.groupLabel || snapshot.settings.title)}</Heading>}
                {initialGroup === 'robots' && <p className="muted small">{t(snapshot.settings.description)}</p>}
                {props.singleGroup && (
                  <p className="muted small">{t('每组模板设置需单独保存。使用此模板的页面和继承设置的其他语言也会受影响。')}</p>
                )}
                {props.headingControl}
                {languageControls()}
                {switchDialog()}
              </div>
            )}
            <PageActions>
              <div className="row settings-save-actions">
                <span
                  role="status"
                  data-show-in-title={showInTitle || undefined}
                  className={classes('settings-state', {
                    pending: props.contentDirty || settingsPending,
                  })}
                >
                  <StatusBadge status={saveStatus} />
                </span>
                <SaveButton
                  mode={snapshot.saveMode}
                  label={
                    props.embedded
                      ? t(
                          snapshot.saveMode === 'branch'
                            ? '分支保存设置'
                            : snapshot.saveMode === 'remote'
                              ? '远端保存设置'
                              : '本地保存设置',
                        )
                      : undefined
                  }
                  onModeChange={(value: SaveMode) => {
                    if (canInteract()) update({ saveMode: value });
                  }}
                  canInteract={canInteract}
                  dirty={derived.dirty || snapshot.branchPending}
                  busy={snapshot.busy}
                  disabled={
                    snapshot.unknownSaveObligation ||
                    (!derived.dirty && !snapshot.branchPending && snapshot.saveMode !== 'branch')
                  }
                  onSave={() => {
                    void save();
                  }}
                />
              </div>
            </PageActions>
          </div>
          {affectedLanguages.length > 0 && (
            <p role="status" className="notice">
              {t('这些更改也会影响继承设置的语言（{languages}）。若要保持原样，请先在相应语言中设为独立配置。', {
                languages: affectedLanguages.map(languageName).join(', '),
              })}
            </p>
          )}
          {snapshot.unknownSaveObligation ? (
            <p role="status" className="notice">
              {t(
                snapshot.busy
                  ? '登录信息已更新，先前保存的结果暂时无法确认。请等待保存请求结束。'
                  : '先前保存的结果无法确认，当前表单和版本信息未更新。',
              )}
            </p>
          ) : null}
          {!props.embedded && exitControl()}
          {snapshot.savedBranch && <div className="saved-branch">
            {t('上次另存的分支')} <code dir="ltr">{snapshot.savedBranch}</code>
          </div>}
          {snapshot.showThemeLog ? null : snapshot.error && snapshot.pendingThemeCommit ? (
            themeFailure()
          ) : snapshot.error && !imageField ? (
            <ErrorNotice source="SettingsView" message={snapshot.error}>
              {' '}
              {conflict && !snapshot.branchPending && !snapshot.unknownSaveObligation ? (
                <Action tone="quiet" onClick={keepChangesAndReload}>{t('保留修改副本并加载新版')}</Action>
              ) : !derived.dirty && !snapshot.branchPending && !snapshot.unknownSaveObligation ? (
                <Action tone="quiet" className="text-button" onClick={reload}>{t('重新加载')}</Action>
              ) : null}
            </ErrorNotice>
          ) : null}
          {snapshot.message && (
            <Toast
              inline={initialGroup === 'theme' || props.embedded}
              severity={derived.dirty ? 'info' : 'success'}
              key={t(snapshot.message)}
            >
              {t(snapshot.message)}
            </Toast>
          )}
          {reviewChanges && (
            <section className="settings-review">
              <strong ref={reviewHeading} tabIndex={-1}>{t('待合并的修改副本')}</strong>
              <p className="small">
                {updatedFields.length
                  ? t('新版中有变化的设置：{fields}', { fields: updatedFields.map(field => t(field.label)).join(t('、')) })
                  : t('本页的设置值没有变化。共用同一文件的其他设置可能有更新。')}
              </p>
              <p className="small">{t('下方表单是最新版本。请对照副本重新填写并保存，离开前请复制仍需保留的内容。')}</p>
              {Object.entries(reviewChanges.edits).map(([path, value]) => {
                const field = snapshot.settings?.fields.find(item => item.path === path);
                const label = t(field?.label || path);
                const changedByBoth = updatedFields.some(item => item.path === path);
                const text = reviewValue(path, value);
                return (
                  <div key={path} className="field">
                    <label>
                      {label}
                      {changedByBoth && <span className="small">{t('双方都改了此项，请先核对新版。')}</span>}
                      <textarea readOnly rows={text.length > 80 || text.includes('\n') ? 6 : 1} value={text}
                        onFocus={event => event.currentTarget.select()} />
                    </label>
                    {field && !changedByBoth && !changedPaths.has(path) && (
                      <Action tone="quiet" disabled={!snapshot.ready || snapshot.busy}
                        aria-label={t('填回「{label}」', { label })}
                        onClick={() => reapplyEdit(path, value)}>{t('填回表单')}</Action>
                    )}
                  </div>
                );
              })}
              <Action tone="quiet" onClick={() => setReviewChanges(undefined)}>{t('关闭副本')}</Action>
            </section>
          )}
          <div
            className="card settings-card"
            ref={settingsCard}
            tabIndex={-1}
            role="group"
            aria-label={t(props.groupLabel || snapshot.settings.title)}
          >
            {initialGroup === 'site' && derived.localization && (
              <p className="settings-language-hint muted small">
                {t('站点地址、时区等全站设置请在默认语言中编辑。')}
              </p>
            )}
            {snapshot.relationsError || snapshot.relationsNeedsRetry ? (
              <ErrorNotice
                source="SettingsView"
                message={snapshot.relationsError || '登录信息已更新，请重试加载选项。'}
                prefix={snapshot.relationsError ? t('无法加载可选内容：') : undefined}
              >
                {' '}
                <Action tone="quiet"
                  className="text-button"
                  onClick={() => {
                    loadRelations(true);
                  }}
                >
                  {t('重试选项')}
                </Action>
              </ErrorNotice>
            ) : null}
            {sectioned && (
              <SectionNav
                label={snapshot.settings.title}
                items={sections.map(section => ({
                  id: section.title,
                  label: section.title,
                  changed: section.fields.some(field => changedPaths.has(field.path)),
                }))}
                current={activeSection}
                onSelect={selectSection}
              />
            )}
            <div className="settings-groups">
              {fieldGroups.map((section, index) => (
                <SettingsSection
                  key={section.title || index}
                  title={section.title && !sectioned ? t(section.title) : undefined}
                  panel={section.title && sectioned ? section.title : undefined}
                  hidden={sectioned && !!section.title && section.title !== general && section.title !== activeSection}
                  heading={props.singleGroup ? 'h3' : props.embedded ? 'h4' : 'h2'}
                >
                  {section.title === threadTitleGroup.title ? threadTitleControls() : null}
                  {section.fields
                    .filter(
                      (field) =>
                        field.path !== 'extra.theme.version' || live.current.values['extra.theme.pinned'],
                    )
                    .map((field) => {
                      if (field.path === 'shortlinks') {
                        return (
                          <PromotionSettings key={field.path} ref={promotionForm} settings={snapshot.values.shortlinks as Promotion}
                            baseline={snapshot.baseline.shortlinks as Promotion}
                            onBackAction={props.onBackAction}
                            savedLinks={(snapshot.baseline.shortlinks as Promotion)?.links.length ?? 0}
                            savedChannels={(snapshot.baseline.shortlinks as Promotion).channels}
                            trackingReady={snapshot.settings?.shortLinkTrackingReady}
                            onAnalytics={props.onNavigate && (() => props.onNavigate?.('analytics'))}
                            saving={snapshot.busy}
                            address={saveContext.value.siteAddress}
                            onChange={shortlinks => {
                              if (canInteract()) update({ values: { ...live.current.values, shortlinks } });
                            }} />
                        );
                      }
                      const control = (
                        <>
                          {field.path !== subscriptionChannelsPath && inheritanceControl(field)}
                          {field.kind === 'structured' ? (
                            structuredControl(field)
                          ) : (
                            <FormField
                              value={live.current.values[field.path]}
                              name={field.path}
                              label={t(field.label)}
                              kind={field.kind}
                              hint={field.path === 'base_url' && addressError ? undefined :
                                field.path === 'post.today_recommend.post_path' ? todayIssue() :
                                  t(field.path === threadLengthPath ? threadLengthHint : field.hint)}
                              disabled={
                                initialGroup === 'robots' &&
                                field.path !== 'extra.robots.allow' &&
                                (live.current.values['extra.robots.allow'] === false ||
                                  (field.path === 'extra.robots.index_friends' &&
                                    live.current.values['extra.robots.friends'] === false))
                              }
                              className={classes({
                                'full-width':
                                  field.kind === 'textarea' || field.path === 'extra.robots.allow',
                              })}
                              onChange={($event) => {
                                if (!canInteract()) return;
                                if (
                                  field.path === 'extra.theme.channel' ||
                                  (field.path === 'extra.theme.pinned' && !$event)
                                ) {
                                  update({
                                    values: {
                                      ...live.current.values,
                                      ['extra.theme.version']: '',
                                    },
                                  });
                                }
                                update({
                                  values: {
                                    ...live.current.values,
                                    [field.path]: $event,
                                  },
                                });
                              }}
                            />
                          )}
                        </>
                      );
                      const fieldControl = derived.localization ? (
                        <div
                          className={classes('settings-localized-field', {
                            'full-width': field.kind === 'structured' || field.kind === 'textarea',
                          })}
                        >
                          {control}
                        </div>
                      ) : control;
                      return (
                        <Fragment key={field.path}>
                          {field.path === 'menu.nav_menu' && navigationPreview()}
                          {aboutWidgetSwitch(field)}
                          {section.title === subscriptionFeedGroup.title && field.path === threadPrefixPath && (
                            <>
                              <h4 className="full-width">{t(threadTitleGroup.title)}</h4>
                              {threadTitleControls()}
                            </>
                          )}
                          {field.path === 'base_url' ? (
                            <fieldValidation.Provider value={{
                              errors: addressError ? { base_url: addressError } : {},
                              reveal: revealAddress ? { name: 'base_url' } : undefined,
                            }}>
                              {fieldControl}
                              {!addressError && !isPublicRoot(snapshot.values.base_url) && (
                                <small className="muted full-width">{t('当前为预览地址，请在对外分发前设置正式域名。')}</small>
                              )}
                            </fieldValidation.Provider>
                          ) : (
                            <fieldValidation.Provider value={{ errors: displayIssues, reveal: revealField }}>
                              {fieldControl}
                            </fieldValidation.Provider>
                          )}
                        </Fragment>
                      );
                    })}
                  {initialGroup === 'analytics' && snapshot.values['extra.site.analytics.custom.shortlinks'] === true &&
                    snapshot.values[enableScript] !== true && (
                      <p role="status" className="notice">
                        {t('自定义统计已关闭。可以保留此设置，但短链跳转页不会加载统计脚本。')}
                      </p>
                  )}
                  {initialGroup === 'analytics' && props.onNavigate && (
                    <div className="row">
                      <Action tone="quiet" className="text-button" icon="arrow" onClick={() => props.onNavigate?.('promotion')}>
                        {t('跳转与统计')}
                      </Action>
                    </div>
                  )}
                  {initialGroup === 'theme' && section.title === '主题版本' ? themeUpdateControls() : null}
                  {section.title === threadTitleGroup.title || section.title === subscriptionFeedGroup.title ? (
                    <small className="muted full-width">
                      {t('仅为无标题动态生成标题。摘要不含前缀，标题和摘要截断时会在末尾追加省略号。')}
                    </small>
                  ) : null}
                </SettingsSection>
              ))}
              {props.onNavigate && (isGeo || ['social', 'site', 'robots'].includes(initialGroup)) && (
                <div className="row geo-settings-nav">
                  {isGeo && <Action tone="quiet" onClick={() => props.onNavigate?.('site', 'extra.site.author.bio')}>{t('作者身份')}</Action>}
                  {initialGroup !== 'social' && <Action tone="quiet" onClick={() => props.onNavigate?.('social')}>{t('社交媒体')}</Action>}
                  {isGeo && (!snapshot.settings.geo || (snapshot.settings.geo.allow && snapshot.settings.geo.enabled)) && <Action tone="quiet" onClick={() => props.onNavigate?.('robots')}>{t('抓取许可')}</Action>}
                  {!isGeo && <Action tone="quiet" onClick={() => props.onNavigate?.('geo')}>{t('GEO 管理')}</Action>}
                </div>
              )}
              {isGeo && <GeoOnlineLinks config={snapshot.settings.geo} languages={props.languages}
                language={initialLanguage} items={snapshot.onlineItems} />}
            </div>
          </div>
          {props.discardHint}
          {snapshot.settings.inactiveFriendList && (
            <p className="muted small" role="status">
              {t(initialGroup === 'friends'
                ? '当前语言使用静态友链清单。此处的更改会保存，切换到动态友链后才会展示。'
                : '当前语言使用动态友链清单。此处的更改会保存，切换到静态友链后才会展示。')}
            </p>
          )}
          {obligation && (
            <Action tone="quiet" className="text-button settings-discard" onClick={reload}>
              {t('放弃更改并重新加载')}
            </Action>
          )}
          {props.embedded && pageActionHost === undefined && exitControl()}
          {initialGroup === 'robots' && (
            <p className="muted small">
              {t('抓取许可只约束遵守 robots.txt 的爬虫。页面仍可公开访问，订阅内容不受影响。')}
            </p>
          )}
          {snapshot.settings.id === 'taxonomies' ? (
            <p className="muted small">{t('可以修改显示名称。移除或更改标识前，请先移除内容中对此标签或分类的引用。')}</p>
          ) : null}
        </section>
      ) : snapshot.mainNeedsReload ? (
        <section className="notice" role="status">
          <p>{t('登录信息已更新，请重新加载设置。')}</p>
          <Action tone="quiet" className="text-button" onClick={reload}>
            {t('重新加载')}
          </Action>
          {exitControl()}
        </section>
      ) : snapshot.error ? (
        <ErrorNotice source="SettingsView" message={snapshot.error}>
          {' '}
          <button
            ref={retryButton}
            onClick={() => {
              reload();
            }}
          >
            {t('重试')}
          </button>
        </ErrorNotice>
      ) : (
        <LoadingState label="正在读取配置…" layout={props.embedded ? 'fields' : 'settings'} />
      )}
    </formContext.Provider>
  );
}
