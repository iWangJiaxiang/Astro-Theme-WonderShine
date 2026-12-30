import type { ClientAiScope } from './client-ai';
import { debugLog } from './debug-log';
import { imageTimeoutMs, textTimeoutMs, withAiTimeout } from '../core/ai-timeout';
import { StudioError } from '../core/errors';
import { useSyncExternalStore } from 'react';
import { Notifications } from './notifications';
import { InflightQuery } from './inflight-query';
import { createSessionBoundary } from './session-boundary';
import { locale, subscribeLocale, type Message } from './i18n';
import type { MessageParams } from '../shared/i18n';
const apiChanges = new Notifications();
const challenge = new Notifications();
const connection = new Notifications();
const writes = new Notifications();
export const subscribeConnection = connection.subscribe;
export const subscribeChallenge = challenge.subscribe;
export const subscribeWrites = writes.subscribe;
export function useApiState() {
  useSyncExternalStore(apiChanges.subscribe, apiChanges.version);
}
let required = false;
export const reauthentication = {
  get value() {
    return required;
  },
  set value(next: boolean) {
    if (required === next) return;
    required = next;
    challenge.publish();
    apiChanges.publish();
  },
};
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public params?: MessageParams,
  ) {
    super(message);
  }
}
export type ApiTransport = (path: string, init: RequestInit) => Promise<Response>;
const webTransport: ApiTransport = (path, init) => fetch(`/api${path}`, init);
let transport: ApiTransport = webTransport;
const failedRequests = new WeakMap<Error, string>();
const contentQueries = new InflightQuery();
let transportGeneration = 0;
// Only a negotiated online Git service supports the combined dashboard.
export let hasGitDashboard = false;
let scopeGeneration = 0;
let clientAiScope: ClientAiScope | undefined;
let nativeAiTransport = false;
export function configureClientAi(saveScope: string, app: boolean) {
  const identity = session.value?.identity;
  clientAiScope = identity && !nativeAiTransport ? {
    app, account: JSON.stringify(['studio-ai', identity.method, identity.id, saveScope]),
  } : undefined;
}
function invalidateSessionScope() {
  clientAiScope = undefined;
  scopeGeneration++;
  contentQueries.invalidate();
}
const sessionBoundary = createSessionBoundary({ invalidate: invalidateSessionScope });
export const session = sessionBoundary.session;
export const subscribeSession = sessionBoundary.subscribe;
sessionBoundary.subscribe(() => {
  connection.publish();
  apiChanges.publish();
});
export function connectionTransaction<T>(action: () => T) {
  return apiChanges.transaction(() => connection.transaction(() => sessionBoundary.transaction(action)));
}
export const authenticationEpoch = Object.freeze({
  get value() {
    return sessionBoundary.authenticationEpoch;
  },
});
export const identityEpoch = Object.freeze({
  get value() {
    return sessionBoundary.identityEpoch;
  },
});

