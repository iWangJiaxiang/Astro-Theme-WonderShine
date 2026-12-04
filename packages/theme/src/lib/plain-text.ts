import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';

function readerText(node: DefaultTreeAdapterMap['node']): string {
  if ('value' in node) return node.value;
  if ('tagName' in node) {
    if (['script', 'style', 'template'].includes(node.tagName) || node.attrs.some(attr => attr.name === 'hidden' || (attr.name === 'aria-hidden' && attr.value === 'true'))) return '';
    if (node.tagName === 'img') return node.attrs.find(attr => attr.name === 'alt')?.value || '';
    if (node.tagName === 'br') return ' ';
  }
  if (!('childNodes' in node)) return '';
  const text = node.childNodes.map(readerText).join('');
  return 'tagName' in node && /^(?:p|div|h[1-6]|li|blockquote|pre|td|th|tr)$/.test(node.tagName) ? ` ${text} ` : text;
}

export function plain(html: string): string {
  return readerText(parseFragment(html)).replace(/\s+/g, ' ').trim();
}
