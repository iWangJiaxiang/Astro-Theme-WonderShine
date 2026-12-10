import { loadSite } from './content';
import { routes, type Route } from './routes';
import type { Site } from './types';

let snapshot: { buildId: string; site: Promise<Site> } | undefined;

export function loadPageSite(): Promise<Site> {
  const buildId = process.env.WONDERSHINE_BUILD_ID;
  if (!buildId) return loadSite();
  if (snapshot?.buildId === buildId) return snapshot.site;

  const site = loadSite().catch(error => {
    if (snapshot?.site === site) snapshot = undefined;
    throw error;
  });
  snapshot = { buildId, site };
  return site;
}

// Each page loader supplies a fresh site in dev and a shared snapshot in a build.
const routesBySite = new WeakMap<Site, Route[]>();

export function pageRoutes(site: Site): Route[] {
  const cached = routesBySite.get(site);
  if (cached) return cached;
  const result = routes(site);
  routesBySite.set(site, result);
  return result;
}

// Astro may supply an encoded pathname or omit the trailing slash in dev.
function routeKey(path: string) {
  return new URL(path, 'https://site.invalid').pathname.replace(/\/$/, '');
}

const pathsBySite = new WeakMap<Site, Map<string, Route>>();
export function pageAt(site: Site, path: string) {
  let paths = pathsBySite.get(site);
  if (!paths) {
    paths = new Map(pageRoutes(site).map(route => [routeKey(route.path), route]));
    pathsBySite.set(site, paths);
  }
  return paths.get(routeKey(path));
}
