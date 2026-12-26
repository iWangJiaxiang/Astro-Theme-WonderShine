import { readSiteIndex } from '../src/lib/content';
import { routes } from '../src/lib/routes';
import { feeds } from '../src/lib/feeds';
import { canIndex } from '../src/lib/robots';

// Keep the CLI independent of the theme's internal Document and Route types.
export async function siteOutput(root: string) {
  const { site } = await readSiteIndex({ root });
  const pages = routes(site).map(route => ({
    path: route.path,
    redirect: route.redirect,
    indexable: canIndex(site, route),
  }));
  return {
    baseUrl: String(site.config.base_url),
    pages,
    feeds: feeds(site).map(feed => ({ path: '/' + feed.path + '.xml', kind: feed.kind })),
    assets: site.assets.map(asset => asset.path),
  };
}
