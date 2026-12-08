import { signal } from '@preact/signals-react';

const webKey = 'studio.debug.enabled';
export const debugEnabled = signal(false);
export const debugBusy = signal(false);
export const debugError = signal('');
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
  debugBusy.value = true;
  try {
    file = nativeFile ? await nativeFile : undefined;
    debugEnabled.value = file ? await file.exists() : localStorage.getItem(webKey) === '1';
    if (!file) window.addEventListener('storage', event => {
      if (event.key === webKey || event.key === null) debugEnabled.value = event.newValue === '1';
    });
  } catch {
    debugError.value = '无法读取调试设置';
    return;
  } finally {
    debugBusy.value = false;
  }
  debugLog('studio.start');
}

export async function setDebugEnabled(enabled: boolean) {
  if (debugBusy.value) return;
  debugBusy.value = true;
  debugError.value = '';
  try {
    await writes;
    if (nativeDebug && !file) {
      debugError.value = '无法读取调试设置';
      return;
    }
    if (file) {
      if (enabled) await file.append(lineFor('debug.enabled'));
      else await file.remove();
    } else {
      if (enabled) localStorage.setItem(webKey, '1');
      else localStorage.removeItem(webKey);
    }
    debugEnabled.value = enabled;
    if (!file && enabled) console.info('[Studio]', lineFor('debug.enabled'));
  } catch { debugError.value = enabled ? '无法开启调试日志' : '无法清理调试日志，请重试'; }
  finally { debugBusy.value = false; }
}

type DebugEvent = 'debug.enabled' | 'studio.start' | 'studio.api' | 'studio.reauthenticate' | 'git.credential' | 'oauth.refresh' | 'oauth.response' | 'oauth.grant';
type Fields = {
  operation?: string; provider?: string; status?: number; reason?: string;
  hasRefreshToken?: boolean; hasClientId?: boolean; hasExpiry?: boolean; refreshExpired?: boolean;
  accessRemainingSeconds?: number; refreshRemainingSeconds?: number;
};
function lineFor(event: DebugEvent, fields?: Fields) {
  return JSON.stringify({ time: new Date().toISOString(), event, ...fields }) + '\n';
}

export function debugLog(event: DebugEvent, fields?: Fields) {
  if (!debugEnabled.peek() || debugBusy.peek()) return;
  const line = lineFor(event, fields);
  if (!file) { console.info('[Studio]', line.trimEnd()); return; }
  const target = file;
  writes = writes.then(() => target.append(line)).catch(() => { debugError.value = '无法写入调试日志'; });
}

export async function readDebugLog() {
  await writes;
  return debugEnabled.peek() && file ? file.read() : '';
}
