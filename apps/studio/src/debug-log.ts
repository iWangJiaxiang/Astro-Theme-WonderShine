import { useSyncExternalStore } from 'react';
import { Notifications } from './notifications';
const changes = new Notifications();
export function useDebugLog() {
  useSyncExternalStore(changes.subscribe, changes.version);
}

const webKey = 'studio.debug.enabled';
export const debugEnabled = { value: false };
export const debugBusy = { value: false };
export const debugError = { value: '' };
export const nativeDebug = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface DebugFile {
  exists(): Promise<boolean>;
  append(line: string): Promise<void>;
  remove(): Promise<void>;
  read(): Promise<string>;
}
let file: DebugFile | undefined;
let writes = Promise.resolve();

export async function initializeDebugLog(nativeFile?: DebugFile | Promise<DebugFile>) {
  {
    debugBusy.value = true;
    changes.publish();
  }
  try {
    file = nativeFile ? await nativeFile : undefined;
    {
      debugEnabled.value = file ? await file.exists() : localStorage.getItem(webKey) === '1';
      changes.publish();
    }
    if (!file)
      window.addEventListener('storage', (event) => {
        if (event.key === webKey || event.key === null) {
          debugEnabled.value = event.newValue === '1';
          changes.publish();
        }
      });
  } catch {
    {
      debugError.value = '无法读取调试设置';
      changes.publish();
    }
    return;
  } finally {
    {
      debugBusy.value = false;
      changes.publish();
    }
  }
  debugLog('studio.start');
}

export async function setDebugEnabled(enabled: boolean) {
  if (debugBusy.value) return;
  {
    debugBusy.value = true;
    changes.publish();
  }
  {
    debugError.value = '';
    changes.publish();
  }
  try {
    await writes;
    if (nativeDebug && !file) {
      {
        debugError.value = '无法读取调试设置';
        changes.publish();
      }
      return;
    }
    if (file) {
      if (enabled) await file.append(lineFor('debug.enabled'));
      else await file.remove();
    } else {
      if (enabled) localStorage.setItem(webKey, '1');
      else localStorage.removeItem(webKey);
    }
    {
      debugEnabled.value = enabled;
      changes.publish();
    }
    if (!file && enabled) console.info('[Studio]', lineFor('debug.enabled'));
  } catch {
    {
      debugError.value = enabled ? '无法开启调试日志' : '无法清理调试日志，请重试';
      changes.publish();
    }
  } finally {
    {
      debugBusy.value = false;
      changes.publish();
    }
  }
}

type DebugEvent =
  | 'debug.enabled'
  | 'studio.start'
  | 'studio.api'
  | 'studio.reauthenticate'
  | 'git.credential'
  | 'oauth.refresh'
  | 'oauth.response'
  | 'oauth.grant';
type Fields = {
  operation?: string;
  provider?: string;
  status?: number;
  reason?: string;
  hasRefreshToken?: boolean;
  hasClientId?: boolean;
  hasExpiry?: boolean;
  refreshExpired?: boolean;
  accessRemainingSeconds?: number;
  refreshRemainingSeconds?: number;
};
function lineFor(event: DebugEvent, fields?: Fields) {
  return JSON.stringify({ time: new Date().toISOString(), event, ...fields }) + '\n';
}

export function debugLog(event: DebugEvent, fields?: Fields) {
  if (!debugEnabled.value || debugBusy.value) return;
  const line = lineFor(event, fields);
  if (!file) {
    console.info('[Studio]', line.trimEnd());
    return;
  }
  const target = file;
  writes = writes
    .then(() => target.append(line))
    .catch(() => {
      {
        debugError.value = '无法写入调试日志';
        changes.publish();
      }
    });
}

export async function readDebugLog() {
  await writes;
  return debugEnabled.value && file ? file.read() : '';
}
