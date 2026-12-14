import type { ArticleSummary } from '../shared/types';
import { session } from './api';
import {
  libraryStateMemory,
  initialLibraryState,
  type LibraryListState,
  type LibrarySort,
} from './library-state';
import { batch, computed, ref, watch } from './reactivity';
import { saveContext } from './save-preferences';

// Module-lifetime memory only. Logout/account/workspace transitions erase all lists,
// including while no ContentLibrary is mounted. Token renewal for one identity does not.
export const listMemory = libraryStateMemory();
export const listContext = computed(() => {
  const identity = session.value?.identity;
  const scope = saveContext.value.scope;
  return identity && scope ? JSON.stringify([identity.method, identity.id, scope]) : null;
});
watch(
  listContext,
  (context) => {
    listMemory.activate(context);
  },
  { immediate: true },
);

// Only direct user edits restart pagination. Restoring a saved view must keep its page.
export function createListView() {
  const search = ref('');
  const status = ref('all');
  const sort = ref<LibrarySort>('default');
  const pageSize = ref(20);
  const pageNumber = ref(1);
  let pending: Partial<LibraryListState> = {};
  let ready = false;

  function snapshot(folder = ''): LibraryListState {
    return {
      search: search.value,
      status: status.value,
      sort: sort.value,
      pageSize: pageSize.value,
      page: pageNumber.value,
      folder,
    };
  }

  function edit(changes: Partial<LibraryListState>) {
    if (!ready) pending = { ...pending, ...changes };
    batch(() => {
      if (changes.search !== undefined) search.value = changes.search;
      if (changes.status !== undefined) status.value = changes.status;
      if (changes.sort !== undefined) sort.value = changes.sort;
      if (changes.pageSize !== undefined) pageSize.value = changes.pageSize;
      pageNumber.value = changes.page ?? 1;
    });
  }

  function restore(saved: LibraryListState | undefined, folder = '') {
    const state = initialLibraryState(saved, { search: '', status: 'all', folder, page: 1 }, pending);
    ready = true;
    pending = {};
    edit({ ...state, sort: state.sort ?? 'default', pageSize: state.pageSize ?? 20 });
    return state.folder;
  }

  function reset() {
    pending = {};
    restore(undefined);
    ready = false;
  }

  function paginate(filtered: Readonly<{ value: ArticleSummary[] }>) {
    const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize.value)));
    const rows = computed(() => {
      const start = (pageNumber.value - 1) * pageSize.value;
      return filtered.value.slice(start, start + pageSize.value);
    });
    return { pages, rows };
  }

  function controls() {
    return {
      search: search.value,
      status: status.value,
      sort: sort.value,
      page: pageNumber.value,
      pageSize: pageSize.value,
      onSearch: (value: string) => edit({ search: value }),
      onStatus: (value: string) => edit({ status: value }),
      onSort: (value: LibrarySort) => edit({ sort: value }),
      onClear: () => edit({ search: '', status: 'all' }),
      onPage: (value: number) => edit({ page: value }),
      onPageSize: (value: number) => edit({ pageSize: value }),
    };
  }
  return { search, status, sort, pageNumber, pageSize, snapshot, restore, reset, edit, paginate, controls };
}
