export const repository = 'https://github.com/iWangJiaxiang/Astro-Theme-WonderShine';

function siteRoot(value) {
  const developing = process.env.NODE_ENV === 'development' || process.env.npm_lifecycle_event === 'predev';
  const localPreview = developing &&
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(value);
  if (!value.startsWith('/') && !value.startsWith('https://') && !localPreview) {
    throw new Error('Expected an absolute path or HTTPS site URL: ' + value);
  }
  if (value.startsWith('//') || /[?#\\]/.test(value)) {
    throw new Error('Invalid site root: ' + value);
  }
  return value.replace(/\/+$/, '') + '/';
}

// Host both builds under one origin by default, or supply independent HTTPS roots.
export const websiteRoot = siteRoot(process.env.WEBSITE_URL || '/');
export const docsRoot = siteRoot(process.env.DOCS_URL || websiteRoot + 'docs/');

export function siteOptions(root) {
  if (root.startsWith('/')) return { base: root };
  const url = new URL(root);
  return { site: url.origin, base: url.pathname };
}
