import { hasStaticFile, readSiteIndex } from '../src/lib/content';
import { pageRoutes } from '../src/lib/route-index';
import { feeds } from '../src/lib/feeds';
import { geoIndexes } from '../src/lib/geo-paths';
import { canIndex, renderRobots, robotsPaths } from '../src/lib/robots';

// Keep the CLI independent of the theme's internal Document and Route types.
export async function siteOutput(root: string) {
  const { site } = await readSiteIndex({ root });
  const routes = pageRoutes(site);
  const pages = routes.map(route => ({
    path: route.path,
    redirect: route.redirect,
    indexable: canIndex(site, route),
  }));
  const assets = site.assets.map(asset => asset.path);
  const rules = renderRobots(site, routes);
  const robots: Record<string, string | null> = {};
  for (const url of robotsPaths) {
    const custom = assets.includes(url) || hasStaticFile(site.root, url);
    robots[url] = custom ? null : rules;
  }
  return {
    baseUrl: String(site.config.base_url),
    pages,
    robots,
    geoIndexes: geoIndexes(site).flatMap(({ index, full }) => [index, full]).filter(path => path !== undefined),
    feeds: feeds(site).map(feed => ({ path: '/' + feed.path + '.xml', kind: feed.kind })),
    assets,
  };
}
