import { StatusBadge } from './design/StatusBadge';
import { ContentGroupSummary } from './ContentGroup';
import { SettingsSection } from './design/Controls';
import { NavigationRefresh } from '../navigation-refresh';
import type { ReactNode } from 'react';
import { Toast } from './Toast';
import { ErrorNotice } from './ErrorNotice';
import { GitFailure } from '../../platform/GitFailure';
import Modal from './Modal';
import type { WorkspaceStatus } from '../../shared/workspace';
import SaveButton from './SaveButton';
import PageBackButton, { pageBackOverride } from './PageBackButton';
import { saveContext, saveModeLabel } from '../save-preferences';
import type { SaveMode } from '../../shared/save';
import { stringValues, type Choice } from '../../shared/choices';
import { isPublishedContent } from '../thread-detail';
import {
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
import { classes, component, Fragment, type StudioComponent } from '../react-component';
import { batch, computed, onBeforeUnmount, inject, ref, shallowRef, watch } from '../reactivity';
import FormField from './FormField';
import LoadingState from './LoadingState';
import ValueEditor from './ValueEditor';
import type { ThemeUpdateCheck, ThemeUpdateResult } from '../../shared/theme-update';
import { notifyWorkspaceChanged } from '../workspace-events';
type Props = {
  group: string;
  embedded?: boolean;
  singleGroup?: boolean;
  groupLabel?: string;
  language?: string;
  initialMode?: SaveMode;
  languages?: ContentLanguages;
  headingControl?: ReactNode;
};
type Events = {
  dirty: [value: boolean];
  saved: [];
  exit: [];
  changeLanguage: [language: string, mode: SaveMode];
  defaultLanguageChanged: [];
};
const themeFields = ['extra.theme.channel', 'extra.theme.pinned', 'extra.theme.version'];
const threadTitleGroup = {
  title: '动态订阅标题',
  paths: [threadPrefixPath, threadLengthPath],
};
const SettingsView: StudioComponent<Props, Events> = component<Props, Events>(
  'SettingsView',
  (props, emit, expose) => {
    const initialIdentityEpoch = identityEpoch.value,
      initialTransportGeneration = apiTransportGeneration.value,
      initialIdentity = session.value
        ? {
            id: session.value.identity.id,
            method: session.value.identity.method,
          }
        : null,
      initialGroup = props.group,
      initialLanguage = props.language;
    const endpoint = `/settings/${initialGroup}${initialLanguage ? `?language=${encodeURIComponent(initialLanguage)}` : ''}`;
    const storageKey = `studio-settings:${initialIdentity?.method}:${initialIdentity?.id}:${initialGroup === 'theme' ? 'appearance' : initialGroup}:${initialLanguage || 'default'}`;
    let alive = true,
      observedAuthenticationEpoch = authenticationEpoch.value;
    const retired = ref(initialIdentity === null),
      mainNeedsReload = ref(false),
      relationsNeedsRetry = ref(false),
      unknownSaveObligation = ref(false);
    const ready = ref(false),
      busy = ref(false),
      error = ref<Message>(''),
      message = ref<Message>('');
    const themeCheck = shallowRef<ThemeUpdateCheck | null>(null);
    const themeOperation = ref<'check' | 'apply' | null>(null);
    const dependencyHint = ref('');
    const themeLog = ref<Message[]>([]),
      showThemeLog = ref(false),
      pendingThemeCommit = ref('');
    let requestId = 0,
      mainPending = false;
    let relationsRequestId = 0,
      relationsRefreshPending = false,
      relationsAuthenticationEpoch = observedAuthenticationEpoch;
    let activeSave: {
      authentication: number;
      initiated: boolean;
    } | null = null;
    const saveMode = ref<SaveMode>(props.initialMode ?? saveContext.value.defaultMode),
      branchPending = ref(false),
      savedBranch = ref('');
    function ownsInstance() {
      return (
        alive &&
        !retired.value &&
        initialIdentity !== null &&
        session.value !== null &&
        identityEpoch.value === initialIdentityEpoch &&
        apiTransportGeneration.value === initialTransportGeneration &&
        props.group === initialGroup &&
        props.language === initialLanguage
      );
    }
    function reconcileBoundary() {
      if (!alive || retired.value) return;
      const owns = ownsInstance(),
        authentication = authenticationEpoch.value;
      if (owns && authentication === observedAuthenticationEpoch) return;
      // Revoke tokens before publishing reactive state or notifying parents.
      observedAuthenticationEpoch = authentication;
      requestId++;
      relationsRequestId++;
      const abandonedMain = mainPending;
      mainPending = false;
      batch(() => {
        if (!owns) retired.value = true;
        dependencyHint.value = '';
        showThemeLog.value = false;
        pendingThemeCommit.value = '';
        if (abandonedMain) mainNeedsReload.value = true;
        if (relationsLoading.value) relationsNeedsRetry.value = true;
        relationsLoading.value = false;
        themeCheck.value = null;
        if (activeSave?.initiated) unknownSaveObligation.value = true;
      });
    }
    function canInteract() {
      reconcileBoundary();
      return ownsInstance();
    }
    function exit() {
      reconcileBoundary();
      if (alive) emit('exit');
    }
    const settings = shallowRef<Settings | null>(null),
      values = ref<Record<string, Json>>({}),
      baseline = ref<Record<string, Json>>({});
    const unresolvedItems = ref<ArticleSummary[]>([]);
    const unresolved = computed(() =>
      unresolvedItems.value.map((item) => `${item.title}: ${t(item.linkWarning)}`),
    );
    const postItems = ref<ArticleSummary[]>([]);
    const recommendationLanguage =
      initialGroup === 'recommendations' ? initialLanguage || props.languages?.defaultLanguage : undefined;
    const candidates = computed(() =>
      postItems.value.filter(
        (item) => !recommendationLanguage || !item.lang || item.lang === recommendationLanguage,
      ),
    );
    const posts = computed<Choice[]>(() =>
      candidates.value.map((item) => ({
        value: item.path.replace(/^content\//, ''),
        label: `${item.title} (${t('文件位置')}：${item.path.replace(/^content\//, '')})`,
      })),
    );
    function recommendationNotes() {
      if (!recommendationLanguage || relationsLoading.value || relationsError.value) return null;
      const recommended = stringValues(values.value['post.recommend_posts']);
      const today = String(values.value['post.today_recommend.post_path'] || '');
      const notes: string[] = [];
      for (const path of new Set([...recommended, today])) {
        if (!path) continue;
        const source = postItems.value.find((item) => item.path === 'content/' + path);
        if (!source) {
          notes.push(
            t('找不到推荐内容 · {path}', {
              path,
            }),
          );
          continue;
        }
        const target =
          !source.lang || source.lang === recommendationLanguage
            ? source
            : candidates.value.find(
                (item) => item.translationKey && item.translationKey === source.translationKey,
              );
        if (!target) {
          notes.push(
            t('缺少当前语言的译文 · {path}', {
              path,
            }),
          );
        } else if (!isPublishedContent(target, Date.now(), props.languages?.timezone)) {
          notes.push(
            t('当前语言版本尚未发布 · {path}', {
              path,
            }),
          );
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
          {t('推荐列表为空或主题使用最新文章模式时，首页会展示当前语言的最新文章。')}
          {notes.map((note) => (
            <div key={note}>{note}</div>
          ))}
        </div>
      );
    }
    const links = ref<Choice[]>([]),
      relationsLoading = ref(false),
      relationsError = ref<Message>('');
    const siteLinks = computed(() => [
      {
        value: '/',
        label: t('首页'),
      },
      ...links.value.filter((item) => item.value !== '/'),
    ]);
    const form = {
      unresolved,
      posts,
      links: siteLinks,
      values,
      loading: relationsLoading,
      error: relationsError,
    };
    async function loadRelations(refresh = false) {
      if (!canInteract()) return;
      const id = ++relationsRequestId,
        authentication = authenticationEpoch.value;
      const current = () =>
        ownsInstance() && authentication === authenticationEpoch.value && id === relationsRequestId;
      relationsAuthenticationEpoch = authentication;
      relationsRefreshPending = relationsRefreshPending || refresh;
      batch(() => {
        relationsLoading.value = true;
        relationsError.value = '';
        relationsNeedsRetry.value = false;
      });
      try {
        if (!current()) return;
        const items = await api<ArticleSummary[]>('/content' + (relationsRefreshPending ? '?refresh=1' : ''));
        if (!current()) return;
        const nextUnresolved = items.filter((item) => item.linkWarning);
        const nextPosts = items.filter(
          (item) => !item.error && item.kind !== 'page' && !/\/_index(?:\.[^.]+)?\.md$/.test(item.path),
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
        batch(() => {
          unresolvedItems.value = nextUnresolved;
          postItems.value = nextPosts;
          links.value = nextLinks;
        });
      } catch (e) {
        const notice = errorMessage(e);
        if (current()) relationsError.value = notice;
      } finally {
        if (current()) {
          relationsRefreshPending = false;
          relationsLoading.value = false;
        }
      }
    }
    watch(
      [identityEpoch, apiTransportGeneration, authenticationEpoch, () => props.group, () => props.language],
      reconcileBoundary,
    );
    watch(locale, () => {
      // Loaded options and settled errors survive presentation-only changes.
      // A pending replacement retains any unfinished forced-refresh obligation.
      if (!canInteract()) return;
      if (relationsLoading.value && relationsAuthenticationEpoch === authenticationEpoch.value)
        void loadRelations();
    });
    void loadRelations();
    const threadLanguage = initialLanguage || props.languages?.defaultLanguage || 'en';
    const byWord = usesEnglishWords(threadLanguage);
    const threadLengthHint = byWord
      ? '按单词计数，包含前缀中的单词。空格和标点不计。'
      : '按字符计数，包含前缀、空格和标点。';
    function threadTitleControls() {
      const chinese = /^zh(?:-|$)/i.test(threadLanguage);
      const prefix = String(values.value[threadPrefixPath] ?? '');
      const length = Number(values.value[threadLengthPath] ?? defaultThreadTitleLength);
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
                batch(() => {
                  values.value[threadPrefixPath] = preset.prefix;
                  values.value[threadLengthPath] = preset.length;
                });
              }}
            >
              <option value="custom" disabled>
                {t('自定义')}
              </option>
              {presets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {t(preset.label)} · {lengthLabel(preset.length)}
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
              {t('摘要预览')} · {lengthLabel(threadSummaryLength)}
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
      robots: [
        {
          title: '全站',
          paths: ['extra.robots.allow'],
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
        {
          title: '订阅链接',
          paths: [
            'extra.subscribe.wechat_url',
            'extra.subscribe.follow_url',
            'extra.subscribe.rss_url',
            'extra.feed.full_content_in_feed',
          ],
        },
        threadTitleGroup,
      ],
      site: [
        {
          title: '基本信息',
          paths: [
            'title',
            'author',
            'base_url',
            'default_language',
            'timezone',
            'description',
            'extra.site.seo',
          ],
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
    const fieldGroups = computed(() => {
      const fields = settings.value?.fields || [],
        definitions = groupDefinitions[initialGroup] || [];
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
    });
    const overrideModes = ref<Record<string, boolean>>({});
    const localization = computed(() => settings.value?.localization);
    function isOverridden(path: string) {
      const localized = localization.value;
      if (!localized) return false;
      const mode = overrideModes.value[path];
      if (mode === true) return true;
      if (mode === undefined && localized.overrides.includes(path)) return true;
      return JSON.stringify(values.value[path]) !== JSON.stringify(localized.inherited[path]);
    }
    function toggleOverride(path: string) {
      if (!canInteract() || !localization.value || busy.value) return;
      const restore = isOverridden(path);
      batch(() => {
        if (restore) values.value[path] = structuredClone(localization.value!.inherited[path]);
        overrideModes.value[path] = !restore;
      });
    }
    const resetFields = computed(
      () => localization.value?.overrides.filter((path) => !isOverridden(path)) ?? [],
    );
    const changes = computed(() =>
      Object.fromEntries(
        Object.entries(values.value).filter(([key, value]) => {
          if (localization.value) {
            if (!isOverridden(key)) return false;
            if (!localization.value.overrides.includes(key)) return true;
          }
          return JSON.stringify(value) !== JSON.stringify(baseline.value[key]);
        }),
      ),
    );
    const dirty = computed(() => resetFields.value.length > 0 || Object.keys(changes.value).length > 0);
    const themeDirty = computed(() => themeFields.some((path) => Object.hasOwn(changes.value, path)));
    watch(
      () => dirty.value || branchPending.value || unknownSaveObligation.value,
      () => {
        reconcileBoundary();
        const obligation = dirty.value || branchPending.value || unknownSaveObligation.value;
        if (alive && (ownsInstance() || obligation)) emit('dirty', obligation);
      },
      {
        flush: 'sync',
      },
    );
    watch(
      [values, baseline, overrideModes, () => settings.value?.revision],
      () => {
        if (!canInteract() || !ready.value || !settings.value) return;
        try {
          const draft = dirty.value
            ? JSON.stringify({
                values: values.value,
                baseline: baseline.value,
                ...(localization.value && {
                  overrideModes: overrideModes.value,
                }),
                revision: settings.value.revision,
              })
            : null;
          if (!ownsInstance()) return;
          if (draft !== null) sessionStorage.setItem(storageKey, draft);
          else if (!unknownSaveObligation.value) sessionStorage.removeItem(storageKey);
        } catch {
          /* The mounted form remains available when tab storage is disabled. */
        }
      },
      {
        deep: true,
      },
    );
    async function load(discard = false) {
      if (
        !canInteract() ||
        ready.value ||
        busy.value ||
        unknownSaveObligation.value ||
        branchPending.value ||
        (dirty.value && !discard)
      )
        return;
      const id = ++requestId,
        authentication = authenticationEpoch.value;
      const current = () =>
        ownsInstance() && authentication === authenticationEpoch.value && id === requestId;
      mainPending = true;
      batch(() => {
        ready.value = false;
        error.value = '';
        settings.value = null;
        message.value = '';
        themeCheck.value = null;
        mainNeedsReload.value = false;
      });
      try {
        if (!current()) return;
        const result = await api<Settings>(endpoint);
        if (!current()) return;
        let nextModes: Record<string, boolean> = {};
        let nextValues = structuredClone(result.values),
          nextBaseline = structuredClone(result.values),
          nextRevision = result.revision,
          restored = false;
        try {
          const draft = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
          if (draft?.values && draft?.baseline && typeof draft.revision === 'string') {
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
        mainPending = false;
        batch(() => {
          settings.value = {
            ...result,
            revision: nextRevision,
          };
          overrideModes.value = nextModes;
          values.value = nextValues;
          baseline.value = nextBaseline;
          message.value = restored ? '已恢复当前标签页中的配置草稿；保存时仍会检查仓库版本。' : '';
          ready.value = true;
        });
      } catch (e) {
        const notice = errorMessage(e);
        if (current()) {
          mainPending = false;
          error.value = notice;
        }
      } finally {
        if (current()) mainPending = false;
      }
    }
    void load();
    onBeforeUnmount(() => {
      alive = false;
      requestId++;
      relationsRequestId++;
      emit('dirty', false);
    });
    function reload() {
      if (!canInteract() || busy.value) return;
      const authentication = authenticationEpoch.value;
      if (
        (dirty.value || branchPending.value || unknownSaveObligation.value) &&
        !window.confirm(t('重新加载会丢弃当前未保存修改，继续吗？'))
      )
        return;
      if (!canInteract() || busy.value || authentication !== authenticationEpoch.value) return;
      try {
        sessionStorage.removeItem(storageKey);
      } catch {}
      // Storage hooks and parent notifications can synchronously change authority.
      if (!canInteract() || busy.value || authentication !== authenticationEpoch.value) return;
      batch(() => {
        ready.value = false;
        branchPending.value = false;
        unknownSaveObligation.value = false;
      });
      if (!ownsInstance() || authentication !== authenticationEpoch.value) return;
      void load(true);
      if (ownsInstance() && authentication === authenticationEpoch.value) void loadRelations(true);
    }
    let themeBranchRevision: string | undefined;
    async function save() {
      if (!canInteract() || !ready.value || !settings.value || busy.value || unknownSaveObligation.value)
        return;
      const operation = {
        authentication: authenticationEpoch.value,
        initiated: false,
      };
      const submitted = JSON.parse(JSON.stringify(values.value));
      const defaultChanged = initialGroup === 'site' && Object.hasOwn(changes.value, 'default_language');
      const submittedOverrides = localization.value && Object.keys(submitted).filter(isOverridden);
      const input = {
        revision: settings.value.revision,
        changes: JSON.parse(JSON.stringify(changes.value)),
        ...(resetFields.value.length && {
          resetFields: [...resetFields.value],
        }),
        saveMode: saveMode.value,
        retryPackage: branchPending.value ? themeBranchRevision : undefined,
      };
      const current = () =>
        ownsInstance() && operation.authentication === authenticationEpoch.value && activeSave === operation;
      activeSave = operation;
      batch(() => {
        busy.value = true;
        error.value = '';
        message.value = '';
        themeCheck.value = null;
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
        batch(() => {
          settings.value = {
            ...settings.value!,
            revision: result.revision,
          };
          if (result.pinnedThemeVersion !== undefined) {
            dependencyHint.value = result.dependencyHint ?? '';
            const key = 'extra.theme.version';
            if (
              [key, 'extra.theme.channel', 'extra.theme.pinned'].every(
                (path) => values.value[path] === submitted[path],
              )
            ) {
              values.value[key] = result.pinnedThemeVersion ?? '';
            }
            submitted[key] = result.pinnedThemeVersion ?? '';
          }
          if (submittedOverrides && localization.value) {
            settings.value = {
              ...settings.value!,
              localization: {
                ...localization.value,
                overrides: submittedOverrides,
              },
            };
            overrideModes.value = {};
          }
          baseline.value = submitted;
          themeBranchRevision = result.themeBranchRevision;
          branchPending.value = result.branchPending === true;
          savedBranch.value = result.branch || '';
          message.value = result.branchPending ? '' : result.message;
          if (result.branchPending) error.value = result.message;
          operation.initiated = false;
        });
        if (current() && !result.branchPending) {
          emit('saved');
          if (defaultChanged && !dirty.value) emit('defaultLanguageChanged');
          return true;
        }
      } catch (e) {
        const notice = errorMessage(e);
        if (current()) {
          operation.initiated = false;
          error.value = notice;
        }
      } finally {
        // Settlement owns busy, even when this operation can no longer adopt data.
        reconcileBoundary();
        if (alive && activeSave === operation) {
          activeSave = null;
          busy.value = false;
        }
      }
    }
    async function updateTheme(apply: boolean, retrySync = false) {
      if (
        !canInteract() ||
        !ready.value ||
        !settings.value ||
        busy.value ||
        themeDirty.value ||
        branchPending.value ||
        unknownSaveObligation.value
      )
        return;
      const check = themeCheck.value;
      if (apply && !retrySync && (!check || (check.revision ?? '') !== settings.value.revision)) return;
      if (!apply) themeCheck.value = null;
      const operation = {
        authentication: authenticationEpoch.value,
        initiated: false,
      };
      const current = () =>
        ownsInstance() && operation.authentication === authenticationEpoch.value && activeSave === operation;
      activeSave = operation;
      batch(() => {
        busy.value = true;
        themeOperation.value = apply ? 'apply' : 'check';
        if (apply) {
          showThemeLog.value = true;
          themeLog.value = retrySync ? ['已提交到工作区，尚未推送到远端。'] : [];
        }
        error.value = '';
        message.value = '';
      });
      try {
        if (!current()) return;
        if (!apply) {
          const result = await api<ThemeUpdateCheck>('/theme-update');
          if (!current()) return;
          if ((result.revision ?? '') !== settings.value?.revision) {
            error.value = '主题设置已变化，请重新加载后检查更新';
          } else {
            themeCheck.value = result;
            if (result.currentVersion === result.channelVersion && !result.requiresResolution)
              dependencyHint.value = '';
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
          batch(() => {
            settings.value = {
              ...settings.value!,
              revision: result.revision,
            };
            if (result.pinnedThemeVersion) {
              const path = 'extra.theme.version';
              if (!themeDirty.value) values.value[path] = result.pinnedThemeVersion;
              baseline.value[path] = result.pinnedThemeVersion;
            }
            themeCheck.value = null;
            dependencyHint.value = result.dependencyHint ?? '';
            themeLog.value = [result.message];
            pendingThemeCommit.value =
              check.destination === 'workspace' &&
              !result.localCommitPending &&
              saveContext.value.workspaceCanSync
                ? result.commit || ''
                : '';
            if (result.localCommitPending) error.value = result.message;
            else if (!pendingThemeCommit.value) message.value = result.message;
          });
          if (current() && check.destination === 'workspace') notifyWorkspaceChanged();
        }
        if (!current() || !pendingThemeCommit.value) return;
        const review = await api<WorkspaceStatus>('/workspace/review', 'POST');
        if (!current()) return;
        if (!review.confirmation || (!retrySync && review.head !== pendingThemeCommit.value))
          throw new Error('工作区已变化，请刷新并重新确认提交范围');
        if (review.dirty) throw new Error('请先保存编辑并提交工作区更改，再同步 Git。');
        themeLog.value = [
          ...themeLog.value,
          {
            key: '正在同步分支 {branch}…',
            params: {
              branch: review.branch,
            },
          },
        ];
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
        pendingThemeCommit.value = '';
        message.value = dependencyHint.value
          ? '主题更新请求已推送'
          : '主题更新已推送。请在站点部署平台查看构建结果。';
      } catch (reason) {
        if (current()) {
          operation.initiated = false;
          error.value = errorMessage(reason);
          themeLog.value = pendingThemeCommit.value ? ['已提交到工作区，尚未推送到远端。'] : [];
          themeCheck.value = null;
        }
      } finally {
        reconcileBoundary();
        if (alive && activeSave === operation) {
          if (!pendingThemeCommit.value || !error.value) showThemeLog.value = false;
          activeSave = null;
          busy.value = false;
          themeOperation.value = null;
        }
      }
    }
    function closeThemeLog() {
      showThemeLog.value = false;
      if (!busy.value) error.value = '';
    }
    function themeFailure() {
      return (
        <GitFailure
          source="SettingsView"
          message={error.value}
          disabled={busy.value}
          onAuthorized={() => {
            if (!canInteract()) return;
            error.value = '';
            themeLog.value = [...themeLog.value, '仓库授权已更新'];
          }}
        />
      );
    }
    function themeUpdateControls() {
      const check = themeCheck.value;
      const disabled = busy.value || themeDirty.value || branchPending.value || unknownSaveObligation.value;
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
          {dependencyHint.value && <p className="theme-dependency-hint">{t(dependencyHint.value)}</p>}
          {themeDirty.value ? (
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
            <button
              className="secondary"
              type="button"
              disabled={disabled}
              onClick={() => void updateTheme(false)}
            >
              {t(themeOperation.value === 'check' ? '正在检查更新' : '检查更新')}
            </button>
            {check && !sameVersion && !pendingThemeCommit.value && (
              <button
                className="primary"
                type="button"
                disabled={disabled}
                onClick={() => void updateTheme(true)}
              >
                {t(
                  themeOperation.value === 'apply'
                    ? '正在应用主题更新…'
                    : updatesVersion
                      ? '更新到此版本'
                      : '请求重新构建',
                )}
              </button>
            )}
            {pendingThemeCommit.value && (
              <button
                className="secondary"
                type="button"
                disabled={disabled}
                onClick={() => void updateTheme(true, true)}
              >
                {t('重试同步')}
              </button>
            )}
          </div>
          {showThemeLog.value && (
            <Modal
              className="quick-sync-progress theme-progress"
              label={t('主题维护')}
              onCancel={closeThemeLog}
            >
              <h2>{t('主题维护')}</h2>
              <ol role="status">
                {!themeLog.value.length && busy.value && <li>{t('正在应用主题更新…')}</li>}
                {themeLog.value.map((step, index) => (
                  <li key={index}>{t(step)}</li>
                ))}
              </ol>
              {error.value && themeFailure()}
              {pendingThemeCommit.value && !error.value && !busy.value && (
                <button type="button" className="primary" onClick={() => void updateTheme(true, true)}>
                  {t('重试同步')}
                </button>
              )}
              <button type="button" className="secondary" onClick={closeThemeLog}>
                {t('关闭')}
              </button>
            </Modal>
          )}
        </div>
      );
    }
    const headerBack = inject(pageBackOverride);
    // A retired form can only exit to the dashboard, even if its previous route belongs to the old workspace.
    watch(
      [retired, locale],
      () => {
        if (retired.value && headerBack)
          headerBack.value = {
            label: t('工作台'),
            className: 'settings-exit',
            onClick: exit,
          };
      },
      {
        immediate: true,
      },
    );
    onBeforeUnmount(() => {
      if (headerBack?.value?.onClick === exit) headerBack.value = null;
    });
    const pendingLanguage = ref('');
    function languageLabel(code: string) {
      if (code.startsWith('zh')) return languageName(code);
      try {
        return (
          new Intl.DisplayNames([code], {
            type: 'language',
          }).of(code) || code
        );
      } catch {
        return code;
      }
    }
    function languageControls() {
      const options = props.languages?.languages;
      if (!options || options.length < 2) return null;
      const blocked = busy.value || unknownSaveObligation.value || branchPending.value;
      function choose(code: string) {
        if (blocked || !canInteract() || code === initialLanguage) return;
        if (dirty.value) pendingLanguage.value = code;
        else emit('changeLanguage', code, saveMode.value);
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
                {languageLabel(code)}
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
                  {languageLabel(code)}
                </option>
              ))}
            </select>
          )}
        </div>
      );
    }
    async function finishSwitch(saveFirst: boolean) {
      const target = pendingLanguage.value;
      if (!target || !canInteract() || busy.value || branchPending.value || unknownSaveObligation.value)
        return;
      pendingLanguage.value = '';
      if (saveFirst) {
        if (!(await save()) || dirty.value) return;
      } else {
        try {
          sessionStorage.removeItem(storageKey);
        } catch {
          // A disabled storage backend has no restorable draft.
        }
      }
      if (canInteract()) emit('changeLanguage', target, saveMode.value);
    }
    function switchDialog() {
      if (!pendingLanguage.value) return null;
      const cancel = () => {
        pendingLanguage.value = '';
      };
      return (
        <Modal className="creation-modal" label={t('切换语言')} onCancel={cancel}>
          <div className="modal">
            <h2>{t('切换语言')}</h2>
            <p>
              {t('切换到 {target} 前，是否保存 {current} 的修改？', {
                target: languageLabel(pendingLanguage.value),
                current: languageLabel(initialLanguage!),
              })}
            </p>
            <div className="row settings-switch-actions">
              <button className="secondary" type="button" onClick={cancel}>
                {t('取消')}
              </button>
              <button className="secondary" type="button" onClick={() => finishSwitch(false)}>
                {t('放弃并切换')}
              </button>
              <button className="primary" type="button" onClick={() => finishSwitch(true)}>
                {t('{mode}并切换', {
                  mode: t(saveModeLabel[saveMode.value]),
                })}
              </button>
            </div>
          </div>
        </Modal>
      );
    }
    function inheritanceControl(field: Field) {
      if (!localization.value) return null;
      const overridden = isOverridden(field.path);
      const action = overridden ? t('恢复继承') : t('设为独立配置');
      return (
        <div className="settings-inheritance small">
          <span>
            {overridden
              ? t('独立配置')
              : t('继承自 {language}', {
                  language: languageLabel(localization.value.defaultLanguage),
                })}
          </span>
          <button
            type="button"
            className="text-button"
            aria-label={t(field.label) + ' · ' + action}
            onClick={() => toggleOverride(field.path)}
          >
            {action}
          </button>
        </div>
      );
    }
    const exitControl = () =>
      !headerBack && <PageBackButton label={t('工作台')} className="settings-exit" onClick={exit} />;
    const Heading = props.singleGroup ? 'h2' : props.embedded ? 'h3' : 'h1';
    return () => (
      <formContext.Provider value={form}>
        {!props.embedded && ownsInstance() && (
          <NavigationRefresh
            label="刷新页面"
            busy={busy.value || (!settings.value && !error.value && !mainNeedsReload.value)}
            blocked={dirty.value || branchPending.value || unknownSaveObligation.value}
            onRefresh={reload}
          />
        )}
        {!ownsInstance() ? (
          <section className="notice settings-retired" role="status">
            <p>{t('当前会话或连接已更换，此设置页已停用。')}</p>
            {exitControl()}
          </section>
        ) : settings.value ? (
          <section
            data-settings-group={props.group}
            className={classes('settings-page', {
              'embedded-settings': props.embedded,
            })}
          >
            <div className="page-heading">
              <div>
                <Heading>{t(props.groupLabel || settings.value.title)}</Heading>
                {initialGroup === 'robots' && <p className="muted small">{t(settings.value.description)}</p>}
                {props.singleGroup && (
                  <p className="muted small">{t('同语言、同模板的页面共享设置，需单独保存。')}</p>
                )}
                {props.headingControl}
                {languageControls()}
                {switchDialog()}
              </div>
              <div className="row settings-save-actions">
                <span
                  role="status"
                  className={classes('settings-state', {
                    pending: dirty.value || branchPending.value || unknownSaveObligation.value,
                  })}
                >
                  {initialLanguage && props.languages && props.languages.languages.length > 1
                    ? languageLabel(initialLanguage) + ' · '
                    : null}
                  <StatusBadge
                    status={
                      busy.value && !themeOperation.value
                        ? '正在保存…'
                        : dirty.value || branchPending.value || unknownSaveObligation.value
                          ? '有未保存的更改'
                          : '已保存'
                    }
                  />
                </span>
                <SaveButton
                  mode={saveMode.value}
                  label={
                    props.embedded
                      ? t(
                          saveMode.value === 'branch'
                            ? '分支保存设置'
                            : saveMode.value === 'remote'
                              ? '远端保存设置'
                              : '本地保存设置',
                        )
                      : undefined
                  }
                  onModeChange={(value: SaveMode) => {
                    if (canInteract()) saveMode.value = value;
                  }}
                  canInteract={canInteract}
                  dirty={dirty.value || branchPending.value}
                  busy={busy.value}
                  disabled={
                    unknownSaveObligation.value ||
                    (!dirty.value && !branchPending.value && saveMode.value !== 'branch')
                  }
                  onSave={() => {
                    void save();
                  }}
                />
              </div>
            </div>
            {unknownSaveObligation.value ? (
              <p role="status" className="notice">
                {t(
                  busy.value
                    ? '登录信息已更新，先前保存的结果暂时无法确认。请等待保存请求结束。'
                    : '先前保存的结果无法确认，当前表单和版本信息未更新。',
                )}
              </p>
            ) : null}
            {!props.singleGroup && exitControl()}
            {savedBranch.value ? <code className="saved-branch">{savedBranch.value}</code> : null}
            {showThemeLog.value ? null : error.value && pendingThemeCommit.value ? (
              themeFailure()
            ) : error.value ? (
              <ErrorNotice source="SettingsView" message={error.value}>
                {' '}
                <button
                  className="text-button"
                  onClick={() => {
                    reload();
                  }}
                >
                  {t('重新加载')}
                </button>
              </ErrorNotice>
            ) : null}
            {message.value ? <Toast key={t(message.value)}>{t(message.value)}</Toast> : null}
            {dirty.value || unknownSaveObligation.value || branchPending.value ? (
              <button
                className="text-button settings-discard"
                onClick={() => {
                  reload();
                }}
              >
                {t('放弃更改并重新加载')}
              </button>
            ) : null}
            <div className="card settings-card" inert={!!localization.value && busy.value}>
              {recommendationNotes()}
              {initialGroup === 'site' && localization.value && (
                <p className="settings-language-hint muted small">
                  {t('站点地址、时区等全站设置请在默认语言中编辑。')}
                </p>
              )}
              {relationsError.value || relationsNeedsRetry.value ? (
                <ErrorNotice
                  source="SettingsView"
                  message={relationsError.value || '登录信息已更新，请重试加载选项。'}
                  prefix={relationsError.value ? t('无法加载可选内容：') : undefined}
                >
                  {' '}
                  <button
                    className="text-button"
                    onClick={() => {
                      loadRelations(true);
                    }}
                  >
                    {t('重试选项')}
                  </button>
                </ErrorNotice>
              ) : null}
              <div className="settings-groups">
                {fieldGroups.value.map((section, index) => (
                  <SettingsSection
                    key={section.title || index}
                    title={section.title ? t(section.title) : undefined}
                    heading={props.singleGroup ? 'h3' : props.embedded ? 'h4' : 'h2'}
                  >
                    {section.title === threadTitleGroup.title ? threadTitleControls() : null}
                    {section.fields
                      .filter(
                        (field) => field.path !== 'extra.theme.version' || values.value['extra.theme.pinned'],
                      )
                      .map((field) => {
                        const control = (
                          <>
                            {inheritanceControl(field)}
                            {field.kind === 'structured' ? (
                              <div className="full-width">
                                <ValueEditor
                                  value={values.value[field.path]}
                                  name={field.path}
                                  label={t(field.label)}
                                  sprite={String(values.value['skill.svg_sprite'] || '')}
                                  onChange={($event) => {
                                    if (canInteract()) values.value[field.path] = $event;
                                  }}
                                />
                              </div>
                            ) : (
                              <FormField
                                value={values.value[field.path]}
                                name={field.path}
                                label={t(field.label)}
                                kind={field.kind}
                                hint={t(field.path === threadLengthPath ? threadLengthHint : field.hint)}
                                disabled={
                                  initialGroup === 'robots' &&
                                  field.path !== 'extra.robots.allow' &&
                                  (values.value['extra.robots.allow'] === false ||
                                    (field.path === 'extra.robots.index_friends' &&
                                      values.value['extra.robots.friends'] === false))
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
                                    values.value['extra.theme.version'] = '';
                                  }
                                  values.value[field.path] = $event;
                                }}
                              />
                            )}
                          </>
                        );
                        return localization.value ? (
                          <div
                            key={field.path}
                            className={classes('settings-localized-field', {
                              'full-width': field.kind === 'structured' || field.kind === 'textarea',
                            })}
                          >
                            {control}
                          </div>
                        ) : (
                          <Fragment key={field.path}>{control}</Fragment>
                        );
                      })}
                    {initialGroup === 'theme' && section.title === '主题版本' ? themeUpdateControls() : null}
                    {section.title === threadTitleGroup.title ? (
                      <small className="muted full-width">
                        {t('仅为无标题动态生成标题。摘要不含前缀，标题和摘要截断时会在末尾追加省略号。')}
                      </small>
                    ) : null}
                  </SettingsSection>
                ))}
              </div>
            </div>
            {props.singleGroup && exitControl()}
            {initialGroup === 'robots' && (
              <p className="muted small">
                {t('抓取许可只约束遵守 robots.txt 的爬虫。页面仍可公开访问，订阅内容不受影响。')}
              </p>
            )}
            {settings.value.id === 'taxonomies' ? (
              <p className="muted small">{t('删除名称不会移除已有内容中的标签或分类。')}</p>
            ) : null}
          </section>
        ) : mainNeedsReload.value ? (
          <section className="notice" role="status">
            <p>{t('登录信息已更新，请重新加载设置。')}</p>
            <button className="text-button" onClick={reload}>
              {t('重新加载')}
            </button>
            {exitControl()}
          </section>
        ) : error.value ? (
          <ErrorNotice source="SettingsView" message={error.value}>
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
          <LoadingState label="正在读取配置…" />
        )}
      </formContext.Provider>
    );
  },
  {},
);
export default SettingsView;
