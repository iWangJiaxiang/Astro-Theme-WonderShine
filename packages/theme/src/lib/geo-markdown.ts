import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';
import { hiddenFromReader, readerText } from './feeds';
import { indexableLink } from './seo';
import type { Site } from './types';

// Apply snippet restrictions before deriving both the heading and the body.
// The original document remains available to the HTML and feed renderers.
export function snippetHtml(html: string): string {
  if (!/data-nosnippet/i.test(html)) return html;
  const fragment = parseFragment(html);
  function removeExcluded(parent: DefaultTreeAdapterMap['parentNode']) {
    parent.childNodes = parent.childNodes.filter(child => {
      if (!('tagName' in child)) return true;
      if (child.attrs.some(attribute => attribute.name === 'data-nosnippet')) return false;
      removeExcluded(child);
      return true;
    });
  }
  removeExcluded(fragment);
  return serialize(fragment);
}

export function markdownText(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/[\\`*[\]<>]/g, '\\$&');
}

export function markdownLink(label: string, href: string): string {
  const destination = href.replaceAll('(', '%28').replaceAll(')', '%29');
  return '[' + label + '](' + destination + ')';
}

function codeDelimiter(text: string, minimum: number): string {
  let length = minimum;
  for (const match of text.matchAll(/`+/g)) {
    length = Math.max(length, match[0].length + 1);
  }
  return '`'.repeat(length);
}

export function markdownDestination(site: Site, value: unknown, canonical: string): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return;
  const url = URL.parse(value, canonical);
  if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) return;
  if (indexableLink(site, url)) return url.href;
}

// Start with the rendered article, where shortcodes, content references and
// bundle images are resolved. Never serve a source file or its frontmatter.
export function markdownBody(site: Site, html: string, canonical: string) {
  const fragment = parseFragment(html);
  let topHeading = 7;
  function findHeadings(node: DefaultTreeAdapterMap['childNode']) {
    if (!('tagName' in node) || hiddenFromReader(node) || node.tagName === 'pre' || node.tagName === 'code') return;
    if (/^h[1-6]$/.test(node.tagName)) topHeading = Math.min(topHeading, Number(node.tagName[1]));
    node.childNodes.forEach(findHeadings);
  }
  fragment.childNodes.forEach(findHeadings);

  function render(node: DefaultTreeAdapterMap['childNode'], headingOffset: number): string {
    if ('value' in node) {
      if (node.value === '\n' && node.parentNode?.nodeName !== 'p') return '';
      return markdownText(node.value);
    }
    if (!('tagName' in node) || hiddenFromReader(node)) return '';
    const tag = node.tagName;
    const attributes = Object.fromEntries(node.attrs.map(attribute => [attribute.name, attribute.value]));
    if (tag === 'pre' || tag === 'code') {
      const code = node.childNodes.map(child => readerText(child)).join('');
      const delimiter = codeDelimiter(code, tag === 'pre' ? 3 : 1);
      if (tag === 'code') {
        const padding = code.startsWith('`') || code.endsWith('`') ? ' ' : '';
        return delimiter + padding + code + padding + delimiter;
      }
      const language = attributes['data-lang'] || '';
      return delimiter + language + '\n' + code.replace(/\n$/, '') + '\n' + delimiter + '\n\n';
    }
    if (tag === 'img') {
      const source = markdownDestination(site, attributes['data-original'] || attributes.src, canonical);
      const alt = markdownText(attributes.alt || '');
      return source ? '!' + markdownLink(alt, source) : alt;
    }
    if (tag === 'br') return '  \n';
    if (tag === 'hr') return '---\n\n';

    if (tag === 'input' && attributes.type === 'checkbox') {
      return 'checked' in attributes ? '[x]' : '[ ]';
    }
    const content = node.childNodes.map(child => render(child, headingOffset)).join('');
    if (!content) return '';
    if (tag === 'a') {
      if (attributes.class === 'heading-anchor') return content === ' #' ? '' : content;
      const href = markdownDestination(site, attributes.href, canonical);
      // Subscription cards wrap a title, paragraphs and a decorative icon.
      if (content.includes('\n\n')) {
        const label = markdownText(readerText(node).trim());
        return href ? '- ' + markdownLink(label, href) + '\n' : label + '\n';
      }
      return href ? markdownLink(content, href) : content;
    }
    if (/^h[1-6]$/.test(tag)) {
      const level = Math.min(6, Number(tag[1]) + headingOffset);
      return '#'.repeat(level) + ' ' + content.trim() + '\n\n';
    }
    if (tag === 'strong' || tag === 'b') return '**' + content + '**';
    if (tag === 'em' || tag === 'i') return '*' + content + '*';
    if (tag === 's' || tag === 'del') return '~~' + content + '~~';
    if (tag === 'blockquote') return content.trim().replace(/^/gm, '> ') + '\n\n';
    if (tag === 'li') {
      const marker = node.parentNode?.nodeName === 'ol' ? '1. ' : '- ';
      return marker + content.trim().replaceAll('\n', '\n' + ' '.repeat(marker.length)) + '\n';
    }
    if (tag === 'ul' || tag === 'ol') {
      return (node.parentNode?.nodeName === 'li' ? '\n' : '') + content + '\n';
    }
    if (tag === 'th' || tag === 'td') return ' | ' + content.trim().replaceAll('|', '\\|');
    if (tag === 'tr') {
      const row = content.trim() + ' |\n';
      const headings = node.childNodes.filter(child => child.nodeName === 'th');
      if (headings.length) return row + '| --- '.repeat(headings.length) + '|\n';
      return row;
    }
    if (['p', 'div', 'section', 'table'].includes(tag)) return content.trim() + '\n\n';
    return content;
  }

  // Shift only heading nodes. A line starting with # in a code block is data.
  function bodyAt(level: number) {
    return fragment.childNodes.map(child => render(child, level - topHeading)).join('').trim();
  }
  const single = bodyAt(2);
  return { single, full: topHeading <= 6 ? bodyAt(3) : single };
}
