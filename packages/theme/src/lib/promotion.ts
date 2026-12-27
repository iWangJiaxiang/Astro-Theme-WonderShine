import type { Site } from './types';

// Shared by the Studio preview, the static build and the on-demand renderer.
export const utmFields = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
  'utm_id', 'utm_source_platform', 'utm_creative_format', 'utm_marketing_tactic',
] as const;

export type UtmField = typeof utmFields[number];
export type UtmValues = Partial<Record<UtmField, string>>;
export type Parameter = { key: string; value: string };
export type Channel = { code: string; name: string; source: string; medium: string };
export type TargetSite = { domain: string; name: string; mode: 'standard' | 'mapped' | 'none' };
export type Campaign = { utm: UtmValues; parameters: Parameter[] };
export type ShortLink = Campaign & { code: string; name: string; url: string; enabled: boolean };
export type Promotion = {
  channels: Channel[];
  sites: TargetSite[];
  links: ShortLink[];
  aliases: UtmValues;
  forward: string;
  track_opens: boolean;
  restore_url: boolean;
};

export const defaultChannels: Channel[] = [
  { code: 'wx', name: '微信公众号', source: 'wechat', medium: 'social' },
  { code: 'xhs', name: '小红书', source: 'xiaohongshu', medium: 'social' },
  { code: 'zh', name: '知乎', source: 'zhihu', medium: 'social' },
  { code: 'bili', name: 'B站', source: 'bilibili', medium: 'social' },
];

export const genericChannel: Channel = { code: '', name: '通用链接', source: 'shortlink', medium: 'referral' };

export function promotionSettings(settings: Partial<Promotion> = {}): Promotion {
  return {
    channels: settings.channels ?? defaultChannels,
    sites: settings.sites ?? [],
    links: settings.links ?? [],
    aliases: settings.aliases ?? {},
    forward: settings.forward ?? '',
    track_opens: settings.track_opens ?? false,
    restore_url: settings.restore_url ?? false,
  };
}

const keyPattern = /^[a-zA-Z_][a-zA-Z0-9_.~-]*$/;
const codePattern = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const reserved = new Set<string>([...utmFields, '__proto__', 'prototype', 'constructor']);

export function forwardedKeys(names: string) {
  return names.trim().split(/[,\s，]+/).filter(Boolean);
}

function checkUtmValues(values: UtmValues) {
  for (const [key, value] of Object.entries(values)) {
    if (!utmFields.includes(key as UtmField) || typeof value !== 'string') {
      throw new Error('请使用支持的 UTM 字段，其他字段可添加到自定义参数');
    }
  }
}

function checkParameters(aliases: UtmValues, parameters: Parameter[], forward: string) {
  checkUtmValues(aliases);
  const used = new Set(reserved);
  const keys = [
    ...Object.values(aliases).filter(Boolean),
    ...parameters.map(pair => pair.key),
    ...forwardedKeys(forward),
  ];
  for (const key of keys) {
    if (typeof key !== 'string' || !keyPattern.test(key) || used.has(key.toLowerCase())) {
      throw new Error('参数名无效、重复或与 UTM 字段冲突');
    }
    used.add(key.toLowerCase());
  }
  for (const parameter of parameters) {
    if (typeof parameter.value !== 'string') throw new Error('自定义参数值必须是文本');
  }
}

