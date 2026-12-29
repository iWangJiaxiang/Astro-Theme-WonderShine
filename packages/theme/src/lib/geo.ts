import { featuredDocument } from '../components/home/data';
import { hasStaticFile } from './content';
import { limitFeedText } from './feed-config';
import { excerptText } from './feeds';
import { markdownBody, markdownDestination, markdownLink, markdownText, snippetHtml } from './geo-markdown';
import { ardManifestPath, geoIndexes, markdownPath } from './geo-paths';
import { aiTranslationLabel, languageName, localizeConfig, localizeData, t } from './locale';
import { byDate } from './queries';
import { canIndex } from './robots';
import { pageRoutes } from './route-index';
import { archiveRoot, type Route } from './routes';
import { authorBio, indexableLink, pageMetadata, siteAuthor, siteDescription } from './seo';
import { geoSelection, orderedSocialLinks, socialProfileUrl } from './social';
import type { DataRecord, Document, Site } from './types';

interface Entry {
  document: Document;
  title: string;
  description: string;
  canonical: string;
  markdown: string;
  text: string;
  fullText: string;
}

const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' });

function directorySummary(description: string): string {
  const text = description.replace(/\s+/g, ' ').trim();
  const excerpt = limitFeedText(text, 160);
  if (excerpt === text) return text;

  // Segment the original text so a clipped final sentence never looks complete.
  let end = 0;
  for (const { segment, index } of sentences.segment(text)) {
    if (index + segment.trimEnd().length > excerpt.length) break;
    end = index + segment.trimEnd().length;
  }
  if (end) return text.slice(0, end);
  const clippedWord = /[\p{Script=Latin}\d]$/u.test(excerpt) && /[\p{Script=Latin}\d]/u.test(text[excerpt.length]);
  const boundary = clippedWord ? excerpt.lastIndexOf(' ') : -1;
  return (boundary > 0 ? excerpt.slice(0, boundary) : excerpt).trimEnd() + '…';
}

function renderEntry(site: Site, route: Route, config: DataRecord): Entry | undefined {
  const { document, lang } = route;
  const markdown = markdownPath(site, route);
  if (!document || !markdown) return;

  const html = snippetHtml(document.html);
  const excerpt = document.excerpt && snippetHtml(document.excerpt);
  const visible = html === document.html && excerpt === document.excerpt ? document : { ...document, html, excerpt };
  const { heading, authors, canonical, references, description } = pageMetadata(site, { ...route, document: visible }, config);
  const translate = (key: string) => t(key, lang, site);
  const lines = ['- ' + markdownLink(translate('geo_source'), canonical)];
  if (authors.length) lines.push('- ' + translate('geo_author') + ' ' + markdownText(authors.join(', ')));
  if (document.extra.reprint_url) {
    const original = markdownDestination(site, document.extra.reprint_url, canonical);
    const label = translate('reprint');
    lines.push('- ' + (original ? markdownLink(label, original) : label));
  }
  if (document.extra.ai_translation) {
    lines.push('- ' + markdownText(aiTranslationLabel(document, lang, site).text));
  }
  if (document.date) lines.push('- ' + translate('geo_published') + ' ' + document.date);
  if (document.updated) lines.push('- ' + translate('updated') + ' ' + document.updated);
  if (document.description) lines.push('', '> ' + markdownText(document.description));
  const body = markdownBody(site, html, canonical);
  const sources = references.map(reference => {
    const href = new URL(reference.url, canonical).href;
    return '- ' + markdownLink(markdownText(reference.title), href);
  });
  function formatEntry(prefix: string, content: string) {
    const parts = [prefix + ' ' + markdownText(heading), lines.join('\n')];
    if (content) parts.push(content);
    if (sources.length) parts.push(prefix + '# ' + translate('references'), sources.join('\n'));
    return parts.join('\n\n');
  }
  return {
    document: visible, title: heading, description, canonical, markdown,
    text: formatEntry('#', body.single) + '\n',
    fullText: formatEntry('##', body.full),
  };
}

function selectedArticles(site: Site, lang: string, entries: Entry[]) {
  const articles = entries.filter(({ document }) =>
    document.kind === 'article' || document.layout === 'collection-content'
  );
  const byPath = new Map(articles.map(entry => [entry.document.url, entry]));
  const selected = new Set<Entry>();
  const data = localizeData(site, lang);
  const sources = Array.isArray(data.geo?.recommend_posts) ? data.geo.recommend_posts : data.post?.recommend_posts;
  for (const source of Array.isArray(sources) ? sources : []) {
    const document = featuredDocument(site, source, lang);
    const entry = document && byPath.get(document.url);
    if (entry) selected.add(entry);
  }
  for (const article of articles) selected.add(article);
  return [...selected].slice(0, 6);
}

