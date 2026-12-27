import { featuredDocument } from '../components/home/data';
import { hasStaticFile } from './content';
import { limitThreadText } from './feed-config';
import { markdownBody, markdownDestination, markdownLink, markdownText, snippetHtml } from './geo-markdown';
import { ardManifestPath, geoIndexes, markdownPath } from './geo-paths';
import { aiTranslationLabel, languageName, localizeConfig, localizeData, t } from './locale';
import { byDate } from './queries';
import { canIndex } from './robots';
import { pageRoutes } from './route-index';
import { archiveRoot, type Route } from './routes';
import { pageMetadata, siteDescription } from './seo';
import type { DataRecord, Document, Site } from './types';

interface Entry {
  document: Document;
  title: string;
  description: string;
  canonical: string;
  markdown: string;
  text: string;
}

function renderEntry(site: Site, route: Route, config: DataRecord): Entry | undefined {
  const { document, lang } = route;
  const markdown = markdownPath(site, route);
  if (!document || !markdown) return;

  const html = snippetHtml(document.html);
  const excerpt = document.excerpt && snippetHtml(document.excerpt);
  const source = html === document.html && excerpt === document.excerpt
    ? route
    : { ...route, document: { ...document, html, excerpt } };
  const { heading, authors, canonical, references, description } = pageMetadata(site, source, config);
  const translate = (key: string) => t(key, lang, site);
  const lines = ['# ' + markdownText(heading), '', '- ' + markdownLink(translate('geo_source'), canonical)];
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
  if (body) lines.push('', body);
  if (references.length) {
    lines.push('', '## ' + translate('references'), '');
    for (const reference of references) {
      const href = new URL(reference.url, canonical).href;
      lines.push('- ' + markdownLink(markdownText(reference.title), href));
    }
  }
  const text = lines.join('\n').trimEnd() + '\n';
  return { document, title: heading, description, canonical, markdown, text };
}

function selectedArticles(site: Site, lang: string, entries: Entry[]) {
  const articles = entries.filter(({ document }) =>
    document.kind === 'article' || document.layout === 'collection-content'
  );
  const byPath = new Map(articles.map(entry => [entry.document.url, entry]));
  const selected = new Set<Entry>();
  const sources = localizeData(site, lang).post?.recommend_posts;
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
    if (config.author) intro.push(translate('geo_author') + ' ' + markdownText(config.author));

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
    const archive = archiveRoot(localized, lang, home + 'archives/');
    const navigation: string[] = [];
    const entries: Entry[] = [];
    for (const route of localized) {
      if (route.path === home) {
        navigation.unshift('- ' + link(translate('ui_home'), home));
      } else if (route === archive) {
        navigation.push('- ' + link(translate('archives'), route.path));
      } else if (route.type === 'about' || route.type === 'collection-list') {
        const label = translate(route.type === 'about' ? 'about' : 'collections');
        navigation.push('- ' + link(label, route.path));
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
      addFile(full, [introduction, ...entries.map(entry => entry.text.trimEnd())].join('\n\n---\n\n') + '\n');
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
        const summary = markdownText(limitThreadText(article.description, 160, ''));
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
    addFile(index, lines.join('\n') + '\n');
  }
  if (manifest) {
    addFile(manifest, JSON.stringify({ specVersion: '0.9', entries: resources }, null, 2) + '\n');
  }
  return files;
}
