// Shared by the Studio preview, the static build and the on-demand renderer.
export const utmFields = [
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
  'utm_id', 'utm_source_platform', 'utm_creative_format', 'utm_marketing_tactic',
] as const;

export type UtmField = typeof utmFields[number];
export type UtmValues = Partial<Record<UtmField, string>>;
export type Parameter = { key: string; value: string };
export type Channel = { code: string; name: string; source: string; medium: string };
export type ParameterMode = 'standard' | 'mapped' | 'none';
export type Campaign = { utm: UtmValues; parameters: Parameter[] };
type StoredLink = Partial<Campaign> & {
  code: string;
  name: string;
  url: string;
  enabled: boolean;
  mode?: ParameterMode;
};
export type ShortLink = Required<StoredLink>;
export type Promotion = {
  channels: Channel[];
  links: ShortLink[];
  aliases: UtmValues;
  forward: string;
  track_opens: boolean;
  restore_url: boolean;
};

// Only the reader needs to know that older blogs assigned modes by hostname.
export type StoredPromotion = Omit<Partial<Promotion>, 'links'> & {
  sites?: { domain: string; name?: string; mode: ParameterMode }[];
  links?: StoredLink[];
};

export const defaultChannels: Channel[] = [
  { code: 'wx', name: '微信公众号', source: 'wechat', medium: 'social' },
  { code: 'xhs', name: '小红书', source: 'xiaohongshu', medium: 'social' },
  { code: 'zh', name: '知乎', source: 'zhihu', medium: 'social' },
  { code: 'bili', name: 'B站', source: 'bilibili', medium: 'social' },
];

export const genericChannel: Channel = { code: '', name: '通用链接', source: 'shortlink', medium: 'referral' };

