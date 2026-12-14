import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { parse, type DefaultTreeAdapterMap } from 'parse5';

type HtmlNode = DefaultTreeAdapterMap['node'];

// A data URL can contain commas. Parse each URL before skipping its descriptor.
function* srcsetUrls(value: string) {
  let remaining = value.trim();
  while (remaining) {
    const space = remaining.search(/\s/);
    const url = space < 0 ? remaining : remaining.slice(0, space);
    yield url.replace(/,+$/, '');
    if (space < 0) break;
    const separator = url.endsWith(',') ? space : remaining.indexOf(',', space);
    if (separator < 0) break;
    remaining = remaining.slice(separator + 1).trimStart();
  }
}

function inspect(html: string) {
  const ids = new Set<string>();
  const links = new Set<string>();
  const canonicals: string[] = [];
  let title = '';
  let navigation = 0;
  let main = 0;

  function visit(node: HtmlNode) {
    if ('tagName' in node) {
      const attributes = Object.fromEntries(node.attrs.map(attribute => [attribute.name, attribute.value]));
      if (attributes.id) ids.add(attributes.id);
      if (attributes.id === 'nav') navigation++;
      if (node.tagName === 'main') main++;
      if (node.tagName === 'title' && node.parentNode?.nodeName === 'head') {
        title = node.childNodes.map(child => 'value' in child ? child.value : '').join('').trim();
      }
      if (node.tagName === 'link' && attributes.rel === 'canonical') canonicals.push(attributes.href);
      if (['a', 'link', 'area'].includes(node.tagName) && attributes.href) links.add(attributes.href);
      if (['img', 'source', 'script', 'video', 'audio', 'track', 'iframe'].includes(node.tagName)) {
        if (attributes.src) links.add(attributes.src);
        if (attributes.poster) links.add(attributes.poster);
        if (attributes.srcset) {
          for (const candidate of srcsetUrls(attributes.srcset)) links.add(candidate);
        }
      }
    }
    if ('childNodes' in node) node.childNodes.forEach(visit);
  }

  visit(parse(html));
  return { title, navigation, main, canonicals, ids, links };
}

export function outputFiles(directory: string, base: URL) {
  const files = new Map<string, boolean>();
  const pages = new Map<string, ReturnType<typeof inspect>>();

  async function exists(file: string) {
    if (!files.has(file)) {
      const info = await stat(file).catch(error => {
        if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
      });
      files.set(file, info?.isFile() ?? false);
    }
    return files.get(file);
  }

  async function locate(pathname: string) {
    // Authored filenames may contain a literal percent sign.
    let decoded = pathname;
    try {
      decoded = decodeURIComponent(pathname);
    } catch (error) {
      if (!(error instanceof URIError)) throw error;
    }
    if (decoded.includes('\\') || decoded.includes('\0') || decoded.split('/').includes('..')) return;
    const file = path.join(directory, decoded);
    if (!pathname.endsWith('/') && await exists(file)) return file;
    const index = path.join(file, 'index.html');
    if (await exists(index)) return index;
  }

  async function readPage(file: string) {
    const cached = pages.get(file);
    if (cached) return cached;
    const page = inspect(await readFile(file, 'utf8'));
    pages.set(file, page);
    return page;
  }

  async function brokenLinks(links: Set<string>, current: string) {
    const missing = new Set<string>();
    const pageUrl = new URL(current, base);
    for (const link of links) {
      const url = URL.parse(link, pageUrl);
      if (!url) {
        missing.add(link);
        continue;
      }
      if (url.origin !== base.origin || !['http:', 'https:'].includes(url.protocol)) continue;
      try {
        const file = await locate(url.pathname);
        if (!file) {
          missing.add(url.pathname);
        } else if (url.hash && file.endsWith('.html')) {
          const anchor = decodeURIComponent(url.hash.slice(1));
          if (!(await readPage(file)).ids.has(anchor)) missing.add(url.pathname + url.hash);
        }
      } catch (error) {
        if (!(error instanceof URIError)) throw error;
        missing.add(link);
      }
    }
    return missing;
  }

  return { locate, readPage, brokenLinks };
}
