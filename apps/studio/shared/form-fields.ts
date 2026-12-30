import { isChannelUrl } from '../../../packages/theme/src/lib/subscription-channels.js';
import { trackingScript } from '../../../packages/theme/src/lib/tracking-script.js';
import { dateParts, normalizedDate } from '../../../packages/theme/src/lib/date-parts.js';
import { calendarDay, defaultTimeZone as defaultSiteTimeZone } from '../../../packages/theme/src/lib/date-display.js';
import type { Choice } from './choices.js';
import type { Json } from './types.js';

export { dateParts, defaultSiteTimeZone };

const choices = (values: string[], labels = values): Choice[] => values.map((value, i) => ({ value, label: labels[i] }));
export const aboutWidgets = choices(
  ['about-reward', 'author-career', 'content-idea', 'hobby', 'hello-about', 'like-music', 'personalities-photo', 'statistics-map', 'textarea'],
  ['赞赏', '职业与技能', '个人介绍和创作方向', '兴趣爱好', '问候语', '音乐偏好', '性格与照片', '统计与地图', '文字卡片'],
);
export const sidebarWidgets = choices(['adbox', 'archives', 'categories', 'comments', 'custom_html', 'friend-link', 'music', 'power', 'profile', 'recent-posts', 'stat', 'steam', 'tags-stat', 'tags', 'toc', 'visit-posts', 'wechat'], ['广告', '归档', '分类', '最新评论', '自定义 HTML', '通讯录', '音乐', '赞助', '个人卡片', '最近文章', '统计', 'Steam', '标签与归档统计', '标签', '目录', '热门文章', '公众号']);
export function fieldChoices(path: string): Choice[] | undefined {
  const key = path.split('.').at(-1);
  if (/^shortlinks\.links\.\d+\.mode$/.test(path)) {
    return choices(['standard', 'mapped', 'none'], ['标准 UTM', '使用参数映射', '保留原网址']);
  }
  if (path === 'extra.theme.channel') return choices(['latest', 'next', 'canary'], ['最新', '预览', '开发']);
  if (key === 'color_scheme') return choices(['system', 'light', 'dark'], ['跟随系统', '浅色', '深色']);
  if (key === 'target') return choices(['_self', '_blank'], ['当前窗口', '新窗口']);
  if (key === 'display_style') return choices(['beautify', 'default'], ['卡片', '简洁']);
  if (key === 'mbti') return choices(['','intj','intp','entj','entp','infj','infp','enfj','enfp','istj','isfj','estj','esfj','istp','isfp','estp','esfp'], ['不显示', 'INTJ 建筑师','INTP 逻辑学家','ENTJ 指挥官','ENTP 辩论家','INFJ 提倡者','INFP 调停者','ENFJ 主人公','ENFP 竞选者','ISTJ 物流师','ISFJ 守卫者','ESTJ 总经理','ESFJ 执政官','ISTP 鉴赏家','ISFP 探险家','ESTP 企业家','ESFP 表演者']);
  if (path === 'extra.tool.nav_music.server') return choices(['tencent', 'netease', 'kugou', 'kuwo', 'baidu'], ['QQ 音乐', '网易云音乐', '酷狗', '酷我', '百度音乐']);
  if (path === 'extra.style.font_family') return choices(['PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', 'system-ui', 'sans-serif'], ['苹方', '微软雅黑', '思源黑体', '系统字体', '无衬线字体']);
  if (/^extra\.about\.widget_list\.\d+$/.test(path)) return aboutWidgets;
  if (/^extra\.sidebar\.widgets\..*\.widget$/.test(path)) return sidebarWidgets;
  if (/^extra\.about\.hobbies\.\d+\.class$/.test(path)) return choices(['', 'game-lol', 'game-wolf', 'comic-content'], ['通用卡片', '游戏卡片', '兴趣卡片', '动漫卡片']);
}
export function fieldControl(path: string): 'color' | 'date' | 'icon' | 'symbol' | 'emoji' | 'text' {
  const key = path.split('.').at(-1) || '';
  if (['date', 'updated', 'start_date', 'end_date'].includes(key)) return 'date';
  if (key.endsWith('_skin') || ['color', 'bg_color', 'authorInfoColor'].includes(key) || /^extra\.about\.careers\.tags\.\d+\.background$/.test(path)) return 'color';
  if (key === 'icon') return 'icon';
  if (key === 'svg_symbol_id') return 'symbol';
  if (key === 'emoji' || /^extra\.about\.author_info_(left|right)_tags\.\d+$/.test(path)) return 'emoji';
  return 'text';
}
export const isPostReference = (path: string) => path === 'post.today_recommend.post_path' || /^(post|geo)\.recommend_posts\.\d+$/.test(path);
export const isLinkField = (path: string) =>
  !path.startsWith('shortlinks.') && /(?:^|\.)(?:href|url|link|button_url|btn_url|wechat_url|follow_url)$/.test(path);

