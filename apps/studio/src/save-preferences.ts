import { useSyncExternalStore } from 'react';
import { Notifications } from './notifications';
const changes = new Notifications();
export const subscribeSaving = changes.subscribe;
export function useSaving() {
  useSyncExternalStore(changes.subscribe, changes.version);
}
import type { SaveCapabilities, SaveMode } from '../shared/save';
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
export function nonDraftStatusLabel(isThread: boolean): '可发布' | '上线待确认' {
  const { modes, workspaceCanSync } = saveContext.value;
  return isThread && modes.includes('local') && !workspaceCanSync ? '可发布' : '上线待确认';
}

export const saveModeLabel: Record<SaveMode, string> = {
  local: '本地保存',
  branch: 'Git 分支保存',
  remote: '远端保存',
};
