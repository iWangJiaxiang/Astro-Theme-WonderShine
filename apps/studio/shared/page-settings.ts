import type { Field, Json, SettingsSchema } from './types.js';
import { threadFeedFields } from './settings.js';
import { storedMediaPath } from './media.js';
import { isChannelIcon, isChannelUrl, isSubscriptionFeed } from '../../../packages/theme/src/lib/subscription-channels.js';
import { supportsMarkdown } from '../../../packages/theme/src/lib/robots.js';

const field = (path: string, label: string, value: Json = '', kind: Field['kind'] = 'text', hint?: string): Field => ({ path, label, default: value, kind, hint });
const group = (id: string, title: string, file: string, description: string, fields: Field[]): SettingsSchema => ({ id, title, file, description, fields });

export const subscriptionChannelsPath = 'extra.subscribe.channels';
export const subscriptionPromptPath = 'extra.subscribe.feed_prompt';

// Older versions of Studio can still save the original link fields.
export const legacySubscriptionFields = [
  field('extra.subscribe.wechat_url', '公众号订阅链接'),
  field('extra.subscribe.follow_url', 'Follow 订阅链接'),
  field('extra.subscribe.rss_url', 'RSS 订阅链接'),
];

export function channelIssue(channel: Json): { field: string; message: string } | undefined {
  if (!channel || typeof channel !== 'object' || Array.isArray(channel)) return { field: 'type', message: '请选择渠道类型。' };
  const type = channel.type ?? 'link';
  if (!isSubscriptionFeed(type)) {
    if (type !== 'link' && type !== 'qrcode') return { field: 'type', message: '请选择渠道类型。' };
    if (typeof channel.name !== 'string' || !channel.name.trim()) return { field: 'name', message: '请填写渠道名称。' };
    if (type === 'qrcode') {
      const image = channel.image;
      if (typeof image !== 'string' || !image.startsWith('/') || !storedMediaPath(image, 'public')) {
        return { field: 'image', message: '请选择或上传二维码图片。' };
      }
    } else if (!isChannelUrl(channel.url)) {
      return { field: 'url', message: '请输入完整的 HTTP(S) 链接或以 / 开头的站内路径。' };
    }
  }
  if (channel.icon !== undefined && !isChannelIcon(channel.icon)) return { field: 'icon', message: '请从图标库选择图标。' };
}

