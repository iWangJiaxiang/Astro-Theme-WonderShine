import { useRef, useLayoutEffect, useMemo, useState } from 'react';
import { api, errorMessage } from './api';
import type { Message } from './i18n';
import type { Settings, ContentLanguages } from '../shared/types';
import { taxonomyChoices } from '../shared/choices';
import { collectionRoot, isSection } from '../shared/library';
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Message>('');
  const [tagLabels, setTags] = useState(new Map<string, string>());
  const [categoryLabels, setCategories] = useState(new Map<string, string>());
  const localized = kind === 'thread' || kind === 'topic';
  function edit(changes: Partial<LibraryListState>) {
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
      const [content, config, labels] = await Promise.all([
        api<ArticleSummary[]>('/content' + (refresh ? '?refresh=1' : '')),
        api<ContentLanguages>('/content-languages'),
        localized ? undefined : api<Settings>('/settings/taxonomies').catch(() => undefined),
      ]);
      if (!current()) return;
      if (labels) {
        const names = (path: string) =>
          new Map(taxonomyChoices(labels.values[path], []).map((option) => [option.value, option.label]));
        setTags(names('post.tags'));
        setCategories(names('post.categories'));
      }
      setItems(content);
      setLanguages(config);
      const preferred = lease.language();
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
    setTags(new Map());
    setCategories(new Map());
    if (session.value) void load(false, true);
    return () => {
      request.current++;
    };
  }, [lease]);
  useLayoutEffect(() => {
    if (language && languages) lease.write(language, view);
  }, [view, language, languages]);
  const controls = {
    ...view,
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
