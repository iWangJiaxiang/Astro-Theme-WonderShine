import type { DataRecord, Site } from './types';

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

// Rendering a page and choosing its HTTP response must agree on which trackers can run.
export function umamiTracker(settings: DataRecord | undefined, scope: 'page' | 'shortlink') {
  if (settings?.enable !== true) return;
  const src = text(settings.js);
  const shortLinkId = scope === 'shortlink' ? text(settings.shortlink_id) : '';
  const website = shortLinkId || text(settings.id);
  if (!src || !website) return;
  return {
    src, website,
    host: text(settings.remote_url) || undefined,
    domains: text(settings.domain) || undefined,
    outbound: settings.track_external_link === true,
  };
}

export function shortLinkTracking(site: Site) {
  if (site.data.shortlinks?.track_opens !== true) return;
  return shortLinkTrackers(site.config.extra?.site?.analytics);
}

export function shortLinkTrackers(analytics: DataRecord | undefined) {
  const { umami, custom } = analytics ?? {};
  const tracker = umamiTracker(umami, 'shortlink');
  const script = custom?.enable === true && custom.shortlinks === true ? text(custom.script) : '';
  if (!tracker && !script) return;
  return { umami: tracker, script };
}
