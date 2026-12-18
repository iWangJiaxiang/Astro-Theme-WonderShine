import type { PublicationReceipt } from '../shared/publication';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { saveContext } from './save-preferences';
import { Notifications } from './notifications';

const changed = new Notifications();
const receipts = new Map<string, PublicationReceipt>();
const keyFor = (scope: string) => 'studio.last-publication:' + scope;

export function rememberPublication(scope: string, receipt: PublicationReceipt) {
  receipts.set(scope, receipt);
  try {
    localStorage.setItem(keyFor(scope), JSON.stringify(receipt));
  } catch {
    /* Current session only. */
  }
  changed.publish();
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

// Public, anonymous verification only. A 200, a redirect or an old page cannot confirm publication.
export function usePublication(path?: string) {
  const scope = saveContext.value.threadOwner;
  useSyncExternalStore(changed.subscribe, changed.version);
  const [attempt, setAttempt] = useState(0);
  const [verified, setVerified] = useState('');
  const receipt = latest(scope);
  const check = () => setAttempt((previous) => previous + 1);
  const fingerprint = receipt?.fingerprint ?? '';
  const url = receipt?.url ?? '';
  const visible = receipt && (path === undefined || receipt.path === path);
  let safe = false;
  if (visible && url && /^[a-f0-9]{64}$/.test(fingerprint ?? '')) {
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
  useEffect(() => {
    if (!safe || !url) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const delays = [5000, 15000, 30000, 60000];
    async function verify(address: string) {
      try {
        const options: RequestInit = {
          credentials: 'omit',
          redirect: 'error',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]),
        };
        const response =
          '__TAURI_INTERNALS__' in window
            ? await (
                await import('@tauri-apps/plugin-http')
              ).fetch(address, { ...options, maxRedirections: 0 })
            : await fetch(address, options);
        if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
          const html = await response.text();
          const match = html.match(/<div\b[^>]*\sdata-ws-publication=["']?([a-f0-9]{64})\b/i);
          if (!abort.signal.aborted && match?.[1] === fingerprint) {
            setVerified(address + fingerprint);
            return;
          }
        }
      } catch {
        /* Offline, old themes and cross-origin restrictions leave the status unknown. */
      }
      const delay = delays.shift();
      if (!abort.signal.aborted && delay) timer = setTimeout(() => void verify(address), delay);
    }
    setVerified('');
    void verify(url);
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [attempt, safe, url, fingerprint, scope]);
  if (!visible) return null;
  return { receipt, url: safe ? url : '', live: safe && verified === url + fingerprint, check };
}
