import type MarkdownIt from 'markdown-it';
import { createMarkdownParser, assignMarkdownHeadings } from './markdown-base';
import { legacyHeadingIds } from './alias-redirect';
import { escapeHtml } from './escape-html';
import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';
import { subscriptionMarkup } from './subscription';
import {highlightCode} from './code-highlight';
import {responsiveImage, responsiveSizes, contentImageSizes} from './image-assets';
import { full as emoji } from 'markdown-it-emoji';
import { split as unicodeWords } from 'unicode-default-word-boundary';
import Token from 'markdown-it/lib/token.mjs';
import type { DataRecord, Document, TocEntry } from './types';

export interface MarkdownContext {
  root?: string;
  wechatPage?: string;
  document: Pick<Document, 'path' | 'relativePath' | 'lang' | 'layout'> & { aliases?: string[] };
  config: DataRecord;
  documentsBySource: Map<string, Pick<Document, 'path'>>;
  insertAnchorLinks?: string;
  referencedSources?: Set<string>;
}

export { escapeHtml } from './escape-html';

function decode(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

/** Preserve root/external URLs and resolve content references before relative assets. */
export function resolveContentUrl(value: string, context: MarkdownContext): string {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/|\/|#)/i.test(value)) return value;
  const [pathname] = value.split(/[?#]/, 1);
  const source = decode(pathname);
  if (source.startsWith('@/')) {
    const relativePath = source.slice(2).replace(/^content\//, '');
    const document = context.documentsBySource.get(relativePath);
    if (!document) throw new Error(`Unknown content reference ${value} in ${context.document.relativePath}`);
    context.referencedSources?.add(relativePath);
    return document.path + value.slice(pathname.length);
  }
  const url = new URL(value, `https://content.invalid${context.document.path}`);
  return url.pathname + url.search + url.hash;
}

function shortcodeArguments(source: string): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  const pattern = /([\w-]+)\s*=\s*("(?:\\.|[^"\\])*"|'[^']*'|true|false|-?\d+(?:\.\d+)?)(?:\s*,\s*|\s*$)/gy;
  let offset = 0;
  while (offset < source.length) {
    while (/\s/.test(source[offset] || '')) offset++;
    if (offset >= source.length) break;
    pattern.lastIndex = offset;
    const match = pattern.exec(source);
    if (!match) throw new Error(`Invalid shortcode arguments: ${source}`);
    const raw = match[2];
    result[match[1]] = raw.startsWith('"') ? JSON.parse(raw) : raw.startsWith("'") ? raw.slice(1, -1) : raw === 'true' ? true : raw === 'false' ? false : Number(raw);
    offset = pattern.lastIndex;
  }
  return result;
}

function imageMarkup(args: Record<string, string | number | boolean>, context: MarkdownContext): string {
  if (typeof args.img_name !== 'string' || !args.img_name) throw new Error('image shortcode requires img_name');
  const requestedWidth = typeof args.width === 'number' && args.width > 0 ? args.width : 1000;
  const original = resolveContentUrl(args.img_name, context);
  const image = context.root ? responsiveImage({root:context.root,config:context.config},original,requestedWidth) : undefined;
  const width = Math.min(requestedWidth, image?.width || requestedWidth);
  const src = escapeHtml(original);
  const alt = escapeHtml(String(args.alt || ''));
  const sizes = responsiveSizes(contentImageSizes(width));
  const dimensions = image?.width && image.height ? ` width="${width}" height="${Math.round(width * image.height / image.width)}"` : '';
  const sources = imageSources(image, sizes);
  const srcset = image?.webpSrcset ? ` srcset="${escapeHtml(image.webpSrcset)}" sizes="${escapeHtml(sizes)}"` : '';
  return `<picture class="progressive-picture loaded" style="max-width:${width}px;height:auto;" alt="${alt}" src="${src}" data-original="${src}">${sources}<img class="progressive-content loaded no-lightbox" alt="${alt}"${dimensions} loading="lazy" decoding="async" src="${escapeHtml(image?.src||original)}"${srcset} data-original="${src}"></picture>`;
}

function imageSources(image: ReturnType<typeof responsiveImage> | undefined, sizes: string): string {
  if (!image) return '';
  return [['avif', image.avifSrcset], ['webp', image.webpSrcset]]
    .filter(([, srcset]) => srcset)
    .map(([format, srcset]) => `<source type="image/${format}" srcset="${escapeHtml(srcset!)}" sizes="${escapeHtml(sizes)}">`).join('');
}

/** Match Zola's raw-Markdown Unicode word count, excluding triple-backtick code. */
export function readingAnalytics(body: string): { wordCount: number; readingTime: number } {
  // Zola v0.20: components/content/src/utils.rs::get_reading_analytics.
  const wordCount = body.split('```').reduce((count, segment, index) => index % 2 ? count :
    count + unicodeWords(segment).filter(word => /[\p{Alphabetic}\p{Number}]/u.test(word)).length, 0);
  return { wordCount, readingTime: Math.ceil(wordCount / 200) };
}

function excerptMarker(node: DefaultTreeAdapterMap['node']): DefaultTreeAdapterMap['node'] | undefined {
  if ('data' in node && node.nodeName === '#comment' && /^\s*more\s*$/.test(node.data)) return node;
  if ('tagName' in node && node.tagName === 'span' && node.attrs.some(attr => attr.name === 'id' && attr.value === 'continue-reading')) return node;
  if ('childNodes' in node) {
    for (const child of node.childNodes) {
      const marker = excerptMarker(child);
      if (marker) return marker;
    }
  }
}

// Markdown and pasted HTML both need a scrollable table before any scripts run.
// Keep the original markup, including code examples and user-authored attributes.
function wrapTables(html: string, language: string) {
  if (!/<table[\s>]/i.test(html)) return html;
  const label = language.startsWith('zh') ? '表格' : 'Table';
  const parts: string[] = [];
  let cursor = 0;
  function visit(parent: DefaultTreeAdapterMap['parentNode']) {
    for (const child of parent.childNodes) {
      if (!('tagName' in child)) continue;
      const classes = child.attrs.find(attribute => attribute.name === 'class')?.value.split(/\s+/);
      if (classes?.includes('highlight') || classes?.includes('table-wrap')) continue;
      if (child.tagName !== 'table') {
        visit(child);
        continue;
      }
      const location = child.sourceCodeLocation;
      if (!location || location.startOffset < cursor) continue;
      parts.push(html.slice(cursor, location.startOffset));
      parts.push(`<div class="table-wrap" role="region" aria-label="${label}" tabindex="0">`);
      parts.push(html.slice(location.startOffset, location.endOffset), '</div>');
      cursor = location.endOffset;
    }
  }
  visit(parseFragment(html, { sourceCodeLocationInfo: true }));
  parts.push(html.slice(cursor));
  return parts.join('');
}

function markdownExcerpt(html: string): { html: string; excerpt?: string } {
  if (!/<!--\s*more\s*-->|continue-reading/.test(html)) return { html };
  const marker = excerptMarker(parseFragment(html, { sourceCodeLocationInfo: true }));
  if (!marker?.sourceCodeLocation) return { html };
  const location = marker.sourceCodeLocation;
  const before = html.slice(0, location.startOffset);
  // The marker can occur inside emphasis, a paragraph or a list.
  return {
    html: marker.nodeName === '#comment' ? before + '<span id="continue-reading"></span>' + html.slice(location.endOffset) : html,
    excerpt: serialize(parseFragment(before)).trim(),
  };
}

export function renderMarkdown(body: string, context: MarkdownContext) {
  const settings = context.config.markdown || {};
  const siteUrl = URL.parse(context.config.base_url || 'https://content.invalid');
  const md = createMarkdownParser(Boolean(settings.smart_punctuation));
  if (settings.render_emoji) md.use(emoji as unknown as (markdown: MarkdownIt) => void);
  const subscriptionPage = context.document.layout === 'subscribe';
  let placedSubscriptions = false;
  // Count only parsed shortcodes. Code examples must not suppress the automatic list.
  function renderShortcode(call: RegExpExecArray) {
    const args = shortcodeArguments(call[2]);
    if (call[1] === 'image') return imageMarkup(args, context);
    if (subscriptionPage && placedSubscriptions) return '';
    placedSubscriptions = true;
    return subscriptionMarkup(context);
  }

  md.block.ruler.before('paragraph', 'site_shortcode_block', (state, startLine, _endLine, silent) => {
    const line = state.src.slice(state.bMarks[startLine] + state.tShift[startLine], state.eMarks[startLine]);
    const call = /^\{\{\s*([a-z_]\w*)\(([^]*?)\)\s*\}\}\s*$/i.exec(line);
    if (!call || !['image', 'subscribe_list'].includes(call[1])) return false;
    if (!silent) {
      const token = state.push('html_block', '', 0);
      token.content = renderShortcode(call) + '\n';
      token.map = [startLine, startLine + 1];
      state.line = startLine + 1;
    }
    return true;
  });
  // Parse only recognized shortcode calls in normal text. Code spans/fences remain literal.
  md.inline.ruler.before('text', 'site_shortcode', (state, silent) => {
    if (state.src.slice(state.pos, state.pos + 2) !== '{{') return false;
    const call = /^\{\{\s*([a-z_]\w*)\(([^]*?)\)\s*\}\}/i.exec(state.src.slice(state.pos));
    if (!call || !['image', 'subscribe_list'].includes(call[1])) return false;
    if (!silent) {
      const token = state.push('html_inline', '', 0);
      token.content = renderShortcode(call);
    }
    state.pos += call[0].length;
    return true;
  });
  const imageRule = md.renderer.rules.image!;
  md.renderer.rules.image = (tokens, index, options, env, renderer) => {
    const token = tokens[index];
    const original = resolveContentUrl(token.attrGet('src') || '', context);
    const image = context.root ? responsiveImage({root:context.root,config:context.config},original) : undefined;
    const lazy = settings.lazy_async_image !== false;
    const sizes = responsiveSizes(contentImageSizes(image?.width ? Math.min(image.width, 960) : 960), lazy ? 'lazy' : 'eager');
    token.attrSet('src', image?.src || original);
    token.attrSet('data-original', original);
    if (image?.width && image.height) { token.attrSet('width', String(image.width)); token.attrSet('height', String(image.height)); }
    if (image?.webpSrcset) { token.attrSet('srcset', image.webpSrcset); token.attrSet('sizes', sizes); }
    if (lazy) { token.attrSet('loading', 'lazy'); token.attrSet('decoding', 'async'); }
    const sources = imageSources(image, sizes);
    if (sources) token.attrJoin('class', 'no-lightbox');
    const rendered = imageRule(tokens, index, options, env, renderer);
    return sources ? `<picture class="responsive-image" style="display:contents" data-original="${escapeHtml(original)}" data-caption="${escapeHtml(token.attrGet('alt') || '')}">${sources}${rendered}</picture>` : rendered;
  };
  md.renderer.rules.link_open = (tokens, index, options, _env, renderer) => {
    const token = tokens[index];
    const href = resolveContentUrl(token.attrGet('href') || '', context);
    token.attrSet('href', href);
    const external = /^(https?:)?\/\//i.test(href) && URL.parse(href, siteUrl?.href)?.origin !== siteUrl?.origin;
    if (external) {
      const rel: string[] = [];
      if (settings.external_links_target_blank) { token.attrSet('target', '_blank'); rel.push('noopener'); }
      if (settings.external_links_no_follow) rel.push('nofollow');
      if (settings.external_links_no_referrer) rel.push('noreferrer');
      if (rel.length) token.attrSet('rel', rel.join(' '));
    }
    return renderer.renderToken(tokens, index, options);
  };
  md.renderer.rules.fence = (tokens, index) => {
    const token = tokens[index];
    const language = token.info.trim().split(/[ ,\t]+/)[0] || '';
    const attributes = language ? ` class="language-${escapeHtml(language)}" data-lang="${escapeHtml(language)}"` : '';
    const highlighted = context.config.extra?.code?.enable ? highlightCode(token.content, language) : escapeHtml(token.content);
    return `<pre${attributes}><code${attributes}>${highlighted}</code></pre>\n`;
  };
  const environment = {};
  const tokens = md.parse(body, environment);
  const toc: TocEntry[] = [];
  const parents: TocEntry[] = [];
  const legacyIds = legacyHeadingIds(context.config, context.document);
  const { headings, usedIds } = assignMarkdownHeadings(tokens, legacyIds);
  for (const { heading, inline, title, id } of headings) {
    const entry: TocEntry = { id, title, level: Number(heading.tag.slice(1)), permalink: `${context.document.path}#${id}`, children: [] };
    while (parents.length && parents[parents.length - 1].level >= entry.level) parents.pop();
    if (parents.length) parents[parents.length - 1].children.push(entry); else toc.push(entry);
    parents.push(entry);
    if (context.insertAnchorLinks === 'heading') {
      const start = new Token('link_open', 'a', 1);
      start.attrs = [['class', 'heading-anchor'], ['href', `#${id}`], ['aria-label', `Anchor link for: ${id}`]];
      const end = new Token('link_close', 'a', -1);
      const children = inline.children || [];
      const containsLink = children.some(token =>
        token.type === 'link_open' || token.type === 'footnote_ref' ||
        (token.type === 'html_inline' && /<a(?:\s|>)/i.test(token.content))
      );
      if (containsLink) {
        const marker = new Token('text', '', 0);
        marker.content = ' #';
        inline.children = [...children, start, marker, end];
      } else {
        inline.children = [start, ...children, end];
      }
    }
  }
  md.renderer.rules.heading_open = (headingTokens, index, options, _env, renderer) => {
    const current = headingTokens[index].attrGet('id') || '';
    let anchors = '';
    for (const legacy of legacyIds.get(current) ?? []) {
      if (usedIds.has(legacy)) continue;
      usedIds.add(legacy);
      // Article anchors already share the fixed header's scroll margin.
      anchors += `<span id="${escapeHtml(legacy)}" class="legacy-anchor" aria-hidden="true" style="display:block;height:0;overflow:hidden"></span>`;
    }
    // Keep aliases inside headings so they do not interrupt adjacent margin collapse.
    return renderer.renderToken(headingTokens, index, options) + anchors;
  };
  const html = md.renderer.render(tokens, md.options, environment);
  const rendered = markdownExcerpt(wrapTables(html, context.document.lang));
  if (subscriptionPage && !placedSubscriptions) {
    rendered.html = subscriptionMarkup(context) + rendered.html;
  }
  return { ...rendered, toc, ...readingAnalytics(body) };
}
