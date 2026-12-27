import { defaultFeedFilename, feedFilenames, isSubscriptionLink, siteFeedFilenames } from './feed-config.js';
import type { DataRecord } from './types.js';

export const subscriptionFeedTypes = ['rss', 'atom', 'articles', 'threads', 'timeline'] as const;
export type SubscriptionChannel = {
  type?: 'link' | 'qrcode' | typeof subscriptionFeedTypes[number];
  name?: string;
  url?: string;
  image?: string;
  tips?: string;
  icon?: string;
  description?: string;
  enabled?: boolean;
};

export function isSubscriptionFeed(type: unknown) {
  return subscriptionFeedTypes.some(source => source === type);
}

export function qrSubscriptionTips(language: string) {
  return language.startsWith('zh') ? '请使用对应的应用扫描二维码订阅' : 'Scan this QR code in the app to subscribe.';
}

export function isChannelUrl(value: unknown): value is string {
  if (!isSubscriptionLink(value)) return false;
  const url = value.trim();
  if (/[\s\\\u0000-\u001f\u007f]/.test(url)) return false;
  return /^\/(?!\/)/.test(url) || /^https?:\/\/[^/]/i.test(url);
}

export function absoluteChannelUrl(path: string, baseUrl: string) {
  if (!path) return '';
  try {
    return new URL(path, baseUrl || undefined).href;
  } catch {
    // Keep a site-relative path usable while the site URL is unset.
    return path;
  }
}

export function isChannelIcon(value: unknown): value is string {
  return typeof value === 'string' && (value === '' || /^icon-[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value));
}

export function channelIcon(channel: { type?: unknown; icon?: unknown }): string {
  if (isChannelIcon(channel.icon)) return channel.icon;
  if (channel.type === 'qrcode') return 'icon-qrcode';
  if (channel.type === 'articles') return 'icon-book-open';
  if (channel.type === 'threads') return 'icon-chat--fill';
  if (channel.type === 'timeline') return 'icon-file-lines';
  return !channel.type || channel.type === 'link' ? 'icon-link' : 'icon-rss';
}

export function subscriptionFeedUrls(config: DataRecord, lang: string, files = siteFeedFilenames(config, lang)): Record<string, string> {
  const prefix = lang === (config.default_language || 'en') ? '' : `/${lang}`;
  const urls: Record<string, string> = {};
  for (const type of subscriptionFeedTypes) {
    const filename = `${type}.xml`;
    if (files.includes(filename)) urls[type] = `${prefix}/${filename}`;
  }
  return urls;
}

export function feedName(type: string, language: string) {
  const chinese = language.startsWith('zh');
  switch (type) {
    case 'rss': return chinese ? '综合 RSS' : 'All updates RSS';
    case 'atom': return chinese ? '综合 Atom' : 'All updates Atom';
    case 'articles': return chinese ? '文章 RSS' : 'Articles RSS';
    case 'threads': return chinese ? '动态 RSS' : 'Threads RSS';
    case 'timeline': return chinese ? '全文 RSS' : 'Full-text RSS';
    default: return '';
  }
}

// Leave the URL as a separate text node for selection and copying.
export function feedPrompt(template: string, name: string, type: string, language: string) {
  const fallback = language.startsWith('zh')
    ? '将 {format} 地址粘贴到阅读器中'
    : 'Paste this {format} URL into your reader';
  const prompt = template.trim() || fallback;
  const [before, ...rest] = prompt.split('{url}');
  const format = type === 'atom' ? 'Atom' : 'RSS';
  const fill = (text: string) => text.replace(/\{(name|format)\}/g, (_, key) => key === 'name' ? name : format);
  return {
    before: fill(before) + (rest.length ? '' : '\n'),
    after: fill(rest.join('')),
  };
}

// A saved list, even an empty one, is the complete display order.
export function subscriptionChannels(config: DataRecord, lang: string, legacyShortcode = false): SubscriptionChannel[] {
  const settings = config.extra?.subscribe ?? {};
  if (Array.isArray(settings.channels)) return settings.channels;

  const channels: SubscriptionChannel[] = [];
  const chinese = lang.startsWith('zh');
  let wechatUrl = settings.wechat_url;
  // The original shortcode supplied this entry even without a configured URL.
  if (legacyShortcode && !wechatUrl) {
    const prefix = lang === (config.default_language || 'en') ? '' : `/${lang}`;
    wechatUrl = `${prefix}/wechat/`;
  }
  if (isChannelUrl(wechatUrl)) {
    channels.push({
      type: 'link', url: wechatUrl, icon: 'icon-weixingongzhonghao',
      name: chinese ? '公众号订阅' : 'WeChat subscription',
      description: chinese ? '推送精选文章\n推送全文' : 'Selected articles\nFull text',
    });
  }
  if (isChannelUrl(settings.follow_url)) {
    channels.push({
      type: 'link', url: settings.follow_url, icon: 'icon-follow',
      name: chinese ? 'Follow 订阅' : 'Follow subscription',
      description: chinese ? '推送全部文章\n推送封面与简介' : 'All articles\nCovers and descriptions',
    });
  }

  const files = feedFilenames(config, lang);
  const customFeed = isChannelUrl(settings.rss_url);
  if (customFeed) {
    channels.push({
      type: 'link', url: settings.rss_url, icon: 'icon-rss', name: 'RSS',
      description: chinese ? '使用阅读器订阅' : 'Subscribe in a feed reader',
    });
  }

  if (legacyShortcode) {
    // A custom RSS URL replaced only the primary feed in the original shortcode.
    const primary = customFeed ? undefined : defaultFeedFilename(files);
    const urls = subscriptionFeedUrls(config, lang, files);
    const filenames = new Set<string>();
    if (primary) filenames.add(primary);
    filenames.add('articles.xml');
    filenames.add('threads.xml');
    for (const filename of filenames) {
      const type = subscriptionFeedTypes.find(source => `${source}.xml` === filename);
      if (!type || !urls[type]) continue;
      const address = absoluteChannelUrl(urls[type], config.base_url);
      const alreadyLinked = channels.some(channel =>
        channel.url && absoluteChannelUrl(channel.url, config.base_url) === address,
      );
      if (!alreadyLinked) channels.push({ type });
    }
  } else if (!customFeed) {
    const available = subscriptionFeedTypes.filter(type => files.includes(`${type}.xml`));
    const main = available.filter(type => type === 'rss' || type === 'atom');
    const defaults = main.length ? main : available.slice(0, 1);
    for (const type of defaults) channels.push({ type });
  }
  return channels;
}
