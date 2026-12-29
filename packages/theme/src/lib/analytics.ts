import type { DataRecord, Site } from './types';
import { trackingScript } from './tracking-script.js';

// Site settings validate and normalize the snippet before rendering.
export function customAnalyticsScript(custom: DataRecord | undefined, scope: 'page' | 'shortlink') {
  if (custom?.enable !== true || typeof custom.script !== 'string') return;
  if (scope === 'shortlink' && custom.shortlinks !== true) return;
  return custom.script.trim() || undefined;
}

// Studio reads raw TOML. A malformed or empty script should not look ready in the short link form.
export function shortLinkScriptReady(custom: unknown) {
  if (!custom || typeof custom !== 'object') return false;
  const script = customAnalyticsScript(custom, 'shortlink');
  if (!script) return false;
  try {
    return Boolean(trackingScript(script));
  } catch {
    return false;
  }
}

// A redirect and its HTML fallback must agree on whether to wait for a script.
export function shortLinkTracking(site: Site) {
  if (site.data.shortlinks?.track_opens !== true) return;
  return customAnalyticsScript(site.config.extra?.site?.analytics?.custom, 'shortlink');
}
