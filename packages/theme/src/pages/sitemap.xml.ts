import { loadPageSite } from '../lib/page-site';
import { renderSitemap } from '../lib/sitemap';

export async function GET() {
  const site = await loadPageSite();
  return new Response(renderSitemap(site), { headers: { 'Content-Type': 'application/xml' } });
}
