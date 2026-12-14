import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { sitePaths, type SiteOptions } from './build.js';
import { outputFiles } from './links.js';

interface SiteOutput {
  baseUrl: string;
  pages: { path: string; redirect?: string; indexable: boolean }[];
  feeds: { path: string; kind: string }[];
  assets: string[];
}

export interface CheckResult {
  pages: number;
  feeds: number;
  assets: number;
  errors: string[];
}

export async function check(options: SiteOptions = {}): Promise<CheckResult> {
  const { contentRoot, outDir, requireSite } = sitePaths(options);
  const entry = requireSite.resolve('@wondershine/theme/site');
  const theme = await import(pathToFileURL(entry).href);
  const site: SiteOutput = await theme.siteOutput(contentRoot);
  const base = new URL(site.baseUrl);
  const output = outputFiles(outDir, base);
  const errors: string[] = [];

  // Derive every localized listing, redirect and detail page from the installed theme.
  for (const route of site.pages) {
    const file = await output.locate(route.path);
    if (!file) {
      errors.push(`${route.path}: missing HTML in ${outDir}`);
      continue;
    }
    const page = await output.readPage(file);
    if (!page.title) errors.push(`${route.path}: missing title`);
    const canonical = new URL(route.redirect ?? route.path, base).href;
    if (page.canonicals.length !== 1 || page.canonicals[0] !== canonical) {
      errors.push(`${route.path}: expected one canonical link to ${canonical}`);
    }
    if (!route.redirect) {
      if (page.navigation !== 1) errors.push(`${route.path}: expected one navigation`);
      if (page.main !== 1) errors.push(`${route.path}: expected one main element`);
    }
    for (const target of await output.brokenLinks(page.links, route.path)) {
      errors.push(`${route.path} -> ${target}`);
    }
  }

  for (const pathname of ['/404.html', '/robots.txt']) {
    if (!await output.locate(pathname)) errors.push(`${pathname}: missing static output`);
  }

  for (const asset of site.assets) {
    if (!await output.locate(asset)) errors.push(`${asset}: missing content asset`);
  }

  for (const feed of site.feeds) {
    const file = await output.locate(feed.path);
    const xml = file ? await readFile(file, 'utf8') : '';
    const tag = feed.kind === 'atom' ? 'feed' : 'rss';
    if (!xml.includes('<' + tag + ' ') || !xml.trimEnd().endsWith('</' + tag + '>')) {
      errors.push(`${feed.path}: missing or invalid ${tag} feed`);
    }
  }

  const sitemapFile = await output.locate('/sitemap.xml');
  const sitemap = sitemapFile ? await readFile(sitemapFile, 'utf8') : '';
  if (!sitemap.includes('<urlset ') || !sitemap.trimEnd().endsWith('</urlset>')) {
    errors.push('/sitemap.xml: missing or invalid sitemap');
  } else {
    const locations = new Set(Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g), match => match[1]));
    for (const route of site.pages) {
      const location = new URL(route.path, base).href.replaceAll('&', '&amp;').replaceAll("'", '&apos;');
      if (route.indexable !== locations.has(location)) {
        errors.push(`/sitemap.xml: ${route.indexable ? 'missing' : 'unexpected'} ${route.path}`);
      }
    }
  }

  return { pages: site.pages.length, feeds: site.feeds.length, assets: site.assets.length, errors };
}
