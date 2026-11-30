import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';

// Inspect only the rendered site: do not import the route/locale generators under test.
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const origin = new URL(process.env.SITE_ORIGIN).origin;
const base = `${(process.env.SITE_BASE || '/').replace(/\/+$/, '')}/`;
const fixture = process.env.SITE_I18N_FIXTURE === '1';
const entries = await readdir(dist, { recursive: true, withFileTypes: true });
const files = new Set(entries.filter(entry => entry.isFile()).map(entry =>
  path.relative(dist, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')));
const routes = new Map();
for (const file of files) {
  if (file === 'index.html' || file.endsWith('/index.html')) routes.set(file.slice(0, -'index.html'.length), file);
}

for (const route of ['', 'docs/', 'docs/getting-started/']) assert(routes.has(route), `Missing default page: /${route}`);
for (const file of files) {
  if (!fixture) assert(!/^en(?:\/|\.html$)/.test(file), `English fixture leaked into the default build: ${file}`);
}
if (fixture) {
  for (const route of ['en/', 'en/docs/', 'en/docs/getting-started/']) assert(routes.has(route), `Missing translated fixture: /${route}`);
  // The partial fixture must not turn untranslated Chinese guides into English pages.
  for (const slug of ['migration', 'studio-first-article', 'studio-workspaces']) {
    assert(routes.has(`docs/${slug}/`), `Missing source guide: ${slug}`);
    assert(!routes.has(`en/docs/${slug}/`), `Untranslated guide has an English route: ${slug}`);
  }
}

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes || []) yield* elements(child);
}
function attrs(node) { return Object.fromEntries(node.attrs.map(({ name, value }) => [name, value])); }
function text(node) { return node.value ?? (node.childNodes || []).map(text).join(''); }

const idsByRoute = new Map();
const fragments = [];

function checkReference(value, from) {
  const url = new URL(value, from);
  if (url.origin !== origin || !['https:', 'http:'].includes(url.protocol)) return;
  assert(url.pathname.startsWith(base), `${from.pathname}: reference outside SITE_BASE: ${value}`);
  const key = decodeURIComponent(url.pathname.slice(base.length));
  assert(files.has(key) || routes.has(key), `${from.pathname}: missing local target: ${value}`);
  if (url.hash && routes.has(key)) fragments.push({ route: key, id: decodeURIComponent(url.hash.slice(1)), from: from.pathname });
}

const headings = new Map();
for (const [route, file] of routes) {
  const url = new URL(base + route, origin);
  const nodes = [...elements(parse(await readFile(path.join(dist, file), 'utf8')))];
  idsByRoute.set(route, new Set(nodes.map(node => attrs(node).id).filter(Boolean)));
  const tags = name => nodes.filter(node => node.tagName === name);
  const lang = attrs(tags('html')[0]).lang;
  assert(lang, `${file}: missing language`);
  const expectedPrefix = lang === 'zh-CN' ? '' : `${lang}/`;
  assert(route.startsWith(expectedPrefix), `${file}: path does not match ${lang}`);
  if (!route.startsWith('en/') && (route === '' || route.startsWith('docs/'))) assert.equal(lang, 'zh-CN', `${file}: default language`);
  if (route.startsWith('en/')) assert.equal(lang, 'en', `${file}: English fixture language`);
  const heading = tags('h1').map(text).join(' ').trim();
  assert(heading, `${file}: missing main heading`);
  headings.set(route, heading);
  assert(tags('title').length === 1 && text(tags('title')[0]).trim(), `${file}: missing page title`);
  assert(tags('meta').map(attrs).some(meta => meta.name === 'description' && meta.content?.trim()), `${file}: missing description`);
  const anchors = tags('a').map(attrs);
  if (['', 'en/', 'docs/', 'en/docs/'].includes(route)) {
    const guide = new URL(`${base}${lang === 'en' ? 'en/' : ''}docs/getting-started/`, origin);
    assert(anchors.some(link => link.href && new URL(link.href, url).href === guide.href),
      `${file}: no link to the localized getting-started guide`);
  }
  const links = tags('link').map(attrs);
  assert.deepEqual(links.filter(link => link.rel === 'canonical').map(link => link.href), [url.href], `${file}: canonical URL`);

  const defaultRoute = route.slice(expectedPrefix.length);
  const alternates = links.filter(link => link.rel === 'alternate' && link.hreflang);
  for (const { hreflang, href } of alternates) {
    const target = ['zh-CN', 'x-default'].includes(hreflang) ? defaultRoute : `${hreflang}/${defaultRoute}`;
    assert(routes.has(target), `${file}: hreflang ${hreflang} has no published counterpart`);
    assert.equal(href, new URL(base + target, origin).href, `${file}: alternate ${hreflang}`);
  }
  if (fixture && ['zh-CN', 'en'].includes(lang) && routes.has(`en/${defaultRoute}`)) {
    const other = lang === 'en' ? 'zh-CN' : 'en';
    for (const language of ['zh-CN', 'en']) {
      assert(alternates.some(link => link.hreflang === language), `${file}: missing hreflang ${language}`);
    }
    const translatedUrl = new URL(base + (other === 'zh-CN' ? defaultRoute : `en/${defaultRoute}`), origin).href;
    assert(anchors.some(link => link.hreflang === other && new URL(link.href, url).href === translatedUrl),
      `${file}: no language switch to ${translatedUrl}`);
  }

  for (const node of nodes) {
    const attr = attrs(node);
    for (const value of [attr.href, attr.src, attr.poster]) if (value) checkReference(value, url);
    // These sites use ordinary URL candidates; data URLs contain their own commas.
    if (attr.srcset && !attr.srcset.includes('data:')) {
      for (const candidate of attr.srcset.split(',')) checkReference(candidate.trim().split(/\s+/)[0], url);
    }
  }
}
for (const { route, id, from } of fragments) {
  assert(idsByRoute.get(route)?.has(id), `${from}: missing heading or fragment target /${route}#${id}`);
}
for (const [route, heading] of headings) {
  if (route.startsWith('en/')) assert.notEqual(heading, headings.get(route.slice(3)), `${route}: English heading is a copy of the Chinese source`);
}
console.log(`Verified ${routes.size} static routes at ${origin}${base} (English fixture: ${fixture}).`);
