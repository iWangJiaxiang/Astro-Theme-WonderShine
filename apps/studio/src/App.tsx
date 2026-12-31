import { Action } from './components/design/Controls';
import { activeOverlay, listenForMobileBack, mobileBackEvent } from './mobile-back';
import { MediaCleanup } from './features/MediaCleanup';
import { Dashboard } from './features/home/Dashboard';
import { dashboardArticlesForLanguage } from './library-query';
import { listMemory, rememberLibraryContent } from './library-session';
import { StudioTheme } from './app/StudioTheme';
import { AppearanceSettings } from './app/AppearanceSettings';
import {
  BrandMark,
  Glass,
  ContentLibrary,
  CoverGenerator,
  Dock,
  DocumentEditor,
  ErrorNotice,
  GettingStarted,
  GitMaintenance,
  HeaderPublish,
  Icon,
  LanguageSwitcher,
  LoadingState,
  LocalizedContentLibrary,
  LocalizedSettings,
  LoginView,
  MediaLibrary,
  Modal,
  NavigationBar,
  NewSiteForm,
  StudioResources,
  TaskHeader,
  PageBackButton,
  QuickSync,
  SettingsView,
  StudioMenu,
  useStudioPrompt,
  ThreadComposer,
  ThreadDetail,
  ViewTransition,
} from './components';
import {
  deploymentSection,
  hasLocalPreview,
  menuRoot,
  navigation,
  primaryNavigation,
  promotionTrackingSection,
  studioMenuGroups,
  type MenuSection,
} from './components/design/navigation';
import { NavigationGitSync, NavigationRefresh, PageActionHost, RefreshHost, type GitSyncAction } from './navigation-refresh';
import { LegacyRecovery } from '../platform/LegacyRecovery';
import { useBrowserDraftPaths } from './draft-backup';
import { scopeThreadDrafts } from './thread-session';
import { configureSaving, documentOwner, saveContext } from './save-preferences';
import { pendingSiteAddress, type SiteSetup } from '../shared/site-setup';
import type { SaveCapabilities } from '../shared/save';
import { WorkspacePanel } from '../platform/WorkspacePanel';
import '../platform/native.css';
import { useState, useRef, useEffect, useEffectEvent, useLayoutEffect, useCallback, Fragment } from 'react';
import { installNavigationSwipe } from './navigation-swipe';
import { navigationPosition } from './navigation-position';
import { PageSections } from './page-sections';
import { media, useMediaState } from './media-store';
import { notifyWorkspaceChanged, subscribeWorkspaceChanged } from './workspace-events';
import { languageName, locale, t, type Message } from './i18n';
import { publicationDateLabel } from '../shared/form-fields';
import { useApiState, subscribeSession, subscribeChallenge, authenticationEpoch } from './api';
import { subscribeLocale, useTranslation } from './i18n';
import type { Json, ArticleSummary, ContentLanguages } from '../shared/types';
import { translationLocation } from '../shared/translation';
import { supportsLanguageSettings } from '../shared/settings';
import {
  api,
  configureClientAi,
  ApiError,
  hasGitDashboard,
  session,
  reauthentication,
  errorMessage,
  pendingMutations,
  apiTransportGeneration,
  identityEpoch,
} from './api';
import { type PageBackAction } from './components/PageBackButton';
import { contentLabel, newArticlePath } from './content-model';
import { collectionRoot, isLibraryItem, isSection } from '../shared/library';
type Props = {
  workspaceSwitcher?: boolean;
  createdSite?: boolean;
  blogFolder?: string;
  remote?: string;
  onReconnect?(address?: string): Promise<void>;
  updateControls?: import('react').ReactNode;
};
function App(props: Props) {
  useMediaState();
  useApiState();
  useTranslation();
  const { prompt, showPrompt, confirmLeave } = useStudioPrompt();
  type Bootstrap = {
    site: Record<string, Json>;
    contentLanguages?: ContentLanguages;
    mode: string;
    workspace?: boolean;
    workspaceCanSync?: boolean;
    quickSync?: boolean;
    gitMaintenance?: boolean;
    saveScope: string;
    saveCapabilities: SaveCapabilities;
    nativeAi?: boolean;
    groups: {
      id: string;
      title: string;
    }[];
  };
  const [navigationGit, setNavigationGit] = useState<GitSyncAction | null>(null);
  const [pageActionHost, setPageActionHost] = useState<HTMLDivElement | null>(null);
  const [refreshHost, setRefreshHost] = useState<HTMLSpanElement | null>(null);
  const [publishHost, setPublishHost] = useState<HTMLSpanElement | null>(null);
  type EditorView = {
    editorId?: string;
    flush: () => void;
    isBusy?: () => boolean;
    save?: () => Promise<boolean>;
    finishLocalDraft?: (discard: boolean) => Promise<boolean>;
    keepBrowserDraft?: () => Promise<boolean>;
    downloadCurrentDraft?: () => void;
    correctDate?: () => void;
    hasUnsavedSettings?: () => boolean;
    hasBrowserBackup?: () => boolean;
    unsavedPageSection?: () => string;
    forget?: () => void;
    refresh?: () => void;
    refreshing?: () => boolean;
  };
  const [editorView, setEditorView] = useState<EditorView | null>(null);
  const editorRef = useRef<EditorView | null>(null);
  const attachEditor = useCallback((editor: unknown) => {
    editorRef.current = editor as EditorView | null;
    setEditorView(editorRef.current);
  }, []);
  const [checking, setChecking] = useState(true),
    [data, setData] = useState<Bootstrap | null>(null),
    [error, setError] = useState<Message>(''),
    [view, setView] = useState(props.createdSite ? 'help' : 'home');
  const [setup, setSetup] = useState<{ directory: string; identity: number }>();
  const newSiteDirectory = setup?.identity === identityEpoch.value ? setup.directory : '';
  const [createdSite, setCreatedSite] = useState(!!props.createdSite);
  // A new login or transport must establish its own draft scope. Refreshing
  // credentials for the same identity must keep the current editor mounted.
  const [savingSession, setSavingSession] = useState<{ identity: number; transport: number }>();
  const sameIdentity = savingSession?.identity === identityEpoch.value;
  const savingReady = sameIdentity && savingSession.transport === apiTransportGeneration.value;
  const threadOwner = savingReady ? saveContext.value.threadOwner : '';
  const dirty = useRef(false);
  // Capture before the shell becomes inert, including focus inside portalled dialogs.
  const reauthenticationFocus = useRef<HTMLElement | null>(null);
  useLayoutEffect(
    () =>
      subscribeChallenge(() => {
        if (!reauthentication.value) return;
        const focused = window.document.activeElement;
        // An in-flight mutation may disable its trigger and move focus to body.
        const underlying = [...window.document.querySelectorAll<HTMLDialogElement>('dialog:modal')].at(-1);
        reauthenticationFocus.current = focused instanceof HTMLElement && focused !== window.document.body
          ? focused
          : underlying || window.document.querySelector<HTMLElement>('#studio-main');
      }),
    [],
  );
  const [navigationSize] = useState(() =>
    window.matchMedia('(max-width: 760px), (max-width: 1024px) and (pointer: coarse)'),
  );
  const [sidebarHidden, setSidebarHidden] = useState(() => {
    try { return localStorage.getItem('studio-hide-sidebar') === '1'; }
    catch { return false; }
  });
  function toggleSidebar() {
    setSidebarHidden(!sidebarHidden);
    try { localStorage.setItem('studio-hide-sidebar', sidebarHidden ? '0' : '1'); }
    catch { /* Keep the choice for this session if device storage is unavailable. */ }
  }
  const [mobileNavigation, setMobileNavigation] = useState(navigationSize.matches);
  useLayoutEffect(() => {
    let navigationFrame = 0;
    const media = navigationSize;
    const resize = () => {
      const focused = window.document.activeElement;
      // Only migrate controls that this breakpoint hides or makes inert.
      const needsFocus = media.matches ? focused?.closest('.sidebar, .sidebar-toggle') : focused?.closest('.mobile-tabbar');
      setMobileNavigation(media.matches);
      window.cancelAnimationFrame(navigationFrame);
      if (!needsFocus) return;
      navigationFrame = window.requestAnimationFrame(() => {
        const active = window.document.activeElement;
        // Do not override a new focus choice made while React commits the layout.
        if (active !== focused && active !== window.document.body) return;
        const selector = media.matches
          ? '.mobile-menu'
          : sidebarHidden ? '.sidebar-toggle' : '.sidebar nav button, .sidebar [data-submenu], .sidebar .ws-search input';
        const targets = [...window.document.querySelectorAll<HTMLElement>(selector)]
          .filter(node => !node.closest('[inert]') && node.getClientRects().length);
        const target = targets.find(node => node.hasAttribute('aria-current'))
          ?? targets.find(node => node.matches('button'))
          ?? targets[0];
        target?.focus();
      });
    };
    media.addEventListener('change', resize);
    return () => {
      media.removeEventListener('change', resize);
      window.cancelAnimationFrame(navigationFrame);
    };
  }, [navigationSize, sidebarHidden]);
  useLayoutEffect(() => {
    if (mobileNavigation || sidebarHidden) return;
    const menu = window.document.querySelector<HTMLElement>('#studio-navigation .menu-lists');
    if (!menu) return;

    // Dashboard shortcuts, search and history can all enter a route off screen.
    // Only move the menu. The route owns the document scroll position.
    const observer = new ResizeObserver(() => {
      // Selecting a search result replaces it with the route inside its submenu.
      const selected = menu.querySelector<HTMLElement>('[aria-current="page"]');
      if (!selected) return;
      const bounds = menu.getBoundingClientRect();
      const item = selected.getBoundingClientRect();
      if (!item.height) return;
      const inset = 16;
      if (item.top < bounds.top + inset) {
        menu.scrollTop += item.top - bounds.top - inset;
      } else if (item.bottom > bounds.bottom - inset) {
        menu.scrollTop += item.bottom - bounds.bottom + inset;
      }
    });
    observer.observe(menu);
    return () => observer.disconnect();
  }, [view, mobileNavigation, sidebarHidden, data]);
  const [articles, setArticles] = useState<ArticleSummary[]>([]),
    [document, setDocument] = useState<{
      path: string;
      editorKey?: string;
      initial?: Record<string, Json>;
      initialBody?: string;
      mode: 'detail' | 'edit';
    } | null>(null);
  const [libraryBusy, setLibraryBusy] = useState(false);
  const [libraryView, setLibraryView] = useState<{
    folderTitle: () => string | undefined;
    parentFolder: () => PageBackAction | null;
  } | null>(null);
  const [localBack, setLocalBack] = useState<PageBackAction | null>(null);
  const [moreMenu, setMoreMenu] = useState(menuRoot);
  const [collectionFolder, setCollectionFolder] = useState(collectionRoot);
  const [loadingArticles, setLoadingArticles] = useState(false),
    [articlesReady, setArticlesReady] = useState(false),
    [loadingSite, setLoadingSite] = useState(false);
  // Display-only projection: never assign these rows to the live content list.
  type PreviewRow = Pick<
    ArticleSummary,
    'path' | 'title' | 'date' | 'draft' | 'kind' | 'tags' | 'categories'
  >;
  type DashboardPreview = {
    source: 'cache';
    authoritative: false;
    rows: PreviewRow[];
  };
  const [dashboardPreview, setDashboardPreview] = useState<DashboardPreview | null>(null);
  const freshArticles = useRef<ArticleSummary[] | null>(null);
  useLayoutEffect(() => {
    // Only live dashboard reads contain all fields and language versions needed by the lists.
    if (articles === freshArticles.current && savingReady && data?.contentLanguages) {
      freshArticles.current = null;
      rememberLibraryContent(articles, data.contentLanguages);
    }
  }, [articles, savingReady, data?.contentLanguages]);
  const showingPreview = !articlesReady && dashboardPreview !== null;
  const dashboardRows = articlesReady ? articles : dashboardPreview?.rows || [];
  const requests = useRef({
    generation: 0,
    articleRequest: 0,
    bootstrapRequest: 0,
    workspaceRequest: 0,
    workspaceRefreshPending: false,
  }).current;
  const showThreadBackups = document ? document.mode === 'detail' : view === 'thread';
  let draftOwner = '';
  if (showThreadBackups) {
    draftOwner = threadOwner;
  } else if (!document && !showingPreview && session.value && ['home', 'article', 'page', 'collection'].includes(view)) {
    draftOwner = documentOwner(session.value.identity);
  }
  const draftPaths = useBrowserDraftPaths(draftOwner, showThreadBackups);
  // Unwritten articles have no row on the server. Offer their original
  // language-specific editor so the user can inspect the backup before restoring it.
  function newArticleBackups() {
    const languages = data?.contentLanguages;
    const identity = session.value?.identity;
    if (!savingReady || !identity || !languages || !draftPaths?.size) return null;
    const owner = documentOwner(identity);
    return languages.languages.map(language => {
      const { path } = translationLocation(newArticlePath, language, languages);
      if (!draftPaths.has(path)) return null;
      let title = '';
      let savedAt = '';
      try {
        const draft = JSON.parse(localStorage.getItem('studio-draft:' + owner + ':' + path) || 'null');
        if (!draft) return null;
        title = contentLabel(draft.body || '', draft.values?.title);
        if (typeof draft.savedAt === 'string') savedAt = draft.savedAt;
      } catch {
        // Keep the editor reachable even if the preview is unreadable.
      }
      return (
        <div key={path} className="notice row browser-draft">
          <span>
            <strong dir="auto">{title || t('未命名内容')}</strong>{' '}
            {languageName(language)}{' '}
            {savedAt && <time dateTime={savedAt}>{publicationDateLabel(savedAt, locale.value, languages.timezone)}</time>}
          </span>
          <Action tone="quiet" onClick={() => open(path, { draft: true })}>{t('查看新文章备份')}</Action>
        </div>
      );
    });
  }
  function recentDashboardArticles() {
    const rows = dashboardArticlesForLanguage(
      dashboardRows,
      data?.contentLanguages,
      listMemory.capture('article').language(),
    );
    const timestamp = (item: ArticleSummary) => Date.parse(item.updated || item.date) || 0;
    const backupPriority = (item: ArticleSummary) => draftPaths?.has(item.path) ? 1 : 0;
    const newest = (first: ArticleSummary, second: ArticleSummary) =>
      backupPriority(second) - backupPriority(first) || timestamp(second) - timestamp(first);
    const primary = new Set(rows.map(item => item.path));
    const otherDrafts = dashboardRows.filter(item =>
      item.kind === 'article' && isLibraryItem(item) && !primary.has(item.path) &&
      (item.draft || draftPaths?.has(item.path)),
    );
    return { recent: rows.sort(newest).slice(0, 5), otherDrafts: otherDrafts.sort(newest).slice(0, 5) };
  }
  function countContent(kind: string) {
    return dashboardRows.filter(
      (item) => item.kind === kind && isLibraryItem(item) && (kind !== 'collection' || isSection(item)),
    ).length;
  }
  const tabs = [
    ...primaryNavigation,
    {
      id: 'more',
      label: '更多',
      icon: 'more',
    },
  ];
  const contentKind = ['article', 'page', 'collection'].includes(view)
    ? (view as 'article' | 'page' | 'collection')
    : null;
  const siteUrl = (() => {
    try {
      const url = new URL(String(data?.site.base_url));
      if (url.origin === pendingSiteAddress) return null;
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
    } catch {
      return null;
    }
  })();
  async function bootstrap(refresh = false, combined?: Promise<Bootstrap>) {
    const current = requests.generation,
      request = ++requests.bootstrapRequest;
    const isCurrent = () => current === requests.generation && request === requests.bootstrapRequest;
    setLoadingSite(true);
    try {
      const result = await (combined ?? api<Bootstrap | { newSiteDirectory: string }>(
        '/bootstrap' + (refresh ? '?refresh=1' : ''),
      ));
      if (!isCurrent()) return;
      if ('newSiteDirectory' in result) {
        setSetup({ directory: result.newSiteDirectory, identity: identityEpoch.value });
        return;
      }
      setSetup(undefined);
      configureClientAi(result.saveScope, !!props.workspaceSwitcher);
      configureSaving(
        `${session.value?.identity.id}:${result.saveScope}`,
        result.saveCapabilities,
        result.workspaceCanSync ?? result.workspace,
        String(result.site.base_url || ''),
        scopeThreadDrafts(`${session.value?.identity.method}:${session.value?.identity.id}`, result.saveScope),
      );
      setSavingSession({ identity: identityEpoch.value, transport: apiTransportGeneration.value });
      setData(result);
    } catch (e) {
      if (isCurrent()) setError(errorMessage(e));
    } finally {
      if (isCurrent()) setLoadingSite(false);
    }
  }
  async function loadDashboardPreview(isCurrent: () => boolean) {
    try {
      const result = await api<DashboardPreview | null>('/content-preview');
      if (
        isCurrent() &&
        !articlesReady &&
        result?.source === 'cache' &&
        result.authoritative === false &&
        Array.isArray(result.rows)
      ) {
        setDashboardPreview(result);
      }
    } catch {
      // Optional acceleration, including 404 on older services. Fresh reads own errors.
    }
  }
  async function loadArticles(refresh = false, combined?: Promise<ArticleSummary[]>) {
    const current = requests.generation,
      request = ++requests.articleRequest;
    const isCurrent = () => current === requests.generation && request === requests.articleRequest;
    setLoadingArticles(true);
    // A forced post-sync read must not revive a pre-sync persisted projection.
    if (refresh) setDashboardPreview(null);
    else if (!hasGitDashboard && !articlesReady && view === 'home' && !document) void loadDashboardPreview(isCurrent);
    try {
      const result = await (combined ?? api<ArticleSummary[]>('/content' + (refresh ? '?refresh=1' : '')));
      if (isCurrent()) {
        freshArticles.current = result;
        setArticles(result);
        setArticlesReady(true);
        setDashboardPreview(null);
      }
    } catch (e) {
      if (isCurrent()) setError(errorMessage(e));
    } finally {
      if (isCurrent()) setLoadingArticles(false);
    }
  }
  async function loadDashboard(refresh = false) {
    if (!hasGitDashboard) {
      await Promise.all([bootstrap(), loadArticles()]);
      return;
    }
    const dashboard = api<{
      bootstrap: Bootstrap;
      articles?: ArticleSummary[];
      contentError?: { message: string; status: number; params?: import('../shared/i18n').MessageParams };
    }>('/dashboard' + (refresh ? '?refresh=1' : ''));
    // Keep each panel's own request generation and error handling.
    await Promise.all([
      bootstrap(refresh, dashboard.then(result => result.bootstrap)),
      loadArticles(refresh, dashboard.then(result => {
        if (result.contentError) {
          const { message, status, params } = result.contentError;
          throw new ApiError(message, status, params);
        }
        if (!result.articles) throw new ApiError('请求失败，请稍后再试', 502);
        return result.articles;
      })),
    ]);
  }
  async function refreshWorkspace(clearError = true) {
    const current = requests.generation,
      request = ++requests.workspaceRequest;
    requests.workspaceRefreshPending = true;
    if (clearError) setError('');
    // Invalidate old content/preview callbacks before awaiting the checkout refresh.
    requests.articleRequest++;
    setDashboardPreview(null);
    setLoadingArticles(true);
    try {
      if (hasGitDashboard) {
        await loadDashboard(true);
        return;
      }
      // Bootstrap must not race a content refresh against an already warm checkout.
      // Continue with the authoritative content read even if bootstrap reports an error.
      await bootstrap(true);
      if (current !== requests.generation || request !== requests.workspaceRequest) return;
      await loadArticles(true);
    } finally {
      if (current === requests.generation && request === requests.workspaceRequest)
        requests.workspaceRefreshPending = false;
    }
  }
  async function createBlog(site: SiteSetup) {
    const owner = session.value;
    if (!owner || pendingMutations.value || !newSiteDirectory) return;
    setError('');
    try {
      await api('/site/initialize', 'POST', site);
      if (owner !== session.value) return;
      setSetup(undefined);
      setCreatedSite(true);
      setView('help');
      await refreshWorkspace();
    } catch (reason) {
      if (owner === session.value) setError(errorMessage(reason));
    }
  }
  async function reloadWorkspace() {
    if (loadingSite || loadingArticles) return;
    // Reconnect the open panel as well as the dashboard, without replaying writes.
    await notifyWorkspaceChanged();
  }
  const workspaceChanged = useEffectEvent(() => {
    if (!session.value) return;
    // Do not navigate, clear dirty state, or remount the active editor/settings.
    // Supersede pending reads rather than dropping a sync notification as busy.
    return refreshWorkspace();
  });
  useEffect(() => subscribeWorkspaceChanged(workspaceChanged), []);
  const scopeChanged = useEffectEvent(async (sessionChanged: boolean) => {
    requests.generation++;
    const value = session.value;
    if (!sessionChanged) {
      if (checking) {
        await checkSession();
        return;
      }
      if (!value) return;
      // Locale invalidates pending reads, not the mounted editing context.
      if (requests.workspaceRefreshPending) {
        await refreshWorkspace(false);
        return;
      }
      if (hasGitDashboard && (loadingSite || !data) && (loadingArticles || !articlesReady)) {
        await loadDashboard();
        return;
      }
      await Promise.all([
        loadingSite || !data ? bootstrap() : Promise.resolve(),
        loadingArticles || !articlesReady ? loadArticles() : Promise.resolve(),
      ]);
      return;
    }
    requests.workspaceRequest++;
    requests.workspaceRefreshPending = false;
    setChecking(false);
    setDashboardPreview(null);
    freshArticles.current = null;
    setArticles([]);
    setArticlesReady(false);
    setData(null);
    if (value) {
      setError('');
      await loadDashboard();
    } else {
      setSetup(undefined);
      setCreatedSite(false);
      setLoadingArticles(false);
      setLoadingSite(false);
      setDocument(null);
      setView('home');
      dirty.current = false;
      setError('');
    }
  });
  useLayoutEffect(() => {
    let auth = authenticationEpoch.value;
    const offSession = subscribeSession(() => {
      if (auth === authenticationEpoch.value) return;
      auth = authenticationEpoch.value;
      void scopeChanged(true);
    });
    const offLocale = subscribeLocale(() => void scopeChanged(false));
    return () => {
      offSession();
      offLocale();
    };
  }, []);
  async function checkSession() {
    const current = requests.generation;
    try {
      const result = await api<NonNullable<typeof session.value>>('/auth/session');
      if (current === requests.generation) session.value = result;
    } catch {
      /* Login is shown for an absent session. */
    } finally {
      if (current === requests.generation) setChecking(false);
    }
  }
  useEffect(() => {
    void checkSession();
  }, []);
  const logoutChannel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (props.workspaceSwitcher || typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel('wondershine-studio-logout');
    logoutChannel.current = channel;
    channel.onmessage = event => {
      // Keep the mounted editor and its unsaved changes behind the sign-in screen.
      if (event.data === 'logout' && session.value) reauthentication.value = true;
    };
    return () => {
      channel.close();
      logoutChannel.current = null;
    };
  }, [props.workspaceSwitcher]);
  const pendingWrites = pendingMutations.value;
  useLayoutEffect(() => {
    if (!pendingWrites && !libraryBusy && !editorView?.isBusy?.()) {
      showPrompt(current => current?.dismissWhenIdle ? null : current);
    }
  }, [pendingWrites, libraryBusy, editorView, showPrompt]);
  function canLeaveNow() {
    if (media.uploading) {
      showPrompt({ title: t('图片正在上传，请完成后再离开。') });
      return false;
    }
    if (pendingMutations.value || libraryBusy || editorRef.current?.isBusy?.()) {
      const title = view === 'photo-optimize' ? t('正在处理照片，请完成后再离开。') :
        view === 'media-cleanup' ? t('正在核对或清理图片，请稍候。') : t('正在处理，请稍候…');
      showPrompt({ title, dismissWhenIdle: true });
      return false;
    }
    return true;
  }
  function leave(continueNavigation: () => void) {
    if (!canLeaveNow()) return;
    editorRef.current?.flush();
    if (!dirty.current) {
      continueNavigation();
      return;
    }
    const currentEditor = editorRef.current;
    function resumeNavigation() {
      const activeEditor = editorRef.current;
      const sameDocument = currentEditor?.editorId && currentEditor.editorId === activeEditor?.editorId;
      if (activeEditor !== currentEditor && !sameDocument) return;
      if (canLeaveNow()) continueNavigation();
    }
    if (view === 'appearance' || view === 'native-ai') {
      showPrompt({
        title: t('AI 接口设置尚未保存'),
        message: t('离开会丢失本次修改，已保存的接口设置不变。未保存的输入不会进入文稿备份。'),
        action: t('放弃修改并离开'),
        destructive: true,
        onConfirm: resumeNavigation,
      });
      return;
    }
    confirmLeave(resumeNavigation, currentEditor?.unsavedPageSection?.(),
      !document ? currentEditor?.hasBrowserBackup : undefined);
  }
  const [viewportPosition] = useState(navigationPosition);
  const firstGuideReady = createdSite && !checking && !!data;
  const [pageSections, setPageSections] = useState(() => new Map<string, string>());
  type Destination = {
    view: string;
    sections?: Map<string, string>;
    folderTitle?: string;
    doc: {
      path: string;
      mode: 'detail' | 'edit';
    } | null;
  };
  const previous = useRef<Destination[]>([]);
  useLayoutEffect(() => {
    // Renewing credentials for this same workspace keeps the path back to the original task.
    viewportPosition.clear();
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    previous.current = [];
    setPageSections(new Map());
    setMoreMenu(menuRoot);
  }, [identityEpoch.value, apiTransportGeneration.value, saveContext.value.scope, viewportPosition]);
  useLayoutEffect(() => {
    // Web and native setup enter the guide without going through navigate().
    // Wait for the site's save scope so the focused heading survives the remount.
    if (firstGuideReady) viewportPosition.enter(positionKey('help', null));
  }, [firstGuideReady, viewportPosition]);
  const canSwipeBack = () => !!backAction;
  function rememberDestination(nextKey: string, preserveOrigin = false) {
    const key = positionKey();
    viewportPosition.remember(key);
    if (key === nextKey) return;
    const last = previous.current.at(-1);
    if (!preserveOrigin && last && positionKey(last.view, last.doc) === nextKey) {
      previous.current.pop();
      setPageSections(last.sections ?? new Map());
      return;
    }
    setPageSections(new Map());
    // Draft contents belong to the editor's recovery store, never navigation.
    const doc = document;
    if (doc?.initial) return;
    previous.current = [
      ...previous.current.slice(-31),
      {
        view: view,
        sections: pageSections,
        doc: doc && {
          path: doc.path,
          mode: doc.mode,
        },
        folderTitle: !doc && view === 'collection' ? libraryView?.folderTitle?.() : undefined,
      },
    ];
  }
  function pageName(destination: Destination) {
    if (destination.doc) {
      if (destination.doc.mode === 'detail') return t('动态详情');
      const path = destination.doc.path;
      if (document && path !== document.path && translationGroup(path) === translationGroup(document.path)) {
        const original = articles.find(item => item.path === path);
        if (original?.lang) return languageName(original.lang);
      }
      return t(destination.doc.path.startsWith('content/threads/') ? '编辑动态' : '编辑内容');
    }
    if (destination.folderTitle) return destination.folderTitle;
    const section = destination.view;
    const name =
      navigation.find((item) => item.id === section)?.label ??
      tabs.find((item) => item.id === section)?.label ??
      data?.groups.find((group) => group.id === section)?.title;
    return t(name);
  }
  function parentPage(): Destination | null {
    const last = previous.current.at(-1);
    if (last) return last;
    if (document)
      return {
        view: view,
        doc: null,
      };
    return view === 'home'
      ? null
      : {
          view: 'home',
          doc: null,
        };
  }
  const insideMore = view === 'more' && Boolean(moreMenu.query || moreMenu.group);
  const backAction = (() => {
    if (localBack) return localBack;
    if (insideMore) {
      return {
        label: t(moreMenu.query && moreMenu.group ? moreMenu.group : '更多'),
        onClick: () => setMoreMenu(moreMenu.query ? { ...moreMenu, query: '' } : menuRoot),
      };
    }
    if (!document && view === 'collection') {
      const folder = libraryView?.parentFolder?.();
      if (folder)
        return {
          label: folder.label,
          onClick: () => {
            if (canLeaveNow()) folder.onClick();
          },
        };
    }
    const parent = parentPage();
    return (
      parent && {
        label: pageName(parent),
        onClick: () => requestPageReturn(parent),
      }
    );
  })();
  const headerBackAction = (() => {
    const source = previous.current.at(-1);
    // A task opened from the guide or an editor still needs a way back,
    // even when its destination also has a tab in the bottom bar.
    if (source && (source.doc || !tabs.some(tab => tab.id === source.view))) return backAction;
    if (!localBack && !insideMore && !document && tabs.some((tab) => tab.id === view)) return null;
    return backAction;
  })();
  function refreshPageList(target: string) {
    // Library composers refresh their own rows. The preview picker and the
    // dashboard both use the list owned by the shell.
    if (target === 'home' || (target === 'help' && hasLocalPreview(data?.mode, props.blogFolder))) {
      void loadArticles();
    }
  }
  function restoreParent(destination: Destination) {
    viewportPosition.remember(positionKey());
    const last = previous.current.at(-1);
    if (last && positionKey(last.view, last.doc) === positionKey(destination.view, destination.doc))
      previous.current.pop();
    setPageSections(destination.sections ?? new Map());
    setDocument(destination.doc);
    setView(destination.view);
    dirty.current = false;
    viewportPosition.enter(positionKey(destination.view, destination.doc), true);
    if (!destination.doc) refreshPageList(destination.view);
  }
  const handleBack = useEffectEvent(() => {
    if (reauthentication.value) return true;
    if (!session.value) return false;
    const action = backAction;
    if (action) {
      action.onClick();
      return true;
    }
    // Android may background the root page without a visibility event.
    editorRef.current?.flush();
    return !canLeaveNow();
  });
  const swipeEnabled = useEffectEvent(() => !!session.value && !reauthentication.value && mobileNavigation);
  // Mirror Studio's page stack. Only the depth and a session marker go into
  // browser history. Paths, sections and unsaved drafts stay inside Studio.
  const browserEntry = useRef({
    id: 0,
    depth: 0,
    destinations: new Map<number, Destination>(),
    scope: '',
  });
  const [browserStep, setBrowserStep] = useState(0);
  // Studio restores the destination after confirmation. Browser restoration
  // would scroll the still-open editor to the previous list before the user decides.
  useLayoutEffect(() => {
    if ('__TAURI_INTERNALS__' in window || window.top !== window) return;
    const original = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    return () => { history.scrollRestoration = original; };
  }, []);
  useLayoutEffect(() => {
    if ('__TAURI_INTERNALS__' in window || window.top !== window) return;
    const entry = browserEntry.current;
    if (!session.value || !saveContext.value.scope) {
      entry.destinations.clear();
      entry.scope = '';
      return;
    }
    if (entry.scope !== saveContext.value.scope) {
      entry.id = Date.now();
      entry.scope = saveContext.value.scope;
      entry.depth = 0;
      entry.destinations.clear();
    }
    // A newly initialized site can enter the guide directly without a dashboard entry.
    const origin = previous.current[0];
    const startsAtHome = origin ? origin.view === 'home' && !origin.doc : view === 'home' && !document;
    const depth = previous.current.length + (startsAtHome ? 0 : 1);
    // Remember the mounted page, including after a leave prompt was cancelled.
    // Forward can reopen an existing file, but must never recreate a new draft.
    if (document?.initial) entry.destinations.delete(depth);
    else {
      entry.destinations.set(depth, {
        view,
        sections: pageSections,
        doc: document ? { path: document.path, mode: document.mode } : null,
      });
    }
    if (depth === entry.depth) return;
    if (depth < entry.depth) {
      const distance = depth - entry.depth;
      entry.depth = depth;
      history.go(distance);
      return;
    }
    while (entry.depth < depth) {
      entry.depth++;
      history.pushState({ studioSession: entry.id, depth: entry.depth }, '');
    }
  }, [view, document?.path, document?.mode, document?.initial, pageSections, session.value, saveContext.value.scope, browserStep]);
  const browserReturn = useEffectEvent((event: PopStateEvent) => {
    const entry = browserEntry.current;
    if (!entry.id || !session.value || entry.scope !== saveContext.value.scope) return;
    const depth = event.state?.studioSession === entry.id ? event.state.depth : 0;
    if (depth === entry.depth) return;
    if (depth < entry.depth) {
      entry.depth = depth;
      window.dispatchEvent(new Event(mobileBackEvent, { cancelable: true }));
      // A prompt or overlay can consume Back without leaving the current page.
      setBrowserStep(step => step + 1);
      return;
    }
    const next = entry.destinations.get(depth);
    if (!next || dirty.current || activeOverlay() || reauthentication.value || !canLeaveNow()) {
      history.go(entry.depth - depth);
      return;
    }
    entry.depth = depth;
    if (next.doc) openDocument(next.doc.path, next.doc.mode);
    else navigate(next.view);
    if (next.sections) setPageSections(next.sections);
  });
  useEffect(() => {
    window.addEventListener('popstate', browserReturn);
    return () => window.removeEventListener('popstate', browserReturn);
  }, []);
  const swipeBack = useEffectEvent(canSwipeBack);
  const handleSwipe = useEffectEvent(
    (action: Parameters<Parameters<typeof installNavigationSwipe>[2]>[0]) => {
      if (action === 'back') {
        backAction?.onClick();
        return;
      }
      const index = tabs.findIndex((item) => item.id === view);
      const next = tabs[index + (action === 'next' ? 1 : -1)];
      if (index >= 0 && next) navigate(next.id);
    },
  );
  useEffect(() => {
    const removeBack = listenForMobileBack(handleBack);
    const removeSwipe = installNavigationSwipe(swipeEnabled, swipeBack, handleSwipe);
    return () => {
      removeBack();
      removeSwipe();
      viewportPosition.dispose();
    };
  }, [viewportPosition]);

  let settingsDestination = 'social';
  if (view === 'promotion') settingsDestination = 'analytics';
  if (view === 'analytics') settingsDestination = 'promotion';
  const canOpenRelatedSettings = data?.groups.some(group => group.id === settingsDestination);

  function navigationGroups(more: boolean) {
    return (
      <div className={more ? 'more-groups' : 'sidebar-navigation'}>
        <StudioMenu
          current={view}
          localPreview={hasLocalPreview(data?.mode, props.blogFolder)}
          groups={studioMenuGroups(data)}
          more={more ? { position: moreMenu, onChange: setMoreMenu } : undefined}
          onNavigate={(destination, section) => navigate(destination, false, '', section)}
        />
        {loadingSite && !data && <LoadingState label="正在加载站点…" layout="menu" />}
      </div>
    );
  }
  function accountControls(more = false) {
    const identity = session.value!.identity;
    const role = t(identity.method === 'oidc' ? 'OIDC 管理员' : '站点管理员');
    return (
      <Fragment>
        <LegacyRecovery />
        <div className="sidebar-bottom">
          {more || view === 'appearance' ? <span className="avatar">{identity.name.slice(0, 1).toUpperCase()}</span> : (
            <div className="account-language">
              <Icon name="globe" size={18} />
              <LanguageSwitcher />
            </div>
          )}
          <div>
            <strong title={identity.name}>{identity.name}</strong>
            <small title={role}>{role}</small>
          </div>
          <button
            type="button"
            aria-label={t('退出登录')}
            disabled={pendingMutations.value > 0}
            className="icon-button"
            onClick={() => void logout()}
          >
            <Icon name="logout" size={18} />
          </button>
        </div>
      </Fragment>
    );
  }
  function positionKey(section = view, doc: Destination['doc'] = document) {
    return doc ? `document:${doc.path}:${doc.mode}` : `view:${section}`;
  }
  const [createOnEntry, setCreateOnEntry] = useState(false);
  const settingsFocus = useRef('');
  function navigateFromGuide(id: string, field = '') {
    if (id === 'navigation') {
      navigate(id, false, field, { key: 'settings:navigation', id: '顶部导航', label: '顶部导航', defaultLanguage: true });
      return;
    }
    if (id === 'site' || id === 'activity') {
      const title = id === 'site' ? '基本信息' : '首页动态';
      navigate(id, false, field, { key: 'settings:' + id, id: title, label: title, defaultLanguage: true });
    } else navigate(id, false, '', id === 'help' ? deploymentSection : undefined);
  }
  function navigate(next: string, create = false, field = '', section?: MenuSection) {
    if (next === view && document?.mode === 'edit' && !create && !field && !section) {
      requestPageReturn({ view, doc: null });
      return;
    }
    // A search within the current form can change sections without discarding edits.
    const switchesForm = (section?.defaultLanguage && pageSections.get('settings-language') !== 'default') ||
      (section?.key.startsWith('template:') && pageSections.get(section.key) !== section.id);
    if (next === view && !document && !switchesForm && !create && !field && (section || dirty.current)) {
      if (section) setPageSections(new Map(pageSections).set(section.key, section.id));
      viewportPosition.enter(positionKey(next, null), false);
      return;
    }
    function enterView() {
      setCreatedSite(false);
      settingsFocus.current = field;
      setCreateOnEntry(create);
      // Opening the dock from a detail must leave a way back to the same object.
      const openingMenu = next === 'more' && !!(document || localBack);
      const returning = (!!document && next === view) ||
        (next === 'more' && !openingMenu && previous.current.at(-1)?.view === 'more');
      if (next === 'more' && !returning) setMoreMenu(menuRoot);
      rememberDestination(positionKey(next, null), openingMenu);
      if (section) {
        const selected = new Map([[section.key, section.id]]);
        if (section.defaultLanguage) selected.set('settings-language', 'default');
        setPageSections(selected);
      }
      if (next === 'home') previous.current = [];
      setDocument(null);
      dirty.current = false;
      setView(next);
      viewportPosition.enter(positionKey(next, null), returning);
      refreshPageList(next);
    }
    if (document?.mode === 'edit' && !create && !field && !section) {
      requestPageReturn({ view: next, doc: null }, enterView);
    } else {
      leave(enterView);
    }
  }

  function openDocument(
    path: string,
    mode: 'detail' | 'edit',
    initial?: Record<string, Json>,
    initialBody?: string,
  ) {
    leave(() => {
      const nextView = view === 'home' || view === 'help' ? 'article' : view;
      const destination = positionKey(nextView, { path, mode });
      // Opening a file for a merge review starts a new edit. Even if this
      // file was just saved, Back must return to the pending sync.
      rememberDestination(destination, view === 'workspace' && !document);
      if (view === 'page' && document && !initial && pageSections.get('page') === 'settings' &&
          translationGroup(path) === translationGroup(document.path)) {
        setPageSections(new Map(pageSections));
      }
      setDocument({ path, initial, initialBody, mode });
      dirty.current = false;
      setView(nextView);
      viewportPosition.enter(destination);
    });
  }

  function open(path: string, initial?: Record<string, Json>, initialBody?: string) {
    const mode = !initial && path.startsWith('content/threads/') ? 'detail' : 'edit';
    openDocument(path, mode, initial, initialBody);
  }

  function edit(path: string, initial?: Record<string, Json>, initialBody?: string) {
    openDocument(path, 'edit', initial, initialBody);
  }
  function saved(path: string) {
    listMemory.rememberSave(path);
    if (document && (document.path === path || document.initial)) {
      // Establish the real path without remounting the editor during a save.
      setDocument({
        ...document,
        editorKey: document.editorKey ?? document.path,
        path,
        initial: undefined,
        initialBody: undefined,
      });
    }
    void loadArticles();
  }
  function translationGroup(path: string) {
    const languages = data?.contentLanguages;
    if (!languages) return path;
    try {
      return translationLocation(path, languages.defaultLanguage, languages).translationKey;
    } catch {
      // Older workspaces can contain paths that do not support translations.
      return path;
    }
  }
  function removed(paths: string[]) {
    previous.current = previous.current.filter((entry) => !entry.doc || !paths.includes(entry.doc.path));
    if (document && paths.includes(document.path)) {
      // After deleting a translation, avoid silently opening another version for editing.
      const deletedGroup = translationGroup(document.path);
      while (previous.current.length) {
        const parent = previous.current.at(-1);
        if (!parent?.doc || translationGroup(parent.doc.path) !== deletedGroup) break;
        previous.current.pop();
      }
      restoreParent(
        parentPage() ?? {
          view: view,
          doc: null,
        },
      );
    } else if (!document) {
      // The dialog still has focus. Remember the row being removed so the
      // refreshed list can focus its nearest neighbour, just like Back.
      const rows = window.document.querySelectorAll<HTMLElement>('.main-content .library-row .content-row[data-path]');
      const removedRow = Array.from(rows).find(row => row.dataset.path && paths.includes(row.dataset.path));
      if (removedRow) {
        const key = positionKey();
        viewportPosition.remember(key, removedRow);
        viewportPosition.enter(key, true);
      }
    }
    void loadArticles();
  }
  type ReturnPrompt = Destination & { enterView?: () => void; downloadRequested?: boolean };
  const [returnDialogParent, setReturnDialogParent] = useState<ReturnPrompt | null>(null);
  const backupLabel = returnDialogParent?.enterView ? '备份到此浏览器并离开' : '备份到此浏览器并返回';
  function editorReturnMessage() {
    if (!returnDialogParent) return '';
    if (editorView?.correctDate) return t('请先补全日期或时间，才能保存或备份这次修改。');
    if (editorView?.downloadCurrentDraft) {
      return t('本机已有另一份备份，这次修改没有备份。请先下载当前编辑稿并核对文件。放弃修改后，这次输入将丢失。');
    }
    if (returnDialogParent.view === 'sign-out') return t('退出登录前，要如何处理这次修改？');
    const page = pageName(returnDialogParent);
    if (returnDialogParent.enterView) return t('前往「{page}」前，要如何处理这次修改？', { page });
    if (editorView?.unsavedPageSection?.()) return t('返回「{page}」前，要保存「正文与属性」的修改吗？', { page });
    return t('返回「{page}」前，要保存这次修改吗？', { page });
  }
  function requestPageReturn(parent: Destination, enterView?: () => void) {
    if (!canLeaveNow()) return;
    const editor = editorRef.current;
    editor?.flush();
    if (dirty.current && document?.mode === 'edit' && editor?.save && !editor.hasUnsavedSettings?.()) {
      setReturnDialogParent({ ...parent, enterView });
      return;
    }
    leave(enterView ?? (() => restoreParent(parent)));
  }
  async function finishEditorReturn(action: 'save' | 'backup' | 'discard') {
    const editor = editorRef.current;
    const parent = returnDialogParent;
    if (!editor || !parent || !canLeaveNow()) return;
    const currentSession = session.value;
    setReturnDialogParent(null);
    if (action === 'backup') {
      if (!(await editor.keepBrowserDraft?.())) return;
    } else if (editor.finishLocalDraft) {
      // Returning from a thread editor must never invoke a remote document save.
      if (!(await editor.finishLocalDraft(action === 'discard'))) return;
    } else if (action === 'discard') editor.forget?.();
    else if (!(await editor.save?.())) return;
    // Saving changes the busy flag and refreshes the imperative handle. Only
    // the same mounted document in the same session may finish this return.
    const activeEditor = editorRef.current;
    if (session.value !== currentSession || !activeEditor) return;
    if (editor !== activeEditor && (!editor.editorId || activeEditor.editorId !== editor.editorId)) return;
    if (action === 'backup' || (action === 'save' && editor.finishLocalDraft)) {
      // The final flush can discover a newer backup from another tab.
      if (!activeEditor.hasBrowserBackup?.()) return;
    } else {
      activeEditor.flush();
      if (dirty.current) return;
    }
    if (!canLeaveNow()) return;
    if (parent.enterView) parent.enterView();
    else restoreParent(parent);
  }
  useLayoutEffect(() => {
    setReturnDialogParent(null);
  }, [session.value, document?.path, document?.mode]);
  function logout() {
    requestPageReturn({ view: 'sign-out', doc: null }, endSession);
  }

  async function endSession() {
    const previousSession = session.value;
    try {
      await api('/auth/logout', 'POST');
      if (session.value === previousSession) {
        logoutChannel.current?.postMessage('logout');
        reauthentication.value = false;
        session.value = null;
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  function protectWork(event: Event) {
    editorRef.current?.flush();
    if (
      dirty.current ||
      pendingMutations.value > 0 ||
      libraryBusy ||
      media.uploading ||
      editorRef.current?.isBusy?.()
    ) {
      event.preventDefault();
      if (event.type === 'beforeunload') (event as BeforeUnloadEvent).returnValue = '';
    }
  }
  const protect = useEffectEvent(protectWork);
  useEffect(() => {
    window.addEventListener('beforeunload', protect);
    window.addEventListener('studio:before-install', protect);
    return () => {
      requests.generation++;
      window.removeEventListener('beforeunload', protect);
      window.removeEventListener('studio:before-install', protect);
    };
  }, []);
  // Mounted settings handle a transport reset themselves, including an exit
  // that preserves dirty text. Draft readers need the new workspace first.
  const readsDrafts = document
    ? document.path.startsWith('content/threads/')
    : ['thread', 'media', 'media-cleanup', 'photo-optimize', 'cover-generator'].includes(view);
  const needsWorkspace = Boolean(document) || !['home', 'more', 'help', 'appearance'].includes(view);
  const waitingForOwner = (!sameIdentity && needsWorkspace) || (!savingReady && readsDrafts);
  const workspaceConnectionError = view === 'workspace' && !document && !waitingForOwner
    && typeof error === 'object' && error.diagnostic?.status === 408 ? error : '';
  const mobileHome = mobileNavigation && view === 'home' && !document;
  const mobilePublish = mobileHome && data?.workspace && data.workspaceCanSync !== false;
  const standaloneSettings = !document && data?.groups.some(group => group.id === view);
  function refreshAction() {
    return (
      <span className="nav-refresh-slot" ref={setRefreshHost}>
        {document && editorView?.refresh && (
          <NavigationRefresh
            label="刷新内容"
            busy={editorView.refreshing?.()}
            blocked={editorView.isBusy?.()}
            onRefresh={() => editorRef.current?.refresh?.()}
          />
        )}
        {!document && ['home', 'more', 'help'].includes(view) && (
          <NavigationRefresh
            label="刷新页面"
            followsWorkspace
            busy={loadingSite || loadingArticles}
            onRefresh={reloadWorkspace}
          />
        )}
      </span>
    );
  }
  function workspaceActions() {
    let connection = t('本地站点');
    if (data?.workspace) connection = t('本地 Git 工作区');
    else if (data?.mode === 'git') connection = t('远端 Git 仓库');
    return (
      <>
        {refreshAction()}
        {data ? (
          <span className="connection" title={connection}>
            <Icon name={data.mode === 'git' ? 'git' : 'folder'} size={14} />
            {connection}
          </span>
        ) : null}
        {!mobilePublish && visitSite()}
        <span className="nav-publish-slot" ref={setPublishHost} />
      </>
    );
  }
  function visitSite() {
    return siteUrl ? (
      <a
        href={siteUrl}
        aria-label={t('访问主站')}
        onClick={(event) => {
          if (!('__TAURI_INTERNALS__' in window) || !siteUrl) return;
          event.preventDefault();
          const url = siteUrl;
          void import('@tauri-apps/plugin-opener')
            .then((opener) => opener.openUrl(url))
            .catch(() => {
              setError('无法打开主站，请检查系统浏览器。');
            });
        }}
        target="_blank"
        rel="noopener noreferrer"
        className="visit-site"
        title={t('访问主站')}
      >
        <Icon name="external" />
        <span>{t('访问主站')}</span>
      </a>
    ) : null;
  }
  return (
    <Fragment>
      {checking ? (
        <LoadingState label="正在打开创作中心…" layout="launch" />
      ) : !session.value ? (
        <LoginView />
      ) : newSiteDirectory ? (
        <main className="native-connect" inert={reauthentication.value}>
          <Glass asChild>
            <section className="connection-card">
              <div className="row">
                <BrandMark />
                <LanguageSwitcher />
              </div>
              <TaskHeader title={t('新建博客')} scope={t('奇光Studio')}>
                <Action tone="quiet" onClick={logout} disabled={!!pendingWrites}>{t('退出登录')}</Action>
              </TaskHeader>
              {error && (
                <ErrorNotice source="NewSiteForm" message={error}>
                  <Action tone="quiet" disabled={!!pendingWrites || loadingSite} onClick={reloadWorkspace}>
                    {t('重新检查目录')}
                  </Action>
                </ErrorNotice>
              )}
              <NewSiteForm directory={newSiteDirectory} busy={!!pendingWrites} onCreate={createBlog} />
              <StudioResources />
            </section>
          </Glass>
        </main>
      ) : (
        <NavigationGitSync.Provider value={navigationGit}>
          <PageActionHost.Provider value={pageActionHost}>
            <div
              inert={reauthentication.value}
              className="studio-shell"
              data-swipe-back={mobileNavigation && canSwipeBack() ? '' : undefined}
            >
              <a
                className="skip-link"
                href="#studio-main"
                onClick={(event) => {
                  event.preventDefault();
                  window.document.getElementById('studio-main')?.focus();
                }}
              >
                {t('跳到主要内容')}
              </a>
              {data?.quickSync && data.workspaceCanSync !== false ? (
                <QuickSync
                  key={JSON.stringify([
                    session.value.identity.id,
                    session.value.identity.method,
                    data.saveScope,
                  ])}
                  onAction={setNavigationGit}
                  editing={() =>
                    dirty.current ||
                    media.uploading ||
                    pendingMutations.value > 0 ||
                    !!editorRef.current?.isBusy?.()
                  }
                  onManage={() => navigate('workspace')}
                />
              ) : null}
              {data?.workspace && data.workspaceCanSync !== false && !reauthentication.value && (
                <HeaderPublish
                  key={JSON.stringify([identityEpoch.value, apiTransportGeneration.value, data.saveScope])}
                  host={publishHost}
                  disabled={pendingMutations.value > 0 || media.uploading}
                />
              )}
              <Glass asChild>
                <aside id="studio-navigation" hidden={mobileNavigation || sidebarHidden} className="sidebar">
                  <div className="brand">
                    <BrandMark />
                    <div>
                      {t('奇光Studio')}
                      <small>{t('创作中心')}</small>
                    </div>
                  </div>
                  {!mobileNavigation && (
                    <div className="workspace-actions" role="group">
                      {workspaceActions()}
                    </div>
                  )}
                  {navigationGroups(false)}
                  {accountControls()}
                </aside>
              </Glass>
              <div className="main-shell" data-sidebar-hidden={!mobileNavigation && sidebarHidden || undefined}>
                <NavigationBar
                  title={
                    <>
                      {pageName({
                        view,
                        doc: document,
                        folderTitle: !document && view === 'collection' ? libraryView?.folderTitle?.() : undefined,
                      })}
                      {(document?.mode === 'edit' || standaloneSettings) && (
                        <span className="topbar-unsaved" aria-hidden="true">{t('未保存')}</span>
                      )}
                      {standaloneSettings && (
                        <span className="topbar-saved" aria-hidden="true">{t('已保存')}</span>
                      )}
                    </>
                  }
                  leading={
                    <>
                      {!mobileNavigation && (
                        <Action
                          tone="quiet"
                          className="sidebar-toggle"
                          aria-controls="studio-navigation"
                          aria-expanded={!sidebarHidden}
                          aria-label={t(sidebarHidden ? '展开侧栏' : '收起侧栏')}
                          title={t(sidebarHidden ? '展开侧栏' : '收起侧栏')}
                          icon={sidebarHidden ? 'openSidebar' : 'closeSidebar'}
                          onClick={toggleSidebar}
                        />
                      )}
                      {headerBackAction && <PageBackButton {...headerBackAction} />}
                      {mobilePublish && visitSite()}
                    </>
                  }
                  trailing={
                    <>
                      {mobileHome && workspaceActions()}
                      <div className="page-actions" ref={setPageActionHost} />
                    </>
                  }
                />
                <Dock
                  hidden={!mobileNavigation}
                  items={tabs}
                  current={view}
                  onNavigate={destination => {
                    if (destination === view && insideMore) backAction?.onClick();
                    else if (destination === view && !document) window.scrollTo(0, 0);
                    else navigate(destination);
                  }}
                />
                <main id="studio-main" tabIndex={-1} className="main-content">
                  {error && !workspaceConnectionError ? (
                    <ErrorNotice source="App" message={error}>
                      {' '}
                      <Action tone="quiet"
                        disabled={loadingSite || loadingArticles}
                        className="text-button"
                        onClick={() => {
                          reloadWorkspace();
                        }}
                      >
                        {t('重试连接')}
                      </Action>
                    </ErrorNotice>
                  ) : null}
                  <RefreshHost.Provider value={refreshHost}>
                    <PageSections.Provider value={pageSections}>
                      <ViewTransition
                        viewId={document?.editorKey ?? document?.path ?? (view === 'collection' ? collectionFolder : view)}
                        mode={document?.mode ?? 'section'}
                        mobileTab={mobileNavigation ? tabs.findIndex(tab => tab.id === view) : undefined}
                      >
                        {waitingForOwner ? (
                          loadingSite && <LoadingState label="正在加载站点…" layout="text" />
                        ) : document?.mode === 'detail' ? (
                          <ThreadDetail
                            ref={attachEditor}
                            key={`detail:${document.path}`}
                            hasBrowserBackup={draftPaths.has(document.path)}
                            path={document.path}
                            siteUrl={siteUrl || undefined}
                            onEdit={edit}
                            onOpen={open}
                            onDeleted={removed}
                          />
                        ) : document ? (
                          <DocumentEditor
                            ref={attachEditor}
                            key={`edit:${document.editorKey ?? document.path}`}
                            path={document.path}
                            initialLanguages={data?.contentLanguages}
                            initial={document.initial}
                            initialBody={document.initialBody}
                            onOpen={edit}
                            onDirty={($event) => {
                              dirty.current = $event;
                            }}
                            onSaved={saved}
                            onDeleted={removed}
                            onExit={() => navigate('home')}
                          />
                        ) : view === 'more' ? (
                          <section className="more-page">
                            {navigationGroups(true)}
                            {accountControls(true)}
                          </section>
                        ) : view === 'home' ? (
                          <Dashboard
                            key={threadOwner}
                            identity={threadOwner}
                            deferComposer={hasGitDashboard || props.workspaceSwitcher}
                            {...recentDashboardArticles()}
                            newArticleBackups={newArticleBackups()}
                            draftPaths={draftPaths}
                            multilingual={(data?.contentLanguages?.languages.length ?? 0) > 1}
                            timeZone={data?.contentLanguages?.timezone}
                            counts={Object.fromEntries(
                              ['article', 'thread', 'collection', 'page'].map((kind) => [
                                kind,
                                countContent(kind),
                              ]),
                            )}
                            loading={loadingArticles}
                            ready={articlesReady}
                            cached={showingPreview}
                            mobile={mobileNavigation}
                            blocked={reauthentication.value || !savingReady}
                            onNavigate={navigate}
                            onCreate={(kind) => {
                              if (kind === 'article') {
                                open(newArticlePath, { draft: true });
                              } else navigate(kind, true);
                            }}
                            onOpen={open}
                            guide={
                              data && (
                                <GettingStarted
                                  identityKey={`${session.value.identity.method}:${session.value.identity.id}`}
                                  siteAddress={String(data.site.base_url || '')}
                                  saveScope={data.saveScope}
                                  blogFolder={props.blogFolder}
                                  canSync={data.workspaceCanSync}
                                  onNewArticle={() => open(newArticlePath, { draft: true })}
                                  mode={data.mode}
                                  workspace={data.workspace}
                                  onNavigate={navigateFromGuide}
                                />
                              )
                            }
                          >
                            {savingReady && <ThreadComposer
                              ref={attachEditor}
                              initialLanguages={data?.contentLanguages}
                              onDirty={(value) => {
                                dirty.current = value;
                              }}
                              onSaved={() => {
                                void loadArticles();
                              }}
                            />}
                          </Dashboard>
                        ) : view === 'thread' || view === 'topic' ? (
                          <LocalizedContentLibrary
                            draftPaths={draftPaths}
                            ref={attachEditor}
                            key={view}
                            kind={view}
                            initialLanguages={data?.contentLanguages}
                            onDirty={($event) => {
                              dirty.current = $event;
                            }}
                            onOpen={open}
                            onCreate={open}
                            onDeleted={removed}
                          />
                        ) : contentKind ? (
                          <ContentLibrary
                            ref={setLibraryView}
                            newArticleBackups={contentKind === 'article' && newArticleBackups()}
                            draftPaths={draftPaths}
                            key={view}
                            kind={contentKind}
                            folder={collectionFolder}
                            onWorking={($event) => {
                              setLibraryBusy($event);
                            }}
                            onDeleted={removed}
                            onBrowse={($event) => {
                              setCollectionFolder($event);
                            }}
                            onOpen={open}
                            onCreate={open}
                          />
                        ) : view === 'git-maintenance' && data?.gitMaintenance ? (
                          <GitMaintenance />
                        ) : view === 'cover-generator' ? (
                          <CoverGenerator />
                        ) : view === 'media-cleanup' || view === 'photo-optimize' ? (
                          <MediaCleanup
                            optimize={view === 'photo-optimize'}
                            onBusyChange={setLibraryBusy}
                            key={JSON.stringify([view, identityEpoch.value, apiTransportGeneration.value])}
                          />
                        ) : view === 'media' ? (
                          <MediaLibrary
                            startUploading={createOnEntry}
                            onStarted={() => {
                              setCreateOnEntry(false);
                            }}
                          />
                        ) : view === 'help' ? (
                          <GettingStarted
                            expanded
                            identityKey={`${session.value.identity.method}:${session.value.identity.id}`}
                            siteAddress={String(data?.site.base_url || '')}
                            saveScope={data?.saveScope}
                            blogFolder={props.blogFolder}
                            canSync={data?.workspaceCanSync}
                            articles={articles}
                            timeZone={data?.contentLanguages?.timezone}
                            remote={props.remote}
                            onReconnect={props.onReconnect}
                            createdSite={createdSite}
                            onNewArticle={() => open(newArticlePath, { draft: true })}
                            mode={data?.mode}
                            workspace={data?.workspace}
                            onNavigate={navigateFromGuide}
                          />
                        ) : view === 'workspace' ? (
                          <WorkspacePanel onEditDocument={edit} connectionError={workspaceConnectionError} />
                        ) : view === 'appearance' || view === 'native-ai' ? (
                          <AppearanceSettings
                            ready={!!data}
                            nativeAi={!!data?.nativeAi}
                            initialSection={view === 'native-ai' ? 'ai' : 'interface'}
                            workspace={data?.workspace}
                            updateControls={props.updateControls}
                            onSwitchWorkspace={props.workspaceSwitcher ? logout : undefined}
                            onDirty={(value) => { dirty.current = value; }}
                          />
                        ) : supportsLanguageSettings(view) ? (
                          <LocalizedSettings
                            onBackAction={setLocalBack}
                            onNavigate={canOpenRelatedSettings
                              ? (group, field) => navigate(group, false, field) : undefined}
                            focusField={settingsFocus}
                            key={view}
                            initialLanguages={data?.contentLanguages}
                            group={view}
                            onExit={() => navigate('home')}
                            onDirty={(value) => {
                              dirty.current = value;
                            }}
                            onSaved={bootstrap}
                          />
                        ) : (
                          <SettingsView
                            onBackAction={setLocalBack}
                            onNavigate={canOpenRelatedSettings
                              ? group => navigate(group, false, '', group === 'promotion' ? promotionTrackingSection : undefined)
                              : undefined}
                            key={view}
                            group={view}
                            onExit={() => navigate('home')}
                            onDirty={($event) => {
                              dirty.current = $event;
                            }}
                            onSaved={bootstrap}
                          />
                        )}
                      </ViewTransition>
                    </PageSections.Provider>
                  </RefreshHost.Provider>
                </main>
                {!props.workspaceSwitcher && (
                  <footer className="studio-footer">{t('奇光Studio')}</footer>
                )}
              </div>
            </div>
          </PageActionHost.Provider>
        </NavigationGitSync.Provider>
      )}
      {session.value && prompt}
      {returnDialogParent && session.value ? (
        <Modal
          className="creation-modal"
          labelledBy="editor-return-title"
          initialFocus=".continue-editing"
          onCancel={() => {
            setReturnDialogParent(null);
          }}
        >
          <div className="card modal">
            <h2 id="editor-return-title">{t('有未保存的更改')}</h2>
            <p>{editorReturnMessage()}</p>
            {returnDialogParent.downloadRequested && (
              <p role="status">{t('已请求下载。请在下载记录中核对文件，可在使用指南的文稿备份中试读 JSON 并复制正文。')}</p>
            )}
            <div className="row">
              {editorView?.correctDate ? (
                <Action tone="primary" type="button" className="primary" onClick={() => {
                  setReturnDialogParent(null);
                  editorView.correctDate?.();
                }}>
                  {t('补全日期或时间')}
                </Action>
              ) : editorView?.finishLocalDraft && editorView.downloadCurrentDraft ? null : (
                <Action tone="primary" type="button" className="primary" onClick={() => void finishEditorReturn('save')}>
                  {editorView?.finishLocalDraft
                    ? t(backupLabel)
                    : t(returnDialogParent.enterView ? '保存并离开' : '保存并返回')}
                </Action>
              )}
              {editorView?.keepBrowserDraft && !editorView.correctDate && (
                <Action type="button" onClick={() => void finishEditorReturn('backup')}>
                  {t(backupLabel)}
                </Action>
              )}
              {editorView?.downloadCurrentDraft && !editorView.correctDate && (
                <Action type="button" onClick={() => {
                  editorView.downloadCurrentDraft?.();
                  setReturnDialogParent({ ...returnDialogParent, downloadRequested: true });
                }}>
                  {t('下载当前编辑稿')}
                </Action>
              )}
              <Action
                type="button"
                className="secondary continue-editing"
                onClick={() => {
                  setReturnDialogParent(null);
                }}
              >
                {t('继续编辑')}
              </Action>
              <Action tone="quiet"
                type="button"
                className="text-button danger"
                onClick={() => void finishEditorReturn('discard')}
              >
                {t(returnDialogParent.enterView ? '放弃修改并离开' : '放弃修改并返回')}
              </Action>
            </div>
          </div>
        </Modal>
      ) : null}
      {reauthentication.value && session.value ? (
        <Modal
          label={t('重新登录')}
          className="reauth-backdrop"
          blocking
          initialFocus={'[name="username"]'}
          returnFocus={reauthenticationFocus.current}
        >
          <LoginView expired />
        </Modal>
      ) : null}
    </Fragment>
  );
}
export default function AppRoot(props: Props) {
  return (
    <StudioTheme>
      <App {...props} />
    </StudioTheme>
  );
}