// These groups are available from their page layout, not in the global sidebar.
export const pageSettingsSchemas: SettingsSchema[] = [
  group('page-about-profile', '头像与个人信息', 'config.toml', '关于页头像、照片与性格卡片。头像也用于站点中的个人信息组件。', [
    field('extra.site.author.avatar', '头像', '', 'text', '同时用于站点个人信息组件。'), field('extra.site.author.about_image', '个人照片'), field('extra.site.author.mbti', 'MBTI', '', 'text', '在「介绍与组件」的组件顺序中添加「性格与照片」后显示。'),
    field('extra.about.hobby.loading_bar', '爱好卡片进度条背景'),
  ]),
  group('page-about-skills', '技能清单', 'data.toml', '关于页职业经历组件中的技能图标与名称。', [
    field('skill.svg_sprite', '默认 SVG 图标集', '/img/icons/sprite.svg'),
    field('skill.items', '技能', [], 'structured', '「介绍与组件」中「个人标签与经历」下的「显示职业与技能」控制这份清单是否公开。'),
  ]),
  group('page-about-reward', '赞赏名单', 'config.toml', '启用后在关于页正文下方显示赞赏组件。', [
    field('extra.about_reward.enable', '启用赞赏名单', false, 'boolean'), field('extra.about_reward.title', '标题'),
    field('extra.about_reward.content', '说明', '', 'textarea'), field('extra.about_reward.reward_number', '突出显示的金额门槛', 10, 'number'),
    field('extra.about_reward.reward', '赞赏按钮', { enable: false, enable_wz: true, name: '赞赏作者', wxPay: '', alipay: '' }, 'structured'),
    field('extra.about_reward.sponsors', '赞赏者', [], 'structured'),
  ]),
  group('page-equipment-header', '装备页横幅', 'config.toml', '装备页面顶部的图片、标题和跳转按钮。', [
    field('extra.equipment.background_img', '横幅图片'), field('extra.equipment.small_title', '小标题'), field('extra.equipment.big_title', '主标题'),
    field('extra.equipment.detail', '介绍', '', 'textarea'), field('extra.equipment.btn_title', '按钮文字'), field('extra.equipment.btn_url', '按钮链接'),
  ]),
  group('page-equipment-items', '设备清单', 'data.toml', '按分组维护设备名称、图片、型号、描述和详情链接。', [
    field('equipment.groups', '设备分组', [], 'structured'),
  ]),
  group('page-friends-layout', '友链页展示', 'config.toml', '动态模式使用 JSON 友链；静态模式使用 TOML 友链。标题由两种模式共享。', [
    field('extra.friend.small_title', '小标题'), field('extra.friend.big_title', '主标题'),
    field('extra.friend.dynamic_render', '使用动态友链', true, 'boolean', '开启使用动态友链清单，关闭使用静态友链清单。'), field('extra.friend.prefer_local_logo', '优先使用本地图标', true, 'boolean'),
  ]),
  group('page-friends-static', '静态友链清单', 'data.toml', '关闭动态友链时生效；动态模式请编辑「动态友链清单」。', [
    field('friend.groups', '友链分组', [], 'structured'),
  ]),
  group('page-music', '音乐播放器', 'config.toml', '音乐页与导航音乐组件共用这一组歌单和音乐服务配置。', [
    field('extra.tool.nav_music.enable', '启用播放器', false, 'boolean', '本组设置与导航播放器共用。'), field('extra.tool.nav_music.id', '歌单 ID', '', 'text', '填写歌单 ID 并启用后才显示播放器。'),
    field('extra.tool.nav_music.server', '音乐服务', 'tencent'), field('extra.tool.nav_music.all_playlist', '完整歌单链接'),
    field('extra.tool.nav_music.meting_api', 'Meting API 地址'),
  ]),
  group('page-wechat', '公众号名片', 'config.toml', '公众号页的二维码、头像、名称、简介和扫码帮助。留空的名称使用站点作者，头像使用站点 Logo。', [
    field('extra.wechat.qrcode', '公众号二维码', '', 'text', '设置二维码后才显示扫码提示和帮助链接。'), field('extra.wechat.avatar', '公众号头像', '', 'text', '留空使用站点 Logo。'),
    field('extra.wechat.name', '公众号名称', '', 'text', '留空使用站点作者。'), field('extra.wechat.description', '公众号简介'),
    field('extra.wechat.tips', '二维码提示'), field('extra.wechat.help_text', '帮助文字'),
    field('extra.wechat.help_url', '帮助链接'),
  ]),
  group('page-archives', '归档页侧栏', 'config.toml', '归档正文自动汇总文章。以下侧栏配置与首页共用。', [
    field('extra.sidebar.widgets.indexWidget', '侧栏组件顺序', [], 'structured'),
    field('extra.sidebar.recent_posts_count', '最近文章数量', 4, 'number', '本组设置与首页侧栏共用。'), field('extra.sidebar.category_quantity', '分类数量', 0, 'number'),
    field('extra.sidebar.tag_quantity', '标签数量', 6, 'number'), field('extra.sidebar.archives_quantity', '归档数量', 0, 'number'),
  ]),
  group('page-subscribe', '订阅入口', 'config.toml', '开关控制卡片显示，上下箭头调整顺序。隐藏卡片不影响订阅文件的生成。', [
    field(subscriptionChannelsPath, '订阅渠道', [], 'structured'),
    field(subscriptionPromptPath, '默认订阅提示模板', '', 'textarea', '支持 {name}、{format} 和 {url}。省略 {url} 时，地址自动另起一行。'),
    field('generate_feeds', '生成 RSS 和 Atom 订阅源', false, 'boolean', '按当前语言的输出格式生成文件。关闭后对应卡片暂时隐藏，显示偏好和排序会保留。'),
    field('extra.feed.full_content_in_feed', '综合 RSS 和 Atom 输出全文', false, 'boolean', '开启后，有摘要的文章也会附上全文。关闭时，无摘要的文章仍附全文，动态使用摘录或全文。此开关不影响独立的全文 RSS。'),
    ...threadFeedFields,
  ]),
];

