import { useRef, useLayoutEffect, useMemo, useState } from 'react';
import { api, errorMessage } from './api';
import { t, type Message } from './i18n';
import { pageProfile } from '../shared/page-settings';
import type { Settings, ContentLanguages } from '../shared/types';
import { taxonomyChoices } from '../shared/choices';
import { collectionRoot, isLibraryItem, isSection } from '../shared/library';
import { librarySearchQuery, matchesLibraryItem } from './library-query';
import { translationLocation } from '../shared/translation';
import type { LibraryKind } from './library-state';
import type { ArticleSummary } from '../shared/types';
import { session } from './api';
import {
  libraryStateMemory,
  initialLibraryState,
  type LibraryListState,
  type LibrarySort,
} from './library-state';
import { useApiState, subscribeSession } from './api';
import { useSaving, subscribeSaving } from './save-preferences';
import { saveContext } from './save-preferences';

// Module-lifetime memory only. Logout/account/workspace transitions erase all lists,
// including while no ContentLibrary is mounted. Token renewal for one identity does not.
export const listMemory = libraryStateMemory();
function listContext() {
  const identity = session.value?.identity;
  const scope = saveContext.value.scope;
  return identity && scope ? JSON.stringify([identity.method, identity.id, scope]) : null;
}
const activate = () => {
  listMemory.activate(listContext());
};
subscribeSession(activate);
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
  const [dictionary, setDictionary] = useState<{
    language: string;
    context: string | null;
    labels: typeof emptyLabels;
  }>();
  useLayoutEffect(() => {
    if (loading || language === undefined) return;
    let active = true;
    const query = language ? '?language=' + encodeURIComponent(language) : '';
    void api<Settings>('/settings/taxonomies' + query).then((settings) => {
      if (!active || context !== listContext()) return;
      const names = (path: string) =>
        new Map(taxonomyChoices(settings.values[path], []).map((option) => [option.value, option.label]));
      setDictionary({
        context,
        language,
        labels: { tagLabels: names('post.tags'), categoryLabels: names('post.categories') },
      });
    }).catch(() => {
      // The stored IDs still identify content if the dictionary cannot be read.
      if (active) setDictionary(undefined);
    });
    return () => { active = false; };
  }, [context, language, loading]);
  if (dictionary && dictionary.language === language && dictionary.context === context) return dictionary.labels;
  return emptyLabels;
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
  const [error, setError] = useState<Message>('');
  const localized = kind === 'thread' || kind === 'topic';
  const { tagLabels, categoryLabels } = useTaxonomyLabels(localized || !language ? undefined : language, loading);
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
  async function load(refresh = false, reset = false) {
    const owner = ++request.current;
    const current = () => owner === request.current && context === listContext();
    setLoading(true);
    setError('');
    try {
      const [content, config] = await Promise.all([
        api<ArticleSummary[]>('/content' + (refresh ? '?refresh=1' : '')),
        api<ContentLanguages>('/content-languages'),
      ]);
      if (!current()) return;
      setItems(content);
      setLanguages(config);
      // Return to the saved language without overwriting filters for either language.
      const savedPath = reset ? lease.takeSavedPath() : '';
      const recent = content.find(item => item.path === savedPath && item.kind === kind && isLibraryItem(item));
      setRecentPath(recent?.path ?? '');
      const preferred = recent?.lang || lease.language();
      const next = preferred && config.languages.includes(preferred) ? preferred : config.defaultLanguage;
      restore(next, config, content, reset ? collectionRoot : view.folder);
    } catch (cause) {
      if (current()) setError(errorMessage(cause));
    } finally {
      if (current()) setLoading(false);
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
    loading,
    error,
    tagLabels,
    categoryLabels,
  };
}

export function usePage(
  items: ArticleSummary[],
  view: typeof defaults,
  edit: (changes: Partial<LibraryListState>) => void,
) {
  const page = Math.min(view.page, Math.max(1, Math.ceil(items.length / view.pageSize)));
  useLayoutEffect(() => {
    if (page !== view.page) edit({ page });
  }, [page, view.page]);
  return items.slice((page - 1) * view.pageSize, page * view.pageSize);
}
