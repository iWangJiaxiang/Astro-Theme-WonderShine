export { siteBanner } from '../../../packages/theme/src/lib/escape-html.js';
import { StudioError } from './errors.js';

export function siteTimezoneIssue(timezone: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch {
    return '请输入有效的站点时区，例如 Asia/Shanghai';
  }
  return '';
}

export function validateSiteTimezone(timezone: string) {
  const issue = siteTimezoneIssue(timezone);
  if (issue) throw new StudioError(400, issue);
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
      url.username || url.password) {
    throw new StudioError(400, '站点地址必须是完整的 HTTP(S) 地址，例如 https://blog.example.com');
  }
  if (url.pathname !== '/' || /[?#\\]/.test(address)) {
    throw new StudioError(400, '站点地址请使用域名根地址，去掉子路径、查询参数和片段，例如 https://blog.example.com');
  }
  return url;
}

export function newSiteAddress(address: string) {
  return address ? validateSiteAddress(address).origin : '';
}