export function promotionSettings(settings: StoredPromotion = {}): Promotion {
  const legacyModes = new Map<string, ParameterMode>();
  if (Array.isArray(settings.sites)) {
    for (const site of settings.sites) {
      if (!hasText(site?.domain)) continue;
      const domain = site.domain.trim();
      const url = parseAddress(/^https?:\/\//i.test(domain) ? domain : 'https://' + domain);
      if (url?.hostname) legacyModes.set(url.hostname, site.mode);
    }
  }

  if (settings.links !== undefined && !Array.isArray(settings.links)) throw new Error('推广设置无效');
  const links = (settings.links ?? []).map(link => {
    let mode = link?.mode;
    if (mode === undefined && legacyModes.size) {
      const target = parseAddress(link?.url);
      if (target) mode = legacyModes.get(target.hostname);
    }
    return {
      ...link,
      mode: mode ?? 'standard',
      utm: link?.utm ?? {},
      parameters: link?.parameters ?? [],
    };
  });
  return {
    channels: settings.channels ?? defaultChannels.map(channel => ({ ...channel })),
    links,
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

export type PromotionErrors = Record<string, string>;

export function parameterErrors(
  aliases: UtmValues, parameters: Parameter[] = [], forward = '', path = 'shortlinks.parameters',
): PromotionErrors {
  checkUtmValues(aliases);
  if (!Array.isArray(parameters)) throw new Error('推广设置无效');
  const errors: PromotionErrors = {};
  const duplicates = {
    alias: '此名称已用于 UTM 映射，请换一个参数名',
    parameter: '自定义参数中已有同名参数，请更换或移除重复项',
    forward: '转发名单中有重复的参数名，请只保留一次',
  };
  const used = new Map<string, { field: string; kind: keyof typeof duplicates }>();

  function checkKey(key: string, field: string, kind: keyof typeof duplicates) {
    if (errors[field]) return;
    if (!hasText(key)) {
      errors[field] = '请填写参数名';
      return;
    }
    if (!keyPattern.test(key)) {
      errors[field] = '参数名须以英文字母或下划线开头，后续可使用字母、数字、下划线、点、波浪线和短横线';
      return;
    }
    const normalized = key.toLowerCase();
    const conflict = used.get(normalized);
    if (reserved.has(normalized)) {
      errors[field] = '此参数名是标准 UTM 字段或保留名称，请更换';
    } else if (conflict) {
      errors[field] = duplicates[conflict.kind];
      if (kind === conflict.kind) errors[conflict.field] = errors[field];
      else if (kind === 'forward') errors[conflict.field] = '此名称也在入口转发名单中，请更换或调整转发名单';
    } else {
      used.set(normalized, { field, kind });
    }
  }

  for (const [field, alias] of Object.entries(aliases)) {
    if (!alias || alias === field) continue;
    checkKey(alias, 'shortlinks.aliases.' + field, 'alias');
  }
  parameters.forEach((parameter, index) => {
    const prefix = path + '.' + index;
    checkKey(parameter?.key, prefix + '.key', 'parameter');
    if (typeof parameter?.value !== 'string') errors[prefix + '.value'] = '自定义参数值必须是文本';
  });
  for (const key of forwardedKeys(forward)) {
    checkKey(key, 'shortlinks.forward', 'forward');
  }
  return errors;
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

function validHostname(host: string) {
  return host.length <= 253 && host.split('.').every(label =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

function shortLinkAddress(value: string, baseUrl?: string) {
  if (!hasText(value)) return { error: '请填写短链要跳转到的 HTTPS 网址' };
  if (!/^https:\/\/[^/]/i.test(value)) return { error: '目标网址必须以 https:// 开头' };
  if (/[\x00-\x20\\]/.test(value)) return { error: '网址不能包含空格、换行或反斜杠' };
  const url = parseAddress(value);
  if (!url || !validHostname(url.hostname)) return { error: '目标网址无效，请检查主机名和网址格式' };
  if (url.username || url.password) return { error: '网址不能包含用户名或密码' };
  if (url.port) return { error: '短链目标不支持自定义端口' };
  if (baseUrl && url.pathname.startsWith('/s/') && url.hostname === parseAddress(baseUrl)?.hostname) {
    return { error: '短链不能跳转到本站短链' };
  }
  return { url };
}

function codeError(value: string, required: string) {
  if (!hasText(value)) return required;
  if (value.length > 64) return '长度不能超过 64 个字符';
  if (!codePattern.test(value)) return '请以小写字母或数字开头，仅使用小写字母、数字、短横线和下划线';
}

function conflictingAlias(target: URL, aliases: UtmValues) {
  return Object.keys(aliases).find(field => {
    const alias = aliases[field as UtmField];
    return alias && alias !== field && target.searchParams.has(alias);
  });
}

// Field paths match the Studio controls. The build and save endpoint reject the same errors.
export function promotionErrors(settings: Promotion, baseUrl?: string): PromotionErrors {
  if (!Array.isArray(settings.channels) || !Array.isArray(settings.links) ||
      typeof settings.forward !== 'string' || typeof settings.track_opens !== 'boolean' ||
      typeof settings.restore_url !== 'boolean') {
    throw new Error('推广设置无效');
  }
  const errors: PromotionErrors = {};
  const channels = new Map<string, number>();
  settings.channels.forEach((channel, index) => {
    const path = 'shortlinks.channels.' + index;
    if (!hasText(channel?.name)) errors[path + '.name'] = '请填写渠道名称';
    const error = codeError(channel?.code, '请填写渠道码');
    if (error) errors[path + '.code'] = error;
    else if (channel.code === 'qr' || channel.code === 'generic') {
      errors[path + '.code'] = 'qr 和 generic 是保留渠道码，请换一个';
    } else if (channels.has(channel.code)) {
      errors[path + '.code'] = '此渠道码已被其他渠道使用';
      errors['shortlinks.channels.' + channels.get(channel.code) + '.code'] = errors[path + '.code'];
    } else channels.set(channel.code, index);
    if (!hasText(channel?.source)) errors[path + '.source'] = '请填写流量来源，例如 wechat';
    if (!hasText(channel?.medium)) errors[path + '.medium'] = '请填写媒介，例如 social';
  });

  Object.assign(errors, parameterErrors(settings.aliases), parameterErrors({}, [], settings.forward));
  const codes = new Set<string>();
  settings.links.forEach((link, index) => {
    const path = 'shortlinks.links.' + index;
    if (!hasText(link?.name)) errors[path + '.name'] = '请填写短链名称';
    const error = codeError(link?.code, '请填写短码');
    if (error) errors[path + '.code'] = error;
    else if (codes.has(link.code)) errors[path + '.code'] = '短码已被其他链接使用，请填写不同的短码';
    else codes.add(link.code);

    const target = shortLinkAddress(link?.url, link?.enabled ? baseUrl : undefined);
    if (target.error) errors[path + '.url'] = target.error;
    if (!['standard', 'mapped', 'none'].includes(link?.mode)) {
      errors[path + '.mode'] = '请选择短链的参数模式';
    }
    if (typeof link?.enabled !== 'boolean') errors[path + '.enabled'] = '请选择是否启用短链';

    // Keep any previous campaign fields when a link temporarily bypasses all parameters.
    if (link?.mode === 'none') return;
    checkUtmValues(link?.utm ?? {});
    const aliases = link?.mode === 'mapped' ? settings.aliases : {};
    Object.assign(errors, parameterErrors(aliases, link?.parameters, settings.forward, path + '.parameters'));
    const conflict = target.url && conflictingAlias(target.url, aliases);
    if (conflict) {
      errors[path + '.url'] = '目标网址已有同名参数，请更换映射名称';
      errors['shortlinks.aliases.' + conflict] = '目标网址已有同名参数，请更换映射名称';
    }
  });
  return errors;
}

export function validatePromotion(settings: Promotion, baseUrl?: string) {
  const first = Object.values(promotionErrors(settings, baseUrl))[0];
  if (first) throw new Error(first);
}

export function campaignUrl(
  address: string, campaign: Campaign, channel: Channel, entry: 'link' | 'qr',
  code: string, aliases: UtmValues = {},
) {
  const error = Object.values(parameterErrors(aliases, campaign.parameters))[0];
  if (error) throw new Error(error);
  const destination = new URL(address);
  if (conflictingAlias(destination, aliases)) throw new Error('目标网址已有同名参数，请更换映射名称');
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

export function shortLinkTarget(settings: Promotion, link: ShortLink, channel: Channel, entry: 'link' | 'qr') {
  const target = new URL(link.url);
  const result = link.mode === 'none'
    ? { destination: target.href, values: {} as UtmValues }
    : campaignUrl(target.href, link, channel, entry, link.code, link.mode === 'mapped' ? settings.aliases : {});
  const path = '/s/' + link.code + '/' + (channel.code ? channel.code + '/' : '') + (entry === 'qr' ? 'qr/' : '');
  return {
    path,
    destination: result.destination,
    forward: link.mode === 'none' ? [] : forwardedKeys(settings.forward),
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
