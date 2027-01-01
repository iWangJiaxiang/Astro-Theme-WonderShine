import { PageActionHost, PageActions } from '../navigation-refresh';
import { useTranslation } from '../i18n';
import { useSaving } from '../save-preferences';
import { subscribeWrites, useApiState, workspaceWrite } from '../api';
import { MarkdownSource } from '../features/editor/MarkdownSource';
import HeadingBookmarks, { useHeadingBookmarks } from '../features/editor/HeadingBookmarks';
import { ContentStatus, StatusBadge } from './design/StatusBadge';
import { Action, SwitchField } from './design/Controls';
import { useStudioPrompt } from './design/Prompt';
import {
  DocumentIntro,
  EditorFiles,
  EditorPanels,
  ImageAction,
  ThreadPublishFields,
  WritingToolbar,
  type WritingMode,
  type EditorPanel,
} from './design/EditorControls';
import { Toast } from './Toast';
import { canonicalPath } from '../../../../packages/theme/src/lib/content-paths';
import { localizedArticlePath } from '../../../../packages/theme/src/lib/article-paths';
import { normalizedDate } from '../../../../packages/theme/src/lib/date-parts';
import { aliasPath } from '../../../../packages/theme/src/lib/content-paths';
import { publicationDue } from '../../../../packages/theme/src/lib/date-display';
import { normalizeLayout } from '../../../../packages/theme/src/lib/site-config';
import { currentTimestamp, editorDateParts, editorTimeZone, fieldControl, publicationDateLabel } from '../../shared/form-fields';
import { ContentGroupToggle } from './ContentGroup';
import { ErrorNotice } from './ErrorNotice';
import { GitFailure } from '../../platform/GitFailure';
import Modal from './Modal';
import { draftPhotos, photoPreview, preparePhoto } from '../thread-photos';
import { forgetPublication, rememberPublication, usePublication } from '../publication';
import { invalidateMediaListing, newArticleMedia } from '../media-store';
import { WorkspacePanel } from '../../platform/WorkspacePanel';
import type { WorkspaceStatus } from '../../shared/workspace';
import type { PhotoUpload, PublicationReceipt, PublicationTopic } from '../../shared/publication';
import './thread-publication.css';
import { commentNotice, threadReferences } from '../thread-detail';
import SaveButton from './SaveButton';
import {
  articleBundle, articleFolderOccupied, articleMediaConflict, articleSlugOccupied,
  hasDraftParent, isArticlePath, isSection as isSectionFile, validArticleSlug,
} from '../../shared/library';
import { createDraftBackup, isDraftRecord, notifyDraftPathsChanged, readDraftBackup, removeDraftBackup } from '../draft-backup';
import { createRichEditorSync } from '../rich-editor-sync';
import { branchForRevision, documentOwner, rememberBranch, saveContext } from '../save-preferences';
import type { SaveMode } from '../../shared/save';
import {
  activateEditorLanguage,
  prepareEditorIcons,
  prepareEditorLanguage,
  prepareEditorLute,
} from '../editor-assets';
import { collectionDraftHint, collectionDraftParents, documentChoices } from '../document-choices';
import { connectRichImages, markdownPreview, useMarkdownPreview } from '../markdown-preview';
import type Vditor from 'vditor';
import { collectionChoices, stringValues, taxonomyChoices, type Choice } from '../../shared/choices';
import { isSafeMediaPath, markdownImage, markdownImagePath, mediaValue, storedMediaPath, type MediaItem } from '../../shared/media';
import { childLayoutChoices, pageDisplaysBody, pageProfile } from '../../shared/page-settings';
import { pageLink, publicRoute } from '../../shared/content-links';
import { choiceLabels, duplicateTitles, librarySearchQuery } from '../library-query';
import { revisionOf } from '../../core/portable';
import { documentFields } from '../../shared/settings';
import { translationLocation } from '../../shared/translation';
import type { Article, ArticleSummary, Field, Json, SaveResult, Settings } from '../../shared/types';
import { api, authenticationEpoch, errorMessage, isRevisionConflict, session, reauthentication } from '../api';
import { fieldValidation } from '../form-context';
import { canAutosave, readAutosavePreference, writeAutosavePreference } from '../autosave';
import { articleFilePath, contentLabel, newArticleDirectory, topicOptions, type ContentLanguages } from '../content-model';
import { languageName, locale, t, translateOptions, type Message } from '../i18n';
import { composerLoadingLayout, richEditorBody, unsavedThreadChanged, type ThreadTransfer } from '../thread-session';
import DraftRecovery from './DraftRecovery';
import { classes } from '../ui';
import { useCallback, useContext, useId, useLayoutEffect, useEffect, useMemo, useState, useRef, useImperativeHandle, Fragment } from 'react';
import { createOrFindTopic, matchingTopics, topicNameKey, topicSources, topicUsage } from '../topic-selection';
import AiAssistant from './AiAssistant';
import CoverGenerator from './CoverGenerator';
import ArticleReferences from './ArticleReferences';
import ArticlePromotion from './ArticlePromotion';
import { PageSections, usePageSection } from '../page-sections';
import { SectionNav, scrollInSection } from './SectionNav';
import { isPublishedContent, isScheduledContent, publicContentUrl, scheduledDateLabel } from '../thread-detail';
import ChoiceSelect from './ChoiceSelect';
import DeleteContentDialog from './DeleteContentDialog';
import FormField from './FormField';
import Icon from './Icon';
import LoadingState from './LoadingState';
import LocalizedContentContext from './LocalizedContentContext';
import MediaUpload from './MediaUpload';
import MediaPicker from './MediaPicker';
import PageSettings from './PageSettings';
import PublicationDateField from './PublicationDateField';
import { incompleteDateSegment } from './DateTimeInput';
import SelectionField from './SelectionField';
interface SaveOptions {
  keepEditing?: boolean;
  draft?: boolean;
  publish?: boolean;
  approvedTopics?: PublicationTopic[];
  workspaceReview?: boolean;
  confirmSite?: boolean;
}

function afterEditorPaint() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}
// React detaches the observer with the layout. Scrolling itself stays native.
function observeEditorLayout(layout: HTMLDivElement | null) {
  if (!layout) return;
  const observer = new ResizeObserver((entries) => {
    // A short column may already fit at initial render. Avoid moving it
    // below its neighbour before the page has been scrolled.
    const start = layout.getBoundingClientRect().top + window.scrollY;
    layout.style.setProperty('--editor-start', `${start}px`);
    for (const entry of entries) {
      const column = entry.target;
      if (column instanceof HTMLElement && column.parentElement === layout) {
        const height = entry.borderBoxSize?.[0]?.blockSize ?? column.offsetHeight;
        column.style.setProperty('--editor-column-height', `${height}px`);
      }
    }
  });
  if (layout.parentElement) observer.observe(layout.parentElement);
  for (const column of layout.querySelectorAll(':scope > .writing-card, :scope > .editor-aside')) {
    observer.observe(column, { box: 'border-box' });
  }
  return () => observer.disconnect();
}

const richEditorError = '可视化编辑器加载失败，请重试。';
const invalidPublicPath = '公开路径无效，请检查内容的路径设置';
const invalidSlug = '请输入单个有效的网址标识，例如 first-song';
const saveBlockedBySettings = '这次正文修改会改变页面配置入口，请先保存或放弃页面设置，再保存正文';
const restoredDraftMessage = '已恢复本地草稿；保存时仍会检查仓库版本。';
const restoreBlockedBySettings = '页面设置还有未保存的更改，请先保存或放弃这些设置，再恢复正文草稿';