export interface PageProfile { label: string; description: string; groups: { id: string; label: string }[] }
const subscriptionGroup = { id: 'page-subscribe', label: '订阅入口' };
const profiles: Record<string, PageProfile> = {
  'about': { label: '关于页', description: '正文和关于页组件分别维护；组件位置由「组件顺序」控制。', groups: [
    { id: 'about', label: '介绍与组件' }, { id: 'page-about-profile', label: '个人信息' }, { id: 'page-about-skills', label: '技能清单' }, { id: 'page-about-reward', label: '赞赏名单' },
  ] },
  'equipment': { label: '装备页', description: '发布后，读者可以在横幅和设备清单之间看到 Markdown 正文。横幅和清单分别在页面设置中维护。', groups: [
    { id: 'page-equipment-header', label: '横幅' }, { id: 'page-equipment-items', label: '设备清单' },
  ] },
  'friends': { label: '友链页', description: '友链清单与正文中的申请说明分别维护。请选择与渲染模式对应的清单。', groups: [
    { id: 'page-friends-layout', label: '展示方式' }, { id: 'friends', label: '动态友链清单' }, { id: 'page-friends-static', label: '静态友链清单' },
  ] },
  'music': { label: '音乐页', description: '页面显示歌单播放器，页面标题来自文稿标题；此模板不显示 Markdown 正文。', groups: [{ id: 'page-music', label: '播放器' }] },
  'wechat': { label: '公众号页', description: '页面显示公众号名片；此模板不显示 Markdown 正文。', groups: [{ id: 'page-wechat', label: '公众号名片' }] },
  'subscribe': {
    label: '订阅页',
    description: '订阅卡片默认在正文上方。要放在导语后，请在 Markdown 正文中另起一行写 {{ subscribe_list() }}。在「页面设置」中管理订阅源、链接和二维码。',
    groups: [subscriptionGroup],
  },
  'archives': { label: '归档页', description: '文章列表自动生成，此模板不显示 Markdown 正文。标签名称在「标签与分类」中统一维护。', groups: [
    { id: 'page-archives', label: '侧栏' }, { id: 'taxonomies', label: '标签与分类' },
  ] },
  'empty': { label: '普通页面', description: '本页由 Markdown 正文生成，没有独立的模板配置。隐私政策、版权说明等请直接编辑正文。', groups: [] },
};

export const childLayoutChoices = Object.entries(profiles).map(([value, profile]) => ({ value, label: profile.label }));
export function pageDisplaysBody(layout: string): boolean {
  return !Object.hasOwn(profiles, layout) || supportsMarkdown(layout);
}

export function pageProfile(layout: string, body = ''): PageProfile {
  const profile = profiles[layout || 'empty'] || { label: '自定义模板', description: '此模板尚未登记专属配置表单；可编辑页面正文与属性。', groups: [] };
  if (!pageDisplaysBody(layout)) return profile;
  if (!/\{\{\s*subscribe_list\s*\(/.test(body)) return profile;
  const description = '订阅地址和自定义渠道会显示在正文中 subscribe_list 短代码的位置。可在「页面设置」中调整。';
  if (layout === 'subscribe') return { ...profile, description };
  return {
    ...profile,
    description: layout && layout !== 'empty' ? profile.description : description,
    groups: [...profile.groups, subscriptionGroup],
  };
}