export function entryAddressError(value: unknown, menu: boolean) {
  const address = typeof value === 'string' ? value.trim() : '';
  if (menu && !address) return '';
  if (!/[\s\\]/.test(address)) {
    if (/^(?:[?#]|\.\.?\/)/.test(address)) return '';
    if (menu && /^(?:mailto:|tel:|sms:)[^:]+$/i.test(address)) return '';
  }
  if (isChannelUrl(address)) return '';
  return '请输入完整的网址（例如 https://example.com）或以 / 开头的站内路径。';
}

export const analyticsScriptPath = 'extra.site.analytics.custom.script';

export function analyticsScriptError(value: unknown, enabled: boolean) {
  try {
    if (!trackingScript(String(value ?? '')) && enabled) return '启用访问统计前，请先填写统计脚本。';
  } catch (error) {
    return error instanceof Error ? error.message : '请仅粘贴完整的 script 标签';
  }
  return '';
}

export function settingsFieldErrors(path: string, value: Json, previous: unknown, timezone?: unknown): Record<string, string> {
  const errors: Record<string, string> = {};
  if (path === 'title' && !String(value || '').trim()) errors[path] = '请填写站点名称。';
  if (path === 'extra.site.email' && value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(value))) {
    errors[path] = '请输入完整的邮箱地址，例如 editor@example.com。';
  }
  if (path === 'extra.site.start_year' && value && !/^[1-9]\d{3}$/.test(String(value))) {
    errors[path] = '建站年份请填写四位数字，例如 2024。';
  } else if (path === 'extra.site.start_year' && value) {
    try {
      const currentYear = calendarDay(new Date(), typeof timezone === 'string' ? timezone : undefined).slice(0, 4);
      if (Number(value) > Number(currentYear)) errors[path] = '建站年份不能晚于站点所在时区的当前年份。';
    } catch {
      // The timezone field reports its own error.
    }
  }
  if (path === 'extra.tool.nav_music.id' && value && !/^[a-z0-9_-]+$/i.test(String(value))) {
    errors[path] = '请填写歌单 ID，使用字母、数字、短横线或下划线。';
  }
  if (['extra.tool.nav_music.all_playlist', 'extra.tool.nav_music.meting_api', 'extra.wechat.help_url',
       'extra.site.compliance_security_link', 'post.today_recommend.url'].includes(path)
    && value && !isChannelUrl(value)) {
    errors[path] = '请输入完整的 HTTP(S) 链接或以 / 开头的站内路径。';
  }
  if (['recent_posts_count', 'category_quantity', 'tag_quantity', 'archives_quantity'].some(name => path === 'extra.sidebar.' + name)
    && (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)) {
    errors[path] = '侧栏显示数量必须是非负整数。';
  }
  if (path === 'skill.items' && Array.isArray(value)) {
    const existing = Array.isArray(previous) ? previous.map(item => JSON.stringify(item)) : [];
    value.forEach((skill, index) => {
      const old = existing.indexOf(JSON.stringify(skill));
      if (old >= 0) {
        existing.splice(old, 1);
        return;
      }
      const visible = skill && typeof skill === 'object' && !Array.isArray(skill) &&
        [skill.name, skill.logo, skill.icon, skill.svg_symbol_id].some(value => typeof value === 'string' && value.trim());
      if (!visible) errors[`${path}.${index}.name`] = '请填写技能名称，或为技能选择图标。';
    });
  }
  if ((path === 'post.tags' || path === 'post.categories') && Array.isArray(value)) {
    const seen = new Set<string>();
    value.forEach((row, index) => {
      const record = row && typeof row === 'object' && !Array.isArray(row);
      const id = record ? row.id : row;
      const key = path + '.' + index + (record ? '.id' : '');
      if (typeof id !== 'string' || !id.trim()) errors[key] = '请填写词条 ID。';
      else if (seen.has(id)) errors[key] = '词条 ID 必须唯一，请换一个未使用的 ID。';
      else seen.add(id);
    });
  }
  if (path === 'extra.equipment.btn_url' || path === 'extra.about.music' || path === 'extra.about.hobbies') {
    const key = path === 'extra.about.music' ? 'link' : 'url';
    const address = (entry: unknown) => entry && typeof entry === 'object' && key in entry
      ? (entry as Record<string, unknown>)[key] : undefined;
    const old = Array.isArray(previous) ? previous.map(address) : [];
    function check(field: string, url: unknown) {
      const issue = entryAddressError(url, true);
      if (!issue) return;
      const index = old.indexOf(url);
      if (index >= 0) old.splice(index, 1);
      else errors[field] = issue;
    }
    if (Array.isArray(value)) value.forEach((row, index) => check(path + '.' + index + '.' + key, address(row)));
    else if (path === 'extra.about.music') {
      if (address(value) !== address(previous)) check(path + '.link', address(value));
    } else if (value !== previous) check(path, value);
  }
  return errors;
}

export function isFriendGroup(path: string): boolean {
  return /^(?:friend\.)?groups\.\d+$/.test(path);
}

export function isFriendLink(path: string): boolean {
  return /^(?:groups\.\d+\.links|friend\.groups\.\d+\.items)\.\d+$/.test(path);
}

// Only fill absent keys. Explicit false, zero and empty values always win.
export function mergeDefaults(value: Json | undefined, defaults: Json): Json {
  if (value === undefined || value === null) return structuredClone(defaults);
  if (typeof value !== 'object' || Array.isArray(value) || typeof defaults !== 'object' || !defaults || Array.isArray(defaults)) return value;
  return { ...Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [key, mergeDefaults(value[key], fallback)])), ...Object.fromEntries(Object.entries(value).filter(([key]) => !Object.hasOwn(defaults, key))) };
}
export function newItem(path: string, today: string, example?: Json): Json {
  if (path === 'shortlinks.channels') return { name: '', code: '', source: '', medium: 'social' };
  if (path === 'shortlinks.parameters' || /^shortlinks\.links\.\d+\.parameters$/.test(path)) return { key: '', value: '' };
  if (path === 'extra.subscribe.channels') return { type: 'link', name: '', url: '' };
  if (path === 'extra.about.widget_list') return 'hello-about';
  if (path === 'equipment.groups') return { name: '', description: '', items: [] };
  if (/^equipment\.groups\.\d+\.items$/.test(path)) return { name: '', img: '', model: '', description: '', button_title: '', button_url: '' };
  if (path === 'friend.groups' || path === 'groups') return { display_name: '', description: '', display_style: 'beautify', [path === 'groups' ? 'links' : 'items']: [] };
  if (/^(friend\.groups\.\d+\.items|groups\.\d+\.links)$/.test(path)) return { display_name: '', description: '', url: '', logo: '' };
  if (path === 'skill.items') return { name: '', bg_color: '#425AEF', svg_symbol_id: '' };
  if (path === 'extra.about_reward.sponsors') return { name: '', amount: 0, date: today, avatar: '' };
  if (/^extra\.sidebar\.widgets\./.test(path)) return { widget: 'recent-posts' };
  if (path.startsWith('menu.') && !path.endsWith('menus')) return { name: '', menus: [] };
  if (path.endsWith('menus')) return { name: '', href: '/', icon: '', target: '_self' };
  if (path === 'post.tags' || path === 'post.categories') return { id: '', name: '', index: 0 };
  if (path === 'extra.about.photos') return { url: '', description: '' };
  if (path === 'extra.about.careers.tags') return { background: '#425AEF', occupation: '' };
  if (path === 'extra.about.hobbies') return { tips: '', title: '', uid: '', class: '', url: '', bg_url: '' };
  if (path === 'extra.about.map.authorInfo') return { authorInfoTitle: '', authorInfoContent: '', authorInfoColor: '#425AEF' };
  return blankItem(example);
}
function blankItem(value: Json | undefined): Json {
  if (Array.isArray(value)) return [];
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, blankItem(item)]));
  return typeof value === 'number' ? 0 : typeof value === 'boolean' ? false : '';
}
export function localDate(now = new Date()): string {
  return `${String(now.getFullYear()).padStart(4, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export function isActivityTimestamp(value: string): boolean {
  const parts = dateParts(value);
  if (!parts || parts.separator !== 'T' || parts.time.length < 8) return false;
  return parts.zone === 'Z' || parts.zone.startsWith('+') || parts.zone.startsWith('-');
}

export function publicationDateLabel(
  value: string | undefined,
  locale: string,
  timeZone?: string,
  display: 'date' | 'compact' | 'datetime' = 'datetime',
) {
  if (!value) return '—';
  const date = normalizedDate(value);
  if (!date) return value;
  const options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeZone };
  if (date.length === 10) {
    options.timeZone = 'UTC';
  } else if (display === 'datetime') {
    options.timeStyle = 'medium';
    options.hourCycle = 'h23';
  }
  if (display === 'compact' && locale.startsWith('zh')) {
    const format = new Intl.DateTimeFormat(locale, {
      timeZone: options.timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return format.format(new Date(date)).replaceAll('/', '-');
  }
  return new Intl.DateTimeFormat(locale, options).format(new Date(date));
}

export function timeToSeconds(time: string) {
  return time.length === 5 ? `${time}:00` : time.slice(0, 8);
}

export function currentTimestamp() {
  return new Date().toISOString().slice(0, 19) + 'Z';
}

// Calendar dates and explicit offsets belong to the author. UTC instants
// (including legacy timestamps read as UTC by the theme) use the device clock.
export function editorDateParts(value: string) {
  const parts = dateParts(value);
  if (!parts?.time || /^[+-]/.test(parts.zone)) return parts;
  const instant = new Date(`${parts.date}T${timeToSeconds(parts.time)}Z`);
  return {
    ...parts,
    date: localDate(instant),
    time: instant.toTimeString().slice(0, 8) + parts.time.slice(8),
    zone: 'Z',
  };
}

export function editorTimeZone(value: string) {
  const offset = dateParts(value)?.zone;
  if (offset && /^[+-]/.test(offset)) return 'UTC' + offset;
  const instant = new Date(normalizedDate(value) ?? Date.now());
  // Historical local offsets can include seconds, even while typing a year.
  const offsetSeconds = Math.round(-instant.getTimezoneOffset() * 60);
  if (!offsetSeconds) return 'UTC';
  const totalSeconds = Math.abs(offsetSeconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const seconds = totalSeconds % 60;
  const fields = seconds ? [hours, minutes, seconds] : [hours, minutes];
  const clock = fields.map(part => String(part).padStart(2, '0')).join(':');
  return `UTC${offsetSeconds < 0 ? '-' : '+'}${clock}`;
}

export function editorDateValue(date: string, time: string, zone: string, separator = 'T') {
  if (!time) return date;
  if (zone && zone !== 'Z') return date + separator + time + zone;
  // Derive the offset on the chosen day (including daylight-saving changes).
  const instant = new Date(`${date}T${timeToSeconds(time)}`);
  const utc = instant.toISOString();
  return utc.slice(0, 10) + separator + utc.slice(11, 19) + time.slice(8) + 'Z';
}

export function updateDate(value: string, part: 'date' | 'time', next: string): string {
  const current = editorDateParts(value);
  if (part === 'date') {
    if (!next || !current?.time) return next;
    if (next === current.date) return value;
    return editorDateValue(next, current.time, current.zone, current.separator);
  }
  if (!current?.date) return value;
  if (next === timeToSeconds(current.time)) return value;
  return editorDateValue(current.date, timeToSeconds(next), current.zone, current.separator);
}
