export const repository = 'https://github.com/iWangJiaxiang/WonderShine';
export const analyticsScriptUrl = 'https://web.jiaxiang.wang/api/script.js?siteId=73d406fc64ca';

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

function siteOptions(root) {
  if (root.startsWith('/')) return { base: root };
  const url = new URL(root);
  return { site: url.origin, base: url.pathname };
}

const websiteUrl = siteRoot(process.env.WEBSITE_URL || '/');
const docsUrl = siteRoot(process.env.DOCS_URL || websiteUrl + 'docs/');
export const websiteOptions = siteOptions(websiteUrl);
export const docsOptions = siteOptions(docsUrl);

// Keep canonical URLs in Astro, but let previews follow same-origin links locally.
const sameOrigin = websiteOptions.site === docsOptions.site;
export const websiteRoot = sameOrigin ? websiteOptions.base : websiteUrl;
export const docsRoot = sameOrigin ? docsOptions.base : docsUrl;
