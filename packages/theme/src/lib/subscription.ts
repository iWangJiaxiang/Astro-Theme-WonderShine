import { escapeHtml } from './escape-html';
import { localImagePath } from './image-assets';
import type { MarkdownContext } from './markdown';
import { localizedSettings } from './site-config';
import {
  absoluteChannelUrl,
  channelIcon,
  feedName,
  feedPrompt,
  isChannelUrl,
  qrSubscriptionTips,
  subscriptionChannels,
  subscriptionFeedUrls,
} from './subscription-channels.js';

// Keep the existing selectors for sites that style the legacy shortcode.
const legacyClasses: Record<string, string> = {
  'icon-weixingongzhonghao': 'wechat',
  'icon-follow': 'mail',
  'icon-rss': 'rss',
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function subscriptionMarkup({ config, document }: MarkdownContext): string {
  const { lang, layout } = document;
  const localized = localizedSettings(config, lang).data;
  const settings = localized.extra.subscribe ?? {};
  const legacy = !Array.isArray(settings.channels);
  if (legacy && layout !== 'subscribe' && !settings.wechat_url) {
    // Only the original shortcode assumed a /wechat/ page.
    const prefix = lang === (config.default_language || 'en') ? '' : `/${lang}`;
    localized.extra.subscribe = { ...settings, wechat_url: `${prefix}/wechat/` };
  }

  const feeds = subscriptionFeedUrls(localized, lang);
  const absolute = (href: string) => absoluteChannelUrl(href, config.base_url);
  const feedTypes = new Map(Object.entries(feeds).map(([type, path]) => [absolute(path), type]));
  const cards: string[] = [];
  const seen = new Set<string>();

  for (const channel of subscriptionChannels(localized, lang)) {
    if (!channel || channel.enabled === false) continue;
    const type = channel.type ?? 'link';
    const qr = type === 'qrcode';
    let href = feeds[type];
    if (qr) {
      href = text(channel.image);
      if (!localImagePath(href)) continue;
    } else {
      if (type === 'link') href = text(channel.url);
      if (!isChannelUrl(href)) continue;
    }
    const address = absolute(href);
    if (seen.has(address)) continue;
    const source = qr ? undefined : feedTypes.get(address);
    const name = text(channel.name) || feedName(type, lang);
    if (!name) continue;
    seen.add(address);

    const icon = channelIcon({ type: source ?? type, icon: channel.icon });
    const description = text(channel.description);
    let detail = escapeHtml(description);
    let action = '<i class="rss-plan-arrow icon-arrow-right" aria-hidden="true"></i>';
    let cardClass = legacy ? legacyClasses[icon] || 'link' : 'link';
    let attributes = '';
    if (qr) {
      const tips = text(channel.tips) || qrSubscriptionTips(lang);
      cardClass = 'qrcode';
      attributes = ` aria-haspopup="dialog" data-qr-tips="${escapeHtml(tips)}"`;
      if (!detail) detail = lang.startsWith('zh') ? '查看二维码' : 'Show QR code';
    } else if (source) {
      const prompt = feedPrompt(description || text(settings.feed_prompt), name, source, lang);
      // Prefer a line break before the filename on narrow cards. Copying still gets the full URL.
      const filenameStart = address.lastIndexOf('/') + 1;
      const directory = escapeHtml(address.slice(0, filenameStart));
      const filename = escapeHtml(address.slice(filenameStart));
      const url = `<bdi class="feed-url" dir="ltr">${directory}<wbr>${filename}</bdi>`;
      detail = escapeHtml(prompt.before) + url + escapeHtml(prompt.after);
      cardClass = source === 'atom' ? 'atom' : 'rss';
      const label = lang.startsWith('zh') ? `复制「${name}」的订阅地址` : `Copy ${name} feed URL`;
      action = `<button type="button" class="feed-copy" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" hidden>
        <i class="icon-copy" aria-hidden="true"></i>
      </button>`;
    }

    const link = `<a class="rss-plan-item rss-plan-${cardClass}" href="${escapeHtml(href)}"${attributes} target="_blank" rel="noopener">
      ${icon ? `<i class="rss-plan-icon ${icon}" aria-hidden="true"></i>` : ''}
      <div class="rss-plan-info-group">
        <div class="rss-plan-title">${escapeHtml(name)}</div>
        ${detail ? `<div class="rss-plan-description">${detail}</div>` : ''}
      </div>
      ${source ? '' : action}
    </a>`;
    cards.push(source ? `<div class="feed-card">${link}${action}</div>` : link);
  }
  return cards.length ? `<div class="rss-plan-list">${cards.join('')}</div>` : '';
}
