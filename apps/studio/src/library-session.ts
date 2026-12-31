import { useRef, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  api, apiTransportGeneration, errorMessage, identityEpoch, session,
  subscribeConnection, subscribeWrites, useApiState, workspaceWrite,
} from './api';
import { subscribeWorkspaceChanged } from './workspace-events';
import { Notifications } from './notifications';
import { t, type Message } from './i18n';
import { pageProfile } from '../shared/page-settings';
import type { ArticleSummary, Settings, ContentLanguages } from '../shared/types';
import { taxonomyChoices } from '../shared/choices';
import { collectionRoot, isLibraryItem, isSection } from '../shared/library';
import { librarySearchQuery, matchesLibraryItem } from './library-query';
import { translationLocation } from '../shared/translation';
import {
  libraryStateMemory,
  initialLibraryState,
  type LibraryKind,
  type LibraryListState,
  type LibrarySort,
} from './library-state';
import { saveContext, useSaving, subscribeSaving } from './save-preferences';

// Module-lifetime memory only. Logout/account/workspace transitions erase all lists,
// including while no ContentLibrary is mounted. Token renewal for one identity does not.
export const listMemory = libraryStateMemory();
let latest: { content: ArticleSummary[]; config: ContentLanguages } | undefined;
const labelChanges = new Notifications();
let dictionaries = new Map<string, typeof emptyLabels>();

export function rememberLibraryContent(content: ArticleSummary[], config: ContentLanguages) {
  if (listContext()) latest = { content, config };
}

function invalidateLibrary() {
  latest = undefined;
  dictionaries = new Map();
  labelChanges.publish();
}
subscribeWorkspaceChanged(invalidateLibrary);
subscribeWrites(() => {
  if (workspaceWrite?.path.startsWith('/settings') || workspaceWrite?.path.startsWith('/workspace/')) {
    invalidateLibrary();
  } else {
    latest = undefined;
  }
});
function listContext() {
  const identity = session.value?.identity;
  const scope = saveContext.value.scope;
  return identity && scope
    ? JSON.stringify([identityEpoch.value, apiTransportGeneration.value, identity.method, identity.id, scope])
    : null;
}
const activate = () => {
  if (listMemory.activate(listContext())) invalidateLibrary();
};
subscribeConnection(activate);
subscribeSaving(activate);
activate();

const defaults = {
  search: '',
  status: 'all',
  sort: 'default' as LibrarySort,
  pageSize: 20,
  page: 1,
  folder: collectionRoot,
};

function resolveFolder(path: string, language: string, config: ContentLanguages, content: ArticleSummary[]) {
  const root = translationLocation(collectionRoot, language, config).path;
  if (!/^content\/collections\/.+\.md$/.test(path)) return root;
  const translated = translationLocation(path, language, config).path;
  return content.some((item) => item.path === translated && isSection(item)) ? translated : root;
}

const emptyLabels = {
  tagLabels: new Map<string, string>(),
  categoryLabels: new Map<string, string>(),
};

export function useTaxonomyLabels(language: string | undefined, loading: boolean) {
  const context = listContext();
  useSyncExternalStore(labelChanges.subscribe, labelChanges.version);
  const cache = dictionaries;
  const [failed, setFailed] = useState<string>();
  useLayoutEffect(() => {
    if (!context || loading || language === undefined) return;
    setFailed(undefined);
    let active = true;
    const query = language ? '?language=' + encodeURIComponent(language) : '';
    void api<Settings>('/settings/taxonomies' + query).then(settings => {
      const names = (path: string) =>
        new Map(taxonomyChoices(settings.values[path], []).map(option => [option.value, option.label]));
      if (!active || cache !== dictionaries || context !== listContext()) return;
      cache.set(language, { tagLabels: names('post.tags'), categoryLabels: names('post.categories') });
      labelChanges.publish();
    }).catch(() => {
      // A failed read can fall back to IDs, but must not seed the next visit with them.
      if (active && cache === dictionaries && context === listContext()) setFailed(language);
    });
    return () => { active = false; };
  }, [cache, context, language, loading]);
  const labels = language === undefined ? emptyLabels : cache.get(language);
  return { ...(labels ?? emptyLabels), pending: !labels && language !== failed };
}

