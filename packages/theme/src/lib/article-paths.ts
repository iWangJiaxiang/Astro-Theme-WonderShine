export function filenameInfo(relativePath: string, languages: string[], defaultLanguage: string) {
  const name = relativePath.replace(/\.md$/i, '');
  const language = languages.find(code => name.endsWith(`.${code}`));
  const stem = language ? name.slice(0, -language.length - 1) : name;
  return { stem, lang: language || defaultLanguage, group: `${stem}.md` };
}

export function articleBundle(path: string, storedPath?: unknown) {
  const match = /^(?:content\/)?articles\/(\d{4})\/([^/]+)\/index(?:\.[A-Za-z0-9-]+)?\.md$/.exec(path);
  if (!match) return;
  // Older sites may already organize files by year but use unrelated public URLs.
  const year = match[1];
  if (typeof storedPath === 'string' && storedPath) {
    const route = /^\/?(?:[A-Za-z0-9-]+\/)?articles\/(\d{4})\/([a-z0-9][a-z0-9-]*)\/?$/.exec(storedPath);
    if (!route || route[1] !== year) return;
    return { year, folder: match[2], slug: route[2] };
  }
  return { year, folder: match[2] };
}

export function localizedArticlePath(year: string, slug: string, language: string, defaultLanguage: string) {
  const prefix = language === defaultLanguage ? '' : language + '/';
  return `${prefix}articles/${year}/${slug}`;
}
