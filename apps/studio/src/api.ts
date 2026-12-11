import { debugLog } from './debug-log';
import { StudioError } from '../core/errors';
import { batch, signal } from '@preact/signals-react';
import { ref, shallowRef, watch, type Ref } from './reactivity';
import { InflightQuery } from './inflight-query';
import { createSessionBoundary } from './session-boundary';
import { locale, type Message } from './i18n';
import type { MessageParams } from '../shared/i18n';
export const reauthentication = ref(false);
export class ApiError extends Error { constructor(message: string, public status: number, public params?: MessageParams) { super(message); } }
export type ApiTransport = (path: string, init: RequestInit) => Promise<Response>;
let transport: ApiTransport = (path, init) => fetch(`/api${path}`, init);
const failedRequests = new WeakMap<Error, string>();
const contentQueries = new InflightQuery();
let transportGeneration = 0;
let scopeGeneration = 0;
function invalidateSessionScope() {
  scopeGeneration++;
  contentQueries.invalidate();
}
const sessionBoundary = createSessionBoundary({ invalidate: invalidateSessionScope });
export const session = sessionBoundary.session;
export const authenticationEpoch: Readonly<Ref<number>> = Object.freeze({
  get value() { return sessionBoundary.authenticationEpoch; },
});
export const identityEpoch: Readonly<Ref<number>> = Object.freeze({
  get value() { return sessionBoundary.identityEpoch; },
});
const transportRevision = signal(0);
export const apiTransportGeneration: Readonly<Ref<number>> = Object.freeze({
  get value() { void transportRevision.value; return transportGeneration; },
});
watch(locale, () => {
  scopeGeneration++;
  contentQueries.invalidate();
});
export function setApiTransport(next?: ApiTransport) {
  if (transportGeneration === Number.MAX_SAFE_INTEGER) throw new Error('Transport generation exhausted');
  batch(() => {
    transport = next || ((path, init) => fetch(`/api${path}`, init));
    transportGeneration++;
    try {
      contentQueries.invalidate();
    } finally {
      // Invalidation/notification may reenter; publish only the latest authority.
      transportRevision.value = transportRevision.peek() + 1;
    }
  });
}
// A successful write can change the publish action on any Studio page.
export const workspaceWrite = shallowRef<{ path: string } | null>(null);
export const pendingMutations = ref(0);
let loggingOut = false;
let mutationsIdle = Promise.resolve();
let finishMutations: (() => void) | undefined;
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const mutation = method !== 'GET' && path !== '/workspace/check';
  const logout = path === '/auth/logout';
  if (loggingOut || (logout && pendingMutations.value > 0)) throw new ApiError('正在保存或生成译文，请稍候。', 409);
  if (logout) loggingOut = true;
  if (mutation) {
    if (pendingMutations.value === 0) mutationsIdle = new Promise(resolve => { finishMutations = resolve; });
    pendingMutations.value++;
    contentQueries.invalidate();
  }
  try {
    if (method === 'GET' && body === undefined && path.split('?')[0] === '/content') {
      const activeScope = scopeGeneration;
      const activeTransportGeneration = transportGeneration;
      const assertCurrent = () => {
        if (activeTransportGeneration !== transportGeneration || activeScope !== scopeGeneration || loggingOut) {
          throw new ApiError('连接已更换，请重试', 409);
        }
      };
      const query = new URLSearchParams(path.split('?')[1]);
      const refresh = query.getAll('refresh').includes('1');
      query.delete('refresh');
      query.sort();
      try {
        const result = await contentQueries.read<T>(query.toString(), async (signal, isCurrent) => {
          // Reads overlapping writes must observe the final mutation boundary.
          while (pendingMutations.value > 0) { await mutationsIdle; assertCurrent(); signal.throwIfAborted(); }
          assertCurrent();
          signal.throwIfAborted();
          // The helper retries obsolete work; do not issue a redundant read after a write.
          if (!isCurrent()) throw new Error('Content query superseded');
          // Keep this caller's original refresh=1 on every retry. The helper
          // must not satisfy a forced loader with an ordinary pending read.
          return request<T>(path, method, body, signal);
        }, { refresh, assertCurrent });
        assertCurrent();
        return result;
      } catch (error) {
        if (error instanceof Error && error.name === 'TimeoutError') throw new ApiError('连接超时，请重试。', 408);
        throw error;
      }
    }
    const result = await request<T>(path, method, body);
    const route = path.split('?')[0];
    if (mutation && (/^\/(document|settings|media|translation|theme-update)(?:\/|$)/.test(route)
      || /^\/workspace\/(publish|sync|discard|uncommit|merge|commit)$/.test(route))) {
      workspaceWrite.value = { path: route };
    }
    return result;
  } catch (error) {
    if (error instanceof Error) {
      // Only keep the API operation. Paths below a resource, query strings and bodies may contain user data.
      const route = path.split(/[?#]/, 1)[0];
      const match = /^\/(workspace\/(?:publish|commit|sync|review|discard)|[a-z-]+)(?:\/|$)/.exec(route);
      if (match) failedRequests.set(error, method + ' /' + match[1]);
    }
    throw error;
  } finally {
    if (mutation) {
      contentQueries.invalidate();
      pendingMutations.value--;
      if (pendingMutations.value === 0) { finishMutations?.(); finishMutations = undefined; }
    }
    if (logout) loggingOut = false;
  }
}
async function request<T>(path: string, method: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const route = path.split(/[?#]/, 1)[0];
  const operation = /^\/(auth\/(?:session|config|login|logout)|workspace\/(?:check|review|sync|publish|commit)|bootstrap|content|media|settings)(?:\/|$)/.exec(route)?.[1] ?? 'other';
  const binary = body instanceof Blob;
  let response: Response;
  const activeTransport = transport;
  const activeTransportGeneration = transportGeneration;
  const activeScope = scopeGeneration;
  const activeAuthenticationEpoch = authenticationEpoch.value;
  try { response = await activeTransport(path, { method, credentials: 'same-origin',
    ...(method === 'GET' ? { signal: signal || AbortSignal.timeout(60_000) } : {}),
    headers: { 'Accept-Language': locale.value, ...(body === undefined ? {} : { 'Content-Type': binary ? 'application/octet-stream' : 'application/json' }), ...(session.value ? { 'X-CSRF-Token': session.value.csrf } : {}) },
    body: body === undefined ? undefined : binary ? body : JSON.stringify(body) });
  } catch (error) {
    debugLog('studio.api', { operation, reason: 'transport_failure' });
    if (method !== 'GET') throw error;
    throw new ApiError(error instanceof Error && error.name === 'TimeoutError' ? '连接超时，请重试。' : '网络连接失败，请检查网络后重试。', 408);
  }
  debugLog('studio.api', { operation, status: response.status });
  signal?.throwIfAborted();
  if ((activeTransportGeneration !== transportGeneration || (method === 'GET' && activeScope !== scopeGeneration)) && path !== '/auth/logout') throw new ApiError('连接已更换，请重试', 409);
  const data = await response.json().catch(() => { throw new ApiError(response.status === 413 ? '文件超过服务器上传限制，请选择较小的图片' : '请求失败，请稍后再试', response.ok ? 502 : response.status); });
  signal?.throwIfAborted();
  if ((activeTransportGeneration !== transportGeneration || (method === 'GET' && activeScope !== scopeGeneration)) && path !== '/auth/logout') throw new ApiError('连接已更换，请重试', 409);
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login' && session.value && activeAuthenticationEpoch === authenticationEpoch.value && activeTransportGeneration === transportGeneration) {
      debugLog('studio.reauthenticate', { operation, status: 401 });
      reauthentication.value = true;
    }
    throw new ApiError(data.messageKey || data.error || '请求失败，请稍后再试', response.status, data.params);
  }
  return data as T;
}
export function errorMessage(error: unknown): Message {
  if (!(error instanceof Error)) return '操作失败';
  const apiError = error instanceof ApiError ? error : undefined;
  return { key: error.message || '操作失败', params: apiError?.params ?? (error instanceof StudioError ? error.params : undefined), diagnostic: {
    request: failedRequests.get(error), status: apiError?.status, type: apiError ? 'ApiError' : error.name, at: new Date().toISOString(),
  } };
}