export const apiTransportGeneration = Object.freeze({
  get value() {
    return transportGeneration;
  },
});
subscribeLocale(() => {
  scopeGeneration++;
  contentQueries.invalidate();
});
export function setApiTransport(next?: ApiTransport, nativeAi = false) {
  if (transportGeneration === Number.MAX_SAFE_INTEGER) throw new Error('Transport generation exhausted');
  connectionTransaction(() => {
    transport = next || webTransport;
    transportGeneration++;
    clientAiScope = undefined;
    nativeAiTransport = nativeAi;
    hasGitDashboard = false;
    try {
      contentQueries.invalidate();
    } finally {
      // Invalidation/notification may reenter; publish only the latest authority.
      connection.publish();
      apiChanges.publish();
    }
  });
}
// A successful write can change the publish action on any Studio page.
export let workspaceWrite: { path: string } | null = null;
let pending = 0;
export const pendingMutations = Object.freeze({
  get value() {
    return pending;
  },
});
let loggingOut = false;
let mutationsIdle = Promise.resolve();
let finishMutations: (() => void) | undefined;
export async function api<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const mutation = method !== 'GET' && path !== '/workspace/check';
  const logout = path === '/auth/logout';
  if (loggingOut) throw new ApiError('正在退出登录，请稍候。', 409);
  if (logout && pendingMutations.value > 0) {
    throw new ApiError('正在处理，请稍候…', 409);
  }
  if (logout) loggingOut = true;
  if (mutation) {
    if (pendingMutations.value === 0)
      mutationsIdle = new Promise((resolve) => {
        finishMutations = resolve;
      });
    pending++;
    apiChanges.publish();
    contentQueries.invalidate();
  }
  try {
    const endpoint = path.split('?')[0];
    if (method === 'GET' && body === undefined && (endpoint === '/content' || endpoint === '/dashboard')) {
      const activeScope = scopeGeneration;
      const activeTransportGeneration = transportGeneration;
      const assertCurrent = () => {
        if (
          activeTransportGeneration !== transportGeneration ||
          activeScope !== scopeGeneration ||
          loggingOut
        ) {
          throw new ApiError('连接已更换，请重试', 409);
        }
      };
      const query = new URLSearchParams(path.split('?')[1]);
      const refresh = query.getAll('refresh').includes('1');
      query.delete('refresh');
      query.sort();
      try {
        const result = await contentQueries.read<T>(
          endpoint + '?' + query.toString(),
          async (signal, isCurrent) => {
            // Reads overlapping writes must observe the final mutation boundary.
            while (pendingMutations.value > 0) {
              await mutationsIdle;
              assertCurrent();
              signal.throwIfAborted();
            }
            assertCurrent();
            signal.throwIfAborted();
            // The helper retries obsolete work; do not issue a redundant read after a write.
            if (!isCurrent()) throw new Error('Content query superseded');
            // Keep this caller's original refresh=1 on every retry. The helper
            // must not satisfy a forced loader with an ordinary pending read.
            return request<T>(path, method, body, signal);
          },
          { refresh, assertCurrent },
        );
        assertCurrent();
        return result;
      } catch (error) {
        if (error instanceof Error && error.name === 'TimeoutError')
          throw new ApiError('连接超时，请重试。', 408);
        throw error;
      }
    }
    const send = (requestSignal?: AbortSignal) => dispatch<T>(path, method, body, requestSignal);
    let result: T;
    if (endpoint === '/translation/dependencies') {
      result = await withAiTimeout(60_000, send, signal, '连接超时，请重试。');
    } else if (endpoint === '/translation' || endpoint === '/ai/text' || endpoint === '/ai/image') {
      // Allow time for the Studio round trip and translation save beyond the provider deadline.
      const generationMs = endpoint === '/ai/image' ? imageTimeoutMs : textTimeoutMs;
      const message = endpoint === '/translation' ? '等待译文超时，请重新检查语言版本后再试。' : undefined;
      result = await withAiTimeout(generationMs + 30_000, send, signal, message);
    } else {
      result = await send(signal);
    }
    if (
      mutation &&
      (/^\/(document|thread|settings|media|translation|theme-update)(?:\/|$)/.test(endpoint) ||
        /^\/workspace\/(publish|sync|discard|uncommit|merge|commit)$/.test(endpoint))
    ) {
      workspaceWrite = { path: endpoint };
      writes.publish();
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
      pending--;
      apiChanges.publish();
      if (pendingMutations.value === 0) {
        finishMutations?.();
        finishMutations = undefined;
      }
    }
    if (logout) loggingOut = false;
  }
}
const clientAiRoutes = new Set([
  '/native-ai', '/native-ai?device=1', '/ai/config', '/translation/config', '/ai/text', '/ai/image', '/translation',
]);

