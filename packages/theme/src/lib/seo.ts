import { dateTitle } from './date-display';
import { limitThreadText } from './feed-config';
import { excerptText } from './feeds';
import { languageDestinations, localeHome, t, taxonomyUrl } from './locale';
import { pageAt, pageRoutes } from './route-index';
import { articleReferences, cover, documentAuthors, taxonomyName } from './queries';
import { canIndex } from './robots';
import { hasLocalProfiles, socialDirectory, socialProfileUrl } from './social';
import { pagePath, type Route } from './routes';
import type { DataRecord, Site } from './types';

function indexablePath(site: Site, path: string) {
  const target = pageAt(site, path);
  return Boolean(target && canIndex(site, target));
}

// A pasted absolute URL can point back to a page excluded from indexing.
// Resolve the HTML and Markdown filenames against the same page policy.
export function indexableLink(site: Site, url: URL): boolean {
  if (url.origin !== new URL(site.config.base_url).origin) return true;
  const path = url.pathname;
  const target = pageAt(site, path);
  if (target) return canIndex(site, target);
  const directory = path.replace(/\/index\.(?:html|md)$/, '/');
  if (directory !== path) return indexablePath(site, directory);
  // Standalone files such as images and PDFs have no page route.
  return /\.[^/]+$/.test(path);
}

export function searchAlternates(site: Site, route: Route) {
  const links: { code: string; href: string }[] = [];
  const { lang, document, taxonomy, term, page = 1 } = route;
  for (const destination of languageDestinations(site, lang, document, route.path)) {
    const { code } = destination;
    let path = destination.alternate ? destination.url : undefined;
    // Taxonomy pages have no source document. Match the term ID and the target's pagination.
    if (taxonomy) {
      const base = taxonomyUrl(site, code, taxonomy, term);
      const listing = base && pageAt(site, base);
      if (!listing || listing.lang !== code || listing.term !== term || page > (listing.pages ?? 1)) continue;
      path = pagePath(listing.path, page, listing.paginatePath ?? 'page');
    }
    if (path && indexablePath(site, path)) {
      links.push({ code, href: new URL(path, site.config.base_url).href });
    }
  }
  const defaultPage = links.find(link => link.code === site.defaultLanguage);
  if (defaultPage && links.length > 1) links.push({ code: 'x-default', href: defaultPage.href });
  return links;
}

export function siteDescription(site: Site, lang: string, config: DataRecord): string {
  const seo = lang === site.defaultLanguage ? config.extra.site.seo : site.config.extra?.locale?.[lang]?.site?.seo;
  if (typeof seo === 'string' && seo) return seo;
  return typeof config.description === 'string' ? config.description : '';
}

// Missing keeps the old about-page fallback. An explicit empty string hides it.
export function authorBio(config: DataRecord): string | undefined {
  const value = config.extra.site.author?.bio;
  if (typeof value === 'string') return value.trim().replace(/\s+/g, ' ');
}

// The author has one identity across languages. Only link the profile if its
// localized page is public and indexable, even when it has a custom path.
export function siteAuthor(site: Site, lang: string, config: DataRecord) {
  const name = typeof config.author === 'string' ? config.author.trim() : '';
  if (!name) return;
  const settings = config.extra.site.author ?? {};
  const alias = typeof settings.alternate_name === 'string' ? settings.alternate_name.trim() : '';
  const profile = pageRoutes(site).find(route => route.lang === lang && route.type === 'about' && canIndex(site, route));
  const profiles = new Set<string>();
  const directory = hasLocalProfiles(config, lang) ? undefined : socialDirectory(config);
  const accounts = directory
    ? directory.links.filter(link => link?.author_profile === true).map(link => link.url)
    : Array.isArray(settings.same_as) ? settings.same_as : [];
  for (const value of accounts) {
    const url = socialProfileUrl(value);
    if (url && indexableLink(site, url)) profiles.add(url.href);
  }
  return {
    '@type': 'Person',
    '@id': new URL('/#person', site.config.base_url).href,
    name,
    alternateName: alias && alias !== name ? alias : undefined,
    url: profile && new URL(profile.path, site.config.base_url).href,
    sameAs: profiles.size ? [...profiles] : undefined,
  };
}

