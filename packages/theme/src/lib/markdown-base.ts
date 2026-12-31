/// <reference path="../types/markdown-it-task-lists.d.ts" />
import MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import { parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { slugify } from './slugify';
import footnote from 'markdown-it-footnote';
import taskLists from 'markdown-it-task-lists';

// Studio and the site parse the same references, tasks and footnotes. Site-only
// features such as image processing are registered by the theme.
export function createMarkdownParser(typographer = false) {
  const parser = new MarkdownIt({ html: true, linkify: false, typographer, breaks: false });
  // The plugin declaration targets the CommonJS type. The runtime API is identical.
  parser.use(footnote as unknown as (markdown: MarkdownIt) => void);
  parser.use(taskLists);
  // markdown-it normalizes escaped characters in prose but skips image children.
  // Its alt renderer only reads text tokens, so escaped punctuation would vanish.
  parser.core.ruler.after('text_join', 'image_alt_text', state => {
    for (const block of state.tokens) {
      for (const image of block.children ?? []) {
        if (image.type !== 'image') continue;
        for (const token of image.children ?? []) {
          if (token.type === 'text_special') token.type = 'text';
        }
      }
    }
  });
  // Strip IDs before inline parsing so links and footnotes use the document's definitions.
  parser.core.ruler.before('inline', 'heading_ids', state => {
    for (const [index, heading] of state.tokens.entries()) {
      if (heading.type !== 'heading_open') continue;
      const inline = state.tokens[index + 1];
      const explicit = /\s*\{#([^\s}]+)(?:\s+[^}]*)?\}\s*$/.exec(inline.content);
      if (explicit) {
        heading.attrSet('id', explicit[1]);
        inline.content = inline.content.slice(0, explicit.index);
      }
    }
  });
  return parser;
}

function plainText(tokens: Token[]): string {
  return tokens.map(token => {
    if (['image', 'text', 'code_inline', 'emoji'].includes(token.type)) return token.content;
    return token.children ? plainText(token.children) : '';
  }).join('');
}

function reserveHtmlAnchors(node: DefaultTreeAdapterMap['node'], usedIds: Set<string>) {
  if ('attrs' in node) {
    for (const attribute of node.attrs) {
      if (attribute.name === 'id' || (node.tagName === 'a' && attribute.name === 'name')) {
        if (attribute.value) usedIds.add(attribute.value);
      }
    }
  }
  if ('childNodes' in node) {
    for (const child of node.childNodes) reserveHtmlAnchors(child, usedIds);
  }
}

export function assignMarkdownHeadings(tokens: Token[], legacyIds = new Map<string, Set<string>>()) {
  const usedIds = new Set<string>();
  // Explicit HTML anchors take precedence even when they follow a matching title.
  for (const block of tokens) {
    for (const token of block.children ?? [block]) {
      if (token.type !== 'html_block' && token.type !== 'html_inline') continue;
      if (/\s(?:id|name)\s*=/i.test(token.content)) reserveHtmlAnchors(parseFragment(token.content), usedIds);
    }
  }
  const headings: { heading: Token; inline: Token; title: string; id: string }[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const heading = tokens[index];
    if (heading.type !== 'heading_open') continue;
    const inline = tokens[index + 1];
    const title = plainText(inline.children || []);
    let id = heading.attrGet('id') || slugify(title);
    const base = id;
    let suffix = 1;
    while (usedIds.has(id)) id = `${base}-${suffix++}`;
    usedIds.add(id);
    headings.push({ heading, inline, title, id });
  }
  // Reserve existing IDs and aliases before naming the first empty slug.
  const emptyHeading = headings.find(item => !item.id);
  if (emptyHeading) {
    const reserved = new Set(usedIds);
    for (const targets of legacyIds.values()) {
      for (const target of targets) reserved.add(target);
    }
    let id = 'section';
    let suffix = 1;
    while (reserved.has(id)) id = `section-${suffix++}`;
    usedIds.add(id);
    emptyHeading.id = id;
  }

  // Authors often paste a Chinese heading into a Markdown link. Match only
  // an unambiguous title, preserving explicit IDs and migrated fragments.
  const byTitle = new Map<string, string>();
  for (const { heading, title, id } of headings) {
    heading.attrSet('id', id);
    if (title) byTitle.set(title, byTitle.has(title) ? '' : id);
  }
  for (const aliases of legacyIds.values()) {
    for (const alias of aliases) byTitle.delete(alias);
  }
  for (const token of tokens) {
    for (const link of token.children || []) {
      if (link.type !== 'link_open') continue;
      const href = link.attrGet('href');
      if (!href?.startsWith('#')) continue;
      let fragment: string;
      try {
        fragment = decodeURIComponent(href.slice(1));
      } catch {
        continue;
      }
      const target = byTitle.get(fragment);
      if (target && !usedIds.has(fragment)) link.attrSet('href', '#' + encodeURIComponent(target));
    }
  }
  // An explicit anchor wins. When two headings request the same hidden anchor,
  // the first heading in reading order owns it.
  const hiddenAnchors = new Map<string, string>();
  if (legacyIds.size) {
    for (const { id } of headings) {
      for (const legacy of legacyIds.get(id) ?? []) {
        if (!usedIds.has(legacy) && !hiddenAnchors.has(legacy)) hiddenAnchors.set(legacy, id);
      }
    }
  }
  return { headings, usedIds, hiddenAnchors };
}