export function validatePromotion(settings: Promotion) {
  if (!Array.isArray(settings.channels) || !Array.isArray(settings.sites) || !Array.isArray(settings.links) ||
      typeof settings.forward !== 'string' || typeof settings.track_opens !== 'boolean' ||
      typeof settings.restore_url !== 'boolean') {
    throw new Error('推广设置无效');
  }
  checkParameters(settings.aliases, [], settings.forward);
  const channels = new Set(['qr', 'generic']);
  for (const channel of settings.channels) {
    if (typeof channel.code !== 'string' || !codePattern.test(channel.code) || channels.has(channel.code) ||
        !channel.name?.trim() || !channel.source?.trim() || !channel.medium?.trim()) {
      throw new Error('请填写渠道名称、来源、媒介和唯一渠道码，保留码 qr 和 generic 不可用');
    }
    channels.add(channel.code);
  }

  const domains = new Map<string, TargetSite>();
  for (const site of settings.sites) {
    const domain = site.domain?.toLowerCase();
    if (!site.name?.trim() || !domain || !/^[a-z0-9.-]+$/.test(domain) || domains.has(domain) ||
        !URL.canParse('https://' + domain) || new URL('https://' + domain).hostname !== domain ||
        !['standard', 'mapped', 'none'].includes(site.mode)) {
      throw new Error('请填写网站名称、唯一的主机名和参数模式');
    }
    domains.set(domain, site);
  }

  const codes = new Set<string>();
  for (const link of settings.links) {
    if (!link.name?.trim() || typeof link.code !== 'string' || !codePattern.test(link.code) || codes.has(link.code)) {
      throw new Error('请填写短链名称和唯一短码，仅使用小写字母、数字、短横线和下划线');
    }
    codes.add(link.code);
    if (typeof link.enabled !== 'boolean' || !/^https:\/\//i.test(link.url) || !URL.canParse(link.url)) {
      throw new Error('短链目标网址无效');
    }
    const target = new URL(link.url);
    if (target.protocol !== 'https:' || target.username || target.password || target.port ||
        !domains.has(target.hostname) || /[\x00-\x20\\]/.test(link.url)) {
      throw new Error('目标必须使用已登记网站的 HTTPS 地址，不能包含凭据或自定义端口');
    }
    checkUtmValues(link.utm ?? {});
    checkParameters(settings.aliases, link.parameters ?? [], settings.forward);
    if (domains.get(target.hostname)?.mode !== 'mapped') continue;
    for (const alias of Object.values(settings.aliases)) {
      if (alias && target.searchParams.has(alias)) throw new Error('目标网址已有同名参数，请更换映射名称');
    }
  }
}

export function campaignUrl(
  address: string, campaign: Campaign, channel: Channel, entry: 'link' | 'qr',
  code: string, aliases: UtmValues = {},
) {
  checkParameters(aliases, campaign.parameters, '');
  const destination = new URL(address);
  const values: UtmValues = {
    utm_source: channel.source,
    utm_medium: channel.medium,
    utm_campaign: code,
    utm_content: [code, channel.code, entry].filter(Boolean).join('-'),
  };
  for (const field of utmFields) {
    const override = campaign.utm[field]?.trim();
    if (override) values[field] = override.replaceAll('{entry}', entry).replaceAll('{channel}', channel.code || 'generic');
    // Keep an existing optional field when no override was supplied, including in mapped mode.
    const value = values[field] || destination.searchParams.get(field);
    if (!value) continue;
    values[field] = value;
    const alias = aliases[field];
    if (alias) {
      if (destination.searchParams.has(alias)) throw new Error('目标网址已有同名参数，请更换映射名称');
      destination.searchParams.delete(field);
    }
    destination.searchParams.set(alias || field, value);
  }
  for (const pair of campaign.parameters) destination.searchParams.set(pair.key, pair.value);
  return { destination: destination.href, values };
}

export function shortLinkTarget(settings: Promotion, link: ShortLink, channel: Channel, entry: 'link' | 'qr') {
  const target = new URL(link.url);
  const site = settings.sites.find(item => item.domain.toLowerCase() === target.hostname);
  if (!site) throw new Error('请先登记目标网站');
  const campaign = { utm: link.utm ?? {}, parameters: link.parameters ?? [] };
  const result = site.mode === 'none'
    ? { destination: target.href, values: {} as UtmValues }
    : campaignUrl(target.href, campaign, channel, entry, link.code, site.mode === 'mapped' ? settings.aliases : {});
  const path = '/s/' + link.code + '/' + (channel.code ? channel.code + '/' : '') + (entry === 'qr' ? 'qr/' : '');
  return {
    path,
    destination: result.destination,
    forward: site.mode === 'none' ? [] : forwardedKeys(settings.forward),
    event: {
      code: link.code, channel: channel.code || 'generic', entry, target_host: target.hostname,
      ...result.values,
    },
  };
}

export type ShortLinkTarget = ReturnType<typeof shortLinkTarget>;

export function trackShortLinkOpens(site: Site) {
  if (site.data.shortlinks?.track_opens !== true) return false;
  const { umami, custom } = site.config.extra?.site?.analytics ?? {};
  return Boolean(
    (umami?.enable && umami.js && (umami.shortlink_id || umami.id)) ||
    (custom?.enable === true && custom.shortlinks === true && custom.script),
  );
}

export function* shortLinkRoutes(settings: Promotion, origin: string) {
  validatePromotion(settings);
  for (const link of settings.links) {
    if (!link.enabled) continue;
    const url = new URL(link.url);
    if (url.hostname === new URL(origin).hostname && url.pathname.startsWith('/s/')) {
      throw new Error('短链不能跳转到本站短链');
    }
    for (const channel of [genericChannel, ...settings.channels]) {
      yield shortLinkTarget(settings, link, channel, 'link');
      yield shortLinkTarget(settings, link, channel, 'qr');
    }
  }
}
