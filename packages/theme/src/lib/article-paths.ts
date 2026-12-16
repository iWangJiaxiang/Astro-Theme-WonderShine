export function articleBundle(path: string) {
  const match = /^(?:content\/)?articles\/(\d{4})\/([^/]+)\/index(?:\.[A-Za-z0-9-]+)?\.md$/.exec(path);
  return match ? { year: match[1], folder: match[2] } : undefined;
}

export function localizedArticlePath(year: string, slug: string, language: string, defaultLanguage: string) {
  const prefix = language === defaultLanguage ? '' : language + '/';
  return `${prefix}articles/${year}/${slug}`;
}
