import { parse } from 'smol-toml';
import { lexer, walkTokens } from 'marked';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { parseSrcset } from 'srcset';
import { splitDocument } from './document-frontmatter.js';

function collectHtmlMedia(node: DefaultTreeAdapterMap['node'], values: Set<string>): void {
  if ('attrs' in node) {
    for (const {name, value} of node.attrs) {
      if (name === 'srcset' || name === 'imagesrcset' || name === 'data-srcset') {
        const candidates = parseSrcset(value.replace(/[\r\n]/g, ' '));
        for (const candidate of candidates) values.add(candidate.url);
      } else if (name === 'poster' || /(?:^|-)(?:src|href)$/.test(name)) {
        values.add(value);
      }
    }
  }
  if ('content' in node) collectHtmlMedia(node.content, values);
  if ('childNodes' in node) {
    for (const child of node.childNodes) collectHtmlMedia(child, values);
  }
}

/** Parse structured values before URLs, preserving spaces and parentheses in file names. */
export function saveMediaValues(path: string, text: string): string[] {
  if (path === 'package.json' || path === 'package-lock.json') return [];
  const values = new Set<string>();
  function strings(value: unknown): void {
    if (typeof value === 'string') values.add(value);
    else if (Array.isArray(value)) value.forEach(strings);
    else if (value && typeof value === 'object') Object.values(value).forEach(strings);
  }
  let body = '';
  if (path.endsWith('.json')) strings(JSON.parse(text));
  else if (path.endsWith('.toml')) strings(parse(text));
  else if (/^\uFEFF?\+\+\+/.test(text)) {
    const document = splitDocument(text);
    strings(document.metadata);
    body = document.body;
  } else body = text;
  if (body) walkTokens(lexer(body), token => {
    if (token.type === 'image' || token.type === 'link') values.add(token.href);
    if (token.type === 'html') collectHtmlMedia(parseFragment(token.text), values);
  });
  return [...values];
}