export function geoFiles(site: Site): Map<string, string> {
  const files = new Map<string, string>();
  const indexes = geoIndexes(site);
  if (!indexes.length) return files;

  // Keep authored files in the normal static asset or bundle pipeline.
  const assets = new Set(site.assets.map(asset => asset.path));
  function addFile(url: string, contents: string) {
    if (assets.has(url) || hasStaticFile(site.root, url)) return;
    files.set(url, contents);
  }

  const pages = pageRoutes(site).filter(route => canIndex(site, route));
  const absolute = (path: string) => new URL(path, site.config.base_url).href;
  const manifest = ardManifestPath(site);
  const publisher = new URL(site.config.base_url).hostname;
  const resources = [];

  for (const { lang, home, index, full } of indexes) {
    const config = localizeConfig(site, lang);
    const translate = (key: string) => t(key, lang, site);
    const link = (title: string, path: string) => markdownLink(markdownText(title), absolute(path));
    const siteName = String(config.title || '').trim() || String(config.author || '').trim() || 'WonderShine';
    const intro = ['# ' + markdownText(siteName)];
    const description = siteDescription(site, lang, config);
    if (description) intro.push('> ' + markdownText(description));
    const author = siteAuthor(site, lang, config);
    const { directory, includeProfiles } = geoSelection(config, lang);
    const showSocial = config.extra.geo?.show_social_links;
    const socialLinks = new Map<string, string>();
    if (author) {
      const name = author.alternateName ? author.name + ' (' + author.alternateName + ')' : author.name;
      const identity = author.url ? link(name, author.url) : markdownText(name);
      const byline = [translate('geo_author'), identity];
      if (includeProfiles && showSocial === undefined) {
        for (const url of author.sameAs ?? []) byline.push(link(new URL(url).hostname, url));
      }
      intro.push(byline.join(' '));
      const bio = authorBio(config);
      if (bio) intro.push(translate('geo_bio') + ' ' + markdownText(bio));
    }
    if (showSocial === true) {
      const selected = directory ? orderedSocialLinks(directory, 'geo') : [];
      for (const item of selected) {
        const url = socialProfileUrl(item.url);
        if (!url || !indexableLink(site, url) || socialLinks.has(url.href)) continue;
        socialLinks.set(url.href, item.name.trim() || url.hostname);
      }
      if (includeProfiles) {
        for (const url of author?.sameAs ?? []) socialLinks.set(url, new URL(url).hostname);
      }
      if (socialLinks.size) {
        const items = Array.from(socialLinks, ([url, name]) => '- ' + link(name, url));
        intro.push('**' + translate('geo_social') + '**', items.join('\n'));
      }
    }
    const theme = markdownLink('WonderShine', 'https://github.com/iWangJiaxiang/WonderShine');
    const footer = translate('geo_stack').replace('{theme}', theme);

    // Each inline resource is a localized directory of the same public
    // files listed below. No article bodies or unpublished routes go here.
    if (manifest) {
      resources.push({
        identifier: `urn:air:${publisher}:blog:${lang}`,
        displayName: `${siteName} - ${translate('geo_index')} (${languageName(lang, site)})`,
        description,
        type: 'application/json',
        data: {
          language: lang,
          index: index && absolute(index),
          fullText: full && absolute(full),
          sitemap: absolute('/sitemap.xml'),
        },
        representativeQueries: ['geo_find_content', 'geo_find_text'].map(key =>
          translate(key).replace('{site}', () => siteName)
        ),
      });
    }

    const localized = pages.filter(route => route.lang === lang && route.path === route.document?.url);
    // CollectionPage lists child sections. Count only canonical, indexable children in this language.
    const collectionParents = new Set(localized
      .filter(route => route.document?.kind === 'section')
      .map(route => route.document?.parent));
    const archive = archiveRoot(localized, lang, home + 'archives/');
    const navigation: string[] = [];
    const entries: Entry[] = [];
    for (const route of localized) {
      if (route.path === home) {
        navigation.unshift('- ' + link(translate('ui_home'), home));
      } else if (route === archive) {
        navigation.push('- ' + link(translate('archives'), route.path));
      } else if (route.type === 'about') {
        navigation.push('- ' + link(translate('about'), route.path));
      } else if (route.type === 'collection-list' && route.document && collectionParents.has(route.document.relativePath)) {
        navigation.push('- ' + link(route.title.trim() || translate('collections'), route.path));
      } else if (['topics', 'threads', 'timeline'].includes(route.type)) {
        navigation.push('- ' + link(t(route.type, lang, site, 'activity'), route.path));
      }

      const entry = renderEntry(site, route, config);
      if (entry) {
        addFile(entry.markdown, entry.text);
        entries.push(entry);
      }
    }

    entries.sort((left, right) => byDate(left.document, right.document));
    const introduction = intro.join('\n\n');
    navigation.push('- ' + link(translate('geo_sitemap'), '/sitemap.xml'));
    if (full) {
      addFile(full, [introduction, ...entries.map(entry => entry.fullText), footer].join('\n\n---\n\n') + '\n');
      navigation.push('- ' + link(translate('geo_full'), full));
    }
    if (!index) continue;
    const lines = [introduction, '', '## ' + translate('geo_navigation'), '', ...navigation];
    const selection = selectedArticles(site, lang, entries);
    if (selection.length) {
      lines.push('', '## ' + translate('geo_selection'), '');
      for (const article of selection) {
        const source = link(article.title, article.canonical);
        const markdown = link('Markdown', article.markdown);
        const description = article.document.description || excerptText(article.document) || article.description;
        const summary = markdownText(directorySummary(description));
        lines.push('- ' + source + ' (' + markdown + ') — ' + summary);
      }
    }
    const translations: string[] = [];
    for (const other of indexes) {
      if (other.lang === lang || !other.index) continue;
      translations.push('- ' + link(languageName(other.lang, site), other.index));
    }
    if (translations.length) {
      lines.push('', '## ' + translate('language'), '', ...translations);
    }
    lines.push('', '---', '', footer);
    addFile(index, lines.join('\n') + '\n');
  }
  if (manifest) {
    addFile(manifest, JSON.stringify({ specVersion: '0.9', entries: resources }, null, 2) + '\n');
  }
  return files;
}
