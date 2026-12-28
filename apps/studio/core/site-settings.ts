import { escapeHtml } from '../../../packages/theme/src/lib/escape-html.js';
import { StudioError } from './errors.js';

// The article-only homepage renders these two fields as HTML.
export function siteBanner(title: string, description: string) {
  return {
    title_big: '<div class="banners-title-big">' + escapeHtml(title) + '</div>',
    title_small: escapeHtml(description),
  };
}

export function validateSiteTimezone(timezone: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch {
    throw new StudioError(400, '请输入有效的站点时区，例如 Asia/Shanghai');
  }
}

export function siteAddressIssue(address: string): string | undefined {
  try {
    validateSiteAddress(address);
  } catch (error) {
    if (error instanceof StudioError) return error.message;
    throw error;
  }
}

export function validateSiteAddress(address: string) {
  let url: URL | undefined;
  try {
    url = new URL(address);
  } catch {
    // Reject incomplete site addresses below.
  }
  if (!url || !/^https?:\/\/\S+$/i.test(address) || !['http:', 'https:'].includes(url.protocol) ||
      url.username || url.password || url.hash || url.search) {
    throw new StudioError(400, '站点地址必须是完整的 HTTP(S) 地址，例如 https://blog.example.com');
  }
  if (url.pathname !== '/' || /[?#\\]/.test(address)) {
    throw new StudioError(400, '请使用域名根地址，暂不支持部署在子路径下。');
  }
  return url;
}

export function newSiteAddress(address: string) {
  return address ? validateSiteAddress(address).origin : '';
}