export function useLibrary(kind: LibraryKind, onBrowse?: (folder: string) => void) {
  useApiState();
  useSaving();
  const context = listContext();
  const lease = useMemo(() => listMemory.capture(kind), [kind, context]);
  const request = useRef(0);
  const earlyEdits = useRef<Partial<LibraryListState>>({});
  const [view, setView] = useState(defaults);
  const [language, setLanguage] = useState('');
  const [languages, setLanguages] = useState<ContentLanguages>();
  const [items, setItems] = useState<ArticleSummary[]>([]);
  const [recentPath, setRecentPath] = useState('');
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<Message>('');
  const localized = kind === 'thread' || kind === 'topic';
  const needsLabels = items.some(item =>
    item.kind === kind && (!item.lang || item.lang === language) && (item.tags.length || item.categories.length),
  );
  const { tagLabels, categoryLabels, pending: pendingLabels } = useTaxonomyLabels(needsLabels ? language : undefined, loading);
  function edit(changes: Partial<LibraryListState>) {
    setRecentPath('');
    if (!language) earlyEdits.current = { ...earlyEdits.current, ...changes };
    setView((previous) => ({ ...previous, ...changes, page: changes.page ?? 1 }));
  }
  function restore(value: string, config: ContentLanguages, content: ArticleSummary[], folder: string) {
    const saved = initialLibraryState(lease.read(value), { ...defaults, folder }, earlyEdits.current);
    earlyEdits.current = {};
    const next = localized ? '' : resolveFolder(saved.folder || folder, value, config, content);
    setLanguage(value);
    setView({ ...saved, folder: next, sort: saved.sort ?? 'default', pageSize: saved.pageSize ?? 20 });
    onBrowse?.(next);
  }
  function changeLanguage(next: string) {
    setRecentPath('');
    if (languages) restore(next, languages, items, view.folder);
  }
  function browse(folder: string) {
    edit({ folder, search: '', status: 'all', page: 1 });
    onBrowse?.(folder);
  }
  function show(content: ArticleSummary[], config: ContentLanguages, reset: boolean) {
    setItems(content);
    setLanguages(config);
    // Return to the saved language without overwriting filters for either language.
    const savedPath = reset ? lease.takeSavedPath() : '';
    const recent = content.find(item => item.path === savedPath && item.kind === kind && isLibraryItem(item));
    if (reset) setRecentPath(recent?.path ?? '');
    const preferred = recent?.lang || lease.language();
    const next = preferred && config.languages.includes(preferred) ? preferred : config.defaultLanguage;
    restore(next, config, content, reset ? collectionRoot : view.folder);
  }
  async function load(refresh = false, reset = false) {
    const owner = ++request.current;
    const current = () => owner === request.current && context === listContext();
    // Restore at layout time. Keep the ordinary live read for external edits and
    // let the active lease supply any filters changed while that read was pending.
    const cached = reset && latest;
    if (cached) show(cached.content, cached.config, true);
    setChecking(!!cached);
    setLoading(!cached);
    setError('');
    try {
      const [content, config] = await Promise.all([
        api<ArticleSummary[]>('/content' + (refresh ? '?refresh=1' : '')),
        api<ContentLanguages>('/content-languages'),
      ]);
      if (!current()) return;
      rememberLibraryContent(content, config);
      show(content, config, reset && !cached);
    } catch (cause) {
      if (current()) setError(errorMessage(cause));
    } finally {
      if (current()) {
        setChecking(false);
        setLoading(false);
      }
    }
  }
  useLayoutEffect(() => {
    earlyEdits.current = {};
    setLanguage('');
    setLanguages(undefined);
    setItems([]);
    setView(defaults);
    if (session.value) void load(false, true);
    return () => {
      request.current++;
    };
  }, [lease]);
  useLayoutEffect(() => {
    if (language && languages) lease.write(language, view);
  }, [view, language, languages]);
  function otherSearchLanguages() {
    const query = librarySearchQuery(view.search);
    if (!query || !languages) return [];
    const matches = new Set<string>();
    for (const item of items) {
      if (!item.lang || item.lang === language || item.kind !== kind || !isLibraryItem(item) || matches.has(item.lang)) continue;
      const labels = kind === 'page' ? [t(pageProfile(item.layout || '').label)] : [];
      if (matchesLibraryItem(item, query, view.status, labels, languages.timezone)) matches.add(item.lang);
    }
    return languages.languages.filter(code => matches.has(code));
  }
  const controls = {
    ...view,
    checking,
    pendingLabels,
    otherSearchLanguages,
    onSearchLanguage: (next: string) => {
      // Move a failed search to the language with results. Keeping a second copy
      // would restore the empty result even after the reader clears the search.
      lease.write(language, { ...view, search: '', status: 'all', page: 1 });
      changeLanguage(next);
      edit({ search: view.search, status: view.status, page: 1 });
    },
    onSearch: (search: string) => edit({ search }),
    onStatus: (status: string) => edit({ status }),
    onSort: (sort: LibrarySort) => edit({ sort }),
    onClear: () => edit({ search: '', status: 'all' }),
    onPage: (page: number) => edit({ page }),
    onPageSize: (pageSize: number) => edit({ pageSize }),
  };
  return {
    view,
    controls,
    recentSave: recentPath ? items.find(item => item.path === recentPath) : undefined,
    edit,
    browse,
    load,
    changeLanguage,
    language,
    languages,
    items,
    setItems,
    loading: loading || pendingLabels,
    error,
    tagLabels,
    categoryLabels,
  };
}

export function usePage(
  items: ArticleSummary[],
  view: typeof defaults,
  edit: (changes: Partial<LibraryListState>) => void,
  pending = false,
) {
  const page = Math.min(view.page, Math.max(1, Math.ceil(items.length / view.pageSize)));
  useLayoutEffect(() => {
    if (!pending && page !== view.page) edit({ page });
  }, [page, view.page, pending]);
  return items.slice((page - 1) * view.pageSize, page * view.pageSize);
}
