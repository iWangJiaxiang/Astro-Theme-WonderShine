import { useSyncExternalStore } from 'react';
import { Notifications } from './notifications';
const changes = new Notifications();
export const subscribeSaving = changes.subscribe;
export function useSaving() {
  useSyncExternalStore(changes.subscribe, changes.version);
}
import type { SaveCapabilities, SaveMode } from '../shared/save';
import type { Identity, SaveResult } from '../shared/types';

// Use the existing account and workspace scoped draft key. A previous branch
// must never be mistaken for a copy of a different revision of the same file.
export function branchForRevision(draftKey: string, revision: string) {
  try {
    const receipt = JSON.parse(sessionStorage.getItem('studio-branch:' + draftKey) || 'null');
    if (receipt?.revision === revision && typeof receipt.branch === 'string') return receipt.branch;
  } catch {
    // The current document remains usable without tab storage.
  }
  return '';
}

export function rememberBranch(draftKey: string, result: SaveResult) {
  if (!result.branch || result.branchPending) return;
  try {
    const receipt = { revision: result.revision, branch: result.branch };
    sessionStorage.setItem('studio-branch:' + draftKey, JSON.stringify(receipt));
  } catch {
    // Storage availability cannot change the outcome of a completed save.
  }
}

// Native workspaces already have distinct identity IDs. A Web login may be
// reused after an administrator changes the checkout behind the same origin.
export function documentOwner(identity: Pick<Identity, 'method' | 'id'>) {
  const login = identity.method + ':' + identity.id;
  const { scope, threadOwner } = saveContext.value;
  if (!scope.startsWith(identity.id + ':') || scope === identity.id + ':' + identity.id) return login;
  const expected = JSON.stringify([login, scope.slice(identity.id.length + 1)]);
  return threadOwner === expected ? expected : login;
}
export const saveContext = {
  value: {
    scope: '',
    threadOwner: '',
    siteAddress: '',
    workspaceCanSync: false,
    modes: ['local'] as SaveMode[],
    defaultMode: 'local' as SaveMode,
  },
};
const key = (scope: string) => 'studio.save-default.v1:' + scope;
export function configureSaving(scope: string, capabilities: SaveCapabilities, workspaceCanSync = false, siteAddress = '', threadOwner = '') {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(key(scope));
  } catch {
    /* Preferences remain optional. */
  }
  const modes = capabilities.modes;
  saveContext.value = {
    scope,
    threadOwner,
    siteAddress,
    workspaceCanSync,
    modes,
    defaultMode: modes.includes(saved as SaveMode) ? (saved as SaveMode) : modes[0],
  };
  changes.publish();
}
export function rememberSaveMode(mode: SaveMode): boolean {
  if (!saveContext.value.modes.includes(mode)) return false;
  try {
    localStorage.setItem(key(saveContext.value.scope), mode);
  } catch {
    return false;
  }
  saveContext.value = { ...saveContext.value, defaultMode: mode };
  changes.publish();
  return true;
}
export function nonDraftStatusLabel(): '可发布' | '已发布' {
  // Sync capability alone does not tell us whether a local file was pushed.
  return saveContext.value.modes.includes('local') ? '可发布' : '已发布';
}

export const saveModeLabel: Record<SaveMode, string> = {
  local: '本地保存',
  branch: 'Git 分支保存',
  remote: '远端保存',
};