async function dispatch<T>(path: string, method: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const scope = clientAiScope;
  if (path.split('?')[0] === '/native-ai' && !scope && !nativeAiTransport) {
    throw new ApiError('连接已更换，请重试', 409);
  }
  if (!scope || !clientAiRoutes.has(path)) {
    return request<T>(path, method, body, signal);
  }
  const generation = authenticationEpoch.value;
  const assertCurrent = () => {
    signal?.throwIfAborted();
    if (
      generation !== authenticationEpoch.value ||
      scope.account !== clientAiScope?.account ||
      reauthentication.value
    ) {
      throw new ApiError('连接已更换，请重试', 409);
    }
  };
  const { clientAiRequest } = await import('./client-ai');
  assertCurrent();
  const send = <Result>(route: string, verb: string, input?: unknown) => {
    assertCurrent();
    return request<Result>(route, verb, input, signal);
  };
  const result = await clientAiRequest(scope, path, method, body, send, assertCurrent, signal);
  assertCurrent();
  return result as T;
}
async function request<T>(path: string, method: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const route = path.split(/[?#]/, 1)[0];
  const operation =
    /^\/(auth\/(?:session|config|login|logout)|workspace\/(?:check|review|sync|publish|commit)|bootstrap|dashboard|content|media|settings)(?:\/|$)/.exec(
      route,
    )?.[1] ?? 'other';
  const binary = body instanceof Blob;
  let response: Response;
  const activeTransport = transport;
  const activeTransportGeneration = transportGeneration;
  const activeScope = scopeGeneration;
  const activeAuthenticationEpoch = authenticationEpoch.value;
  try {
    response = await activeTransport(path, {
      method,
      credentials: 'same-origin',
      signal: signal ?? (method === 'GET' ? AbortSignal.timeout(60_000) : undefined),
      headers: {
        'Accept-Language': locale.value,
        ...(body === undefined
          ? {}
          : { 'Content-Type': binary ? 'application/octet-stream' : 'application/json' }),
        ...(session.value ? { 'X-CSRF-Token': session.value.csrf } : {}),
      },
      body: body === undefined ? undefined : binary ? body : JSON.stringify(body),
    });
  } catch (error) {
    debugLog('studio.api', { operation, reason: 'transport_failure' });
    if (method !== 'GET' && activeTransport === webTransport && error instanceof TypeError) {
      // These POSTs only check the proposed changes. No write has been confirmed yet.
      if (method === 'POST' && (route === '/workspace/check' || route === '/media/references' ||
          route === '/media/optimize/review' || (route.startsWith('/workspace/') && route.endsWith('/review')))) {
        throw new ApiError('未能完成检查。请恢复连接后重新检查。', 408);
      }
      // A missing response does not tell us whether the write reached Studio.
      throw new ApiError('未收到服务器响应。请恢复连接，核对操作结果后再重试。', 408);
    }
    if (method !== 'GET' && (!signal || error instanceof ApiError || error instanceof StudioError)) throw error;
    throw new ApiError(
      error instanceof Error && error.name === 'TimeoutError'
        ? '连接超时，请重试。'
        : '网络连接失败，请检查网络后重试。',
      408,
    );
  }
  debugLog('studio.api', { operation, status: response.status });
  signal?.throwIfAborted();
  if (
    (activeTransportGeneration !== transportGeneration ||
      (method === 'GET' && activeScope !== scopeGeneration)) &&
    path !== '/auth/logout'
  )
    throw new ApiError('连接已更换，请重试', 409);
  const data = await response.json().catch(() => {
    throw new ApiError(
      response.status === 413 ? '文件超过服务器上传限制，请选择较小的图片' : '请求失败，请稍后再试',
      response.ok ? 502 : response.status,
    );
  });
  signal?.throwIfAborted();
  if (
    (activeTransportGeneration !== transportGeneration ||
      (method === 'GET' && activeScope !== scopeGeneration)) &&
    path !== '/auth/logout'
  )
    throw new ApiError('连接已更换，请重试', 409);
  if (!response.ok) {
    if (
      response.status === 401 &&
      path !== '/auth/login' &&
      session.value &&
      activeAuthenticationEpoch === authenticationEpoch.value &&
      activeTransportGeneration === transportGeneration
    ) {
      debugLog('studio.reauthenticate', { operation, status: 401 });
      reauthentication.value = true;
      // This request is never replayed automatically after the login dialog.
      throw new ApiError('登录过期中断了这次操作，请重新执行。', response.status);
    }
    throw new ApiError(data.messageKey || data.error || '请求失败，请稍后再试', response.status, data.params);
  }
  if (path === '/auth/session' || path === '/auth/login') {
    hasGitDashboard = response.headers.get('X-Studio-Dashboard') === '1';
  }
  return data as T;
}
export function isRevisionConflict(message: Message) {
  const key = typeof message === 'string' ? message : message.key;
  return key === '文件已更新，请重新加载并合并修改' || key === '文件在分支提交前已更新，请重新加载并合并修改';
}

export function errorMessage(error: unknown): Message {
  if (!(error instanceof Error)) return '操作失败';
  const apiError = error instanceof ApiError ? error : undefined;
  return {
    key: error.message || '操作失败',
    params: apiError?.params ?? (error instanceof StudioError ? error.params : undefined),
    diagnostic: {
      request: failedRequests.get(error),
      status: apiError?.status,
      type: apiError ? 'ApiError' : error.name,
      at: new Date().toISOString(),
    },
  };
}
