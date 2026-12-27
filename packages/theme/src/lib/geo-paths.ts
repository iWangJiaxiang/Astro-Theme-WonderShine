import { localeHome } from './locale';
import { canIndex } from './robots';
import { pageAt, pageRoutes } from './route-index';
import type { Route } from './routes';
import type { Site } from './types';

export const ardPath = '/.well-known/ard.json';

export function geoEnabled(site: Site): boolean {
  // A new server can still be reading a revision published before GEO existed.
  if (site.publication) return site.publication.hasGeo === true;
  return site.config.extra?.geo?.enable !== false && site.config.extra?.robots?.allow !== false;
}

export function ardManifestPath(site: Site): string | undefined {
  // An older publication may have llms.txt but no discovery manifest.
  if (site.publication) return site.publication.ardManifest;
  if (!geoEnabled(site) || pageAt(site, ardPath)) return;
  // ARD identifiers require a domain as their publisher.
  if (/^[a-z0-9.-]+$/i.test(new URL(site.config.base_url).hostname)) return ardPath;
}

export function geoIndexPath(site: Site, lang: string): string | undefined {
  if (!geoEnabled(site)) return;
  const path = localeHome(lang, site) + 'llms.txt';
  if (!pageAt(site, path)) return path;
}

export function geoIndexes(site: Site) {
  if (!geoEnabled(site)) return [];
  const languages = new Set<string>();
  for (const route of pageRoutes(site)) {
    if (canIndex(site, route)) languages.add(route.lang);
  }
  return site.languages.filter(lang => languages.has(lang)).map(lang => {
    const home = localeHome(lang, site);
    const full = home + 'llms-full.txt';
    return { lang, home, index: geoIndexPath(site, lang), full: pageAt(site, full) ? undefined : full };
  });
}

// Only include layouts that actually display the authored body. A topic's
// filters and paginated views all share the same document.
const bodyLayouts = new Set([
  'post', 'thread', 'topic', 'page', 'empty', 'about', 'equipment', 'friends', 'subscribe',
  'collection-list', 'collection-category', 'collection-detail', 'collection-content',
]);

export function markdownPath(site: Site, route: Route): string | undefined {
  const document = route.document;
  if (!geoEnabled(site) || !document || route.path !== document.url || !canIndex(site, route)) return;
  if (!bodyLayouts.has(route.type)) return;
  if (!document.html.trim() && route.type !== 'thread') return;
  const path = route.path + 'index.md';
  if (!pageAt(site, path)) return path;
}
