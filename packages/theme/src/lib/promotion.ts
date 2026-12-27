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
    channels: settings.channels ?? defaultChannels.map(channel => ({ ...channel })),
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
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('推广设置无效');
  for (const [key, value] of Object.entries(values)) {
    if (!utmFields.includes(key as UtmField) || typeof value !== 'string') {
      throw new Error('请使用支持的 UTM 字段，其他字段可添加到自定义参数');
    }
  }
}

export class ParameterNameError extends Error {
  constructor(readonly key: string) {
    super('参数名无效、重复或与 UTM 字段冲突');
  }
}

export function checkParameters(aliases: UtmValues, parameters: Parameter[] = [], forward = '') {
  checkUtmValues(aliases);
  if (!Array.isArray(parameters)) throw new Error('推广设置无效');
  const used = new Set(reserved);
  const keys = [
    ...Object.entries(aliases).filter(([field, alias]) => alias && alias !== field).map(([, alias]) => alias),
    ...parameters.map(pair => pair?.key),
    ...forwardedKeys(forward),
  ];
  for (const key of keys) {
    if (typeof key !== 'string' || !keyPattern.test(key) || used.has(key.toLowerCase())) {
      throw new ParameterNameError(key);
    }
    used.add(key.toLowerCase());
  }
  for (const parameter of parameters) {
    if (typeof parameter.value !== 'string') throw new Error('自定义参数值必须是文本');
  }
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function parseAddress(address: string) {
  try {
    return new URL(address);
  } catch {
    return undefined;
  }
}

export function validatePromotion(settings: Promotion, baseUrl?: string) {
  if (!Array.isArray(settings.channels) || !Array.isArray(settings.sites) || !Array.isArray(settings.links) ||
      typeof settings.forward !== 'string' || typeof settings.track_opens !== 'boolean' ||
      typeof settings.restore_url !== 'boolean') {
    throw new Error('推广设置无效');
  }
  checkParameters(settings.aliases);
  checkParameters({}, [], settings.forward);
  const channels = new Set(['qr', 'generic']);
  for (const channel of settings.channels) {
    if (!hasText(channel?.code) || !codePattern.test(channel.code) || channels.has(channel.code) ||
        !hasText(channel.name) || !hasText(channel.source) || !hasText(channel.medium)) {
      throw new Error('请填写渠道名称、来源、媒介和唯一渠道码，保留码 qr 和 generic 不可用');
    }
    channels.add(channel.code);
  }

  const domains = new Map<string, TargetSite>();
  for (const site of settings.sites) {
    const domain = hasText(site?.domain) ? site.domain.toLowerCase() : '';
    if (!hasText(site?.name) || !domain || !/^[a-z0-9.-]+$/.test(domain) || domains.has(domain) ||
        parseAddress('https://' + domain)?.hostname !== domain ||
        !['standard', 'mapped', 'none'].includes(site.mode)) {
      throw new Error('请填写网站名称、唯一的主机名和参数模式');
    }
    domains.set(domain, site);
  }

  const blogHost = baseUrl ? parseAddress(baseUrl)?.hostname : undefined;
  const codes = new Set<string>();
  for (const link of settings.links) {
    if (!hasText(link?.name) || !hasText(link.code) || !codePattern.test(link.code)) {
      throw new Error('请填写短链名称和唯一短码，仅使用小写字母、数字、短横线和下划线');
    }
    if (codes.has(link.code)) throw new Error('短码已被其他链接使用，请填写不同的短码');
    codes.add(link.code);
    const target = hasText(link.url) ? parseAddress(link.url) : undefined;
    if (typeof link.enabled !== 'boolean' || !target || !/^https:\/\/[^/]/i.test(link.url)) {
      throw new Error('短链目标网址无效');
    }
    const site = domains.get(target.hostname);
    if (target.protocol !== 'https:' || target.username || target.password || target.port ||
        !site || /[\x00-\x20\\]/.test(link.url)) {
      throw new Error('目标必须使用已登记网站的 HTTPS 地址，不能包含凭据或自定义端口');
    }
    if (link.enabled && target.hostname === blogHost && target.pathname.startsWith('/s/')) {
      throw new Error('短链不能跳转到本站短链');
    }
    checkUtmValues(link.utm ?? {});
    // A blog alias such as "id" does not reserve that business key on standard UTM sites.
    const mode = site.mode;
    const aliases = mode === 'mapped' ? settings.aliases : {};
    checkParameters(aliases, link.parameters ?? [], mode === 'none' ? '' : settings.forward);
    checkAliasConflicts(target, aliases);
  }
}

function checkAliasConflicts(target: URL, aliases: UtmValues) {
  for (const [field, alias] of Object.entries(aliases)) {
    if (alias && alias !== field && target.searchParams.has(alias)) {
      throw new Error('目标网址已有同名参数，请更换映射名称');
    }
  }
}

export function campaignUrl(
  address: string, campaign: Campaign, channel: Channel, entry: 'link' | 'qr',
  code: string, aliases: UtmValues = {},
) {
  checkParameters(aliases, campaign.parameters);
  const destination = new URL(address);
  checkAliasConflicts(destination, aliases);
  const values: UtmValues = {
    utm_source: channel.source.trim(),
    utm_medium: channel.medium.trim(),
    utm_campaign: destination.searchParams.get('utm_campaign') || code,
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
    if (alias && alias !== field) destination.searchParams.delete(field);
    destination.searchParams.set(alias || field, value);
  }
  for (const pair of campaign.parameters) destination.searchParams.set(pair.key, pair.value);
  return { destination: destination.href, values };
}

export function targetSite(settings: Promotion, address: string | URL) {
  const target = typeof address === 'string' ? parseAddress(address) : address;
  if (!target) return;
  return settings.sites.find(site => site.domain.toLowerCase() === target.hostname);
}

export function shortLinkTarget(settings: Promotion, link: ShortLink, channel: Channel, entry: 'link' | 'qr') {
  const target = new URL(link.url);
  const site = targetSite(settings, target);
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

export function shortLinkDestination(target: ShortLinkTarget, incoming: URLSearchParams) {
  if (!target.forward.length) return target.destination;
  // The route belongs to a shared publication. Only this request may see the incoming values.
  const destination = new URL(target.destination);
  for (const key of target.forward) {
    if (destination.searchParams.has(key)) continue;
    for (const value of incoming.getAll(key)) destination.searchParams.append(key, value);
  }
  return destination.href;
}

export function* shortLinkRoutes(settings: Promotion, origin: string) {
  validatePromotion(settings, origin);
  for (const link of settings.links) {
    if (!link.enabled) continue;
    for (const channel of [genericChannel, ...settings.channels]) {
      yield shortLinkTarget(settings, link, channel, 'link');
      yield shortLinkTarget(settings, link, channel, 'qr');
    }
  }
}