function pathSuffixWarning(value: Json): Message | undefined {
  if (typeof value !== 'string') return;
  const symbol = value.match(/[?#]/)?.[0];
  if (!symbol || !publicRoute(value).linkWarning) return;
  return { key: '请只填写路径，删除「{symbol}」及其后的内容。', params: { symbol } };
}

type Props = {
  path: string;
  initialLanguages?: ContentLanguages;
  initial?: Record<string, Json>;
  initialBody?: string;
  threadTransfer?: ThreadTransfer;
  selectedThreadBackup?: string;
  onThreadBackedUp?(): void;
  embedded?: boolean;
  focusOnLoad?: boolean;
  ref?: React.Ref<unknown>;
  onDirty?(value: boolean): void;
  onWorking?(value: boolean): void;
  onExit?(): void;
  onDeleted?(paths: string[]): void;
  onSaved?(path: string): void;
  onDiscard?(): void;
  onPhotos?(count: number): void;
  onPublished?(path: string, method: 'thread' | 'workspace'): void;
  onOpen?(path: string, initial?: Record<string, Json>, initialBody?: string): void;
};
export default function DocumentEditor(props: Props) {
  useTranslation();
  useSaving();
  useApiState();
  const pageActionHost = useContext(PageActionHost);
  const sections = useContext(PageSections);
  const restoreSettings = !props.embedded && sections?.get('page') === 'settings';
  const editorId = useId();
  const { prompt, showPrompt } = useStudioPrompt();
  const runtime = useRef({
    autosaveTimer: undefined as ReturnType<typeof setInterval> | undefined,
    forgotten: false,
    lastDraft: '',
    previousBackup: props.threadTransfer?.backup,
    pendingThreadSnapshot: props.embedded && props.initialBody !== undefined,
    recoverySource: null as string | null,
    restoredVersion: 0,
    lastImageDocument: '',
    pendingImageMarkdown: '',
    path: props.path,
    focusOnLoad: props.focusOnLoad,
    startedNew: !!props.initial,
    imageCursor: {
      start: 0,
      end: 0,
    },
    editor: undefined as Vditor | undefined,
    alive: true,
    generation: 0,
    richReady: false,
    disconnectImages: undefined as (() => void) | undefined,
    richBaseline: undefined as
      | {
          source: string;
          serialized: string;
        }
      | undefined,
    previewSelection: props.threadTransfer?.selection,
  }).current;
  const [snapshot, setSnapshot] = useState(() => ({
    body: '',
    values: {} as Record<string, Json>,
    baseline: {} as Record<string, Json>,
    originalBody: '',
    headingAliases: undefined as Article['headingAliases'],
    revision: null as string | null,
    loading: true,
    busy: false,
    error: '' as Message,
    message: '' as Message,
    downloadRequest: '',
    saveReceipt: '' as Message,
    savedLocally: false,
    fieldError: undefined as { name: 'title' | 'path' | 'slug'; message: Message } | undefined,
    mode: 'source' as WritingMode,
    richLoading: false,
    recovery: false,
    recoveryTitle: '',
    recoveryTime: '',
    backupPreview: null as {
      body: string;
      values: Record<string, Json>;
      documentPath: string;
      outdated: boolean;
    } | null,
    ready: false,
    imagePicker: null as 'library' | File | null,
    deleteDialog: false,
    assistantDialog: undefined as 'summary' | 'cover' | 'template' | 'public-template' | undefined,
    assistantWorking: false,
    aiSource: '',
    autosaving: false,
    editingDuringSave: false,
    autosaveSeconds: readAutosavePreference(),
    autosavePaused: '' as '' | 'site' | 'error',
    autosaveLast: '',
    saveMode: saveContext.value.defaultMode as SaveMode,
    branchPending: false,
    pendingTopics: undefined as Record<string, string> | undefined,
    savedBranch: '',
    photos: [] as PhotoUpload[],
    readingPhotos: false,
    publishing: null as {
      publish?: boolean;
      workspaceReview?: boolean;
      approvedTopics: PublicationTopic[];
      finish(confirmed: boolean): void;
    } | null,
    operation: '' as Message,
    workspaceReview: false,
    syncBeforePublish: false,
    choices: {} as Record<string, Choice[]>,
    choicesLoading: true,
    choicesError: '' as Message,
    dateEdits: 0,
    propertiesOpen: true,
    threadTab: 'body' as EditorPanel,
    threadAdvanced: props.threadTransfer?.threadAdvanced ?? (!props.embedded && props.path.startsWith('content/threads/')),
    translating: false,
    creatingTopic: false,
    articleTab: (sections?.get('editor') === 'properties' ? 'properties' : 'body') as EditorPanel,
    articleCollection: '',
    imageDocument: '',
    inlineImages: [] as string[],
    topicItems: [] as ArticleSummary[],
    parentDraftAtSave: false,
    documentLanguage: '',
    contentLanguages: undefined as ContentLanguages | undefined,
    siteTimeZone: undefined as string | undefined,
    pageTab: (restoreSettings ? 'settings' : 'content') as 'content' | 'settings',
    settingsOpened: restoreSettings,
    settingsDirty: false,
    newTerms: props.threadTransfer?.newTerms ?? ({} as Record<string, string[]>),
    pristineValues: '{}',
    backupCurrent: false,
    incompleteDate: false,
  }));
  const live = useRef(snapshot);
  function update(patch: Partial<typeof snapshot>) {
    const next = {
      ...live.current,
      ...patch,
    };
    const before = live.current;
    if (before.settingsDirty && (!next.settingsDirty || next.pageTab === 'settings') &&
        (next.error === saveBlockedBySettings || next.error === restoreBlockedBySettings)) {
      next.error = '';
    }
    if (runtime.path.startsWith(newArticleDirectory)) {
      // A relative URL belongs to the folder where the file was actually placed.
      // Retitling a draft must not change that folder or strand its pictures.
      // Keep the insertion history while a textarea can still undo a removal.
      const changedFolder = next.articleCollection !== before.articleCollection ||
        (next.articleCollection && next.values.slug !== before.values.slug);
      if (before.ready && changedFolder && !before.imageDocument && before.inlineImages.length) {
        // A new folder cannot resolve deleted references from the previous undo stack.
        runtime.restoredVersion++;
        runtime.lastImageDocument = '';
        next.inlineImages = [];
      }
      const hasInlineImage = next.inlineImages.some(name => referencesImage(next.body, name));
      const cover = String(next.values['extra.cover'] || '');
      const relativeCover = storedMediaPath(cover, 'document', next.imageDocument || destination())?.startsWith('content/');
      if (!relativeCover && !hasInlineImage) next.imageDocument = '';
      else if (!next.imageDocument) {
        next.imageDocument = (hasInlineImage && runtime.lastImageDocument) || destination();
      }
      if (next.imageDocument) runtime.lastImageDocument = next.imageDocument;
    }
    const changed = next.photos !== before.photos || next.body !== before.body || next.values !== before.values ||
      next.articleCollection !== before.articleCollection;
    if (before.ready && changed) {
      const translated = next.values['extra.ai_translation'] === true;
      const textChanged =
        before.body !== next.body ||
        before.values.title !== next.values.title ||
        before.values.description !== next.values.description;
      const editedTranslation =
        textChanged &&
        (translated ||
          next.values['extra.translation_source'] ||
          next.values['extra.translation_reviewed'] === false);
      if (editedTranslation || (translated && before.values['extra.ai_translation'] !== true)) {
        next.values = {
          ...next.values,
          'extra.translation_reviewed': false,
        };
      }
    }
    const dateValidityChanged = before.incompleteDate !== next.incompleteDate;
    if (changed || dateValidityChanged) {
      if (next.fieldError && (next.values[next.fieldError.name] !== before.values[next.fieldError.name] ||
          (next.fieldError.name === 'slug' && !next.revision && !next.values.slug && next.values.title !== before.values.title) ||
          next.articleCollection !== before.articleCollection || next.imageDocument !== before.imageDocument)) {
        next.fieldError = undefined;
      }
      next.backupCurrent = false;
      next.saveReceipt = '';
      if (next.message === restoredDraftMessage) next.message = '';
    }
    live.current = next;
    setSnapshot(next);
    if (changed || dateValidityChanged) scheduleBackup();
  }
  const derived = {
    get canPublishThread() {
      return (
        live.current.saveMode === 'remote' ||
        (live.current.saveMode === 'local' && saveContext.value.workspaceCanSync)
      );
    },
    get emptyThread() {
      const refs = live.current.values['extra.references'];
      return (
        isThread &&
        !live.current.body.trim() && !live.current.photos.length &&
        !String(live.current.values.title || '').trim() &&
        !(Array.isArray(refs) && refs.length)
      );
    },
    get topicChoices() {
      const topics = topicOptions(live.current.topicItems, live.current.documentLanguage);
      const duplicates = duplicateTitles(topics.map(item => topicNameKey(item.title)));
      return topics.map(item => topicChoice(item, duplicates.has(topicNameKey(item.title))));
    },
    get topicSelection() {
      return {
        createOption: createTopic,
        createLabel: '创建并选中「{title}」',
        createHint: t('新话题以 {language} 保存为草稿，确认选择后关联到当前内容。', {
          language: languageName(live.current.documentLanguage),
        }),
        createdHint: t('话题已选中，请确认关联。已保存的话题草稿不会因取消而删除。'),
        searchPlaceholder: t('查找或新建话题'),
      };
    },
    get savedTemplate() {
      return String(live.current.baseline.layout || 'empty');
    },
    get templateChanged() {
      return (
        !!live.current.revision && String(live.current.values.layout || 'empty') !== derived.savedTemplate
      );
    },
    get visibleFields() {
      return documentFields.filter(
        (field) =>
          !['title', 'description', 'draft'].includes(field.path) &&
          ![
            'extra.kind',
            'extra.id',
            'extra.topics',
            'extra.ai_translation',
            'extra.translation_reviewed',
            'extra.translation_ready',
            'extra.translation_source',
            'extra.translation_source_hash',
            'extra.references',
          ].includes(field.path) &&
          (!isTopic || field.path === 'extra.cover') &&
          (!isThread ||
            ['date', 'taxonomies.tags', 'extra.disable_comment', 'extra.in_feed'].includes(field.path)) &&
          (isPage || field.path !== 'extra.allow_crawling') &&
          (!isPage ||
            [
              'path',
              'layout',
              'date',
              'extra.disable_comment',
              'extra.in_feed',
              'extra.allow_crawling',
            ].includes(field.path)) &&
          (field.path !== 'path' || !yearlyArticle) &&
          (field.path !== 'slug' || defaultArticle || (newArticle && !!live.current.articleCollection) ||
            (isCollection && !!live.current.revision)) &&
          (field.path !== 'generate_feeds' || (isSection && isCollection)) &&
          (!isSection || field.path !== 'extra.in_feed') &&
          (isCollection || field.path !== 'extra.tags') &&
          (isSection || !['child_layout', 'render', 'insert_anchor_links'].includes(field.path)),
      );
    },
    get shortcode() {
      return /\{%|\{\{/.test(live.current.body);
    },
    get changes() {
      return Object.fromEntries(
        Object.entries(live.current.values).filter(
          ([key, value]) =>
            documentFields.some((field) => field.path === key) &&
            !(isTopic && ['date', 'updated'].includes(key)) &&
            // Only new articles use a provisional date until the author chooses one.
            ((article && key === 'date' && !live.current.revision && live.current.dateEdits > 0) ||
              JSON.stringify(value) !== JSON.stringify(live.current.baseline[key])),
        ),
      );
    },
    get dirty() {
      if (live.current.photos.length || live.current.incompleteDate) return true;
      return !live.current.revision && props.embedded
        ? unsavedThreadChanged(
            props.initialBody,
            live.current.body,
            live.current.values,
            live.current.pristineValues,
          )
        : live.current.body !== live.current.originalBody || Object.keys(derived.changes).length > 0;
    },
    get trackedTranslation() {
      return (
        !!live.current.values['extra.translation_source'] ||
        live.current.values['extra.ai_translation'] === true ||
        live.current.values['extra.translation_reviewed'] === false
      );
    },
    get characterCount() {
      return Array.from(live.current.body.replace(/\s/g, '')).length;
    },
  };
  const editorPage = useRef<HTMLElement>(null);
  const focusBeforeSave = useRef<{ control: HTMLElement; top: number; scrollLeft: number } | null>(null);
  const editorElement = useRef<HTMLDivElement>(null);
  const sourceElement = useRef<HTMLTextAreaElement | null>(null);
  const [owner] = useState(() => session.value?.identity.id);
  const saveAction = () => (
    <SaveButton
      mode={live.current.saveMode}
      onModeChange={(value: SaveMode) => {
        update({ saveMode: value });
      }}
      showModes={!isThread || live.current.threadAdvanced}
      onDownload={download}
      busy={live.current.busy}
      busyLabel={live.current.publishing || topicDecision.current ? t('等待确认') : undefined}
      dirty={derived.dirty || live.current.branchPending}
      disabled={
        live.current.busy || derived.emptyThread ||
        (!derived.dirty && !live.current.branchPending && live.current.saveMode !== 'branch')
      }
      label={isThread && props.embedded && live.current.saveMode !== 'branch'
        ? t(live.current.saveMode === 'local' ? '保存到工作区' : '保存到远端仓库')
        : undefined}
      onSave={() => {
        void save({ keepEditing: true });
      }}
    />
  );
  const [scope] = useState(() => saveContext.value.scope);
  const [threadOwner] = useState(() => saveContext.value.threadOwner);
  const siteAddress = saveContext.value.siteAddress;
  const consentKey = 'studio.publish-consent:' + JSON.stringify([threadOwner, siteAddress]);
  const photoKey = JSON.stringify([threadOwner, props.path]);
  const publication = usePublication(props.embedded || !props.path.startsWith('content/threads/') ? '' : props.path);

  async function publishThread() {
    if (!derived.canPublishThread || live.current.busy || derived.emptyThread ||
        live.current.readingPhotos || live.current.recovery || scope !== saveContext.value.scope) return;
    await save({ publish: true, draft: false });
  }

  function rememberSiteConsent() {
    try { localStorage.setItem(consentKey, 'yes'); } catch { /* Ask next time. */ }
  }

  async function reviewPublication(path: string, options: SaveOptions, ids: string[], sendsToGit: boolean) {
    const query = new URLSearchParams({ path });
    for (const id of ids) query.append('topic', id);
    const topics = ids.length ? await api<PublicationTopic[]>('/document/publication-topics?' + query) : [];
    if (ids.length) options.approvedTopics = topics;

    // A translated file or its new language indexes may already be pending in
    // the checkout. Keep the isolated publisher's safety checks intact.
    if (options.publish && live.current.saveMode === 'local' &&
        (ids.length || live.current.revision)) {
      const status = await api<WorkspaceStatus>('/workspace');
      const related = new Set([path, ...topics.map(topic => topic.path)]);
      for (const item of live.current.topicItems) {
        if (item.kind === 'topic' && item.id && ids.includes(item.id) && item.lang === live.current.documentLanguage)
          related.add(item.path);
      }
      options.workspaceReview = status.managedChanges?.some(file =>
        related.has(file) || file.includes('/_index.') || !file.startsWith('content/'));
    }
    if (!runtime.alive || scope !== saveContext.value.scope || owner !== session.value?.identity.id) return false;
    const references = live.current.values['extra.references'];
    // Keep uploads and internal reference checks on the isolated publish path.
    if (options.workspaceReview && (live.current.photos.length || (Array.isArray(references) && references.length))) {
      update({ workspaceReview: true, syncBeforePublish: true });
      return false;
    }
    let known = false;
    try { known = localStorage.getItem(consentKey) === 'yes'; } catch { /* Require fresh consent. */ }
    if (topics.length || (sendsToGit && (!known || options.confirmSite) && !options.workspaceReview)) {
      if (live.current.autosaving) {
        update({ autosavePaused: 'site' });
        return false;
      }
      // Resume this save so "Save and return" can finish the requested navigation.
      const approved = await new Promise<boolean>(finish => {
        update({ publishing: { ...options, approvedTopics: topics, finish }, operation: '' });
      });
      if (runtime.alive) update({ publishing: null });
      return approved && runtime.alive && scope === saveContext.value.scope &&
        siteAddress === saveContext.value.siteAddress && owner === session.value?.identity.id;
    }
    return true;
  }

  async function editPhotos(action: () => Promise<PhotoUpload[]>) {
    if (live.current.busy || live.current.readingPhotos) return;
    update({ readingPhotos: true, error: '' });
    try {
      const next = await action();
      if (!runtime.alive || scope !== saveContext.value.scope) return;
      await draftPhotos(photoKey, next);
      update({ photos: next });
      flush();
    } catch (error) {
      update({ error: errorMessage(error) });
    } finally {
      update({ readingPhotos: false });
    }
  }

  async function addPhotos(files: File[]) {
    const next = [...live.current.photos];
    if (next.length + files.length > 20) throw new Error('每次最多选择 20 张图片');
    const existingSize = next.reduce((sum, photo) => sum + photo.base64.length, 0);
    const addedSize = files.reduce((sum, file) => sum + 4 * Math.ceil(file.size / 3), 0);
    if (existingSize + addedSize > 20 * 1024 * 1024) throw new Error('照片过大，请压缩或减少照片');
    for (const file of files) next.push(await preparePhoto(file));
    return next;
  }

  useLayoutEffect(() => {
    if (reauthentication.value) live.current.publishing?.finish(false);
  }, [reauthentication.value]);
  function openAi(kind: 'summary' | 'cover') {
    flush();
    update({
      aiSource: kind === 'summary' ? live.current.body : String(live.current.values.description || ''),
      assistantDialog: kind,
    });
  }
  function applyCover(field: string, value: string) {
    const values = { ...live.current.values, [field]: value };
    // The theme gives an article-relative cover priority over a public cover.
    if (field === 'extra.global_cover') values['extra.cover'] = '';
    update({ values });
  }
  async function autosave() {
    // Quick and standalone threads only back up in the browser on a timer.
    if (isThread) {
      flush();
      return;
    }
    flush();
    if (
      !canAutosave({
        ready: live.current.ready,
        dirty: derived.dirty,
        busy:
          live.current.busy ||
          live.current.translating ||
          live.current.creatingTopic ||
          live.current.assistantWorking,
        blocked:
          runtime.forgotten ||
          !!live.current.autosavePaused ||
          live.current.recovery ||
          derived.emptyThread ||
          (!isThread && !String(live.current.values.title || '').trim()) ||
          (newArticle && (!destination() || live.current.choicesLoading)) ||
          !!live.current.assistantDialog ||
          !!live.current.imagePicker ||
          live.current.deleteDialog ||
          live.current.settingsDirty ||
          !!live.current.publishing ||
          !!live.current.workspaceReview ||
          live.current.baseline.draft !== live.current.values.draft ||
          (!!live.current.revision && (derived.changes.slug !== undefined || derived.changes.path !== undefined)) ||
          (!live.current.values.draft && derived.changes['extra.topics'] !== undefined),
        authenticated: !!session.value && session.value.identity.id === owner,
      })
    )
      return;
    update({ autosaving: true });
    try {
      const saved = await save(
        live.current.revision
          ? {}
          : {
              draft: true,
            },
      );
      if (saved && !live.current.branchPending)
        update({
          autosaveLast: new Date().toLocaleTimeString(locale.value, {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hourCycle: 'h23',
          }),
        });
      else if (!live.current.autosavePaused) {
        update({ autosavePaused: 'error' });
      }
    } finally {
      update({ autosaving: false });
    }
  }
  function scheduleAutosave() {
    if (runtime.autosaveTimer) clearInterval(runtime.autosaveTimer);
    runtime.autosaveTimer = live.current.autosaveSeconds
      ? setInterval(() => {
          void autosave();
        }, live.current.autosaveSeconds * 1000)
      : undefined;
  }
  useEffect(() => {
    scheduleAutosave();
    return () => {
      if (runtime.autosaveTimer) clearInterval(runtime.autosaveTimer);
    };
  }, [snapshot.autosaveSeconds, props.path]);
  function chooseImage(files?: File[]) {
    if (files && attachPhotos) {
      void editPhotos(() => addPhotos(files));
      return;
    }
    flush();
    runtime.imageCursor = {
      start: sourceElement.current?.selectionStart ?? live.current.body.length,
      end: sourceElement.current?.selectionEnd ?? live.current.body.length,
    };
    update({ imagePicker: files?.[0] ?? 'library' });
  }
  function referencesImage(body: string, name: string) {
    return body.includes('](' + markdownImagePath(name)) || body.includes('](' + name) ||
      body.includes('](<' + name + '>') || body.includes('src="' + name + '"');
  }
  function insertImage(item: MediaItem, value: string, altText?: string) {
    runtime.pendingImageMarkdown = markdownImage(item, value, altText);
    if (newArticle && item.path.startsWith('content/')) runtime.lastImageDocument = destination();
    update({
      ...(newArticle && item.path.startsWith('content/') && {
        inlineImages: [...new Set([...live.current.inlineImages, value])],
      }),
      imagePicker: null,
    });
  }
  useLayoutEffect(() => {
    if (snapshot.imagePicker || !runtime.pendingImageMarkdown) return;
    const image = runtime.pendingImageMarkdown;
    runtime.pendingImageMarkdown = '';
    // A native edit during React's commit can reset the controlled textarea.
    // Finish closing the modal, then insert before the next save event.
    queueMicrotask(() => {
      const field = sourceElement.current;
      field?.setSelectionRange(runtime.imageCursor.start, runtime.imageCursor.end);
      insertMarkdown(field ? '\n' + image + '\n' : image);
    });
  }, [snapshot.imagePicker]);
  const article = isArticlePath(props.path);
  const newArticle = props.path.startsWith(newArticleDirectory);
  const yearlyArticle = newArticle || !!articleBundle(props.path, snapshot.baseline.path);
  const defaultArticle = yearlyArticle && props.path.endsWith('/index.md');
  const series = newArticle
    ? collectionChoices(snapshot.topicItems, true, snapshot.documentLanguage)
        .filter(choice => !choice.value.startsWith('album/'))
    : [];

  function destination() {
    if (!runtime.path.startsWith(newArticleDirectory)) return runtime.path;
    if (live.current.imageDocument) return live.current.imageDocument;
    const { values, articleCollection, siteTimeZone } = live.current;
    const filename = runtime.path.split('/').at(-1)!;
    if (articleCollection) {
      if (!validArticleSlug(values.slug)) return '';
      return `content/collections/${articleCollection}/${values.slug}/${filename}`;
    }
    return articleFilePath(String(values.title || ''), filename, siteTimeZone);
  }

  const isThread = props.path.startsWith('content/threads/');
  const attachPhotos = isThread && derived.canPublishThread;
  const imageActions = {
    busy: snapshot.busy || snapshot.richLoading || snapshot.readingPhotos || (isThread && snapshot.recovery),
    attachPhotos,
    onImage: chooseImage,
  };
  const isTopic = props.path.startsWith('content/topics/');
  const isLocalized = isThread || isTopic;
  const supportsTranslation = /^content\/(articles|pages|collections|threads|topics)\//.test(props.path);
  function isBusy() {
    const state = live.current;
    return state.readingPhotos || state.busy || state.translating || state.creatingTopic || state.assistantWorking;
  }
  const working = isBusy();
  useEffect(() => props.onPhotos?.(snapshot.photos.length), [snapshot.photos.length]);
  useEffect(() => subscribeWrites(() => {
    if (!live.current.savedLocally || !live.current.saveReceipt) return;
    if (workspaceWrite?.path === '/workspace/publish' || workspaceWrite?.path === '/workspace/sync') {
      update({ saveReceipt: '', savedLocally: false });
    }
  }), []);
  // Translation can open a new document in the same render as the old one
  // finishes. Report the initial state of the replacement editor as well.
  useLayoutEffect(() => {
    props.onWorking?.(working);
  }, [working]);
  const currentItem = snapshot.topicItems.find(item => item.path === runtime.path);
  const newPostPath = newArticle && !snapshot.revision ? destination() : '';
  const mediaTarget = useMemo(() => {
    const bundle = articleBundle(newPostPath);
    if (!bundle) return;
    const occupied = snapshot.topicItems.some(item => item.path === newPostPath);
    const conflict = occupied
      ? { key: articleMediaConflict, params: { year: bundle.year, folder: bundle.folder } }
      : undefined;
    return { path: newPostPath, conflict };
  }, [newPostPath, snapshot.topicItems]);
  const commentHint = snapshot.values['extra.disable_comment']
    ? undefined
    : commentNotice(snapshot.contentLanguages, snapshot.documentLanguage);
  const parentIsDraft = currentItem ? currentItem.parentDraft : snapshot.parentDraftAtSave;
  const sourcePath = snapshot.values['extra.translation_source'] || currentItem?.translationKey;
  const sourceDocument = supportsTranslation && currentItem && snapshot.revision && sourcePath !== runtime.path
    ? snapshot.topicItems.find(item => item.kind === currentItem.kind && item.path === sourcePath &&
        item.translationKey === currentItem.translationKey && !item.error)
    : undefined;
  const [comparison, setComparison] = useState<{ path: string; source: Article; hash: string }>();
  const [sourceError, setSourceError] = useState(false);
  const [sourceRequest, setSourceRequest] = useState(0);
  useEffect(() => {
    setSourceError(false);
    setComparison(undefined);
    if (!sourceDocument) return;
    const path = sourceDocument.path;
    const controller = new AbortController();
    async function loadSource() {
      try {
        const source = await api<Article>(`/document?path=${encodeURIComponent(path)}`, 'GET', undefined, controller.signal);
        // Only editorial text matters here. Repository revisions can change for unrelated metadata.
        const hash = await revisionOf(JSON.stringify([source.metadata.title, source.metadata.description, source.body]));
        if (!controller.signal.aborted) setComparison({ source, path, hash });
      } catch {
        if (!controller.signal.aborted) setSourceError(true);
      }
    }
    void loadSource();
    // Recheck only the source when returning from another editor. The translation
    // and its original revision must stay intact for conflict detection.
    let checkFrame = 0;
    function recheckSource() {
      cancelAnimationFrame(checkFrame);
      checkFrame = requestAnimationFrame(() => {
        if (!document.hidden) setSourceRequest(value => value + 1);
      });
    }
    window.addEventListener('focus', recheckSource);
    document.addEventListener('visibilitychange', recheckSource);
    return () => {
      controller.abort();
      cancelAnimationFrame(checkFrame);
      window.removeEventListener('focus', recheckSource);
      document.removeEventListener('visibilitychange', recheckSource);
    };
  }, [sourceDocument?.path, sourceRequest, snapshot.revision]);
  const reference = comparison?.path === sourceDocument?.path ? comparison : undefined;
  const previousHash = snapshot.values['extra.translation_source_hash'];
  const sourceChanged = !!(reference && previousHash && reference.hash !== previousHash);
  const isCollection = props.path.startsWith('content/collections/');
  // New series and chapters both have a directory of their own below the selected parent.
  const collectionParent = isCollection ? props.path.split('/').slice(2, -2).join('/') : snapshot.articleCollection;
  const draftParents = useMemo(() => snapshot.revision ? [] : collectionDraftParents(
    collectionParent, snapshot.topicItems, snapshot.documentLanguage, snapshot.contentLanguages,
  ), [snapshot.revision, collectionParent, snapshot.topicItems, snapshot.documentLanguage, snapshot.contentLanguages]);
  const parentDraftHint = collectionDraftHint(draftParents, snapshot.documentLanguage);
  const isSection = /\/_index(?:\.[^.]+)?\.md$/.test(props.path);
  const articleTabs = !props.embedded && (article || isTopic || isCollection);
  const [property, selectProperty] = usePageSection('properties', 'publish');
  useLayoutEffect(() => {
    if (articleTabs) sections?.set('editor', snapshot.articleTab);
  }, [sections, articleTabs, snapshot.articleTab]);
  const supportsTopics =
    isThread || props.path.startsWith('content/articles/') || (isCollection && !isSection);
  function topicChoice(item: ArticleSummary, duplicate = false): Choice {
    return {
      value: item.id!,
      label: [
        item.title || item.id,
        languageName(item.lang),
        duplicate ? t(topicUsage(item, live.current.topicItems)) : '',
        item.lang !== live.current.documentLanguage
          ? t('缺少 {language} 译文', {
              language: languageName(live.current.documentLanguage),
            })
          : '',
      ]
        .filter(Boolean)
        .join(' '),
      draft: item.draft,
      searchTerms: live.current.topicItems
        .filter((topic) => topic.kind === 'topic' && topic.id === item.id && !topic.error)
        .map((topic) => topic.title),
    };
  }
  async function createTopic(title: string): Promise<Choice> {
    update({ creatingTopic: true });
    try {
      const result = await createOrFindTopic(title, live.current.documentLanguage, {
        list: () => api<ArticleSummary[]>('/content?refresh=1'),
        languages: () => api<ContentLanguages>('/content-languages'),
        save: (input) => api<SaveResult>('/document', 'PUT', input),
      });
      if (runtime.alive) update({ topicItems: result.items });
      return topicChoice(result.item);
    } finally {
      update({ creatingTopic: false });
    }
  }
  // Keep the original save pending so "Save and return" can finish navigation.
  const topicDecision = useRef<((confirmed: boolean) => void) | null>(null);
  useLayoutEffect(() => {
    if (!prompt && topicDecision.current) {
      topicDecision.current(false);
      topicDecision.current = null;
    }
  }, [prompt]);
  async function reviewTopicSave(title: string, reviewed = new Set<string>()): Promise<boolean> {
    // Another editor may have created a matching topic or linked more content.
    const creating = !live.current.revision;
    if (!creating) update({ operation: '正在检查关联项…' });
    const [items, languages] = await Promise.all([
      api<ArticleSummary[]>('/content?refresh=1'),
      live.current.contentLanguages ?? props.initialLanguages ?? api<ContentLanguages>('/content-languages'),
    ]);
    if (!runtime.alive || scope !== saveContext.value.scope || owner !== session.value?.identity.id) return false;
    const language = translationLocation(runtime.path, languages.defaultLanguage, languages).sourceLanguage;
    let matches: ArticleSummary[];
    if (creating) {
      matches = matchingTopics(items, title, language).filter(item => item.path !== runtime.path);
    } else {
      const topic = items.find(item => item.path === runtime.path);
      const now = Date.now();
      if (!topic || !isPublishedContent(topic, now, languages.timezone)) return true;
      matches = topicSources(topic, items).filter(item =>
        (item.kind === 'article' || item.kind === 'thread') && !isSectionFile(item) &&
        isPublishedContent(item, now, languages.timezone));
    }
    if (matches.every(item => reviewed.has(item.path))) return true;
    update({ topicItems: items, documentLanguage: language, operation: '' });
    if (live.current.autosaving) return false;
    // Confirmation is part of the same save. Unlocking here would consume
    // the button or caret focus restoration while the modal still owns focus.
    const question = creating ? {
      title: t('仍要新建同名话题吗？'),
      message: t('已有{language}话题「{title}」。新话题会单独保存，原有内容仍关联到原话题。', {
        language: languageName(language), title: matches[0].title,
      }),
      action: t('新建独立话题'),
    } : {
      title: t('将{language}话题「{title}」转为草稿？', { language: languageName(language), title }),
      message: t('下次构建并部署后，读者将无法访问这个话题页。以下 {count} 项内容仍会公开，但不再显示该话题链接。关联会保留，其他语言版本不受影响。', {
        count: matches.length,
      }),
      paths: matches.map(item =>
        `${t(item.kind === 'article' ? '文章' : '动态')} / ${item.title} (${item.publicPath || item.path})`),
      action: t('保存为草稿'),
    };
    const confirmed = await new Promise<boolean>(resolve => {
      topicDecision.current = resolve;
      showPrompt({
        ...question,
        onConfirm: () => {
          topicDecision.current = null;
          resolve(true);
        },
      });
    });
    if (!confirmed) return false;
    return reviewTopicSave(title, new Set(matches.map(item => item.path)));
  }
  const isPage = props.path.startsWith('content/pages/') && !isSection;
  const pageTemplate = isPage ? pageProfile(String(snapshot.values.layout || ''), snapshot.body) : undefined;
  // PageSettings edits the saved body. Saving those settings must not switch tabs
  // just because the draft adds or removes a subscription shortcode.
  const savedPageTemplate = isPage && snapshot.revision && !derived.templateChanged
    ? pageProfile(derived.savedTemplate, snapshot.originalBody)
    : undefined;
  const hasPageSettings = !!(savedPageTemplate ?? pageTemplate)?.groups.length || snapshot.settingsDirty;
  const editingPageSettings = isPage && snapshot.pageTab === 'settings';
  useLayoutEffect(() => {
    if (editingPageSettings && snapshot.ready && !hasPageSettings) {
      update({ pageTab: 'content', settingsOpened: false });
      return;
    }
    if (isPage) sections?.set('page', snapshot.pageTab);
  }, [sections, isPage, snapshot.pageTab, editingPageSettings, snapshot.ready, hasPageSettings]);
  function showPageSettings() {
    if (live.current.busy) return;
    flush();
    update({
      pageTab: 'settings',
      settingsOpened: true,
    });
  }
  function selectOptions(path: string): Choice[] {
    return translateOptions(isPage && path === 'layout' ? childLayoutChoices : documentChoices[path]);
  }
  function termCreation(path: string) {
    if (path !== 'taxonomies.tags' && path !== 'taxonomies.categories') return {};
    const kind = path.slice('taxonomies.'.length);
    return {
      unsavedValues: snapshot.newTerms[kind],
      createHint: t('保存文章时，选中的新词条会一并写入当前语言的索引。'),
      createOption: async (id: string) => {
        const ids = live.current.newTerms[kind] ?? [];
        if (!ids.includes(id))
          update({
            newTerms: {
              ...live.current.newTerms,
              [kind]: [...ids, id],
            },
          });
        return {
          value: id,
          label: id,
        };
      },
    };
  }
  async function loadChoices(refresh = false) {
    update({
      choicesLoading: true,
      choicesError: '',
    });
    try {
      const [items, languages] = await Promise.all([
        api<ArticleSummary[]>('/content' + (refresh ? '?refresh=1' : '')),
        api<ContentLanguages>('/content-languages'),
      ]);
      const documentLanguage = translationLocation(runtime.path, languages.defaultLanguage, languages).sourceLanguage;
      update({
        topicItems: items,
        siteTimeZone: languages.timezone,
        contentLanguages: languages,
        documentLanguage,
      });
      const settings = await api<Settings>(
        `/settings/taxonomies?language=${encodeURIComponent(live.current.documentLanguage)}`,
      );
      const tags = taxonomyChoices(settings.values['post.tags'], []);
      update({
        choices: {
          'taxonomies.tags': tags,
          'taxonomies.categories': taxonomyChoices(settings.values['post.categories'], []),
          // Display tags are literal labels in collection templates, unlike taxonomy IDs.
          'extra.tags': taxonomyChoices(undefined, [
            ...tags.map((tag) => tag.label),
            ...items.flatMap((item) => stringValues(item.displayTags)),
          ]),
        },
      });
    } catch (e) {
      update({ choicesError: errorMessage(e) });
    } finally {
      update({ choicesLoading: false });
    }
  }
  const [draftPrefix] = useState(() => {
    const identity = session.value?.identity;
    const key = isThread || !identity ? saveContext.value.threadOwner : documentOwner(identity);
    return 'studio-draft:' + key + ':';
  });
  function storageKey() {
    return draftPrefix + runtime.path;
  }
  function reviewTranslation() {
    flush();
    update({
      values: {
        ...live.current.values,
        ...(reference && {
          'extra.translation_source': reference.path,
          'extra.translation_source_hash': reference.hash,
        }),
        ['extra.translation_reviewed']: true,
      },
    });
  }
  const get = (data: Record<string, Json>, path: string): Json | undefined =>
    path
      .split('.')
      .reduce<any>((value, key) => (value && typeof value === 'object' ? value[key] : undefined), data);
  function serializeDraft() {
    return JSON.stringify({
      savedAt: currentTimestamp(),
      documentPath: destination() || runtime.path,
      inlineImages: live.current.inlineImages.filter(name => referencesImage(live.current.body, name)),
      body: live.current.body,
      values: live.current.values,
      revision: live.current.revision,
      baseline: live.current.baseline,
      originalBody: live.current.originalBody,
      dateEdited: live.current.dateEdits > 0,
      articleCollection: live.current.articleCollection,
      newTerms: live.current.newTerms,
    });
  }
  const previousDirty = useRef(false);
  function notifyDirty() {
    const changed =
      !runtime.forgotten && !!(live.current.readingPhotos || derived.dirty || live.current.settingsDirty || live.current.branchPending);
    if (previousDirty.current === changed) return;
    previousDirty.current = changed;
    props.onDirty?.(changed);
  }
  useLayoutEffect(notifyDirty);
  function showBackup(stored: string | null) {
    runtime.lastDraft = '';
    runtime.recoverySource = stored;
    update({ recovery: !!stored, backupCurrent: false, recoveryTitle: '', recoveryTime: '', backupPreview: null });
    if (!stored) return;
    const draft = JSON.parse(stored);
    const title = typeof draft?.values?.title === 'string' ? draft.values.title.trim() : '';
    const firstLine = typeof draft?.body === 'string' ? contentLabel(draft.body) : '';
    const backupLabel = Array.from(title || firstLine);
    // A pending backup can describe a different draft from the empty editor.
    const savedPath = typeof draft?.documentPath === 'string' ? draft.documentPath : '';
    const documentPath = newArticle
      ? (isSafeMediaPath(savedPath) && savedPath.endsWith('.md') ? savedPath : '')
      : runtime.path;
    update({
      recoveryTitle: backupLabel.length > 100 ? backupLabel.slice(0, 100).join('') + '…' : title || firstLine,
      recoveryTime: typeof draft?.savedAt === 'string' ? draft.savedAt : '',
      backupPreview: typeof draft?.body === 'string' && isDraftRecord(draft.values)
        ? {
            body: draft.body,
            values: draft.values,
            documentPath,
            outdated: !!draft.revision && !!live.current.revision && draft.revision !== live.current.revision,
          }
        : null,
    });
  }
  function scheduleBackup() {
    if (runtime.forgotten || !live.current.ready || live.current.recovery) return;
    if (live.current.incompleteDate) {
      // Partial segments live in the input. Keep the last complete backup intact.
      backup.cancel();
      return;
    }
    if (derived.dirty) {
      backup.schedule();
      return;
    }
    backup.cancel();
    // Undoing the last edit must not offer an intermediate value on reopen.
    // A newer backup in another tab belongs to that tab.
    if (!runtime.lastDraft) return;
    try {
      removeDraftBackup(storageKey(), runtime.lastDraft);
      runtime.lastDraft = '';
    } catch {
      /* Storage can be disabled. */
    }
  }
  const [backup] = useState(() =>
    createDraftBackup(() => {
      if (runtime.forgotten || !live.current.ready || !derived.dirty || live.current.incompleteDate) return;
      try {
        // A storage event may still be queued while the user switches tabs.
        const stored = localStorage.getItem(storageKey());
        if (stored && stored !== runtime.lastDraft) {
          if (stored !== runtime.recoverySource) showBackup(stored);
          return;
        }
        if (!stored && live.current.recovery) showBackup(null);
        if (stored && live.current.backupCurrent) return;
        const draft = serializeDraft();
        localStorage.setItem(storageKey(), draft);
        runtime.lastDraft = draft;
        if (!stored) notifyDraftPathsChanged();
        // Retire the exact source only after the destination has accepted the draft.
        const previous = runtime.previousBackup;
        if (previous && previous.key !== storageKey()) removeDraftBackup(previous.key, previous.stored);
        runtime.previousBackup = undefined;
        update({
          backupCurrent: true,
          message: live.current.message === '浏览器草稿备份不可用，请及时保存或下载。' ? '' : live.current.message,
        });
      } catch {
        update({
          backupCurrent: false,
          message: '浏览器草稿备份不可用，请及时保存或下载。',
        });
      }
    }),
  );
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (!live.current.ready || runtime.forgotten || (event.key !== null && event.key !== storageKey())) return;
      try {
        if (event.storageArea !== localStorage) return;
        // Read the latest value instead of replaying older events on a hidden tab.
        const stored = localStorage.getItem(storageKey());
        if (stored === (runtime.lastDraft || runtime.recoverySource)) return;
        showBackup(stored);
        if (!stored) scheduleBackup();
      } catch {
        // Keep the open editor intact if browser storage becomes unavailable.
      }
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        flush();
        return;
      }
      const current = live.current;
      if (!current.ready || current.busy || current.choicesLoading || current.creatingTopic) return;
      // Another author may have translated a topic or changed a referenced post.
      // Keep the editor, revision and local changes intact.
      const references = current.values['extra.references'];
      if (stringValues(current.values['extra.topics']).length || (Array.isArray(references) && references.length)) {
        void loadChoices(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('storage', onStorage);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pagehide', flush);
    };
  }, []);
  async function loadDraftPhotos() {
    try {
      const photos = await draftPhotos(photoKey);
      if (runtime.alive && (photos.length || live.current.photos.length)) update({ photos });
    } catch {
      if (runtime.alive) update({ message: '未能读取本机照片，请检查浏览器存储权限' });
    } finally {
      if (runtime.alive && live.current.readingPhotos) update({ readingPhotos: false });
    }
  }
  async function loadDocument(refresh = false) {
    update({
      loading: true,
      error: '',
      ready: false,
    });
    if (refresh) await loadChoices(true);
    else void loadChoices();
    if (!runtime.alive) return;
    try {
      update({ dateEdits: props.threadTransfer?.dateEdits ?? 0 });
      if (props.initial) {
        update({
          body: props.initialBody || '',
          baseline: Object.fromEntries(
            documentFields
              .filter((field) => field.path !== 'date')
              .map((field) => [field.path, structuredClone(field.default)]),
          ),
        });
        // Show a preview immediately. Only an explicit selection is submitted as the date.
        if (article && !props.initial.date)
          update({
            baseline: {
              ...live.current.baseline,
              date: currentTimestamp(),
            },
          });
        update({
          values: {
            ...JSON.parse(JSON.stringify(live.current.baseline)),
            ...(!article && !isSection && !isTopic && !isThread
              ? {
                  date: currentTimestamp(),
                }
              : {}),
            ...props.initial,
          },
        });
      } else {
        const doc = await api<Article>(`/document?path=${encodeURIComponent(props.path)}`);
        const values = Object.fromEntries(
          documentFields.map((field) => [
            field.path,
            get(doc.metadata, field.path) ?? (field.path === 'draft' ? false : field.default),
          ]),
        );
        // Resolve legacy template names before taking the baseline so a body edit preserves the original keys.
        values.layout = normalizeLayout(doc.metadata.layout || doc.metadata.template) ?? '';
        values.child_layout = normalizeLayout(doc.metadata.child_layout || doc.metadata.page_template) ?? '';
        update({
          body: doc.body,
          originalBody: doc.body,
          headingAliases: doc.headingAliases,
          revision: doc.revision,
          savedBranch: branchForRevision(storageKey(), doc.revision),
          values,
        });
        if (live.current.values.draft && live.current.values['extra.translation_source'] &&
            live.current.values['extra.ai_translation'] && get(doc.metadata, 'extra.translation_ready') === undefined) {
          update({ values: { ...live.current.values, 'extra.translation_ready': true } });
        }
        if (derived.trackedTranslation && get(doc.metadata, 'extra.translation_reviewed') === undefined) {
          update({
            values: {
              ...live.current.values,
              ['extra.translation_reviewed']: false,
            },
          });
        }
        update({ baseline: JSON.parse(JSON.stringify(live.current.values)) });
      }
      // A workspace switch can happen while IndexedDB is reading draft photos.
      // Record the form baseline first so an untouched composer stays clean.
      update({ pristineValues: JSON.stringify(live.current.values) });
      if (isThread && typeof indexedDB !== 'undefined') {
        if (props.embedded && runtime.focusOnLoad) {
          // A keyboard draft switch must mount and focus the text field in this
          // event. Keep photo changes and saving locked until IndexedDB returns.
          update({ readingPhotos: true });
          void loadDraftPhotos();
        } else {
          await loadDraftPhotos();
        }
      }
      try {
        const identity = session.value?.identity;
        if (!isThread && runtime.alive && identity && !localStorage.getItem(storageKey())) {
          // Adopt a legacy backup only for the exact document revision it was
          // based on. Never claim a different site's draft just by filename.
          const legacyKey = 'studio-draft:' + identity.method + ':' + identity.id + ':' + runtime.path;
          const legacy = localStorage.getItem(legacyKey);
          if (legacy && live.current.revision && JSON.parse(legacy).revision === live.current.revision) {
            localStorage.setItem(storageKey(), legacy);
            localStorage.removeItem(legacyKey);
          }
        }
        const stored = localStorage.getItem(storageKey());
        const previous = runtime.previousBackup;
        if (stored && stored === props.selectedThreadBackup) {
          // Recheck after the leave prompt. A different copy needs confirmation.
          applyBackup(stored);
        } else if (previous && previous.key === storageKey() && previous.stored === stored) {
          // Returning from a blocked destination. The carried text may have changed.
          runtime.lastDraft = stored;
        } else {
          showBackup(stored);
        }
      } catch {
        /* Storage can be disabled. */
      }
    } catch (e) {
      update({ error: errorMessage(e) });
    } finally {
      // Publish the result together so a successful read never renders the error branch.
      update({ loading: false, ready: !live.current.error });
      if (runtime.alive && props.threadTransfer) backup.flush();
    }
  }
  // Confirmation must apply to the exact backup the user saw when opening it.
  const displayedBackup = runtime.recoverySource;
  function restore(confirmed = false) {
    flush();
    if (live.current.settingsDirty) {
      update({ error: restoreBlockedBySettings });
      return;
    }
    const state = live.current;
    const changed = (props.threadTransfer && derived.dirty)
      || state.body !== (props.initial ? props.initialBody ?? '' : state.originalBody)
      || JSON.stringify(state.values) !== state.pristineValues
      || state.incompleteDate || (!state.revision && state.dateEdits > 0) || state.articleCollection;
    if (!confirmed && changed) {
      showPrompt({
        title: t('用备份覆盖当前编辑稿？'),
        message: t('打开文稿后对正文和属性的修改会丢失。取消可返回编辑器下载当前编辑稿。'),
        action: t('覆盖并恢复'),
        destructive: true,
        onConfirm: () => restore(true),
      });
      return;
    }
    try {
      const stored = localStorage.getItem(storageKey());
      if (stored !== displayedBackup || !stored) throw new Error('备份已在其他标签页变更，请重新打开文稿。');
      applyBackup(stored);
      update({ ready: true, message: restoredDraftMessage });
      requestAnimationFrame(focusEndOfDraft);
    } catch (e) {
      update({ ready: true, error: errorMessage(e) });
    }
  }
  function applyBackup(stored: string) {
    const draft = readDraftBackup(stored);
    // Older drafts stored a blank layout for pages that only had a template.
    if (draft.revision && draft.revision === live.current.revision) {
      for (const field of ['layout', 'child_layout']) {
        if (draft.values[field] === draft.baseline[field]) {
          draft.values[field] = live.current.baseline[field];
        }
        draft.baseline[field] = live.current.baseline[field];
      }
    }
    runtime.lastDraft = stored;
    runtime.previousBackup = undefined;
    runtime.recoverySource = null;
    if (live.current.ready) {
      // Start a fresh undo history. Earlier offsets belong to a different body.
      runtime.restoredVersion++;
      runtime.previewSelection = undefined;
      destroyEditor(false);
      update({
        mode: 'source',
        ready: false,
      });
    }
    // Restore the whole snapshot before edit watchers resume. Loading a translation is not an edit.
    const collection = typeof draft.articleCollection === 'string' ? draft.articleCollection : '';
    const savedPath = typeof draft.documentPath === 'string' ? draft.documentPath : '';
    const filename = runtime.path.split('/').at(-1)!;
    const matchesDraft = collection
      ? validArticleSlug(draft.values.slug) && savedPath === `content/collections/${collection}/${draft.values.slug}/${filename}`
      : !!articleBundle(savedPath) && savedPath.endsWith('/' + filename);
    update({
      body: draft.body,
      values: draft.values,
      articleCollection: collection,
      imageDocument: newArticle && matchesDraft && isSafeMediaPath(savedPath) ? savedPath : '',
      inlineImages: Array.isArray(draft.inlineImages)
        ? draft.inlineImages.filter((name: unknown) => typeof name === 'string') : [],
      newTerms: draft.newTerms ?? {},
      revision: draft.revision,
      baseline: draft.baseline,
      incompleteDate: false,
      dateEdits: draft.dateEdited ? 1 : 0,
      originalBody: draft.originalBody,
      recovery: false,
      threadTab: 'body',
      articleTab: 'body',
    });
    update({ backupCurrent: true });
  }
  function focusEndOfDraft() {
    const field = sourceElement.current;
    if (!field || !runtime.alive || document.activeElement !== document.body) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
    // Threads scroll inside the field. Long articles grow with their content.
    field.scrollTop = field.scrollHeight;
    // Let MarkdownSource account for the mobile toolbar before scrolling the page.
    requestAnimationFrame(() => {
      if (document.activeElement === field && field.getBoundingClientRect().bottom > window.innerHeight) {
        field.scrollIntoView({ block: 'end', behavior: 'instant' });
      }
    });
  }
  function discardBackup(expected = runtime.lastDraft) {
    runtime.lastDraft = '';
    runtime.recoverySource = null;
    update({ backupCurrent: false });
    backup.cancel();
    try {
      if (expected) removeDraftBackup(storageKey(), expected);
    } catch {
      /* Optional local storage. */
    }
    update({ recovery: false, backupPreview: null });
  }
  function focusWritingControl() {
    const page = editorPage.current;
    if (!page || document.activeElement !== document.body) return;
    // Narrow screens may hide either the body or the title on the active tab.
    const candidates = [
      sourceElement.current,
      runtime.editor?.vditor.ir?.element,
      page.querySelector<HTMLElement>('.title-field textarea'),
      page.querySelector<HTMLElement>(':is(.thread-tabs, .article-editor-tabs) button[aria-pressed="true"]'),
      page.querySelector<HTMLElement>('.editor-heading h1'),
    ];
    const target = candidates.find(control => control?.getClientRects().length && !control.closest('[inert]'));
    target?.focus();
  }
  useLayoutEffect(() => {
    if (!snapshot.ready || !runtime.focusOnLoad) return;
    runtime.focusOnLoad = false;
    if (props.selectedThreadBackup && !snapshot.recovery) {
      focusEndOfDraft();
      return;
    }
    if (snapshot.recovery && document.activeElement === document.body) {
      editorPage.current?.querySelector<HTMLButtonElement>('.draft-actions button:enabled')?.focus();
    }
    focusWritingControl();
  }, [snapshot.ready]);
  const [richSync] = useState(() =>
    createRichEditorSync(
      () =>
        !runtime.forgotten && runtime.alive && runtime.editor && runtime.richReady
          ? runtime.editor.getValue()
          : undefined,
      (value) => {
        update({
          body:
            runtime.richBaseline?.serialized === value
              ? runtime.richBaseline.source
              : richEditorBody(live.current.body, value),
        });
      },
    ),
  );
  function flush() {
    richSync.flush();
    backup.flush();
    notifyDirty();
  }
  function destroyEditor(sync = true) {
    if (sync) flush();
    richSync.cancel();
    runtime.generation++;
    runtime.richBaseline = undefined;
    runtime.richReady = false;
    runtime.disconnectImages?.();
    runtime.disconnectImages = undefined;
    update({ richLoading: false });
    const old = runtime.editor;
    runtime.editor = undefined;
    old?.destroy();
  }
  function readRichSoon() {
    richSync.schedule();
  }
  function insertMarkdown(markdown: string) {
    if (!runtime.alive) return;
    const field = sourceElement.current;
    if (field) {
      field.focus({ preventScroll: true });
      // Use a native edit so one undo restores the text and its selection.
      if (!document.execCommand?.('insertText', false, markdown)) {
        field.setRangeText(markdown, field.selectionStart, field.selectionEnd, 'end');
        update({ body: field.value });
      }
      return;
    }
    const editor = runtime.editor;
    const rich = editor?.vditor.ir;
    const selection = window.getSelection();
    if (!editor || !runtime.richReady || !rich || !selection) return;
    // Vditor saves the range on blur. Its replacement uses the browser selection,
    // which the picker has moved into its own search or description field.
    const range = rich.range?.cloneRange();
    editor.focus();
    if (range && rich.element.contains(range.commonAncestorContainer)) {
      selection.removeAllRanges();
      selection.addRange(range);
    } else {
      // Before the first edit, focus can land inside a heading marker that
      // Vditor drops on serialization. Give inline Markdown its own final block.
      const paragraph = document.createElement('p');
      paragraph.dataset.block = '0';
      rich.element.append(paragraph);
      selection.collapse(paragraph, 0);
      requestAnimationFrame(() => {
        if (document.activeElement === rich.element) paragraph.scrollIntoView({ block: 'nearest' });
      });
    }
    editor.insertMD(markdown);
    richSync.accept(editor.getValue());
  }

  const linkOptions = useMemo(() => {
    if (props.embedded) return [];
    const links: Choice[] = [];
    for (const item of snapshot.topicItems) {
      if (!item.publicPath || item.error || item.render === false || item.activityDisabled || item.path === props.path) continue;
      links.push({
        value: item.publicPath,
        label: item.title ? item.title + ' (' + item.publicPath + ')' : item.publicPath,
        searchTerms: item.aliases,
        draft: item.draft,
        parentDraft: item.parentDraft,
        scheduled: isScheduledContent(item, snapshot.siteTimeZone),
      });
    }
    return links;
  }, [snapshot.topicItems, snapshot.siteTimeZone, props.path, props.embedded]);

  async function insertSiteLink(path: string) {
    const target = snapshot.topicItems.find(item => item.publicPath === path);
    if (!target) return;
    await afterEditorPaint();
    if (!runtime.alive) return;
    const field = sourceElement.current;
    const selected = field?.value.slice(field.selectionStart, field.selectionEnd) || runtime.editor?.vditor.ir?.range?.toString();
    const label = (selected || target.title || path).replace(/[\r\n]+/g, ' ').replace(/[\\\[\]*_`<>~&]/g, '\\$&');
    const link = '[' + label + '](' + markdownImagePath(path) + ')';
    insertMarkdown(link);
    if (target.draft || target.parentDraft || isScheduledContent(target, snapshot.siteTimeZone)) {
      update({ message: '已插入站内链接。目标内容尚不可公开，发布前请核对两边的发布时间。' });
    }
  }
  const syncDateValidity = useCallback(() => {
    const incompleteDate = !!incompleteDateSegment(editorPage.current);
    if (live.current.incompleteDate !== incompleteDate) update({ incompleteDate });
  }, []);
  function checkDateInputs() {
    const incomplete = incompleteDateSegment(editorPage.current);
    if (!incomplete) return true;
    if (!live.current.autosaving) {
      selectProperty('publish');
      update({ articleTab: 'properties', propertiesOpen: true });
      requestAnimationFrame(() => {
        incomplete.focus({ preventScroll: true });
        const dateField = incomplete.closest('.date-field') ?? incomplete;
        dateField.scrollIntoView({ block: 'nearest' });
      });
    }
    return false;
  }
  async function finishLocalDraft(discard: boolean) {
    if (!discard && !checkDateInputs()) return false;
    flush();
    if (isBusy()) return false;
    if (!discard) {
      if (live.current.backupCurrent && !live.current.recovery && !live.current.branchPending) return true;
      update({ error: live.current.recovery ? '发现本地草稿备份。' : '浏览器草稿备份不可用，请及时保存或下载。' });
      return false;
    }
    if (live.current.photos.length) {
      update({ busy: true });
      try {
        await draftPhotos(photoKey, []);
      } catch (error) {
        update({ error: errorMessage(error) });
        return false;
      } finally {
        update({ busy: false });
      }
    }
    forget();
    return true;
  }
  function forget() {
    runtime.forgotten = true;
    destroyEditor(false);
    discardBackup();
    props.onDirty?.(false);
  }
  // Quick threads manage their own drafts. Direct publishing already uses the
  // backup as its primary return action, including separately stored photos.
  const canKeepThreadDraft = !props.embedded && !derived.canPublishThread &&
    !!snapshot.revision && !snapshot.photos.length && snapshot.backupCurrent;
  const canKeepBrowserDraft = !snapshot.branchPending && !snapshot.recovery &&
    (isThread ? canKeepThreadDraft : newArticle || !!snapshot.revision);
  useImperativeHandle(
    props.ref,
    () => ({
      editorId,
      refresh: async () => {
        if (!runtime.alive || live.current.loading || live.current.choicesLoading) return;
        flush();
        if (props.initial || derived.dirty || live.current.branchPending || live.current.settingsDirty) {
          await loadChoices(true);
          return;
        }
        const restoreRich = live.current.mode === 'rich';
        if (restoreRich) destroyEditor(false);
        await loadDocument(true);
        if (runtime.alive && live.current.ready && restoreRich) await changeMode('rich');
      },
      refreshing: () => live.current.choicesLoading || live.current.loading,
      flush,
      forget,
      hasBrowserBackup: () => {
        flush();
        return live.current.backupCurrent && !live.current.incompleteDate && !live.current.branchPending;
      },
      hasUnsavedSettings: () => live.current.settingsDirty,
      unsavedPageSection: () => {
        if (!isPage) return '';
        if (live.current.settingsDirty) return derived.dirty ? '正文与属性、页面设置' : '页面设置';
        return derived.dirty ? '正文与属性' : '';
      },
      save,
      isBusy,
      finishLocalDraft: isThread && derived.canPublishThread ? finishLocalDraft : undefined,
      downloadCurrentDraft: snapshot.recovery ? download : undefined,
      keepBrowserDraft: canKeepBrowserDraft ? () => finishLocalDraft(false) : undefined,
      correctDate: snapshot.incompleteDate ? checkDateInputs : undefined,
      draft: () => {
        if (!live.current.ready) return;
        flush();
        return {
          initial: JSON.parse(JSON.stringify(live.current.values)) as Record<string, Json>,
          initialBody: live.current.body,
          transfer: {
            threadAdvanced: live.current.threadAdvanced,
            backup: runtime.lastDraft ? { key: storageKey(), stored: runtime.lastDraft } : runtime.previousBackup,
            selection: sourceSelection(),
            newTerms: live.current.newTerms,
            dateEdits: live.current.dateEdits,
          },
        };
      },
    }),
    [editorId, snapshot.choicesLoading, snapshot.loading, snapshot.incompleteDate, working, props.initial,
      derived.canPublishThread, canKeepBrowserDraft, newArticle, snapshot.revision, snapshot.branchPending, snapshot.recovery],
  );
  function sourceSelection() {
    const field = sourceElement.current;
    if (!field) return runtime.previewSelection;
    const { selectionStart, selectionEnd, selectionDirection, scrollTop } = field;
    return { selectionStart, selectionEnd, selectionDirection, scrollTop };
  }
  function attachSource(field: HTMLTextAreaElement | null) {
    sourceElement.current = field;
    if (field && runtime.previewSelection) {
      const { selectionStart, selectionEnd, selectionDirection, scrollTop } = runtime.previewSelection;
      field.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
      field.scrollTop = scrollTop;
      runtime.previewSelection = undefined;
    }
  }
  async function changeMode(next: WritingMode) {
    if (next === 'preview' && live.current.mode === 'source' && sourceElement.current) {
      runtime.previewSelection = sourceSelection();
    }
    if (next === 'rich') runtime.previewSelection = undefined;
    destroyEditor();
    update({ mode: next });
    const instance = runtime.generation;
    if (next !== 'rich') return;
    if (derived.shortcode) {
      update({ mode: 'source' });
      return;
    }
    if (live.current.error === richEditorError) update({ error: '' });
    update({ richLoading: true });
    const lang = locale.value === 'zh-CN' ? 'zh_CN' : 'en_US';
    try {
      await afterEditorPaint();
      if (!runtime.alive || instance !== runtime.generation) return;
      const [{ default: Vditor }, messages] = await Promise.all([
        import('vditor'),
        prepareEditorLanguage(lang),
        prepareEditorLute(),
        prepareEditorIcons(),
      ]);
      await afterEditorPaint();
      if (
        !runtime.alive ||
        instance !== runtime.generation ||
        live.current.mode !== 'rich' ||
        !editorElement.current
      )
        return;
      const source = live.current.body;
      runtime.editor = new Vditor(editorElement.current, {
        cdn: `${location.origin}/vendor/vditor`,
        mode: 'ir',
        value: source,
        height: richEditorHeight,
        lang,
        i18n: activateEditorLanguage(messages),
        cache: {
          enable: false,
        },
        counter: {
          enable: false,
        },
        theme: window.document.documentElement.dataset.theme === 'dark' ? 'dark' : 'classic',
        preview: {
          markdown: {
            toc: false,
            sanitize: true,
          },
          hljs: {
            enable: false,
          },
          math: {
            engine: 'KaTeX',
          },
        },
        toolbar: [
          'headings',
          'bold',
          'italic',
          'strike',
          '|',
          'list',
          'ordered-list',
          'check',
          '|',
          'quote',
          'code',
          'inline-code',
          'link',
          'table',
          '|',
          'undo',
          'redo',
        ],
        input: (value) => {
          if (runtime.alive && runtime.generation === instance && runtime.richReady) richSync.accept(value);
        },
        after: () => {
          queueMicrotask(() => {
            if (!runtime.alive || runtime.generation !== instance || !runtime.editor) return;
            // Vditor can normalize Markdown even before the first edit.
            runtime.richBaseline = {
              source,
              serialized: runtime.editor.getValue(),
            };
            runtime.richReady = true;
            if (editorElement.current) {
              runtime.disconnectImages = connectRichImages(editorElement.current, destination());
            }
            update({ richLoading: false });
          });
        },
      });
    } catch {
      if (!runtime.alive || instance !== runtime.generation) return;
      destroyEditor(false);
      update({
        error: richEditorError,
        mode: 'source',
      });
    }
  }
  async function save(options: SaveOptions = {}): Promise<boolean> {
    if (
      topicDecision.current ||
      !runtime.alive ||
      !live.current.ready ||
      runtime.forgotten ||
      live.current.busy ||
      live.current.translating ||
      live.current.creatingTopic ||
      live.current.assistantWorking
    )
      return false;
    if (!checkDateInputs()) return false;
    flush();
    if (live.current.readingPhotos || (live.current.photos.length && !options.publish)) {
      update({ error: '照片仅保存在本机，请发布动态或先移除照片' });
      return false;
    }
    if (derived.emptyThread) {
      update({ error: '请填写动态正文、标题或引用文章' });
      return false;
    }
    if (live.current.settingsDirty) {
      const groups = (layout: string, content: string) =>
        pageProfile(layout, content)
          .groups.map((group) => group.id)
          .join(',');
      if (
        groups(String(live.current.values.layout || 'empty'), live.current.body) !==
        groups(derived.savedTemplate, live.current.originalBody)
      ) {
        update({ error: saveBlockedBySettings });
        return false;
      }
    }
    update({
      error: '',
      message: '',
      saveReceipt: '',
      fieldError: undefined,
      autosaveLast: '',
    });
    const creatingDocument = !live.current.revision;
    const savePath = destination();
    const addingChapter = newArticle && savePath.startsWith('content/collections/');
    if (!isThread && !String(live.current.values.title || '').trim()) {
      selectProperty('publish');
      update({
        fieldError: { name: 'title', message: '请填写标题' },
        articleTab: articleTabs && snapshot.revision ? 'properties' : 'body',
      });
      return false;
    }
    const changes = derived.changes;
    const missingChapterSlug = !savePath && !!live.current.articleCollection;
    if (missingChapterSlug || (defaultArticle && changes.slug && !validArticleSlug(changes.slug))) {
      selectProperty('publish');
      update({
        fieldError: { name: 'slug', message: invalidSlug },
        articleTab: 'properties',
      });
      return false;
    }
    if (!savePath) {
      update({ error: '请填写标题', articleTab: 'body' });
      return false;
    }
    if (addingChapter) {
      if (!series.some(choice => choice.value === live.current.articleCollection)) {
        selectProperty('classify');
        update({ error: '请选择已有系列。', articleTab: 'properties' });
        return false;
      }
      delete changes.slug;
      changes.layout = 'collection-content';
    }
    const submittedBody = live.current.body;
    const originalValues = JSON.stringify(live.current.values);
    const submittedValues = JSON.parse(originalValues);
    // Keep the previous publication state in recovery backups until the write succeeds.
    if (options.draft !== undefined) submittedValues.draft = options.draft;
    if ((options.draft !== undefined || changes.draft !== undefined) && submittedValues['extra.translation_ready']) {
      changes['extra.translation_ready'] = false;
      submittedValues['extra.translation_ready'] = false;
    }
    const submittedTerms: Record<string, string[]> = {};
    for (const [kind, ids] of Object.entries(live.current.newTerms)) {
      const selected = stringValues(submittedValues['taxonomies.' + kind]);
      const additions = ids.filter((id) => selected.includes(id));
      if (additions.length) submittedTerms[kind] = additions;
    }
    const submittedDateEdits = live.current.dateEdits;
    const submittedSaveMode = live.current.saveMode;
    // The save button and Ctrl+S leave the editor open. As with autosave,
    // later input stays dirty against the submitted revision. Keep the lock
    // for navigation, publication, and writes that can change the destination.
    const editingDuringSave = !!options.keepEditing && !creatingDocument && savePath === runtime.path &&
      submittedSaveMode !== 'branch' && !options.publish &&
      changes.draft === undefined && changes['extra.topics'] === undefined &&
      changes.slug === undefined && changes.path === undefined;
    const active = document.activeElement;
    // The quick save control can disappear even when the editor stays editable.
    const mayLoseFocus = !editingDuringSave || active?.closest('.composer-publish');
    if (mayLoseFocus && !live.current.autosaving && active instanceof HTMLElement && editorPage.current?.contains(active)) {
      focusBeforeSave.current = {
        control: active,
        top: active.getBoundingClientRect().top,
        scrollLeft: active.scrollLeft,
      };
    }
    update({ busy: true, editingDuringSave });
    try {
      if (isTopic && !isSection && (creatingDocument || (submittedValues.draft && !live.current.baseline.draft))) {
        if (!await reviewTopicSave(submittedValues.title)) return false;
      }
      if (newArticle && defaultArticle && !addingChapter && live.current.imageDocument && !submittedValues.slug) {
        const titledPath = articleFilePath(submittedValues.title, 'index.md', live.current.siteTimeZone);
        if (titledPath && titledPath !== savePath) {
          const { slugify } = await import('../../../../packages/theme/src/lib/slugify');
          changes.slug = slugify(articleBundle(titledPath)!.folder).slice(0, 200).replace(/-+$/, '');
        }
      }
      const promoting = !submittedValues.draft && (options.publish || options.draft === false ||
        changes.draft !== undefined || changes['extra.topics'] !== undefined || !live.current.revision);
      const topicIds = promoting && supportsTopics ? stringValues(submittedValues['extra.topics']) : [];
      // A normal online save also commits non-draft threads and topics to Git.
      // Editing text alone must not promote previously linked draft topics.
      const sendsToGit = !!options.publish || (isLocalized && submittedSaveMode === 'remote' && !submittedValues.draft);
      if (sendsToGit || topicIds.length) {
        if (options.publish || topicIds.length) update({ operation: '正在检查关联项…' });
        if (!await reviewPublication(savePath, options, topicIds, sendsToGit)) return false;
      }
      const submissionDate = isThread && !submittedValues.date ? currentTimestamp() : undefined;
      if (submissionDate) submittedValues.date = submissionDate;
      update({ operation: live.current.autosaving ? '' : options.publish && !options.workspaceReview ? '正在发布…' : '正在保存…' });
      if (options.publish && !options.workspaceReview) {
        const photos = live.current.photos;
        const receipt = await api<PublicationReceipt>('/thread/publish', 'POST', {
          path: savePath, siteAddress, photos, newTerms: submittedTerms, revision: live.current.revision,
          changes: { ...changes, draft: false, ...(submissionDate && { date: submissionDate }) },
          body: submittedBody,
          appendPhotos: true,
          approvedTopics: options.approvedTopics,
        });
        rememberSiteConsent();
        rememberPublication(threadOwner, receipt);
        invalidateMediaListing();
        if (!runtime.alive || owner !== session.value?.identity.id || scope !== saveContext.value.scope) return true;
        if (live.current.body !== submittedBody || live.current.photos !== photos ||
            JSON.stringify(live.current.values) !== originalValues ||
            submittedDateEdits !== live.current.dateEdits) {
          update({ message: '已发送上一版，新的修改仍在本机' });
          return true;
        }
        if (photos.length) await draftPhotos(photoKey, []).catch(() => {});
        if (!runtime.alive || scope !== saveContext.value.scope) return true;
        update({ photos: [] });
        discardBackup();
        props.onSaved?.(savePath);
        if (props.onPublished) props.onPublished(savePath, 'thread');
        else {
          const restoreRich = live.current.mode === 'rich';
          if (restoreRich) destroyEditor(false);
          await loadDocument(true);
          if (runtime.alive && live.current.ready && restoreRich) await changeMode('rich');
          update({ message: receipt.refreshRequired ? '已发送，本机内容待刷新' : '' });
        }
        return true;
      }
      const result = await api<
        SaveResult & {
          articleDate?: string;
          articlePath?: string;
          articleSlug?: string;
          aliases?: string[];
          pendingTopics?: Record<string, string>;
        }
      >('/document', 'PUT', {
        path: savePath,
        body: submittedBody,
        ...(Object.keys(submittedTerms).length && {
          newTerms: submittedTerms,
        }),
        changes: {
          ...changes,
          ...(options.draft !== undefined && {
            draft: options.draft,
          }),
          ...(submissionDate && {
            date: submissionDate,
          }),
          ...(derived.trackedTranslation
            ? {
                'extra.translation_reviewed': live.current.values['extra.translation_reviewed'] === true,
              }
            : {}),
        },
        revision: live.current.revision,
        saveMode: submittedSaveMode,
        approvedTopics: options.approvedTopics,
        retryTopics: submittedSaveMode === 'branch' ? live.current.pendingTopics : undefined,
      });
      if (isThread && submittedValues.draft && submittedSaveMode !== 'branch') {
        forgetPublication(threadOwner, [savePath]);
      }
      if (submittedSaveMode === 'remote' && result.commit && (sendsToGit || options.approvedTopics?.length)) {
        rememberSiteConsent();
      }
      for (const [kind, registered] of Object.entries(submittedTerms)) {
        const path = 'taxonomies.' + kind;
        const options = live.current.choices[path] ?? [];
        const missing = registered.filter((id) => !options.some((option) => option.value === id));
        update({
          choices: {
            ...live.current.choices,
            [path]: [
              ...options,
              ...missing.map((id) => ({
                value: id,
                label: id,
              })),
            ],
          },
        });
        update({
          newTerms: {
            ...live.current.newTerms,
            [kind]: live.current.newTerms[kind].filter((id) => !registered.includes(id)),
          },
        });
      }
      // The new row is not in the library until its background refresh completes.
      // Keep the publication badge and the save receipt on the same parent state.
      let parentDraft = parentIsDraft;
      if (creatingDocument) {
        const { documentLanguage, contentLanguages, topicItems } = live.current;
        const suffix = documentLanguage && documentLanguage !== contentLanguages?.defaultLanguage ? '.' + documentLanguage : '';
        const drafts = new Map<string, boolean>();
        for (const item of topicItems) {
          if (!item.error && isSectionFile(item)) drafts.set(item.path, item.draft);
        }
        parentDraft = draftParents.length > 0 || hasDraftParent(savePath, suffix, drafts);
      }
      update({
        autosavePaused: '',
        revision: result.revision,
        parentDraftAtSave: !!parentDraft,
      });
      if (result.aliases) {
        update({
          topicItems: live.current.topicItems.map(item =>
            item.path === savePath ? { ...item, aliases: result.aliases } : item),
        });
      }
      if (options.approvedTopics?.length) {
        const published = new Set(options.approvedTopics.map(topic => topic.path));
        update({ topicItems: live.current.topicItems.map(item =>
          published.has(item.path) ? { ...item, draft: false, translationReady: false } : item) });
      }
      if (options.draft !== undefined || changes['extra.translation_ready'] !== undefined)
        update({
          values: {
            ...live.current.values,
            draft: submittedValues.draft,
            'extra.translation_ready': submittedValues['extra.translation_ready'],
          },
        });
      if (submissionDate && !live.current.values.date)
        update({
          values: {
            ...live.current.values,
            date: submissionDate,
          },
        });
      if (result.articleSlug) {
        if (live.current.values.slug === submittedValues.slug) {
          update({ values: { ...live.current.values, slug: result.articleSlug } });
        }
        submittedValues.slug = result.articleSlug;
      }
      if (addingChapter) {
        submittedValues.layout = 'collection-content';
        submittedValues.slug = '';
        update({ values: { ...live.current.values, layout: submittedValues.layout, slug: '' } });
      }
      if (result.articlePath) {
        // Keep any manual path entered while the save was in flight.
        if (live.current.values.path === submittedValues.path)
          update({
            values: {
              ...live.current.values,
              path: result.articlePath,
            },
          });
        submittedValues.path = result.articlePath;
      }
      if (result.articleDate) {
        submittedValues.date = result.articleDate;
        if (live.current.dateEdits === submittedDateEdits) {
          update({
            values: {
              ...live.current.values,
              date: result.articleDate,
            },
            dateEdits: 0,
          });
        }
      }
      rememberBranch(draftPrefix + savePath, result);
      update({
        baseline: submittedValues,
        originalBody: submittedBody,
        branchPending: result.branchPending === true,
        pendingTopics: result.pendingTopics,
        savedBranch: result.branch || '',
      });
      if (isTopic) {
        // Refresh system dates before the receipt. Updating values clears previous save feedback.
        try {
          const saved = await api<Article>(`/document?path=${encodeURIComponent(props.path)}`);
          const dates = { date: saved.metadata.date || '', updated: saved.metadata.updated || '' };
          update({
            values: { ...live.current.values, ...dates },
            baseline: { ...live.current.baseline, ...dates },
          });
        } catch {
          update({ message: '内容已保存，但时间信息刷新失败。重新打开可查看。' });
        }
      }
      if (!result.branchPending) {
        richSync.flush();
        let receipt: Message = result.message;
        if (derived.dirty) {
          receipt = live.current.autosaving ? '' : '上次修改已写入，当前更改仍待保存。';
        } else if (!submittedValues.draft && parentDraft) {
          receipt = '上级公开后才会显示';
        } else if (!submittedValues.draft && currentItem?.activityDisabled) {
          receipt = '站点已关闭动态，请先启用动态再发布';
        } else if (submittedSaveMode === 'remote' && result.commit) {
          receipt = submittedValues.draft ? '草稿已提交到远程 Git 仓库。' : '已提交到远程 Git 仓库，尚未确认上线。';
        } else if (submittedSaveMode === 'local' && submittedValues.draft) {
          receipt = '草稿已保存到本地工作区。';
        } else if (submittedSaveMode === 'local' && !saveContext.value.workspaceCanSync &&
            (isThread || ((article || isPage || isCollection) && submittedValues.render !== false))) {
          receipt = scheduledFor(submittedValues)
            ? '已保存到本地工作区，站点构建并部署后可见。到达发布时间后，可先在本机预览。'
            : '已保存到本地工作区，站点构建并部署后可见。';
        }
        update({ saveReceipt: receipt, savedLocally: submittedSaveMode === 'local' });
      }
      if (result.branchPending) {
        update({
          message: '',
          error: result.message,
          autosavePaused: 'error',
        });
      }
      const firstSave = runtime.path !== savePath;
      if (firstSave) {
        if (!live.current.recovery) discardBackup();
        runtime.path = savePath;
      }
      const reviewingTopics = !!options.approvedTopics?.length;
      if (creatingDocument || reviewingTopics || (article && changes.path === '' && !result.articlePath)) {
        // The first save establishes a real path and ancestors. A cleared override
        // also needs the site's computed URL before sharing can be offered.
        if (!creatingDocument && changes.path === '' && !result.articlePath) {
          update({ topicItems: live.current.topicItems.filter(item => item.path !== savePath) });
        }
        void loadChoices(true);
      }
      if (!derived.dirty) {
        if (!firstSave && !live.current.recovery) discardBackup();
      } else backup.flush();
      if (options.workspaceReview && !result.branchPending) update({ workspaceReview: true, syncBeforePublish: false });
      else if (firstSave || !result.branchPending) props.onSaved?.(savePath);
      return true;
    } catch (e) {
      if (options.publish && live.current.saveMode === 'local' && e instanceof Error &&
          ['还有其他修改需要先处理。本次没有发送，草稿已保留。', '站点有其他更新，请先同步。当前内容尚未发送。'].includes(e.message)) {
        update({ workspaceReview: true, syncBeforePublish: true });
      } else {
        let message = errorMessage(e);
        const key = typeof message === 'string' ? message : message.key;
        if (key === articleFolderOccupied) {
          if (live.current.imageDocument && typeof message !== 'string') {
            message = { ...message, key: '文稿目录「{year}/{folder}」已有文章。请先移除该目录的配图引用，再修改标题并保存。' };
          }
          update({ fieldError: { name: 'title', message }, articleTab: 'body' });
          return false;
        }
        let field: 'path' | 'slug' | undefined;
        if (key === invalidPublicPath) {
          field = 'path';
          message = pathSuffixWarning(changes.path) ?? message;
        } else if (key === invalidSlug || key === articleSlugOccupied) field = 'slug';
        else if (typeof message !== 'string' && message.params?.url) {
          field = changes.path !== undefined ? 'path' : 'slug';
        }
        // New posts also claim a slug when the author leaves the field blank.
        const generatedSlug = creatingDocument && defaultArticle && !addingChapter && field === 'slug';
        if (field && groupProperties && (changes[field] !== undefined || generatedSlug) &&
            publicationFields.some(item => item.path === field)) {
          selectProperty('publish');
          update({ fieldError: { name: field, message }, articleTab: 'properties' });
        } else {
          update({ error: message });
        }
      }
      return false;
    } finally {
      update({ busy: false, operation: '', editingDuringSave: false });
    }
  }
  function remove() {
    if (!live.current.revision || live.current.busy || live.current.translating || live.current.settingsDirty)
      return;
    flush();
    update({ deleteDialog: true });
  }
  function deleted(paths: string[]) {
    forget();
    update({
      deleteDialog: false,
      busy: false,
    });
    props.onDeleted?.(paths);
  }
  function download() {
    flush();
    downloadDraft(live.current);
  }
  function downloadDraft(draft: { body: string; values: Record<string, Json>; documentPath?: string }, previous = false) {
    const backup = { path: draft.documentPath ?? destination(), metadata: draft.values, body: draft.body };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob),
      link = document.createElement('a');
    link.href = url;
    const title = String(draft.values.title || draft.values.slug || '').trim();
    const label = Array.from(title).slice(0, 32).join('').replace(/[^\p{L}\p{N}_-]+/gu, '-');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const language = live.current.documentLanguage.replace(/[^a-zA-Z0-9_-]/g, '');
    const parts = ['studio-draft', previous && 'previous', language, label, timestamp];
    link.download = parts.filter(Boolean).join('-') + '.json';
    link.click();
    // Give the browser the same time to start reading the file as a workspace backup.
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    update({
      downloadRequest: timestamp,
      message: '已请求下载。请在下载记录中核对文件，可在使用指南的文稿备份中试读 JSON 并复制正文。',
    });
  }
  useEffect(() => {
    if (live.current.mode === 'rich') void changeMode('rich');
  }, [locale.value]);
  function documentControls() {
    return (
      <div className="document-controls">
        {articleTabs && (
          <EditorPanels
            value={snapshot.articleTab}
            onChange={(panel) => {
              update({ articleTab: panel });
            }}
          />
        )}
        {supportsTranslation &&
        (!props.embedded || snapshot.revision) &&
        (!isThread || snapshot.threadAdvanced || snapshot.translating) ? (
          <LocalizedContentContext
            key={authenticationEpoch.value}
            kind={
              isTopic
                ? 'topic'
                : isThread
                  ? 'thread'
                  : isCollection
                    ? 'collection'
                    : isPage
                      ? 'page'
                      : 'article'
            }
            path={props.path}
            revision={snapshot.revision}
            currentLanguage={snapshot.documentLanguage}
            initialLanguages={snapshot.contentLanguages ?? props.initialLanguages}
            switchMenu={articleTabs}
            dirty={derived.dirty}
            settingsDirty={snapshot.settingsDirty}
            busy={snapshot.busy}
            onWorking={($event) => {
              update({ translating: $event });
            }}
            onOpen={(path, initial, initialBody) => props.onOpen?.(path, initial, initialBody)}
          />
        ) : null}
      </div>
    );
  }
  function scheduledFor(values: Record<string, Json>) {
    return isScheduledContent({
      date: String(values.date || ''),
      draft: !!values.draft,
      parentDraft: parentIsDraft,
      activityDisabled: currentItem?.activityDisabled,
      render: values.render !== false,
    }, snapshot.siteTimeZone);
  }
  const scheduled = scheduledFor(snapshot.values);
  const previouslyScheduled = !!snapshot.revision && scheduledFor(snapshot.baseline);
  const draftChanged = snapshot.baseline.draft !== snapshot.values.draft;
  function publicationState() {
    if (scheduled && (!previouslyScheduled || snapshot.values.date !== snapshot.baseline.date)) {
      return <StatusBadge status="保存后排期" />;
    }
    // A new file or an unsaved change to the draft switch cannot confirm publication.
    if (!live.current.revision && !live.current.values.draft) return <StatusBadge status="尚未保存" />;
    if (snapshot.revision && (draftChanged || (previouslyScheduled && !scheduled && snapshot.values.render !== false))) {
      if (live.current.values.draft) return <StatusBadge status="保存后转为草稿" />;
      if (parentIsDraft) return <StatusBadge status="上级为草稿" />;
      if (currentItem?.activityDisabled) return <StatusBadge status="动态已关闭" />;
      return <StatusBadge status="保存后设为可发布" />;
    }
    return (
      <ContentStatus
        timeZone={snapshot.siteTimeZone}
        item={{
          kind: isThread ? 'thread' : article ? 'article' : isCollection ? 'collection' : undefined,
          parentDraft: parentIsDraft,
          activityDisabled: currentItem?.activityDisabled,
          date: String(live.current.baseline.date || ''),
          draft: !!live.current.values.draft,
          translationReady: !!live.current.values['extra.translation_ready'],
          render: live.current.values.render !== false,
        }}
      />
    );
  }
  // Keep writing backups on their existing cadence. Only show the file icon
  // once the latest backup has stayed current through a pause in typing.
  const [backupSettled, setBackupSettled] = useState(false);
  useEffect(() => {
    if (!snapshot.backupCurrent) {
      setBackupSettled(false);
      return;
    }
    const timer = setTimeout(() => setBackupSettled(true), 1200);
    return () => clearTimeout(timer);
  }, [snapshot.backupCurrent]);

  // Announce recovery and keep its detail on the save status. A floating
  // receipt would cover the last line where the writer resumes editing.
  const restoredDraft = snapshot.message === restoredDraftMessage;
  function saveState() {
    if (snapshot.branchPending) return null;
    if (snapshot.busy) {
      return snapshot.autosaving || snapshot.operation === '正在保存…'
        ? <StatusBadge compact status="正在保存…" />
        : null;
    }
    if (snapshot.incompleteDate) return <StatusBadge status="日期或时间未填完" />;
    if (derived.dirty) {
      const backedUp = snapshot.backupCurrent && backupSettled;
      return (
        <StatusBadge
          compact
          status={backedUp ? '未保存，已在浏览器备份' : '未保存'}
          detail={restoredDraft ? t(restoredDraftMessage) : undefined}
        />
      );
    }
    if (isPage && snapshot.settingsDirty) return <StatusBadge status="页面设置未保存" />;
    const lastSave = snapshot.autosaveLast ? t('自动保存于 {time}', { time: snapshot.autosaveLast }) : undefined;
    if (snapshot.saveReceipt && snapshot.savedLocally) {
      return <StatusBadge compact status="已保存到本地" detail={lastSave} />;
    }
    return <StatusBadge compact status={snapshot.revision ? '已保存' : '尚未保存'} detail={lastSave} />;
  }
  function fileActions() {
    return (
      <EditorFiles
        canDelete={!!live.current.revision}
        hidden={live.current.pageTab === 'settings' || (isThread && !live.current.threadAdvanced)}
        blocked={live.current.busy || live.current.translating || live.current.settingsDirty}
        onDownload={download}
        onDelete={remove}
      />
    );
  }
  function autosaveControl() {
    return (
      <label className="autosave-control" hidden={isThread && !live.current.threadAdvanced}>
        <span>{t('自动保存')}</span>
        <select
          value={live.current.autosaveSeconds ?? ''}
          aria-label={t('自动保存间隔')}
          onChange={($event) => {
            const seconds = Number($event.currentTarget.value);
            writeAutosavePreference(seconds);
            update({
              autosaveSeconds: seconds,
              autosavePaused: '',
            });
          }}
        >
          <option value={0}>{t('已关闭')}</option>
          <option value={30}>{t('每 30 秒')}</option>
          <option value={300}>{t('每 5 分钟')}</option>
          <option value={1800}>{t('每 30 分钟')}</option>
        </select>
      </label>
    );
  }

  const groupProperties = !isThread && !props.embedded;
  const aiCoverAction = (
    <Action
      type="button"
      disabled={
        live.current.busy ||
        !String(live.current.values.description || '').trim() ||
        !live.current.documentLanguage
      }
      title={
        !String(live.current.values.description || '').trim()
          ? t('请先填写或生成摘要')
          : undefined
      }
      tone="quiet"
      className="ai-cover-action"
      onClick={() => {
        openAi('cover');
      }}
    >
      {'✦ '}
      {t('AI 生成封面')}
    </Action>
  );

  function coverAction(path: string) {
    const publicCover = path === 'extra.global_cover';
    if (isTopic || (path !== 'extra.cover' && !publicCover)) return;
    if (!article && !isCollection) return publicCover ? undefined : aiCoverAction;
    return (
      <>
        {!publicCover && aiCoverAction}
        <Action
          icon="palette"
          className="template-cover-action"
          disabled={working}
          aria-haspopup="dialog"
          onClick={() => {
            flush();
            update({ assistantDialog: publicCover ? 'public-template' : 'template' });
          }}
        >
          {t('模板生成封面')}
        </Action>
      </>
    );
  }

  function articleAddressHint(field: 'path' | 'slug', value: string, before: string) {
    let after = t('按文件位置生成');
    if (value && field === 'slug') {
      const bundle = articleBundle(runtime.path, snapshot.baseline.path);
      if (!bundle || !validArticleSlug(value)) return t(invalidSlug);
      // Only the default-language article owns the editable slug.
      const language = snapshot.documentLanguage;
      after = canonicalPath(localizedArticlePath(bundle.year, value, language, language));
    } else if (value) {
      const { publicPath } = publicRoute(value);
      if (!publicPath || publicPath === '/') return t(invalidPublicPath);
      after = publicPath;
    }
    if (after === before) return;
    return t('改址前 {before}，改址后 {after}。请手动保存，确认没有冲突后保留旧址跳转。', { before, after });
  }

  function renderMetadataField(field: Field) {
    const { path } = field;
    const value = snapshot.values[path];
    const label = path === 'extra.cover' && isTopic ? t('话题封面')
      : path === 'extra.cover' && isCollection && isSection ? t('合集封面')
      : path === 'slug' && isCollection ? t('公开网址标识')
      : t(field.label);

    function setValue(next: Json) {
      if (article && path === 'date') update({ dateEdits: live.current.dateEdits + 1 });
      update({ values: { ...live.current.values, [path]: next } });
    }

    if (field.kind === 'structured') {
      return (
        <ChoiceSelect
          key={path}
          {...termCreation(path)}
          inlineAction={groupProperties && path.startsWith('taxonomies.')}
          value={value ?? field.default}
          options={snapshot.choices[path] || []}
          disabled={snapshot.choicesLoading}
          name={path}
          label={label}
          hint={groupProperties ? undefined : t('在「标签与分类」中管理选项。')}
          onChange={setValue}
        />
      );
    }
    if (documentChoices[path]) {
      const feedChoice = path === 'generate_feeds';
      const lockedLayout = path === 'layout' && snapshot.settingsDirty;
      let hint;
      if (lockedLayout) hint = t('请先保存页面设置，再更换模板。');
      else if (!feedChoice && !value) hint = t('留空时使用站点默认设置。');
      return (
        <SelectionField
          key={path}
          name={path}
          label={label}
          value={feedChoice ? String(value ?? 'inherit') : value}
          options={selectOptions(path)}
          disabled={lockedLayout}
          hint={hint}
          onChange={(choice) => {
            if (feedChoice) setValue(choice === 'inherit' ? null : choice === 'true');
            else setValue(choice);
          }}
        />
      );
    }
    if (isThread && path === 'date') {
      return (
        <PublicationDateField key={path} value={value} disabled={snapshot.busy} onChange={setValue} />
      );
    }

    if (isThread && path === 'extra.disable_comment') {
      return (
        <SwitchField key={path} label={t('允许评论')} checked={!value}
          disabled={snapshot.busy} hint={commentHint ? t(commentHint) : undefined}
          onChange={allowed => setValue(!allowed)} />
      );
    }
    let hint = t(field.hint);
    if (path === 'extra.disable_comment' && commentHint) hint = t(commentHint);
    const { documentLanguage, contentLanguages } = snapshot;
    const previewAddress = (path === 'path' || path === 'slug') && snapshot.fieldError?.name !== path &&
      (value !== snapshot.baseline[path] || (isPage && !savedSitePath));
    const fixedChapter = newArticle && path === 'slug' && !!snapshot.articleCollection && !!snapshot.imageDocument;
    if (fixedChapter) {
      hint = t('文稿目录中还有配图。更改系列或章节标识前，请先移除这些图片的引用。');
    } else if (yearlyArticle && path === 'slug') {
      hint = t(snapshot.articleCollection
        ? '以小写字母或数字开头，可用连字符。创建后无法在 Studio 更改此标识。'
        : '留空时按标题生成。所有语言共用默认语言的网址标识。');
    } else if (isCollection && path === 'slug') {
      hint = t('只改公开网址，不移动文件。留空使用原名。默认规则会将 Lunar Diary 转为 lunar-diary。手动设置的 path 优先。');
      if (isSection) hint += ' ' + t('下级自动生成的网址也会变化。');
    } else if (article && path === 'date') {
      hint = t(snapshot.revision && snapshot.baseline.date
        ? '保留日期不改，保存时会沿用原发布时间。清空日期才会重设为本次保存时间。'
        : '未设置或清空时使用本次保存时间。');
      if (scheduled) {
        const time = scheduledDateLabel(String(value), snapshot.siteTimeZone);
        hint = t(snapshot.revision && !snapshot.baseline.draft && !previouslyScheduled
          ? '改期后重新构建会暂时移除此文。请在 {time} 后重新构建并部署。'
          : '请在 {time} 后重新构建并部署，此前构建的站点不显示此文。', { time });
      }
    } else if (path === 'updated' && value && snapshot.values.date) {
      const published = normalizedDate(String(snapshot.values.date));
      const updated = normalizedDate(String(value));
      if (published && updated && Date.parse(updated) < Date.parse(published)) {
        hint = t('更新时间早于发布时间，请核对日期。');
      }
    } else if (article && path === 'path') {
      hint = t('留空时沿用文件所在路径。');
    }

    const suffixWarning = previewAddress && path === 'path' && pathSuffixWarning(value);
    if (suffixWarning) {
      hint = t(suffixWarning);
    } else if (article && savedSitePath && previewAddress) {
      hint = articleAddressHint(path, String(value || ''), savedSitePath) ?? hint;
    } else if (isPage && path === 'path' && contentLanguages && previewAddress) {
      const link = pageLink(runtime.path, snapshot.values, contentLanguages);
      if (link.linkWarning) {
        hint = t(link.linkWarning);
      } else if (link.publicPath && link.publicPath !== savedSitePath) {
        hint = t(value ? '预计公开路径 {path}' : '留空时的公开路径 {path}', { path: link.publicPath });
        if (savedSitePath && savedSitePath !== '/' && link.publicPath !== '/') {
          hint += ' ' + t('手动保存后，原网址将跳转到新地址。');
        }
      }
    }

    const collection = runtime.path.startsWith('content/collections/');
    if (collection && currentItem?.publicPath && previewAddress) {
      const explanation = t('改址会同时检查下级内容。手动保存后，受影响的原网址将跳转到新地址。');
      hint = [hint, explanation].filter(Boolean).join(' ');
    }
    if (path === 'path' && documentLanguage && documentLanguage !== contentLanguages?.defaultLanguage) {
      const prefix = '/' + documentLanguage + '/';
      const reminder = t('自定义路径不会自动加上 {prefix}，如需保留请一并填写。', { prefix });
      hint = [reminder, hint].filter(Boolean).join(' ');
    }
    if (currentItem?.aliases?.length && (path === 'path' || ((yearlyArticle || collection) && path === 'slug'))) {
      const redirects = t('已保留的旧址 {paths}', { paths: currentItem.aliases.map(aliasPath).join(t('、')) });
      hint = [hint, redirects].filter(Boolean).join(' ');
    }

    return (
      <FormField
        key={path}
        value={value ?? field.default}
        name={path}
        label={label}
        kind={field.kind}
        hint={hint}
        imageAction={coverAction(path)}
        disabled={fixedChapter}
        documentPath={destination() || undefined}
        required={path === 'date' && !isSection && !article && !isPage}
        onDateValidityChange={syncDateValidity}
        onChange={setValue}
      />
    );
  }

  const fields = derived.visibleFields;
  // Keep visibility and ordering in the document schema. Unclassified fields
  // remain editable in the final group when a template gains a new setting.
  const publicationFields: Field[] = [];
  const classification: Field[] = [];
  const covers: Field[] = [];
  const display: Field[] = [];
  for (const field of fields) {
    if (['path', 'slug', 'date', 'updated'].includes(field.path)) {
      publicationFields.push(field);
    } else if (field.path.startsWith('taxonomies.') || field.path === 'extra.tags') {
      classification.push(field);
    } else if (field.path === 'extra.cover' || field.path === 'extra.global_cover') {
      covers.push(field);
    } else {
      display.push(field);
    }
  }
  const propertySections = [{ id: 'publish', label: '发布' }];
  if (supportsTopics || classification.length > 0 || (newArticle && series.length > 0)) {
    propertySections.push({ id: 'classify', label: '归类' });
  }
  if (covers.length > 0) propertySections.push({ id: 'cover', label: '封面' });
  propertySections.push({ id: 'more', label: '更多' });
  const currentProperty = propertySections.some(item => item.id === property) ? property : 'publish';

  function metadataFields() {
    const topics = supportsTopics && !props.embedded ? (
      <>
        <SelectionField
          {...derived.topicSelection}
          multiple
          inlineAction
          value={snapshot.values['extra.topics'] || []}
          options={derived.topicChoices}
          disabled={snapshot.busy || snapshot.choicesLoading || !!snapshot.choicesError}
          name="extra.topics"
          label={t('关联话题')}
          onChange={($event) => {
            update({
              values: {
                ...live.current.values,
                ['extra.topics']: $event,
              },
            });
          }}
        />
        {pendingTopic && (
          <p className="topic-publish-note"><Icon name="alert" size={16} />
            {t('发布前请确认是否一并公开草稿话题。')}</p>
        )}
      </>
    ) : null;

    if (!groupProperties) {
      const advanced = isThread && !snapshot.threadAdvanced ? [] : fields;
      const visible = advanced.filter(field => {
        if (isThread && field.path === 'date') return false;
        return !props.embedded || !['taxonomies.tags', 'extra.disable_comment'].includes(field.path);
      });
      return (
        <>
          {topics}
          {isThread && !props.embedded && snapshot.threadAdvanced && (
            <label className="field field-inline">
              <span>{t('标题（可选）')}</span>
              <input
                value={String(snapshot.values.title ?? '')}
                onInput={($event) => {
                  update({
                    values: {
                      ...live.current.values,
                      title: ($event.target as HTMLInputElement).value,
                    },
                  });
                }}
              />
            </label>
          )}
          {visible.map(renderMetadataField)}
        </>
      );
    }


    return (
      <>
        {publicationFields.length > 0 && (
          <section className="metadata-section" data-section-panel="publish" hidden={currentProperty !== 'publish'}>
            <h3><Icon name="calendar" size={17} />{t('发布信息')}</h3>
            <fieldValidation.Provider value={snapshot.fieldError && {
              errors: { [snapshot.fieldError.name]: t(snapshot.fieldError.message) },
              reveal: snapshot.fieldError,
            }}>
              {publicationFields.map(renderMetadataField)}
            </fieldValidation.Provider>
          </section>
        )}
        {(topics || classification.length > 0) && (
          <section className="metadata-section metadata-classification" data-section-panel="classify" hidden={currentProperty !== 'classify'}>
            <h3><Icon name="tag" size={17} />{t('内容归类')}</h3>
            {topics}
            {classification.map(renderMetadataField)}
            {classification.some((field) => field.path.startsWith('taxonomies.')) && (
              <small className="muted">{t('在「标签与分类」中管理选项。')}</small>
            )}
          </section>
        )}
        {covers.length > 0 && (
          <section className="metadata-section metadata-covers" data-section-panel="cover" hidden={currentProperty !== 'cover'}>
            <h3><Icon name="image" size={17} />{t('封面图片')}</h3>
            {covers.map(renderMetadataField)}
          </section>
        )}
        {display.length > 0 && (
          <section className="metadata-section" data-section-panel="more" hidden={currentProperty !== 'more'}>
            <h3><Icon name="sliders" size={17} />{t('展示与互动')}</h3>
            {display.map(renderMetadataField)}
          </section>
        )}
      </>
    );
  }

  function backupValue(value: Json | undefined): string {
    if (value == null || value === '') return t('未设置');
    if (typeof value === 'boolean') return t(value ? '已开启' : '已关闭');
    if (Array.isArray(value)) return value.length ? value.map(backupValue).join(t('、')) : t('未设置');
    if (typeof value === 'object') return JSON.stringify(value, null, 2);
    return String(value);
  }

  function comparisonValue(path: string, value: Json | undefined) {
    // Compare dates as shown in the editor. JSON retains the exact stored value.
    if (typeof value === 'string' && fieldControl(path) === 'date') {
      const parts = editorDateParts(value);
      if (parts?.time) return `${parts.date} ${parts.time} ${editorTimeZone(value)}`;
    }
    if (path !== 'extra.translation_source_hash' || !value) return backupValue(value);
    if (!reference) return t('尚未核对当前原文');
    return t(value === reference.hash ? '与当前原文一致' : '与当前原文不同');
  }

  const { backupPreview } = snapshot;
  const previousValues = backupPreview?.values;
  const backupProperties = previousValues ? documentFields.filter(field => {
    if (!Object.hasOwn(previousValues, field.path)) return false;
    const value = previousValues[field.path];
    if (!snapshot.revision) {
      // New entries have no saved version to compare. Keep generated IDs in JSON.
      if (field.path === 'extra.kind' || field.path === 'extra.id') return false;
      return field.path === 'draft' || JSON.stringify(value) !== JSON.stringify(field.default);
    }
    return JSON.stringify(value) !== JSON.stringify(snapshot.baseline[field.path]);
  }).map(field => ({
    path: field.path,
    label: t(field.label),
    backup: comparisonValue(field.path, previousValues[field.path]),
    original: snapshot.revision ? comparisonValue(field.path, snapshot.baseline[field.path]) : undefined,
  })) : [];

  let editorHint: string | undefined;
  if (pageTemplate && snapshot.pageTab === 'content') {
    editorHint = t(pageTemplate.description);
    if (savedPageTemplate && savedPageTemplate.groups.length !== pageTemplate.groups.length) {
      editorHint = pageTemplate.groups.length > savedPageTemplate.groups.length
        ? t('保存正文后，可在「页面设置」中管理订阅渠道。')
        : t('保存正文后，本页将隐藏订阅设置，已配置的渠道会保留。');
      if (snapshot.settingsDirty) editorHint = t(saveBlockedBySettings);
    }
  } else if (isLocalized && !props.embedded) {
    if (snapshot.saveMode === 'local') {
      const gitWorkspace = saveContext.value.workspaceCanSync || saveContext.value.modes.includes('branch');
      editorHint = gitWorkspace
        ? t('正在使用本地 Git 工作区。保存会写入工作区文件。')
        : t('正在使用本地站点。保存会直接修改站点文件。');
    } else if (snapshot.saveMode === 'branch') {
      editorHint = t('分支保存会写入工作区，并在本地分支另存一份。提交当前分支时也可能包含这些文件。');
    } else {
      editorHint = snapshot.values.draft
        ? t('保存会提交到远程 Git 仓库。草稿不会显示在网站上。')
        : t('保存写入仓库，完成网站构建与部署后才会上线。');
    }
  }
  const translationReady = !!snapshot.values.draft && !!snapshot.values['extra.translation_ready'];
  const checkingSource = !!sourceDocument && !reference;
  const reviewed = snapshot.values['extra.translation_reviewed'] === true && !checkingSource && !sourceChanged;
  const reviewPending = reviewed && (
    snapshot.body !== snapshot.originalBody ||
    ['title', 'description', 'extra.translation_source', 'extra.translation_source_hash', 'extra.translation_reviewed']
      .some(key => snapshot.values[key] !== snapshot.baseline[key])
  );
  const reviewStatus = reviewPending ? '校对待保存' : reviewed ? '已校对' : '未校对';
  const showLabel = snapshot.values['extra.ai_translation'] === true;
  const selectedTopics = stringValues(snapshot.values['extra.topics']);
  const selectedTags = props.embedded ? stringValues(snapshot.values['taxonomies.tags']) : [];
  function selectedNames(values: string[], options: Choice[]) {
    const names = choiceLabels(options);
    return values.map(value => names.get(value) || value).join(t('、'));
  }
  const pendingTopic = supportsTopics && derived.topicChoices.some(topic =>
    topic.draft && selectedTopics.includes(topic.value));
  const publishDirectly = isThread && !props.embedded && derived.canPublishThread;
  const confirmingPush = snapshot.publishing?.publish && !snapshot.publishing.workspaceReview;
  const reviewTitle = snapshot.publishing?.approvedTopics.length
    ? t('确认关联话题')
    : confirmingPush ? t('发布动态') : t('保存到远端仓库');
  const blockedTopic = snapshot.publishing?.approvedTopics.some(topic => topic.blocked);
  const references = isThread ? threadReferences(
    snapshot.values['extra.references'],
    snapshot.topicItems,
    snapshot.documentLanguage,
    snapshot.contentLanguages?.defaultLanguage || snapshot.documentLanguage,
    snapshot.siteTimeZone,
    snapshot.contentLanguages?.languages,
  ) : [];
  const publicationNotes = new Set(references.flatMap(item => item.publicationNote ? [item.publicationNote] : []));
  const referenceWarning = !snapshot.choicesLoading && publicationNotes.size > 0 && (
    <p className="notice" role="status">{Array.from(publicationNotes, message => t(message)).join(' ')}</p>
  );
  const revisionConflict = isRevisionConflict(snapshot.error);
  let articleAddress: string | undefined;
  const saved = snapshot.baseline;
  // The library may still show the previous URL after a save. Derive the page
  // address from the written revision, even when an override was just cleared.
  let savedSitePath: string | undefined;
  if (snapshot.revision && (article || isPage)) {
    if (typeof saved.path === 'string' && saved.path) {
      savedSitePath = publicRoute(saved.path).publicPath;
    } else if (isPage && snapshot.contentLanguages) {
      savedSitePath = pageLink(runtime.path, saved, snapshot.contentLanguages).publicPath;
    } else {
      savedSitePath = currentItem?.publicPath;
    }
  }
  if (article && snapshot.revision && currentItem && !currentItem.parentDraft && !saved.draft && saved.render !== false) {
    const date = normalizedDate(String(saved.date || ''));
    if (!date || publicationDue(date, Date.now(), snapshot.siteTimeZone)) {
      articleAddress = publicContentUrl(savedSitePath, siteAddress);
    }
  }
  const siteLabel = siteAddress?.replace(/^https?:\/\//, '').replace(/\/$/, '') || t('当前站点');
  const title = String(snapshot.values.title || '').trim();
  const existingTopics = isTopic && !isSection && !snapshot.revision && snapshot.documentLanguage
    ? matchingTopics(snapshot.topicItems, title, snapshot.documentLanguage).filter(item => item.path !== runtime.path)
    : [];
  const bookmarks = useHeadingBookmarks(
    snapshot.body, snapshot.mode === 'preview', savedSitePath, currentItem?.aliases, snapshot.headingAliases,
  );
  const preview = snapshot.mode === 'preview'
    ? markdownPreview(bookmarks?.markdown ?? snapshot.body, destination() || props.path, {
        items: snapshot.topicItems,
        publicPath: savedSitePath || currentItem?.publicPath,
        siteUrl: siteAddress,
        timeZone: snapshot.siteTimeZone,
      })
    : '';
  const previewRef = useMarkdownPreview(preview, bookmarks?.markdown.hiddenAnchors);
  const previewBody = (
    <article ref={previewRef} className="markdown-preview" dangerouslySetInnerHTML={{ __html: preview }} />
  );
  const separateProgress = snapshot.operation && (props.embedded || snapshot.operation !== '正在保存…');
  const automaticReceipt = (snapshot.autosaving || snapshot.autosaveLast) &&
    !parentIsDraft && !currentItem?.activityDisabled;
  const receipt = !editingPageSettings && !automaticReceipt &&
    snapshot.saveReceipt && !snapshot.message && !snapshot.publishing && (
    <Toast inline persistent severity={derived.dirty ? 'info' : 'success'}>{t(snapshot.saveReceipt)}</Toast>
  );
  const richEditorHeight = props.embedded ? 180 : 'auto';
  useLayoutEffect(() => {
    if (snapshot.busy) return;
    const previous = focusBeforeSave.current;
    focusBeforeSave.current = null;
    if (snapshot.fieldError) {
      const field = snapshot.fieldError.name === 'title'
        ? editorPage.current?.querySelector<HTMLTextAreaElement>('.title-field textarea')
        : editorPage.current?.querySelector<HTMLInputElement>(`input[name="${snapshot.fieldError.name}"]`);
      if (!field) return;
      field.focus({ preventScroll: true });
      if (previous?.control === field) field.scrollLeft = previous.scrollLeft;
      field.scrollIntoView({ block: 'center' });
      return;
    }
    // The inert editor loses its active control while a status change is saved.
    // Leave focus alone if the writer has moved to another control or dialog.
    if (!previous) return;
    const { control, top, scrollLeft } = previous;
    if (document.activeElement === document.body) {
      if (control.isConnected) control.focus({ preventScroll: true });
      // Compact threads hide the entire save row once the draft is clean.
      if (props.embedded && document.activeElement === document.body) focusWritingControl();
    }
    if (document.activeElement !== control || !(control instanceof HTMLInputElement)) return;
    // Inert resets a long input's horizontal scroll. The saved URL above it
    // can also gain or lose several lines while the editor is locked.
    control.scrollLeft = scrollLeft;
    if (snapshot.saveReceipt && document.querySelector('.mobile-tabbar:not([hidden])')) {
      window.scrollBy({ top: control.getBoundingClientRect().top - top, behavior: 'instant' });
      scrollInSection(control, 'nearest');
    }
  }, [snapshot.busy, snapshot.fieldError, snapshot.saveReceipt]);
  useLayoutEffect(() => {
    runtime.alive = true;
    void loadDocument();
    return () => {
      flush();
      backup.cancel();
      runtime.alive = false;
      destroyEditor(false);
      props.onDirty?.(false);
    };
  }, []);
  useLayoutEffect(() => {
    if (!snapshot.backupCurrent || !runtime.pendingThreadSnapshot) return;
    runtime.pendingThreadSnapshot = false;
    props.onThreadBackedUp?.();
  }, [snapshot.backupCurrent]);
  const editor = live.current.loading ? (
    <LoadingState
      label="正在载入文稿…"
      layout={props.embedded
        ? composerLoadingLayout(threadOwner, props.selectedThreadBackup ? undefined : props.path)
        : 'editor'}
    />
  ) : !live.current.ready ? (
    <ErrorNotice source="DocumentEditor" message={snapshot.error}>
      {' '}
      <Action tone="quiet"
        className="text-button"
        onClick={() => {
          loadDocument();
        }}
      >
        {t('重试')}
      </Action>
    </ErrorNotice>
  ) : (
    <section
      ref={editorPage}
      data-article-tab={articleTabs ? snapshot.articleTab : undefined}
      data-property-section={groupProperties ? currentProperty : undefined}
      className={classes('editor-page', {
        'thread-editor': isThread,
        'article-editor': articleTabs,
        // Keep the title in the writing tab through the first mobile save,
        // especially when the writer uses Ctrl+S with the caret in the title.
        'new-article': newArticle || (articleTabs && (runtime.startedNew || !snapshot.revision)),
        'editing-page-settings': editingPageSettings,
        'embedded-editor': props.embedded,
      })}
    >
      {!props.embedded ? (
        <div className="page-heading">
          <div className="editor-heading">
            <h1 tabIndex={-1} data-default-thread-title={isThread && snapshot.revision && !title ? '' : undefined}>
              {isThread
                ? title || t(snapshot.revision ? '编辑动态' : '新动态')
                : isTopic
                  ? title || t(snapshot.revision ? '编辑话题' : '新建话题')
                  : String(snapshot.values.title || t(newArticle ? '新建文章' : '未命名内容'))}
            </h1>
            {articleTabs && documentControls()}
            {snapshot.pageTab === 'content' && (
              <>
                <span className="publication-state">{publicationState()}</span>
                {pendingTopic && <StatusBadge status="话题待确认" />}
              </>
            )}
            {articleTabs && (snapshot.revision || snapshot.values.draft || derived.dirty) ? saveState() : null}
          </div>
          {snapshot.pageTab === 'content' && (
            <PageActions>
              <div className="row editor-save-actions" data-operation={separateProgress || undefined}>
                {saveAction()}
              </div>
            </PageActions>
          )}
        </div>
      ) : null}
      {!isThread && snapshot.autosaveSeconds && (snapshot.pageTab === 'content' || snapshot.autosavePaused) ? (
        <p role="status" className={classes('autosave-status', { 'sr-only': snapshot.revision && !snapshot.autosavePaused })}>
          {snapshot.autosavePaused
            ? t(snapshot.autosavePaused === 'site'
              ? '自动保存已暂停。请先手动保存，确认提交到远程 Git 仓库。'
              : '自动保存已暂停，请检查错误后手动保存或重新选择间隔。')
            : snapshot.autosaveLast && derived.dirty
              ? t('上次修改已写入，当前更改仍待保存。')
              : snapshot.autosaveLast
                ? t('自动保存于 {time}', { time: snapshot.autosaveLast })
                : t('自动保存已开启；新内容首次保存为草稿。')}
        </p>
      ) : null}
      {isThread && (
        <div className="thread-attachments">
          {props.embedded && snapshot.revision && !snapshot.threadAdvanced && (
            <div className="row composer-current" role="status">
              {snapshot.documentLanguage && <small>{languageName(snapshot.documentLanguage)}</small>}
              {publicationState()}
              {!derived.dirty && saveState()}
            </div>
          )}
          {snapshot.photos.length > 0 && (
            <>
              <div className="thread-photo-strip">
                {snapshot.photos.map((photo, index) => (
                  <div className="thread-photo" key={photo.name + index}>
                    <img src={photoPreview(photo)} alt={t('照片 {number}', { number: index + 1 })} />
                    <Action tone="quiet" disabled={snapshot.busy || snapshot.readingPhotos}
                      onClick={() => void editPhotos(async () => snapshot.photos.filter(item => item !== photo))}>
                      {t('移除')}
                    </Action>
                    {index > 0 && <Action tone="quiet" disabled={snapshot.busy || snapshot.readingPhotos}
                      onClick={() => void editPhotos(async () => {
                        const next = [...snapshot.photos];
                        next.splice(index, 1);
                        next.splice(index - 1, 0, photo);
                        return next;
                      })}>{t('前移')}</Action>}
                  </div>
                ))}
              </div>
              <small className="muted">{t('新照片仅存本机，发布时一起发送')}</small>
              <small className="muted">{t('新选 JPEG 默认移除定位和相机信息。请先检查其他格式及旧备份中的照片。')}</small>
            </>
          )}
          {publication && !props.embedded && !snapshot.values.draft && <p role="status">
            {t(publication.live ? '上次单独发布的版本已上线' : '上次单独发布的版本已推送，尚未确认上线。')}{' '}
            {publication.url && <a href={publication.url} target="_blank" rel="noreferrer">{t('查看动态')}</a>}
          </p>}
        </div>
      )}
      {separateProgress && <LoadingState layout="operation" label={snapshot.operation} />}
      {snapshot.savedBranch && <div className="saved-branch">
        {t('上次另存的分支')} <code dir="ltr">{snapshot.savedBranch}</code>
      </div>}
      {snapshot.error === saveBlockedBySettings || snapshot.error === restoreBlockedBySettings ? (
        <ErrorNotice source="DocumentEditor" message={snapshot.error} />
      ) : snapshot.error ? (
        <GitFailure source="DocumentEditor" message={snapshot.error} disabled={snapshot.busy}
          onAuthorized={() => {
            update({ error: '' });
            if (isThread && derived.canPublishThread) void publishThread();
          }}>
          {' '}
          {t(revisionConflict && snapshot.recovery
            ? '本机已有另一份备份。请先下载当前编辑稿并核对文件，再返回列表，重新打开文稿并对照新版合并。'
            : revisionConflict
              ? '编辑内容已保留。如有版本冲突，请先下载备份。离开编辑器时选择备份到此浏览器，重开文件后对照新版合并。'
              : '编辑内容仍在当前页面，离开前可下载备份。')}
          <Action tone="quiet" className="text-button" disabled={snapshot.busy} onClick={download}>
            {t(snapshot.recovery ? '下载当前编辑稿' : '下载备份')}
          </Action>
        </GitFailure>
      ) : null}
      <span className="sr-only" role="status">
        {restoredDraft && t(restoredDraftMessage)}
      </span>
      {snapshot.message && !snapshot.publishing && !restoredDraft ? (
        snapshot.message === '未能读取本机照片，请检查浏览器存储权限' ||
        snapshot.message === '浏览器草稿备份不可用，请及时保存或下载。' ||
        snapshot.message === '内容已保存，但时间信息刷新失败。重新打开可查看。' ? (
          <ErrorNotice source="DocumentEditor" message={snapshot.message} />
        ) : (
          <Toast key={snapshot.downloadRequest + t(snapshot.message)} inline>{t(snapshot.message)}</Toast>
        )
      ) : null}
      {snapshot.recovery && (
        <DraftRecovery
          embedded={props.embedded}
          busy={working}
          identity={<>
            {snapshot.recoveryTitle && <strong dir="auto">{snapshot.recoveryTitle} </strong>}
            {snapshot.documentLanguage && languageName(snapshot.documentLanguage)}{' '}
            {snapshot.recoveryTime && <time dateTime={snapshot.recoveryTime}>
              {publicationDateLabel(snapshot.recoveryTime, locale.value, snapshot.siteTimeZone)}
            </time>}{' '}
          </>}
          preview={backupPreview}
          onDownloadBackup={backupPreview ? () => downloadDraft(backupPreview, true) : undefined}
          properties={backupProperties}
          onRestore={() => restore()}
          onDownloadCurrent={derived.dirty && !snapshot.error ? download : undefined}
          onDiscard={() => showPrompt({
            title: t('丢弃本机草稿？'),
            message: t('这份本机备份将被删除，工作区中的文稿保持不变。此操作无法撤销。'),
            action: t('丢弃备份'),
            destructive: true,
            onConfirm: () => {
              try {
                if (!displayedBackup || localStorage.getItem(storageKey()) !== displayedBackup) {
                  update({ error: '备份已在其他标签页变更，请重新打开文稿。' });
                  return;
                }
              } catch {
                update({ error: '浏览器草稿备份不可用，请及时保存或下载。' });
                return;
              }
              if (isThread && snapshot.photos.length) void editPhotos(async () => []);
              discardBackup(displayedBackup);
              scheduleBackup();
              // The discard button disappears with its recovery panel.
              requestAnimationFrame(focusWritingControl);
            },
          })}
        />
      )}
      {!articleTabs && documentControls()}
      {isPage && hasPageSettings ? (
        <div className="page-editor-tabs">
          <button
            aria-pressed={snapshot.pageTab === 'content'}
            className={classes({
              active: snapshot.pageTab === 'content',
            })}
            onClick={() => {
              update({ pageTab: 'content' });
            }}
          >
            {t('正文与属性')}
            {derived.dirty && snapshot.pageTab !== 'content' && <StatusBadge status="未保存" />}
          </button>
          <button
            disabled={snapshot.busy}
            aria-pressed={snapshot.pageTab === 'settings'}
            className={classes({
              active: snapshot.pageTab === 'settings',
            })}
            onClick={() => {
              showPageSettings();
            }}
          >
            {t('页面设置')}
            {snapshot.settingsDirty && snapshot.pageTab !== 'settings' ? (
              <StatusBadge status="未保存" />
            ) : null}
          </button>
        </div>
      ) : null}
      {isPage && hasPageSettings && snapshot.settingsOpened ? (
        <div
          inert={snapshot.busy}
          className="page-settings-pane"
          hidden={!editingPageSettings}
        >
          {!snapshot.revision || derived.templateChanged ? (
            <p className="notice">{t('请先保存页面内容与模板，再编辑对应的页面设置。')}</p>
          ) : snapshot.documentLanguage ? (
            // Keep the form draft mounted. Its portal lives outside the hidden or inert pane.
            <PageActionHost.Provider value={editingPageSettings && !snapshot.busy ? pageActionHost : null}>
              <PageSettings
                key={derived.savedTemplate}
                layout={derived.savedTemplate}
                body={snapshot.originalBody}
                contentDirty={derived.dirty}
                language={snapshot.documentLanguage}
                onExit={() => props.onExit?.()}
                onDirty={(settingsDirty) => update({ settingsDirty })}
              />
            </PageActionHost.Provider>
          ) : (
            <p className="notice">
              {t('正在确认内容语言，确认后可编辑页面设置。')}{' '}
              <Action tone="quiet"
                className="text-button"
                onClick={() => {
                  loadChoices(true);
                }}
              >
                {t('重试')}
              </Action>
            </p>
          )}
        </div>
      ) : null}
      {parentDraftHint && (isCollection || snapshot.imageDocument) && <p className="notice">{parentDraftHint}</p>}
      {isCollection && parentIsDraft && (
        <p className="notice">{t('上级内容仍是草稿。请在「合集管理」中检查同一语言的专栏和合集，逐级设为可发布后，读者才能看到这里的内容。')}</p>
      )}
      {sourceDocument && (
        <details className="translation-comparison">
          <summary>
            {t('对照{language}版本', { language: languageName(sourceDocument.lang) })}
            <span>{t(checkingSource ? (sourceError ? '原文读取失败，请重试。' : '正在读取内容…')
              : sourceChanged ? '原文有更新' : !previousHash ? '尚无对照记录' : reviewStatus)}</span>
          </summary>
          {reference ? (
            <>
              <div className="comparison-text" lang={sourceDocument.lang} tabIndex={0}>
                <strong>{String(reference.source.metadata.title || '')}</strong>
                {!!reference.source.metadata.description && <p>{String(reference.source.metadata.description)}</p>}
                <div>{reference.source.body}</div>
              </div>
              <p className="small muted">{t('对照已保存的标题、摘要和正文。确认后保存译文，才会记录这次校对。不会更改发布状态。')}</p>
            </>
          ) : <p role="status">{t(sourceError ? '原文读取失败，请重试。' : '正在读取内容…')}</p>}
          <div className="row">
            <Action tone="quiet" icon="sync" disabled={snapshot.busy || (!reference && !sourceError)}
              onClick={() => setSourceRequest(value => value + 1)}>{t('重新读取原文')}</Action>
            {reference && (!previousHash || !reviewed) && (
              <Action icon="check" disabled={working} onClick={reviewTranslation}>{t('标记为已校对')}</Action>
            )}
          </div>
        </details>
      )}
      {!editingPageSettings && (!isPage || pageDisplaysBody(String(snapshot.values.layout || ''))) && (
        <HeadingBookmarks bookmarks={bookmarks} />
      )}
      {editorHint ? (
        <p className="editor-hint">
          <Icon name="info" size={16} />
          <span>{editorHint}</span>
        </p>
      ) : null}
      {isLocalized && !props.embedded && props.initialBody !== undefined && !snapshot.revision ? (
        <p className="notice">{t('这是译文草稿，已复制原文。请完成翻译后再发布。')}</p>
      ) : null}
      {isThread && !props.embedded && (
        <div className="thread-view-controls">
          <EditorPanels
            thread
            value={snapshot.threadTab}
            onChange={(panel) => {
              update({ threadTab: panel });
            }}
          />
          <button
            type="button"
            className="thread-drawer-toggle"
            aria-expanded={snapshot.propertiesOpen}
            onClick={() => {
              update({ propertiesOpen: !live.current.propertiesOpen });
            }}
          >
            <Icon name="sliders" size={16} />
            {t('内容属性')}
          </button>
        </div>
      )}
      <div
        inert={snapshot.busy && !snapshot.autosaving && !snapshot.editingDuringSave}
        ref={props.embedded ? undefined : observeEditorLayout}
        className="editor-layout"
        data-thread-tab={isThread && !props.embedded ? snapshot.threadTab : undefined}
        data-properties-closed={isThread && !props.embedded && !snapshot.propertiesOpen ? '' : undefined}
        style={Object.assign(
          {},
          {
            display: !isPage || snapshot.pageTab === 'content' ? undefined : 'none',
          },
        )}
      >
        <div className={props.embedded ? 'writing-card' : 'card writing-card'}>
          {!isThread && (
            <DocumentIntro
              title={String(snapshot.values.title ?? '')}
              description={String(snapshot.values.description ?? '')}
              required
              error={snapshot.fieldError?.name === 'title' ? t(snapshot.fieldError.message) : undefined}
              canSummarize={!snapshot.busy && !!snapshot.body.trim() && !!snapshot.documentLanguage}
              onTitle={(title) => {
                update({
                  values: {
                    ...live.current.values,
                    title: title,
                  },
                });
              }}
              onDescription={(description) => {
                update({
                  values: {
                    ...live.current.values,
                    description: description,
                  },
                });
              }}
              onSummarize={() => openAi('summary')}
            />
          )}
          {existingTopics.length > 0 && (
            <section className="editor-hint topic-matches" aria-label={t('此语言已有同名话题')}>
              <strong role="status">{t('此语言已有同名话题')}</strong>
              {existingTopics.map(item => (
                <div className="row" key={item.path}>
                  <ContentStatus item={item} timeZone={snapshot.siteTimeZone} />
                  <span title={item.path}>{t(topicUsage(item, snapshot.topicItems))}</span>
                  <Action tone="quiet" icon="pen" disabled={working}
                    aria-label={t('打开已有话题') + ' ' + item.title + ' (' + item.id + ')'}
                    onClick={() => props.onOpen?.(item.path)}>
                    {t('打开已有话题')}
                  </Action>
                </div>
              ))}
            </section>
          )}
          <WritingToolbar
            mode={snapshot.mode}
            count={derived.characterCount}
            {...imageActions}
            siteLink={!props.embedded && snapshot.mode !== 'preview' && (
              <SelectionField
                compact
                name="insert-site-link"
                icon="link"
                value=""
                label={t('站内链接')}
                options={linkOptions}
                searchQuery={librarySearchQuery}
                searchPlaceholder={t('搜索标题、网址或旧址…')}
                disabled={imageActions.busy || snapshot.choicesLoading}
                onChange={value => {
                  if (typeof value === 'string' && value) void insertSiteLink(value);
                }}
              />
            )}
            compact={!!props.embedded}
            shortcode={derived.shortcode}
            hidden={!!props.embedded && !snapshot.threadAdvanced && snapshot.mode === 'source'}
            onModeChange={changeMode}
          />
          {derived.shortcode ? (
            <p className="editor-hint">{t('包含 shortcode，使用源码编辑以保留原始结构。')}</p>
          ) : null}
          {snapshot.mode === 'source' ? (
            <MarkdownSource
              key={runtime.restoredVersion}
              embedded={props.embedded}
              attach={attachSource}
              value={snapshot.body ?? ''}
              label={t(isThread ? '动态正文' : 'Markdown 正文')}
              placeholder={t(props.embedded ? '此刻，有什么想分享？' : '从这里开始书写…')}
              {...imageActions}
              onChange={(value) => {
                update({ body: value });
              }}
            />
          ) : snapshot.mode === 'rich' ? (
            <div>
              {snapshot.richLoading ? (
                <div
                  className="rich-editor-loading"
                  style={{
                    height: richEditorHeight,
                  }}
                >
                  <LoadingState label="正在加载可视化编辑器…" layout="text" />
                </div>
              ) : null}
              <div
                ref={editorElement}
                aria-busy={snapshot.richLoading}
                onInput={() => {
                  readRichSoon();
                }}
                onClick={() => {
                  readRichSoon();
                }}
              />
            </div>
          ) : isPage && !pageDisplaysBody(String(snapshot.values.layout || '')) ? (
            <div>
              <p className="notice">{t('此模板不向读者展示正文。切换模板时会保留原稿。')}</p>
              {snapshot.body.trim() && (
                <details>
                  <summary>{t('查看仅保留在文稿中的正文')}</summary>
                  {previewBody}
                </details>
              )}
            </div>
          ) : (
            <div>
              <p className="editor-hint">
                {t('这里只预览 Markdown；shortcode 和主题页面请在 Astro 网站预览中查看。')}
              </p>
              {previewBody}
              {references.length > 0 && (
                <section className="editor-hint thread-reference-summary" aria-label={t('已选引用')}>
                  <strong>{t('已选引用')}</strong>
                  {references.map((item, index) => (
                    <div key={index}>
                      {item.title}
                      {item.language && <span> ({languageName(item.language)})</span>}
                      {item.href && item.href !== item.title && <div>{item.href}</div>}
                    </div>
                  ))}
                </section>
              )}
            </div>
          )}
          {!props.embedded && !articleTabs && <div className="list-footer">{saveState()}</div>}
        </div>
        {props.embedded && (selectedTags.length > 0 || selectedTopics.length > 0) && (
          <div className="composer-selected-terms">
            {selectedTags.length > 0 && (
              <span><strong>{t('标签')}</strong> {selectedNames(selectedTags, snapshot.choices['taxonomies.tags'] || [])}</span>
            )}
            {selectedTopics.length > 0 && (
              <span><strong>{t('话题')}</strong> {selectedNames(selectedTopics, derived.topicChoices)}</span>
            )}
          </div>
        )}
        {props.embedded ? (
          <div aria-label={t('动态设置')} className="composer-tools">
            <ImageAction mode={snapshot.mode} compact {...imageActions} />
            <ChoiceSelect
              compact="toolbar"
              icon="tag"
              {...termCreation('taxonomies.tags')}
              value={snapshot.values['taxonomies.tags'] || []}
              options={snapshot.choices['taxonomies.tags'] || []}
              disabled={snapshot.busy || snapshot.choicesLoading}
              name="taxonomies.tags"
              label={t('标签')}
              onChange={($event) => {
                update({
                  values: {
                    ...live.current.values,
                    ['taxonomies.tags']: $event,
                  },
                });
              }}
            />
            <SelectionField
              {...derived.topicSelection}
              multiple
              compact="toolbar"
              icon="hash"
              value={snapshot.values['extra.topics'] || []}
              options={derived.topicChoices}
              disabled={snapshot.busy || snapshot.choicesLoading || !!snapshot.choicesError}
              name="extra.topics"
              label={t('话题')}
              onChange={($event) => {
                update({
                  values: {
                    ...live.current.values,
                    ['extra.topics']: $event,
                  },
                });
              }}
            />
            <ContentGroupToggle
              className="composer-tool composer-more"
              expanded={snapshot.threadAdvanced}
              onClick={() => {
                update({ threadAdvanced: !live.current.threadAdvanced });
              }}
            >
              <Icon name="more" size={18} />
              <span className="tool-label">{t(derived.canPublishThread ? '更多选项' : '引用与发布')}</span>
            </ContentGroupToggle>
            {derived.canPublishThread && (
              <Action tone="primary" className="primary composer-send"
                disabled={
                  snapshot.readingPhotos || snapshot.recovery || derived.emptyThread ||
                  snapshot.busy || snapshot.translating || snapshot.creatingTopic ||
                  snapshot.assistantWorking || snapshot.branchPending || snapshot.saveMode === 'branch'
                }
                title={t('发布动态')} onClick={() => void publishThread()}>
                {t('发布')}
              </Action>
            )}
          </div>
        ) : null}
        {props.embedded && !snapshot.threadAdvanced && referenceWarning}
        {props.embedded && !derived.canPublishThread && (
          <div className="composer-footer" hidden={!snapshot.threadAdvanced && !derived.dirty && !snapshot.busy && !snapshot.branchPending}>
            {saveState()}
            <div className="composer-publish">{saveAction()}</div>
          </div>
        )}
        <aside
          className="editor-aside"
          style={Object.assign(
            {},
            {
              display:
                !props.embedded || snapshot.threadAdvanced || derived.trackedTranslation ? undefined : 'none',
            },
          )}
        >
          {groupProperties && (
            <SectionNav label="内容属性" items={propertySections} current={currentProperty} onSelect={selectProperty} />
          )}
          <section
            className={props.embedded ? 'metadata-card thread-properties-panel' : 'card metadata-card publication-settings'}
            data-section-panel="publish"
            hidden={groupProperties && currentProperty !== 'publish'}
          >
            <div className={classes('property-heading', { 'thread-properties-heading': isThread })}>
              <h3>{t('发布设置')}</h3>
              <span className="publication-state">{publicationState()}</span>
              {pendingTopic && <StatusBadge status="话题待确认" />}
            </div>
            {savedSitePath && (
              <p className="small muted saved-site-path">
                {t('已保存的站内路径')} <code>{savedSitePath}</code>
              </p>
            )}
            {articleAddress && <ArticlePromotion address={articleAddress} language={snapshot.documentLanguage} />}
            {isThread && !props.embedded && (
              <small className="property-site muted">
                <Icon name="globe" size={16} />
                {derived.canPublishThread ? siteLabel : t('当前模式不会直接发布')}
              </small>
            )}
            {isThread && !props.embedded && fields.filter(field => field.path === 'date').map(renderMetadataField)}
            {(!props.embedded || snapshot.threadAdvanced) && referenceWarning}
            {(isLocalized || translationReady) && (!props.embedded || snapshot.threadAdvanced) ? (
              <div className="row thread-status-actions">
                <Action disabled={derived.emptyThread} aria-disabled={working || derived.emptyThread} aria-busy={working}
                  onClick={() => {
                    if (!working) void save({ draft: translationReady || !snapshot.values.draft });
                  }}>
                  {t(translationReady || !snapshot.values.draft ? '保存为草稿' : '保存并设为可发布')}
                </Action>
                {(publishDirectly || translationReady) && (
                  <Action tone="primary" icon={pendingTopic ? 'arrow' : 'upload'}
                    disabled={derived.emptyThread || snapshot.recovery}
                    aria-disabled={working || derived.emptyThread || snapshot.recovery}
                    aria-busy={working}
                    onClick={() => {
                      if (working) return;
                      if (publishDirectly) void publishThread();
                      else void save({ draft: false });
                    }}>
                    {t(pendingTopic ? '处理关联话题' : publishDirectly ? '发布动态' : '保存并设为可发布')}
                  </Action>
                )}
              </div>
            ) : !isLocalized && (
              <SwitchField label={t('保留为草稿')} disabled={snapshot.busy}
                checked={!!snapshot.values.draft}
                onChange={(draft) => update({ values: { ...live.current.values, draft } })} />
            )}
            {props.embedded ? (
              <Fragment>
                {snapshot.threadAdvanced && (
                  <ThreadPublishFields
                    title={String(snapshot.values.title ?? '')}
                    date={snapshot.values.date}
                    disabled={snapshot.busy}
                    comments={!snapshot.values['extra.disable_comment']}
                    commentHint={commentHint ? t(commentHint) : undefined}
                    translated={!!snapshot.values['extra.ai_translation']}
                    onTitle={(title) => {
                      update({
                        values: {
                          ...live.current.values,
                          title: title,
                        },
                      });
                    }}
                    onDate={(date) => {
                      update({
                        values: {
                          ...live.current.values,
                          date: date,
                        },
                      });
                    }}
                    onComments={(allowed) => {
                      update({
                        values: {
                          ...live.current.values,
                          ['extra.disable_comment']: !allowed,
                        },
                      });
                    }}
                    onTranslated={(translated) => {
                      update({
                        values: {
                          ...live.current.values,
                          ['extra.ai_translation']: translated,
                        },
                      });
                    }}
                  />
                )}
              </Fragment>
            ) : null}
          </section>
          {supportsTranslation && (!props.embedded || derived.trackedTranslation) && (
            <section
              className={props.embedded ? 'metadata-card thread-properties-panel ai-review' : 'card metadata-card ai-review'}
              data-section-panel="more"
              hidden={groupProperties && currentProperty !== 'more'}
            >
              <div className="property-heading">
                <h3>{t('翻译与校对')}</h3>
                {derived.trackedTranslation && <StatusBadge status={reviewStatus} />}
              </div>
              {!props.embedded && (
                <SwitchField label={t('显示 AI 翻译标注')} checked={showLabel} disabled={snapshot.busy}
                  onChange={(translated) => update({
                    values: { ...live.current.values, 'extra.ai_translation': translated },
                  })} />
              )}
              {derived.trackedTranslation && (
                <>
                  <div className="translation-actions">
                    <span className="muted">
                      {t(!showLabel ? '不显示标注' : reviewed ? 'AI 翻译' : 'AI 翻译（未校对）')}
                    </span>
                    {!reviewed ? (
                      <Action icon="check" disabled={snapshot.busy || checkingSource} onClick={reviewTranslation}>
                        {t('标记为已校对')}
                      </Action>
                    ) : !props.embedded && (
                      <Action tone="quiet" icon="pen" onClick={() => {
                        update({ threadTab: 'body', articleTab: 'body' });
                        requestAnimationFrame(() => editorPage.current?.querySelector('.writing-card')?.scrollIntoView({ block: 'start' }));
                      }}>{t('查看译文')}</Action>
                    )}
                  </div>
                  <p className="muted small">{t(reviewed ? '修改译文后，校对状态会重置。'
                    : showLabel ? '未校对也可发布，读者会看到上方标注。' : '校对可选，读者不会看到翻译标注。')}</p>
                </>
              )}
            </section>
          )}
          <div className={props.embedded ? 'metadata-card thread-properties-panel' : 'card metadata-card editor-fields'}>
            {!props.embedded && (!isThread || snapshot.threadAdvanced) && (
              <div className="property-controls" data-section-panel="more" hidden={groupProperties && currentProperty !== 'more'}>
                <div className="property-heading"><h3>{t('内容属性')}</h3></div>
                {!isThread && fileActions()}
                {autosaveControl()}
              </div>
            )}
            {newArticle && series.length > 0 && (
              <div data-section-panel="classify" hidden={currentProperty !== 'classify'}>
                <SelectionField
                  value={snapshot.articleCollection}
                  allowCustomValues={false}
                  anchored
                  searchPlaceholder={t('搜索系列')}
                  name="article-collection"
                  label={t('所属系列')}
                  options={[{ value: '', label: t('独立文章（不加入系列）') }, ...series]}
                  disabled={snapshot.busy || !!snapshot.imageDocument}
                  hint={snapshot.imageDocument
                    ? t('文稿目录中还有配图。更改系列或章节标识前，请先移除这些图片的引用。')
                    : parentDraftHint ?? t('仅首次保存前可选。加入系列后会作为章节显示。新系列请在「合集管理」中创建。')}
                  onChange={(value) => update({ articleCollection: String(value) })}
                />
              </div>
            )}
            {snapshot.choicesError ? (
              <ErrorNotice
                source="DocumentEditor"
                message={snapshot.choicesError}
                prefix={t('选项载入失败：')}
              >
                {' '}
                <Action tone="quiet"
                  className="text-button"
                  onClick={() => {
                    loadChoices(true);
                  }}
                >
                  {t('重试选项')}
                </Action>
              </ErrorNotice>
            ) : null}
            {isTopic && currentProperty === 'publish' ? (
              <div className="topic-timestamps">
                <p>
                  <span>{t('创建时间')}</span>
                  <time>
                    {snapshot.values.date
                      ? publicationDateLabel(String(snapshot.values.date), locale.value)
                      : t('首次保存后生成')}
                  </time>
                </p>
                <p>
                  <span>{t('资料更新时间')}</span>
                  <time>
                    {snapshot.values.updated
                      ? publicationDateLabel(String(snapshot.values.updated), locale.value)
                      : t('首次保存后生成')}
                  </time>
                </p>
                <p className="muted small">{t('时间由系统维护。修改话题资料不会提高话题的内容活跃时间。')}</p>
              </div>
            ) : null}
            {isThread && (
              <ArticleReferences
                details={references}
                defaultLanguage={snapshot.contentLanguages?.defaultLanguage}
                timeZone={snapshot.siteTimeZone}
                tags={snapshot.choices['taxonomies.tags']}
                value={snapshot.values['extra.references']}
                items={snapshot.topicItems}
                language={snapshot.documentLanguage}
                disabled={snapshot.busy || snapshot.choicesLoading}
                onChange={(references: Json) => {
                  update({
                    values: {
                      ...live.current.values,
                      ['extra.references']: references,
                    },
                  });
                }}
              />
            )}
            {metadataFields()}
            {isThread && !props.embedded && (
              <div className="property-controls">
                <div className="property-heading"><h3>{t('文件操作')}</h3></div>
                {fileActions()}
              </div>
            )}
          </div>
        </aside>
      </div>
      {/* Keep the receipt below the writing area so it never shifts the current line. */}
      {props.embedded && receipt}
      {props.embedded && (derived.canPublishThread || (props.onDiscard && derived.dirty)) ? (
        <div
          className="composer-footer"
          hidden={!snapshot.threadAdvanced && !derived.dirty && !snapshot.busy && !snapshot.branchPending}
        >
          {props.onDiscard && derived.dirty && <Action tone="quiet" disabled={working}
            onClick={props.onDiscard}>{t('丢弃草稿')}</Action>}
          {derived.canPublishThread && saveState()}
          {derived.canPublishThread && snapshot.threadAdvanced && (
            <div className="composer-publish">{saveAction()}</div>
          )}
        </div>
      ) : null}
      {props.embedded && snapshot.threadAdvanced ? (
        <div className="composer-secondary-actions">{fileActions()}</div>
      ) : null}
      {snapshot.assistantDialog === 'template' || snapshot.assistantDialog === 'public-template' ? (
        <CoverGenerator
          title={String(snapshot.values.title || '')}
          path={destination()}
          publicCover={snapshot.assistantDialog === 'public-template'}
          applyLabel={isSection ? '应用到合集' : '应用到文章'}
          onWorking={(assistantWorking) => update({ assistantWorking })}
          onApply={applyCover}
          onClose={() => update({ assistantDialog: undefined, assistantWorking: false })}
        />
      ) : snapshot.assistantDialog ? (
        <AiAssistant
          kind={snapshot.assistantDialog}
          title={String(snapshot.values.title || '')}
          text={snapshot.aiSource}
          language={snapshot.documentLanguage}
          path={destination()}
          onWorking={($event) => {
            update({ assistantWorking: $event });
          }}
          onSummary={($event) => {
            update({
              values: {
                ...live.current.values,
                description: $event,
              },
            });
          }}
          onCover={applyCover}
          onClose={() => {
            update({
              assistantDialog: undefined,
              assistantWorking: false,
            });
          }}
        />
      ) : null}
      {snapshot.workspaceReview && (
        <WorkspacePanel publishWorkspace beforeThread={snapshot.syncBeforePublish} onClose={pushed => {
          update({ workspaceReview: false, syncBeforePublish: false });
          if (snapshot.syncBeforePublish) {
            if (pushed) void save({ publish: true, draft: false, confirmSite: true });
          } else if (pushed && props.onPublished) props.onPublished(destination(), 'workspace');
          else props.onSaved?.(destination());
        }} />
      )}
      {snapshot.publishing && (
        <Modal className="publish-dialog" label={reviewTitle}
          initialFocus=".publish-later" onCancel={() => snapshot.publishing?.finish(false)}>
          <h2>{reviewTitle}</h2>
          {blockedTopic ? (
            <p>{t('要保留这些话题，请在另一个标签页打开 Studio，进入「内容整理」中的「话题管理」，补齐译文或检查发布时间，再回来保存。也可以先保存草稿，或重新选择话题。')}</p>
          ) : confirmingPush ? (
            <>
              <p>{t(snapshot.publishing.approvedTopics.length
                ? '将向远程仓库推送动态、所选照片和以下话题。部署后，所有访客可在 {site} 查看。'
                : '将向远程仓库推送动态和所选照片。部署后，所有访客可在 {site} 查看。',
              { site: siteAddress || t('当前站点') })}</p>
              {snapshot.saveMode === 'local' && <p>{t('如有其他改动，可能需要先确认工作区同步。')}</p>}
            </>
          ) : snapshot.saveMode === 'remote' ? (
            <p>{t(snapshot.publishing.approvedTopics.length
              ? '当前内容和以下话题将以可发布状态提交到远程 Git 仓库。{site} 构建并部署后，读者才可能看到这些更改。'
              : '当前内容将以可发布状态提交到远程 Git 仓库。{site} 构建并部署后，读者才可能看到这些更改。',
            { site: siteAddress || t('当前站点') })}</p>
          ) : (
            <p>{t('以下话题将与当前内容一同设为可发布，部署后所有访客可见。')}</p>
          )}
          {snapshot.publishing.approvedTopics.length > 0 ? (
            <ul className="publication-topics">
              {snapshot.publishing.approvedTopics.map(topic => {
                const original = topic.blocked === 'missing'
                  ? snapshot.topicItems.find(item => item.kind === 'topic' && item.id === topic.id && item.title)
                  : undefined;
                const language = languageName(topic.language);
                return (
                  <li key={topic.path}>
                    <span>
                      {original?.title || topic.title}{' '}
                      <small>{topic.blocked === 'missing'
                        ? t('缺少 {language} 译文', { language })
                        : topic.blocked === 'hidden'
                          ? t('{language} 版本尚未公开', { language })
                          : language}</small>
                    </span>
                    <StatusBadge status={topic.blocked ? '需要检查' : '草稿'} />
                  </li>
                );
              })}
            </ul>
          ) : <p>{t('推送成功后，下次发布将跳过本站确认。')}</p>}
          {!blockedTopic && snapshot.publishing.workspaceReview && <p>{t('保存到工作区后，请确认要同步的文件。')}</p>}
          <div className="publish-actions">
            <Action className="publish-later" onClick={() => snapshot.publishing?.finish(false)}>{t('稍后')}</Action>
            <Action tone="primary" className="primary" onClick={() => {
              const request = snapshot.publishing;
              request?.finish(!blockedTopic);
              if (blockedTopic) {
                selectProperty('classify');
                update({ threadTab: 'properties', articleTab: 'properties', propertiesOpen: true, threadAdvanced: true });
                requestAnimationFrame(() => editorPage.current?.querySelector<HTMLButtonElement>('[data-field="extra.topics"] .choice-trigger')?.click());
              }
            }}>{t(blockedTopic ? '重新选择话题'
              : !confirmingPush ? '确认并保存'
              : snapshot.publishing.approvedTopics.length ? '一并发布' : '确认发布')}</Action>
          </div>
        </Modal>
      )}
      {prompt}
      {snapshot.deleteDialog ? (
        <DeleteContentDialog
          path={props.path}
          title={contentLabel(snapshot.body, snapshot.values.title)}
          revision={snapshot.revision}
          unsaved={derived.dirty}
          onWorking={($event) => {
            update({ busy: $event });
          }}
          onClose={() => {
            update({ deleteDialog: false });
          }}
          onDeleted={deleted}
        />
      ) : null}
      {snapshot.imagePicker === 'library' ? (
        <MediaPicker
          selected=""
          svgOnly={false}
          mode="document"
          documentPath={destination()}
          existingOnly={isThread}
          insertIntoBody
          onSelect={insertImage}
          onClose={() => {
            update({ imagePicker: null });
          }}
        />
      ) : snapshot.imagePicker && (
        <Modal
          className="creation-modal studio-prompt"
          label={t('上传图片')}
          onCancel={() => update({ imagePicker: null })}
          dismissOnBackdrop
          preventCancel={snapshot.busy}
        >
          <div className="modal image-insert">
            <h2>{t('上传图片')}</h2>
            {newArticle && snapshot.articleCollection && !validArticleSlug(snapshot.values.slug) ? (
              <p className="muted small">{t('还没有章节目录。先在「发布」中填写网址标识，再上传即可将图片存入当前章节。')}</p>
            ) : newArticle && series.length > 0 && !snapshot.imageDocument && (
              <p className="muted small">{t('要加入系列，请先在「归类」中选择。使用文稿目录的图片后，需先移除相关引用才能更换系列。')}</p>
            )}
            <MediaUpload
              mode="document"
              documentPath={destination()}
              svgOnly={false}
              selectedFile={snapshot.imagePicker}
              onUploaded={(item, altText) => {
                const value = mediaValue(item, 'document', destination());
                if (value) insertImage(item, value, altText);
              }}
              onFeedback={feedback => update({ busy: feedback.active })}
              onCancel={() => update({ imagePicker: null })}
            />
          </div>
        </Modal>
      )}
      {!props.embedded && receipt}
    </section>
  );
  return <newArticleMedia.Provider value={mediaTarget}>{editor}</newArticleMedia.Provider>;
}
