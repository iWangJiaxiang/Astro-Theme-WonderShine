import { loadPageSite, pageRoutes } from '../lib/page-site';
import { xml } from '../lib/feeds';
import { canIndex } from '../lib/robots';

export async function GET() {
  const site = await loadPageSite();
  const urls = pageRoutes(site).filter(route => canIndex(site, route)).map(route => {
    const location = new URL(route.path, site.config.base_url).href;
    const updated = route.document?.updated ?? (route.items ? undefined : route.document?.date);
    const lastModified = updated ? `<lastmod>${xml(updated)}</lastmod>` : '';
    return `<url><loc>${xml(location)}</loc>${lastModified}</url>`;
  });
  const sitemap = `<?xml version="1.0" encoding="utf-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`;
  return new Response(sitemap, { headers: { 'Content-Type': 'application/xml' } });
}
