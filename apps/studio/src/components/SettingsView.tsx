import { useStudioPrompt } from './design/Prompt';
import { StatusBadge } from './design/StatusBadge';
import { ContentGroupSummary } from './ContentGroup';
import { Action, SettingsSection, SwitchField } from './design/Controls';
import { NavigationRefresh, PageActionHost, PageActions } from '../navigation-refresh';
import type { ReactNode } from 'react';
import { Toast } from './Toast';
import { ErrorNotice } from './ErrorNotice';
import { GitFailure } from '../../platform/GitFailure';
import Modal from './Modal';
import type { WorkspaceStatus } from '../../shared/workspace';
import SaveButton from './SaveButton';
import PageBackButton, { type PageBackAction } from './PageBackButton';
import { documentOwner, saveContext, saveModeLabel } from '../save-preferences';
import type { SaveMode } from '../../shared/save';
import { stringValues, type Choice } from '../../shared/choices';
import { isPublishedContent } from '../thread-detail';
import { subscriptionChannelsPath, subscriptionPromptPath } from '../../shared/page-settings';
import {
  geoRecommendationsPath,
  homeThreadFields,
  threadLengthPath,
  threadPrefixPath,
  threadTitleError,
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
import { formContext } from '../form-context';
import { languageName, locale, t, type Message } from '../i18n';
import { classes } from '../ui';
import { useApiState, subscribeConnection } from '../api';
import { useTranslation, subscribeLocale } from '../i18n';
import { useContext, useRef, useState, useLayoutEffect, Fragment } from 'react';
import FormField from './FormField';
import PromotionSettings from './PromotionSettings';
import { promotionSettings, type Promotion } from '../../../../packages/theme/src/lib/promotion';
import LoadingState from './LoadingState';
import ValueEditor from './ValueEditor';
import SocialLinksField from './SocialLinksField';
import GeoOnlineLinks from './GeoOnlineLinks';
import type { ThemeUpdateCheck, ThemeUpdateResult } from '../../shared/theme-update';
import { notifyWorkspaceChanged } from '../workspace-events';
type Props = {
  group: string;
  onNavigate?(group: string): void;
  onBackAction?(action: PageBackAction | null): void;
  embedded?: boolean;
  singleGroup?: boolean;
  legacyShortcode?: boolean;
  groupLabel?: string;
  language?: string;
  initialMode?: SaveMode;
  languages?: ContentLanguages;
  headingControl?: ReactNode;
  onDirty?(value: boolean): void;
  onExit?(): void;
  onSaved?(): void;
  onChangeLanguage?(language: string, mode: SaveMode): void;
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
    relationsLoading: false,
    relationsError: '' as Message,
    overrideModes: {} as Record<string, boolean>,
    pendingLanguage: '',
  }));
  const live = useRef(snapshot);
  function update(patch: Partial<typeof snapshot>) {
    const next = {
      ...live.current,
      ...patch,
    };
    live.current = next;
    setSnapshot(next);
  }
  const derived = {
    get unresolved() {
      return live.current.unresolvedItems.map((item) => `${item.title}: ${t(item.linkWarning)}`);
    },
    get candidates() {
      return live.current.postItems.filter(
        (item) => !recommendationLanguage || !item.lang || item.lang === recommendationLanguage,
      );
    },
    get posts(): Choice[] {
      return derived.candidates.map((item) => ({
        value: item.path.replace(/^content\//, ''),
        label: `${item.title} (${t('文件位置')}：${item.path.replace(/^content\//, '')})`,
      }));
    },
    get siteLinks() {
      return [
        {
          value: '/',
          label: t('首页'),
        },
        ...live.current.links.filter((item) => item.value !== '/'),
      ];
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
  const isGeo = initialGroup === 'geo';
  const recommendationLanguage = initialGroup === 'recommendations' || isGeo
    ? initialLanguage || props.languages?.defaultLanguage
    : undefined;
  const previousGeoPicks = useRef<Json[]>([]);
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
    return (
      <div className="full-width">
        {isGeoList && (
          <SwitchField
            name={field.path}
            label={t('单独选择 AI 索引推荐')}
            hint={t('关闭时沿用首页手选列表。开启后可排序，留空只列最新内容。')}
            checked={Array.isArray(value)}
            onChange={(enabled) => {
              if (Array.isArray(value)) previousGeoPicks.current = value;
              change(enabled ? previousGeoPicks.current : 'home');
            }}
          />
        )}
        {field.hint && <p className="muted small">{t(field.hint)}</p>}
        {(!isGeoList || Array.isArray(value)) && (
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
        )}
        {field.path === subscriptionChannelsPath && (
          <div className="subscription-scope">
            <small className="muted">{t(snapshot.settings?.description)}</small>
            {inheritanceControl(field)}
          </div>
        )}
      </div>
    );
  }
  function recommendationNotes() {
    if (!recommendationLanguage || live.current.relationsLoading || live.current.relationsError) return null;
    const recommended = stringValues(live.current.values[isGeo ? geoRecommendationsPath : 'post.recommend_posts']);
    const today = String(live.current.values['post.today_recommend.post_path'] || '');
    const notes: string[] = [];
    for (const path of new Set([...recommended, today])) {
      if (!path) continue;
      const source = live.current.postItems.find((item) => item.path === 'content/' + path);
      if (!source) {
        notes.push(
          t('找不到推荐内容 {path}', {
            path,
          }),
        );
        continue;
      }
      const target =
        !source.lang || source.lang === recommendationLanguage
          ? source
          : derived.candidates.find(
              (item) => item.translationKey && item.translationKey === source.translationKey,
            );
      if (!target) {
        notes.push(
          t('缺少当前语言的译文 {path}', {
            path,
          }),
        );
      } else if (!isPublishedContent(target, Date.now(), props.languages?.timezone)) {
        notes.push(
          t('当前语言版本尚未发布 {path}', {
            path,
          }),
        );
      } else if (isGeo && target.excludeMarkdown) {
        notes.push(t('该页禁止抓取或没有可收录的正文 {path}', { path }));
      } else if (source !== target) {
        notes.push(
          t('{path} 将显示为「{title}」', {
            path,
            title: target.title,
          }),
        );
      }
    }
    return (
      <div className="settings-language-hint muted small" role="status">
        {isGeo
          ? t('最多展示 6 篇，按发布日期补足。重复、缺少译文或不允许收录的内容会跳过。')
          : t('推荐列表为空或主题使用最新文章模式时，首页会展示当前语言的最新文章。')}
        {notes.map((note) => (
          <div key={note}>{note}</div>
        ))}
      </div>
    );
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
      const items = await api<ArticleSummary[]>(
        '/content' + (runtime.relationsRefreshPending ? '?refresh=1' : ''),
      );
      if (!current()) return;
      const nextUnresolved = items.filter((item) => item.linkWarning);
      const nextPosts = items.filter(
        (item) => !item.error && item.kind !== 'page' && !/\/_index(?:\.[^.]+)?\.md$/.test(item.path)
          && (!isGeo || item.kind === 'article' || item.kind === 'collection'),
      );
      const nextLinks = [
        ...items
          .filter((item) => !item.error && item.publicPath && item.render !== false)
          .map((item) => ({
            value: item.publicPath!,
            label: item.title,
          })),
      ].filter((item, index, all) => all.findIndex((other) => other.value === item.value) === index);
      if (!current()) return;
      update({
        unresolvedItems: nextUnresolved,
        postItems: nextPosts,
        onlineItems: isGeo ? items : [],
        links: nextLinks,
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
    : '按字符计数，包含前缀、空格和标点。';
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
            {problem ? t(problem) : automaticThreadTitle(example, prefix, length, threadLanguage)}
          </output>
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
    analytics: [
      { title: 'Umami', paths: [
        'extra.site.analytics.umami.enable', 'extra.site.analytics.umami.js',
        'extra.site.analytics.umami.id', 'extra.site.analytics.umami.shortlink_id',
        'extra.site.analytics.umami.remote_url', 'extra.site.analytics.umami.domain',
        'extra.site.analytics.umami.track_external_link',
      ] },
      { title: '自定义统计脚本', paths: [
        'extra.site.analytics.custom.enable', 'extra.site.analytics.custom.script',
        'extra.site.analytics.custom.shortlinks',
      ] },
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
      { title: '', paths: [subscriptionChannelsPath] },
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
        ],
      },
      {
        title: '显示效果',
        paths: ['extra.style.universe'],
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
    if (restore)
      update({
        values: {
          ...live.current.values,
          [path]: structuredClone(derived.localization!.inherited[path]),
        },
      });
    update({
      overrideModes: {
        ...live.current.overrideModes,
        [path]: !restore,
      },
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
      previousGeoPicks.current = [];
      let nextModes: Record<string, boolean> = {};
      let nextValues = structuredClone(result.values),
        nextBaseline = structuredClone(result.values),
        nextRevision = result.revision,
        restored = false;
      try {
        let draft = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
        if (!draft && initialIdentity) {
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
          if (initialGroup === 'promotion') {
            // A restored tab can still contain settings from before modes moved to links.
            draft.values.shortlinks = promotionSettings(draft.values.shortlinks);
            draft.baseline.shortlinks = promotionSettings(draft.baseline.shortlinks);
          }
          nextModes = draft.overrideModes ?? {};
          nextValues = draft.values;
          nextBaseline = draft.baseline;
          nextRevision = draft.revision;
          restored = true;
        }
      } catch {
        /* Invalid or unavailable tab storage does not block loading. */
      }
      if (!current()) return;
      runtime.mainPending = false;
      update({
        settings: {
          ...result,
          revision: nextRevision,
        },
        overrideModes: nextModes,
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
    if (derived.dirty || live.current.branchPending || live.current.unknownSaveObligation) {
      showPrompt({
        title: t('有未保存的更改'),
        message: t('重新加载会丢弃当前未保存修改，继续吗？'),
        action: t('放弃更改并重新加载'),
        destructive: true,
        onConfirm: () => reloadSettings(authentication),
      });
      return;
    }
    reloadSettings(authentication);
  }
  function reloadSettings(authentication: number) {
    if (!canInteract() || live.current.busy || authentication !== authenticationEpoch.value) return;
    try {
      sessionStorage.removeItem(storageKey);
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
  async function save() {
    if (
      !canInteract() ||
      !live.current.ready ||
      !live.current.settings ||
      live.current.busy ||
      live.current.unknownSaveObligation
    )
      return;
    if (promotionForm.current && !promotionForm.current.reportValidity()) return;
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
        });
      }
      update({ baseline: submitted });
      const socialEdited = Object.keys(input.changes).some(path => path === 'extra.social' || path.endsWith('.social.labels'));
      if (live.current.settings?.social?.legacy && socialEdited && !result.branchPending) {
        const settings = live.current.settings!;
        update({ settings: { ...settings, social: { ...settings.social!, legacy: false } } });
      }
      runtime.themeBranchRevision = result.themeBranchRevision;
      update({
        branchPending: result.branchPending === true,
        savedBranch: result.branch || '',
        message: result.branchPending ? '' : result.message,
      });
      if (result.branchPending) update({ error: result.message });
      operation.initiated = false;
      if (current() && !result.branchPending) {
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
        update({ error: errorMessage(reason) });
        update({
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
        {live.current.showThemeLog && (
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
    if (saveFirst) {
      if (!(await save()) || derived.dirty) return;
    } else {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        // A disabled storage backend has no restorable draft.
      }
    }
    if (canInteract()) props.onChangeLanguage?.(target, live.current.saveMode);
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
          onClick={() => toggleOverride(field.path)}
        >
          {action}
        </Action>
      </div>
    );
  }
  const exitControl = () =>
    !headerBack && <PageBackButton label={t('工作台')} className="settings-exit" onClick={exit} />;
  const Heading = props.singleGroup ? 'h2' : props.embedded ? 'h3' : 'h1';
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
          className={classes('settings-page', {
            'embedded-settings': props.embedded,
          })}
        >
          <div className="page-heading">
            {initialGroup !== 'page-subscribe' && (
              <div>
                <Heading>{t(props.groupLabel || snapshot.settings.title)}</Heading>
                {(initialGroup === 'robots' || initialGroup === 'social' || isGeo) && <p className="muted small">{t(snapshot.settings.description)}</p>}
                {props.singleGroup && (
                  <p className="muted small">{t('同语言、同模板的页面共享设置，需单独保存。')}</p>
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
                  className={classes('settings-state', {
                    pending: derived.dirty || snapshot.branchPending || snapshot.unknownSaveObligation,
                  })}
                >
                  <StatusBadge
                    status={
                      snapshot.busy && !snapshot.themeOperation
                        ? '正在保存…'
                        : derived.dirty || snapshot.branchPending || snapshot.unknownSaveObligation
                          ? '有未保存的更改'
                          : '已保存'
                    }
                  />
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
          {snapshot.savedBranch ? <code className="saved-branch">{snapshot.savedBranch}</code> : null}
          {snapshot.showThemeLog ? null : snapshot.error && snapshot.pendingThemeCommit ? (
            themeFailure()
          ) : snapshot.error ? (
            <ErrorNotice source="SettingsView" message={snapshot.error}>
              {' '}
              <Action tone="quiet"
                className="text-button"
                onClick={() => {
                  reload();
                }}
              >
                {t('重新加载')}
              </Action>
            </ErrorNotice>
          ) : null}
          {snapshot.message ? <Toast inline key={t(snapshot.message)}>{t(snapshot.message)}</Toast> : null}
          {derived.dirty || snapshot.unknownSaveObligation || snapshot.branchPending ? (
            <Action tone="quiet"
              className="text-button settings-discard"
              onClick={() => {
                reload();
              }}
            >
              {t('放弃更改并重新加载')}
            </Action>
          ) : null}
          <div className="card settings-card" inert={!!derived.localization && snapshot.busy}>
            {recommendationNotes()}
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
            <div className="settings-groups">
              {props.onNavigate && (isGeo || ['social', 'site', 'robots'].includes(initialGroup)) && (
                <div className="row geo-settings-nav">
                  {isGeo && <Action onClick={() => props.onNavigate?.('site')}>{t('作者身份')}</Action>}
                  {initialGroup !== 'social' && <Action onClick={() => props.onNavigate?.('social')}>{t('社交媒体')}</Action>}
                  {isGeo && <Action onClick={() => props.onNavigate?.('robots')}>{t('抓取许可')}</Action>}
                  {!isGeo && <Action onClick={() => props.onNavigate?.('geo')}>{t('GEO 管理')}</Action>}
                </div>
              )}
              {derived.fieldGroups.map((section, index) => (
                <SettingsSection
                  key={section.title || index}
                  title={section.title ? t(section.title) : undefined}
                  heading={props.singleGroup ? 'h3' : props.embedded ? 'h4' : 'h2'}
                  collapsible={section.title === subscriptionFeedGroup.title}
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
                            savedLinks={(snapshot.baseline.shortlinks as Promotion)?.links.length ?? 0}
                            saving={snapshot.busy}
                            address={saveContext.value.siteAddress} changed={derived.dirty}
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
                              hint={t(field.path === threadLengthPath ? threadLengthHint : field.hint)}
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
                          {section.title === subscriptionFeedGroup.title && field.path === threadPrefixPath && (
                            <>
                              <h4 className="full-width">{t(threadTitleGroup.title)}</h4>
                              {threadTitleControls()}
                            </>
                          )}
                          {fieldControl}
                        </Fragment>
                      );
                    })}
                  {initialGroup === 'theme' && section.title === '主题版本' ? themeUpdateControls() : null}
                  {section.title === threadTitleGroup.title || section.title === subscriptionFeedGroup.title ? (
                    <small className="muted full-width">
                      {t('仅为无标题动态生成标题。摘要不含前缀，标题和摘要截断时会在末尾追加省略号。')}
                    </small>
                  ) : null}
                </SettingsSection>
              ))}
              {isGeo && <GeoOnlineLinks config={snapshot.settings.geo} languages={props.languages}
                language={initialLanguage} items={snapshot.onlineItems} />}
            </div>
          </div>
          {props.embedded && pageActionHost === undefined && exitControl()}
          {initialGroup === 'robots' && (
            <p className="muted small">
              {t('抓取许可只约束遵守 robots.txt 的爬虫。页面仍可公开访问，订阅内容不受影响。')}
            </p>
          )}
          {snapshot.settings.id === 'taxonomies' ? (
            <p className="muted small">{t('删除名称不会移除已有内容中的标签或分类。')}</p>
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
