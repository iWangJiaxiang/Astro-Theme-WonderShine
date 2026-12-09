import { archiveMonth } from './date-display';
import type { Document, Site } from './types';
import { normalizeLayout, paginationSize } from './content';
import { articles, descendants, isPublic, threads, groupTaxonomyDocuments, taxonomyDocuments, taxonomyName, taxonomySlug } from './queries';

export interface Route { path:string; lang:string; type:string; title:string; document?:Document; items?:Document[]; page?:number; pages?:number; base?:string; taxonomy?:string; term?:string; feedBase?:string; redirect?:string; }

export function routes(site: Site): Route[] {
  const result = new Map<string, Route>();
  const add = (route: Route) => {
    if (result.has(route.path)) throw new Error(`Duplicate route ${route.path}`);
    result.set(route.path, route);
  };
  const paginate = (route: Route, items: Document[], size: number, paginatePath = 'page') => {
    const pages = Math.max(1, Math.ceil(items.length / (size || items.length || 1)));
    for (let page = 1; page <= pages; page++) add({ ...route, path: page === 1 ? route.path : `${route.path}${paginatePath}/${page}/`, base: route.path, page, pages, items: size ? items.slice((page - 1) * size, page * size) : items });
    if (size) add({ ...route, path: `${route.path}${paginatePath}/1/`, redirect: route.path });
  };
  for (const document of [...site.sections, ...site.documents]) {
    if (!isPublic(document, site)) continue;
    const type = normalizeLayout(document.layout) || (document.kind === 'section' ? 'index' : document.kind === 'article' ? 'post' : document.kind);
    const route: Route = { path: document.url, lang: document.lang, type, title: document.title, document };
    const paginatePath = document.frontmatter.paginate_path || 'page';
    if (type === 'index') paginate(route, articles(site, document.lang), document.paginateBy || 8, paginatePath);
    else if (type === 'threads') paginate(route, threads(site, document.lang), document.paginateBy || 12, paginatePath);
    else if (type === 'archives' && document.paginateBy) paginate(route, articles(site, document.lang), document.paginateBy, paginatePath);
    else if (document.paginateBy) paginate(route, descendants(site, document), document.paginateBy, paginatePath);
    else add(route);
    for (const alias of document.aliases) if (alias !== document.url) add({ ...route, path: alias, redirect: document.url });
  }
  for (const lang of site.languages) {
    const prefix = lang === site.defaultLanguage ? '/' : `/${lang}/`;
    const taxonomyConfig = lang === site.defaultLanguage ? site.config.taxonomies : site.config.languages?.[lang]?.taxonomies;
    for (const taxonomy of taxonomyConfig || []) {
      const base = `${prefix}${taxonomy.name}/`;
      const size = paginationSize(taxonomy.paginate_by, base);
      const docs = taxonomyDocuments(site, lang, taxonomy.name);
      // Zola does not create a taxonomy root when that language has no terms.
      if (!docs.length) continue;
      add({ path: base, lang, type: 'taxonomy-list', taxonomy: taxonomy.name, title: taxonomy.display_name || taxonomy.name, items: docs });
      const groups = groupTaxonomyDocuments(docs, taxonomy.name);
      for (const term of [...groups.keys()].sort()) {
        const termPath = taxonomySlug(site, term);
        const termBase = `${base}${termPath}/`;
        paginate({ path: termBase, feedBase: taxonomy.feed ? termBase : undefined, lang, type: 'taxonomy', taxonomy: taxonomy.name, term, title: taxonomyName(site, taxonomy.name, term, lang) }, groups.get(term)!, size, taxonomy.paginate_path || 'page');
      }
    }
  }
  return [...result.values()];
}

export function archiveRoot(routes: Route[], lang: string, preferredPath: string) {
  let first: Route | undefined;
  for (const route of routes) {
    if (route.type !== 'archives' || route.lang !== lang || route.redirect || (route.page ?? 1) !== 1) continue;
    if (route.path === preferredPath) return route;
    first ??= route;
  }
  return first;
}

export function archiveYearLinks(routes: Route[], lang: string, archivePath: string, articles: Document[], timeZone?: string) {
  const root = archiveRoot(routes, lang, archivePath);
  const links = new Map<string, string>();
  if (!root) return links;
  for (const page of routes) {
    if (page.type !== 'archives' || page.redirect || page.document !== root.document) continue;
    for (const post of page.items ?? articles) {
      if (!post.date) continue;
      const year = archiveMonth(post.date, timeZone).split('-')[0];
      if (!links.has(year)) links.set(year, page.path + '#' + year);
    }
  }
  return links;
}
