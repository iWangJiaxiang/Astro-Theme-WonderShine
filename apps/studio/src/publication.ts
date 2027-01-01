import type { PublicationReceipt } from '../shared/publication';
import { useEffect, useSyncExternalStore } from 'react';
import { apiTransportGeneration, identityEpoch, subscribeConnection } from './api';
import { saveContext, subscribeSaving } from './save-preferences';
import { Notifications } from './notifications';

const changed = new Notifications();
const receipts = new Map<string, PublicationReceipt>();
const keyFor = (scope: string) => 'studio.last-publication:' + scope;

// The dashboard, list and editor all show the same last receipt. Keep one check
// across route changes, never a persisted "live" flag.
let verification: {
  key: string;
  controller: AbortController;
  live: boolean;
  retryAfter: number;
} | undefined;

function invalidate() {
  verification?.controller.abort();
  verification = undefined;
  changed.publish();
}

function context() {
  const { threadOwner, siteAddress } = saveContext.value;
  return JSON.stringify([identityEpoch.value, apiTransportGeneration.value, threadOwner, siteAddress]);
}

let currentContext = context();
function updateContext() {
  const next = context();
  if (next === currentContext) return;
  currentContext = next;
  invalidate();
}
subscribeConnection(updateContext);
subscribeSaving(updateContext);

export function rememberPublication(scope: string, receipt: PublicationReceipt) {
  receipts.set(scope, receipt);
  try {
    localStorage.setItem(keyFor(scope), JSON.stringify(receipt));
  } catch {
    /* Current session only. */
  }
  if (scope === saveContext.value.threadOwner) invalidate();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    const prefix = keyFor('');
    if (event.key === null) receipts.clear();
    else if (event.key.startsWith(prefix)) receipts.delete(event.key.slice(prefix.length));
    else return;
    if (!event.key || event.key === keyFor(saveContext.value.threadOwner)) invalidate();
  });
}

function latest(scope: string) {
  try {
    return (
      receipts.get(scope) ??
      (JSON.parse(localStorage.getItem(keyFor(scope)) || 'null') as PublicationReceipt | null)
    );
  } catch {
    return null;
  }
}

export function forgetPublication(scope: string, paths: string[]) {
  const receipt = latest(scope);
  if (!receipt || !paths.includes(receipt.path)) return;
  receipts.delete(scope);
  try {
    const stored = JSON.parse(localStorage.getItem(keyFor(scope)) || 'null');
    if (stored && paths.includes(stored.path)) localStorage.removeItem(keyFor(scope));
  } catch {
    /* Storage failure must not turn a successful write into an error. */
  }
  if (scope === saveContext.value.threadOwner) invalidate();
}

// Public, anonymous verification only. A 200, a redirect or an old page cannot confirm publication.
async function matchesPublication(url: string, fingerprint: string, signal: AbortSignal) {
  try {
    const options: RequestInit = {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    };
    const response =
      '__TAURI_INTERNALS__' in window
        ? await (
            await import('@tauri-apps/plugin-http')
          ).fetch(url, { ...options, maxRedirections: 0 })
        : await fetch(url, options);
    if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
      const html = await response.text();
      const match = html.match(/<div\b[^>]*\sdata-ws-publication=["']?([a-f0-9]{64})\b/i);
      return match?.[1] === fingerprint;
    }
  } catch {
    /* Offline, old themes and cross-origin restrictions leave the status unknown. */
  }
  return false;
}

function checkPublication(key: string, url: string, fingerprint: string, manual = false) {
  // Reuse an in-flight check or a recent result. On a later visit, refresh
  // the same receipt in the background without first downgrading its status.
  const previous = verification?.key === key ? verification : undefined;
  if (!manual && previous && Date.now() < previous.retryAfter) return;
  verification?.controller.abort();
  const controller = new AbortController();
  const check = { key, controller, live: previous?.live ?? false, retryAfter: Infinity };
  verification = check;
  const delays = [5000, 15000, 30000, 60000];
  let timer: ReturnType<typeof setTimeout>;
  controller.signal.addEventListener('abort', () => clearTimeout(timer));

  async function verify() {
    const live = await matchesPublication(url, fingerprint, controller.signal);
    if (verification !== check) return;
    const delay = !live && delays.shift();
    if (delay) timer = setTimeout(verify, delay);
    else check.retryAfter = Date.now() + 60000;
    if (check.live !== live) {
      check.live = live;
      changed.publish();
    }
  }
  void verify();
}

export function usePublication(path?: string) {
  const revision = useSyncExternalStore(changed.subscribe, changed.version);
  const receipt = latest(saveContext.value.threadOwner);
  const fingerprint = receipt?.fingerprint ?? '';
  const url = receipt?.url ?? '';
  const visible = receipt && (path === undefined || receipt.path === path);
  let safe = false;
  if (visible && url && /^[a-f0-9]{64}$/.test(fingerprint)) {
    try {
      const address = new URL(url);
      safe =
        ['http:', 'https:'].includes(address.protocol) &&
        !address.username &&
        !address.password &&
        address.origin === new URL(saveContext.value.siteAddress).origin;
    } catch {
      /* A legacy workspace may not specify an absolute URL. */
    }
  }
  const key = safe ? JSON.stringify([currentContext, receipt?.path, url, fingerprint, receipt?.commit]) : '';
  const live = verification?.key === key && verification.live;
  useEffect(() => {
    if (key) checkPublication(key, url, fingerprint);
  }, [key, url, fingerprint, revision]);
  if (!visible) return null;
  function check() {
    if (key) checkPublication(key, url, fingerprint, true);
  }
  return { receipt, receiptKey: key, url: safe ? url : '', live, check };
}