export function pageMetadata(site: Site, route: Route, config: DataRecord, descriptionOverride?: string) {
  const { document, type, lang, path, page = 1 } = route;
  const absolute = (url: string) => new URL(url, config.base_url).href;
  const canonical = absolute(path);
  const home = localeHome(lang, site);
  const homeListing = type === 'index' && (route.base ?? path) === home;
  const isHome = homeListing && page === 1;
  const isArticle = type === 'post' || type === 'collection-content';
  const isThread = type === 'thread';
  const isPosting = isArticle || isThread;
  const siteSettings = config.extra.site;

  const references = isThread && document
    ? articleReferences(site, document, lang).filter(reference =>
        indexableLink(site, new URL(reference.url, canonical))
      )
    : [];
  let description = descriptionOverride || document?.description || '';
  if (!description && document && (isPosting || type === 'topic')) {
    const text = excerptText(document) || references[0]?.title || '';
    // Bound generated snippets by grapheme count, including for English and emoji.
    description = limitThreadText(text, 160, '');
  }

  let title = route.title.trim();
  if (homeListing) {
    title = siteSettings.title_index || config.title;
  } else if (type === 'taxonomy-list' && title === route.taxonomy) {
    title = t(title, lang, site);
  } else if (isThread && !title) {
    const fallback = [t('thread', lang, site, 'activity'), dateTitle(document?.date, config.timezone)];
    title = description ? limitThreadText(description, 60, '') : fallback.filter(Boolean).join(' — ');
  }
  title ||= config.title;
  const view = route.activityViews?.find(item => item.base === route.base);
  const qualifiers: string[] = [];
  if (view && view.kind !== 'all') qualifiers.push(t(view.kind, lang, site, 'activity'));
  if (page > 1) qualifiers.push(t('page_number', lang, site).replace('{number}', String(page)));
  const heading = [title, ...qualifiers].join(' — ');
  const pageTitle = homeListing || title === config.title ? heading : heading + ' | ' + config.title;

  const listing = route.items !== undefined || (type.startsWith('collection-') && !isArticle);
  if (!description && listing && !isHome) {
    const examples: string[] = [];
    // The taxonomy root lists terms, not posts.
    if (type !== 'taxonomy-list') {
      for (const item of route.items ?? []) {
        if (item.title && indexablePath(site, item.url)) examples.push(item.title);
        if (examples.length === 3) break;
      }
    }
    description = limitThreadText([heading, ...examples].join(' — '), 160, '');
  }
  description ||= siteDescription(site, lang, config) || heading;

  const imagePath = document && cover(document, site, isArticle || type === 'collection-detail');
  const image = absolute(imagePath || siteSettings.logo);
  const authors: string[] = document && (isPosting || type === 'collection-detail')
    ? documentAuthors(document, document.extra.reprint_url ? undefined : config.author)
    : [config.author].filter(Boolean);
  const tags = (document?.taxonomies.tags ?? []).map(term => taxonomyName(site, 'tags', term, lang));
  const categories = (document?.taxonomies.categories ?? []).map(term => taxonomyName(site, 'categories', term, lang));

  return {
    canonical, pageTitle, heading, description, image, authors,
    isPosting, tags, categories, listing, references,
  };
}

export function structuredDataForPage(site: Site, route: Route, config: DataRecord, metadata: ReturnType<typeof pageMetadata>) {
  const { type, document, lang } = route;
  const { canonical, heading, description, image, authors, isPosting, tags, categories, listing, references } = metadata;
  const home = localeHome(lang, site);
  const absolute = (url: string) => new URL(url, config.base_url).href;
  const siteSettings = config.extra.site;

  const website = {
    '@type': 'WebSite',
    '@id': absolute(home) + '#website',
    url: absolute(home),
    name: config.title,
    inLanguage: lang,
  };
  const webPage = {
    '@context': 'https://schema.org',
    '@id': canonical,
    '@type': listing ? 'CollectionPage' : 'WebPage',
    name: heading,
    url: canonical,
    description,
    image,
    inLanguage: lang,
    isPartOf: indexablePath(site, home) ? website : undefined,
  };
  const author = (isPosting || type === 'about' || type === 'collection-detail') && !document?.extra.reprint_url
    ? siteAuthor(site, lang, config)
    : undefined;
  const byline = authors.map(name => author && name.trim() === author.name ? author : { '@type': 'Person', name });
  if (isPosting && document) {
    return {
      ...webPage,
      '@id': canonical + '#posting',
      '@type': type === 'thread' ? 'SocialMediaPosting' : type === 'post' ? 'BlogPosting' : 'Article',
      mainEntityOfPage: canonical,
      headline: heading,
      datePublished: document.date,
      dateModified: document.updated || document.date,
      author: byline.length ? byline : undefined,
      publisher: {
        '@type': 'Organization',
        name: config.title,
        logo: { '@type': 'ImageObject', url: absolute(siteSettings.logo) },
      },
      wordCount: document.wordCount || undefined,
      keywords: tags.length ? tags : undefined,
      articleSection: categories.length ? categories : undefined,
      citation: references.length ? references.map(reference => absolute(reference.url)) : undefined,
    };
  }
  if (type === 'about' && author) {
    return {
      ...webPage,
      '@type': 'ProfilePage',
      dateCreated: document?.date,
      dateModified: document?.updated,
      mainEntity: {
        ...author,
        description: (authorBio(config) ?? config.description) || undefined,
        image: absolute(siteSettings.author.avatar || siteSettings.logo),
      },
    };
  }
  if (type === 'collection-detail' && document) {
    return {
      ...webPage,
      datePublished: document.date,
      dateModified: document.updated,
      author: byline.length ? byline : undefined,
    };
  }
  return webPage;
}
