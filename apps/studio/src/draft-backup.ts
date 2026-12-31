import { useMemo, useSyncExternalStore } from 'react';
import { Notifications } from './notifications';

/** Coalesce input backups without starving them during continuous typing. */
export function createDraftBackup(write: () => void, delay = 300) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  function cancel() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }
  function flush() {
    cancel();
    write();
  }
  return {
    schedule() {
      if (timer === undefined) timer = setTimeout(flush, delay);
    },
    flush,
    cancel,
  };
}

export function isDraftRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function readDraftBackup(stored: string) {
  const draft = JSON.parse(stored);
  const terms = draft?.newTerms ?? {};
  if (
    typeof draft?.body !== 'string' ||
    typeof draft.originalBody !== 'string' ||
    !isDraftRecord(draft.values) ||
    !isDraftRecord(draft.baseline) ||
    (draft.revision !== null && (typeof draft.revision !== 'string' || !draft.revision)) ||
    !isDraftRecord(terms) ||
    !Object.values(terms).every((ids) => Array.isArray(ids) && ids.every((id) => typeof id === 'string'))
  ) {
    throw new Error('本地草稿格式不正确');
  }
  return draft;
}

const draftChanges = new Notifications();
export function notifyDraftPathsChanged() {
  draftChanges.publish();
}

export function removeDraftBackup(key: string, expected?: string) {
  if (expected !== undefined && localStorage.getItem(key) !== expected) return;
  localStorage.removeItem(key);
  notifyDraftPathsChanged();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith('studio-draft:')) notifyDraftPathsChanged();
  });
}

export function useBrowserDraftPaths(owner: string, threadsOnly: boolean) {
  const revision = useSyncExternalStore(draftChanges.subscribe, () => owner ? draftChanges.version() : 0);
  return useMemo(() => {
    const paths = new Set<string>();
    if (!owner) return paths;
    const prefix = 'studio-draft:' + owner + ':';
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(prefix)) continue;
        const path = key.slice(prefix.length);
        if (threadsOnly) {
          if (!path.startsWith('content/threads/')) continue;
          try {
            readDraftBackup(localStorage.getItem(key) || '');
          } catch {
            // Do not advertise a broken backup or hide other readable drafts.
            continue;
          }
        }
        paths.add(path);
      }
    } catch {
      // Storage can be disabled. Keep the workspace list available.
    }
    return paths;
  }, [owner, threadsOnly, revision]);
}
