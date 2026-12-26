import type { Site } from './types';
import { pageRoutes } from './route-index';
import { xml } from './feeds';
import { canIndex } from './robots';

export function renderSitemap(site: Site) {
  const urls = pageRoutes(site).filter(route => canIndex(site, route)).map(route => {
    const location = new URL(route.path, site.config.base_url).href;
    const updated = route.document?.updated ?? (route.items ? undefined : route.document?.date);
    const lastModified = updated ? `<lastmod>${xml(updated)}</lastmod>` : '';
    return `<url><loc>${xml(location)}</loc>${lastModified}</url>`;
  });
  return `<?xml version="1.0" encoding="utf-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`;
}
