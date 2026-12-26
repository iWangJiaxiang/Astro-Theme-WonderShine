import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { escapeHtml } from '../../lib/escape-html';

const formatting = new Set(['strong', 'b', 'em', 'i', 'code', 's', 'del', 'mark', 'u']);
const blocks = new Set(['p', 'div', 'li', 'blockquote', 'pre', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

// The entire preview is one link. Keep formatting and link labels, never nested
// links, interactive controls, duplicate IDs or styles from the detail page.
function previewMarkup(node: DefaultTreeAdapterMap['childNode']): string {
  if ('value' in node) {
    const parent = node.parentNode;
    const inParagraph = parent && 'tagName' in parent && parent.tagName === 'p';
    if (!inParagraph && !node.value.trim() && node.value.includes('\n')) return '';
    return escapeHtml(node.value).replaceAll('\n', '<br>');
  }
  if (!('tagName' in node)) return '';

  const tag = node.tagName;
  if (['script', 'style', 'template', 'svg', 'iframe'].includes(tag)) return '';
  if (node.attrs.some(attr => attr.name === 'hidden' || (attr.name === 'aria-hidden' && attr.value === 'true'))) return '';
  if (tag === 'img') return escapeHtml(node.attrs.find(attr => attr.name === 'alt')?.value ?? '');
  if (tag === 'br') return '<br>';

  const content = node.childNodes.map(previewMarkup).join('');
  if (formatting.has(tag)) return `<${tag}>${content}</${tag}>`;
  if (blocks.has(tag)) return `<div>${content.trim()}</div>`;
  return content;
}

export function threadPreview(html: string): string {
  // Markdown emits a newline after each hard break. Soft breaks stay in the text.
  const fragment = parseFragment(html.replace(/<br\s*\/?>\r?\n/gi, '<br>'));
  return fragment.childNodes.map(previewMarkup).join('').trim();
}
