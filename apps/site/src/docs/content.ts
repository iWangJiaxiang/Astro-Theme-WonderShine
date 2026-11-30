import { statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { root } from 'astro:config/server';
import { parseFragment, serialize, type DefaultTreeAdapterMap as Tree } from 'parse5';
import { siteHref, type Locale } from '../lib/i18n';
import { entriesFor, guideSlug, type Entry } from './catalog';
import { docsMessages } from './messages';

const repoRoot = fileURLToPath(new URL('../../', root));
const repository = 'https://github.com/iWangJiaxiang/Astro-Theme-WonderShine';
const element = (node: Tree['node']): node is Tree['element'] => 'tagName' in node;
const attr = (node: Tree['element'], name: string) => node.attrs.find(a => a.name === name)?.value;
function text(node: Tree['node']): string {
  if ('value' in node) return node.value;
  return 'childNodes' in node ? node.childNodes.map(text).join('') : '';
}
function* elements(node: Tree['parentNode']): Generator<Tree['element']> {
  for (const child of node.childNodes) if (element(child)) { yield child; yield* elements(child); }
}
const encodePath = (file: string) => file.split('/').map(encodeURIComponent).join('/');
// Branch previews must link to the files that actually produced the artifact.
const sha = process.env.GITHUB_SHA || '';
const sourceRef = /^[a-f\d]{40}$/i.test(sha) ? sha : 'main';
const sourceHref = (file: string) => `${repository}/blob/${sourceRef}/${encodePath(file)}`;

async function prepare(entry: Entry, locale: Locale) {
  const source = await entry.load();
  const labels = docsMessages(locale).guides[entry.id];
  if (!labels) throw new Error(`Missing ${locale} guide labels: ${entry.id}`);
  // Only the allowlisted, repository-authored Markdown enters this pipeline. Astro handles
  // Markdown syntax, frontmatter, code escaping/highlighting and local image imports.
  const tree = parseFragment(await source.compiledContent());
  const { excerpt } = entry;
  if (excerpt) {
    const start = tree.childNodes.findIndex(n => element(n) && n.tagName === 'h2' && text(n) === excerpt.heading);
    const stop = tree.childNodes.findIndex((n, i) => i > start && element(n) && n.tagName === 'p' && text(n).startsWith(excerpt.endBefore));
    if (start < 0 || stop < 0) throw new Error(`Review the public excerpt boundaries in ${entry.file}`);
    tree.childNodes = tree.childNodes.slice(start, stop);
    const heading = tree.childNodes[0] as Tree['element'];
    heading.tagName = heading.nodeName = 'h1';
  }
  const nodes = [...elements(tree)];
  const h1 = nodes.find(n => n.tagName === 'h1');
  if (!h1 || nodes.filter(n => n.tagName === 'h1').length !== 1) throw new Error(`Expected one document title in ${entry.file}`);
  const headings = nodes.filter(n => /^h[23]$/.test(n.tagName)).map(n => ({ id: attr(n, 'id')!, label: text(n), depth: Number(n.tagName[1]) }));
  if (headings.some(h => !h.id)) throw new Error(`Missing heading anchor in ${entry.file}`);
  const anchors = new Set(nodes.map(n => attr(n, 'id')).filter(Boolean));
  const description = typeof source.frontmatter.description === 'string' ? source.frontmatter.description : labels.description;
  const searchText = tree.childNodes.map(text).join(' ').replace(/\s+/g, ' ').trim();
  return { ...entry, ...labels, title: text(h1), description, headings, anchors, searchText, tree };
}
type Prepared = Awaited<ReturnType<typeof prepare>>;

function resolveReference(value: string, image: boolean, source: Prepared, documents: Prepared[], locale: Locale) {
  const fail = (reason: string): never => { throw new Error(`${source.file}: ${reason}: ${value}`); };
  if (!value || /[\\\u0000-\u001f]/.test(value) || value.startsWith('//')) return fail('Invalid URL');
  if (/^[a-z][a-z\d+.-]*:/i.test(value)) {
    if (!/^(?:https?:\/\/|mailto:)/i.test(value) || (image && !/^https?:\/\//i.test(value))) return fail('Unsupported URL scheme');
    return value;
  }
  // Astro has already emitted assets for Markdown images. Raw HTML images and file links
  // still resolve from the source document, never from the generated page's URL.
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  if (image && value.startsWith(`${base}/_astro/`)) return value;
  const [, encoded, suffix] = /^([^?#]*)(.*)$/s.exec(value)!;
  const pathname = decodeURIComponent(encoded);
  const file = pathname ? path.posix.normalize(path.posix.join(pathname.startsWith('/') ? '' : path.posix.dirname(source.file), pathname.replace(/^\//, ''))).replace(/\/$/, '') : source.file;
  if (file === '..' || file.startsWith('../') || file.includes('\\') || file.includes('\0')) return fail('Reference outside repository');
  const info = statSync(path.join(repoRoot, file), { throwIfNoEntry: false });
  if (!info) return fail('Missing repository target');
  const hash = suffix.includes('#') ? decodeURIComponent(suffix.slice(suffix.indexOf('#') + 1)) : '';
  const target = documents.find(doc => doc.file === file);
  if (!image && target && (!hash || target.anchors.has(hash))) {
    return !pathname && suffix ? suffix : siteHref(locale, guideSlug(target.id)) + suffix;
  }
  // Fragments outside an intentionally excerpted chapter remain available in the source.
  if (target && hash && !target.excerpt) return fail('Unknown heading');
  if (image && !info.isFile()) return fail('Expected an image file');
  if (image) return `https://raw.githubusercontent.com/iWangJiaxiang/Astro-Theme-WonderShine/${sourceRef}/${encodePath(file)}${suffix}`;
  if (info.isDirectory()) return `${repository}/tree/${sourceRef}/${encodePath(file)}${suffix}`;
  return sourceHref(file) + suffix;
}

export async function loadGuides(locale: Locale) {
  const guides = await Promise.all(entriesFor(locale).map(entry => prepare(entry, locale)));
  return guides.map(guide => {
    for (const node of elements(guide.tree)) {
      const attribute = node.attrs.find(a => (node.tagName === 'a' && a.name === 'href') || (node.tagName === 'img' && a.name === 'src'));
      if (attribute) attribute.value = resolveReference(attribute.value, node.tagName === 'img', guide, guides, locale);
    }
    return {
      id: guide.id, label: guide.label, title: guide.title, description: guide.description,
      headings: guide.headings, searchText: guide.searchText, html: serialize(guide.tree),
      href: siteHref(locale, guideSlug(guide.id)), source: sourceHref(guide.file) + (guide.excerpt ? `#${encodeURIComponent(guide.excerpt.heading)}` : ''),
    };
  });
}
export type Guide = Awaited<ReturnType<typeof loadGuides>>[number];
