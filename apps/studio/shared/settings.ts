import { promotionSettings } from '../../../packages/theme/src/lib/promotion.js';
import type { Field, Json, Settings, SettingsSchema } from './types.js';
import { defaultThreadTitleLength, threadTitleBodyLimit, usesEnglishWords } from '../../../packages/theme/src/lib/feed-config.js';
import { homeThreadDefaults, isHomeThreadLimit } from '../../../packages/theme/src/lib/home-thread-config.js';

const field = (path: string, label: string, value: Json = '', kind: Field['kind'] = 'text', hint?: string): Field => ({ path, label, default: value, kind, hint });

export function supportsLanguageSettings(group: string) {
  return ['site', 'about', 'friends', 'taxonomies', 'navigation', 'recommendations', 'geo', 'activity'].includes(group);
}

export const geoRecommendationsPath = 'geo.recommend_posts';
export const legacyAuthorProfiles = field('extra.site.author.same_as', '作者公开资料链接', [], 'structured');

export const expandedThreadCountPath = 'extra.activity.home_expanded_count';
export const homeThreadFields = [
  field('extra.activity.home_disable_expansion', '禁止展开首页动态', false, 'boolean', '开启后，桌面端和手机端始终保持收起。读者仍可点击「更多」查看全部动态。'),
  field('extra.activity.home_thread_count', '收起时的动态条数', homeThreadDefaults.home_thread_count, 'number', '设为 0 时仅受展开条数和可用高度限制。'),
  field(expandedThreadCountPath, '展开后的动态条数', homeThreadDefaults.home_expanded_count, 'number', '首页最多展示的公开动态条数。请输入正整数，默认 8 条。'),
  field('extra.activity.home_first_lines', '首条正文行数', homeThreadDefaults.home_first_lines, 'number', '超出后下一行渐隐，设为 0 时不限行数。'),
  field('extra.activity.home_other_lines', '其余正文行数', homeThreadDefaults.home_other_lines, 'number', '超出后下一行渐隐，设为 0 时不限行数。'),
];

export function homeThreadLimitError(path: string, value: unknown) {
  if (path === expandedThreadCountPath && !isHomeThreadLimit(value, 1)) {
    return '展开后的动态条数必须是正整数。';
  }
  if (homeThreadFields.some(field => field.path === path && field.kind === 'number') && !isHomeThreadLimit(value)) {
    return '首页动态数量和行数必须是非负整数。';
  }
  return '';
}

export const threadPrefixPath = 'extra.feed.thread_title_prefix';
export const threadLengthPath = 'extra.feed.thread_title_length';
export const threadFeedFields = [
  field(threadPrefixPath, '标题前缀', '', 'text', '留空时直接以动态正文开头。英文前缀与正文的单词之间会自动加空格，也可以自带分隔符。'),
  field(threadLengthPath, '标题总长度', defaultThreadTitleLength, 'number'),
];

export function threadTitleError(prefix: string, length: number, language: string) {
  if (!Number.isSafeInteger(length) || length < 1) return '标题总长度必须是正整数。';
  if (threadTitleBodyLimit(prefix, length, language) === 0) {
    return usesEnglishWords(language)
      ? '请缩短前缀或增加总长度，至少为正文留一个单词。'
      : '请缩短前缀或增加总长度，至少为正文留一个字符。';
  }
  return '';
}

export function affectedThreadTitles(
  overrides: Settings['threadTitleOverrides'],
  changes: Record<string, Json>,
  prefix: string,
  length: number,
) {
  const languages: string[] = [];
  for (const [language, fields] of Object.entries(overrides ?? {})) {
    const prefixChanged = fields.prefix === undefined && Object.hasOwn(changes, threadPrefixPath);
    const lengthChanged = fields.length === undefined && Object.hasOwn(changes, threadLengthPath);
    if (!prefixChanged && !lengthChanged) continue;
    if (threadTitleError(fields.prefix ?? prefix, fields.length ?? length, language)) languages.push(language);
  }
  return languages;
}

export const blogStyleFields = [
  field('extra.style.theme_light_skin', '浅色主题色', '#425AEF'), field('extra.style.theme_dark_skin', '深色主题色', '#f2b94b'),
  field('extra.style.color_scheme', '默认颜色模式', 'system', 'text', '跟随设备设置，或固定为浅色 / 深色'),
  field('extra.style.font_family', '字体', 'PingFang SC'),
];
const themeFields = [
  ...blogStyleFields, field('extra.style.universe', '深色模式粒子效果', true, 'boolean'),
  field('extra.theme.channel', '版本渠道', 'latest'),
  field('extra.theme.pinned', '固定版本', false, 'boolean', '关闭时，保存渠道或应用更新会选用该渠道的当前版本。'),
  field('extra.theme.version', '指定版本', '', 'text', '例如 0.2.1。留空则固定到所选渠道当前的版本。'),
];

// Older Studio clients still read and save this settings group.
export const legacyAppearance: SettingsSchema = {
  id: 'appearance', title: '外观样式', description: '沿用主站的主题色、字体和明暗模式。管理中心将在保存后同步应用。',
  file: 'config.toml', fields: themeFields,
};

export const settingsSchemas: SettingsSchema[] = [
  { id: 'site', title: '站点信息', description: '让读者认识你的站点。修改会写入 config.toml 对应字段。', file: 'config.toml', fields: [
    field('title', '站点名称'), field('description', '站点简介', '', 'textarea'),
    field('author', '作者', '', 'text', '更换作者后，请在「页面」中检查各语言的关于页正文和个人信息，手写内容会保留原样。'),
    field('extra.site.author.alternate_name', '作者别名', '', 'text', '可填英文名或笔名，与站点作者一起用于 AI 索引和网页结构化数据。'),
    field('extra.site.author.bio', '个人简介', '', 'textarea', '用于关于页和两份 AI 索引。可按语言单独填写，明确留空时隐藏。'),
    field('base_url', '站点地址', '/', 'text', '正式站点完整地址，例如 https://blog.example.com'),
    field('timezone', '站点时区', 'Asia/Shanghai', 'text', '所有语言使用同一时区，例如 Asia/Shanghai 或 America/New_York。'),
    field('default_language', '默认语言', 'zh', 'text', '要添加语言，请在 config.toml 中配置 languages。更改默认语言会改变现有内容的语言归属。'),
    field('extra.site.seo', 'SEO 描述', '', 'textarea'),
    field('extra.site.logo', '站点标志', '', 'text', '留空时使用主题标志。'),
    field('extra.site.favicon', '浏览器图标', '', 'text', '清空后使用站点标志。'),
    field('extra.site.default_cover', '默认封面', '', 'text', '留空时，无封面的文章使用主题封面。'),
    field('extra.site.email', '联系邮箱'), field('extra.site.start_year', '建站年份'), field('extra.site.compliance_icp', 'ICP备案号'),
    field('extra.site.compliance_security', '公安备案号'),
    field('extra.site.compliance_security_link', '公安备案链接', '', 'text', '不填写链接时，页脚仅显示备案号。'),
    field('extra.site.author.avatar', '作者头像', '', 'text', '留空时使用站点标志。'),
    field('extra.site.author.about_image', '个人照片', '', 'text', '用于关于页的「性格与照片」卡片。'),
    // Omitted fields inherit packages/theme/defaults/config.toml. The starter explicitly opts out.
    field('extra.post.copyrights.enable', '显示文章版权声明', true, 'boolean', '控制版权标记和文末声明。关闭后保留已填写的文字。'),
    field('extra.post.copyrights.content', '原创文章声明', '', 'textarea', '显示在原创文章末尾。可按语言单独设置，留空不显示。支持 HTML，请只使用可信内容。'),
    field('extra.post.copyrights.reprintContent', '转载文章声明', '本文是转载文章，版权归原作者所有。建议访问原文，转载本文请联系原作者。\n', 'textarea', '文章填写了转载来源时使用这段文字。留空不显示。支持 HTML，请只使用可信内容。'),
  ] },
  { id: 'promotion', title: '推广与短链', description: '管理短链、投放渠道和 UTM 参数。保存后随博客发布。', file: 'data.toml', fields: [
    field('shortlinks', '推广设置', promotionSettings(), 'structured'),
  ] },
  { id: 'analytics', title: '访问统计', description: '访问统计使用自定义 JS。关闭后仍可生成推广链接和使用短链。', file: 'config.toml', fields: [
    field('extra.site.analytics.custom.enable', '启用自定义统计脚本', false, 'boolean'),
    field('extra.site.analytics.custom.script', '网页追踪脚本（自定义 JS）', '', 'textarea', '仅粘贴可信的完整 script 标签。脚本可访问公开页面和访客数据，请勿填写私钥。Studio 不执行脚本。'),
    field('extra.site.analytics.custom.shortlinks', '也在短链跳转页加载脚本', false, 'boolean', '仅在「推广与短链」的「跳转与统计」中已开启短链打开事件时生效。脚本可监听 wondershine:shortlink。请在跳转页关闭自动浏览统计，避免重复计数。'),
  ] },
  { id: 'social', title: '社交媒体', description: '统一管理侧栏、页脚 Logo 两侧和 AI 索引的链接。各处可独立排序。', file: 'config.toml', fields: [
    field('extra.geo.show_social_links', '在 GEO 中显示社交媒体', false, 'boolean', '只控制 llms.txt 和 llms-full.txt 的社交区。关闭后保留选择，网页和作者身份不受影响。'),
    field('extra.footer.social_media.img_enable', '显示页脚中央 Logo', true, 'boolean'),
    field('extra.social', '社交链接', {}, 'structured'),
  ] },
  { id: 'robots', title: '抓取许可', description: '抓取规则和 GEO 设置适用于所有语言。重新构建并发布后生效。', file: 'config.toml', fields: [
    field('extra.robots.allow', '允许爬虫抓取本站', true, 'boolean', '关闭后禁止抓取全站，保留下方各项设置。'),
    field('extra.geo.enable', '启用生成式引擎优化（GEO）', true, 'boolean', '仅为允许收录的内容生成 llms.txt、llms-full.txt 和 Markdown 正文。'),
    field('extra.robots.block_ai_training', '禁止 AI 训练爬虫抓取', true, 'boolean', '通过 robots.txt 要求 GPTBot、ClaudeBot 和 CCBot 不抓取本站。AI 搜索爬虫仍适用通用规则。'),
    field('extra.robots.articles', '所有文章页', true, 'boolean', '包括文章详情、归档、分页和仅显示文章的筛选页。'),
    field('extra.robots.threads', '所有动态页', true, 'boolean', '包括动态详情、动态列表、分页和仅显示动态的筛选页。'),
    field('extra.robots.timeline', '时间线页', true, 'boolean'),
    field('extra.robots.topics', '话题列表与详情', true, 'boolean'),
    field('extra.robots.taxonomies', '标签与分类页', true, 'boolean'),
    field('extra.robots.collections', '合集与章节', true, 'boolean'),
    field('extra.robots.friends', '友链页', true, 'boolean'),
    field('extra.robots.index_friends', '允许搜索引擎收录友链页', false, 'boolean', '默认允许抓取友链页，但要求搜索引擎不收录、不跟踪链接。'),
    field('extra.robots.about', '关于页', true, 'boolean'),
    field('extra.robots.equipment', '装备页', true, 'boolean'),
    field('extra.robots.music', '音乐页', true, 'boolean'),
    field('extra.robots.wechat', '公众号页', true, 'boolean'),
  ] },
  { id: 'navigation', title: '导航菜单', description: '管理顶部、折叠菜单和页脚链接；可以添加、删除和调整顺序。', file: 'data.toml', fields: [
    field('menu.nav_menu', '顶部导航', [], 'structured'), field('menu.nav_left_menu', '左侧折叠菜单', [], 'structured'),
    field('menu.footer_menu', '页脚菜单', [], 'structured'),
  ] },
  { id: 'taxonomies', title: '标签与分类', description: '管理标签与分类的 ID、显示名称和排序。删除或更改 ID 前，请先替换内容中的引用。', file: 'data.toml', fields: [
    field('post.tags', '标签', [], 'structured'), field('post.categories', '分类', [], 'structured'),
  ] },
  { id: 'activity', title: '动态页面', description: '设置首页动态、页面说明和订阅标题。', file: 'config.toml', fields: [
    field('extra.activity.enable', '启用动态和时间线', true, 'boolean', '影响首页动态、自动导航和动态发布。关闭后仍会保留已有文件和手动添加的导航链接。'),
    field('extra.activity.threads_intro', '动态说明', '', 'textarea'),
    field('extra.activity.topics_intro', '话题说明', '', 'textarea'),
    field('extra.activity.timeline_intro', '时间线说明', '', 'textarea'),
    ...homeThreadFields,
    ...threadFeedFields,
  ] },
  { id: 'geo', title: 'GEO 管理', description: '按语言设置 llms.txt 的推荐内容，不影响首页。GEO 开关在「抓取许可」中。', file: 'data.toml', fields: [
    field(geoRecommendationsPath, '文章与章节', 'home', 'structured'),
  ] },
  { id: 'recommendations', title: '首页推荐', description: '管理主站首页推荐内容与今日推荐卡片。', file: 'data.toml', fields: [
    field('post.recommend_posts', '推荐文章', [], 'structured'), field('post.today_recommend.post_path', '今日推荐文章'),
    field('post.today_recommend.url', '今日推荐链接'), field('post.today_recommend.title', '今日推荐标题'),
    field('post.today_recommend.small_title', '今日推荐副标题'), field('post.today_recommend.cover', '今日推荐封面'),
  ] },
  { id: 'about', title: '关于页设置', description: '维护个人介绍和关于页组件。页面正文可在「页面」中编辑。', file: 'config.toml', fields: [
    field('extra.about.hello', '问候语'), field('extra.about.content', '个人介绍 HTML', '', 'textarea'),
    field('extra.about.idea', '创作方向 HTML', '', 'textarea'), field('extra.about.widget_list', '组件顺序', [], 'structured', '只显示已填写的内容。成对的卡片可以只填一张。'),
    field('extra.about.author_info_left_tags', '左侧个人标签', [], 'structured'), field('extra.about.author_info_right_tags', '右侧个人标签', [], 'structured'),
    field('extra.about.photos', '照片', [], 'structured'), field('extra.about.careers', '职业经历', {}, 'structured'),
    field('extra.about.textarea_left', '左侧文字卡片', {}, 'structured'), field('extra.about.textarea_right', '右侧文字卡片', {}, 'structured'),
    field('extra.about.hobbies', '兴趣爱好', [], 'structured'), field('extra.about.like', '关注偏好', {}, 'structured'),
    field('extra.about.music', '音乐偏好', {}, 'structured'), field('extra.about.map', '个人信息', {}, 'structured'),
  ] },
  { id: 'theme', title: '主题维护', description: '管理博客主题版本、样式和显示效果。', file: 'config.toml', fields: themeFields },
  { id: 'friends', title: '友链管理', description: '维护友链分组、站点介绍、地址和图标。', file: 'public/data/friends.json', fields: [
    field('groups', '友链分组', [], 'structured'),
  ] },
];

export const documentFields: Field[] = [
  field('extra.kind', '内容类型'), field('extra.id', '内容标识'),
  field('extra.ai_translation', 'AI 翻译', false, 'boolean'),
  field('extra.translation_ready', '可发布', false, 'boolean'),
  field('extra.translation_reviewed', '已校对', true, 'boolean'),
  field('extra.translation_source', '原文文件位置'),
  field('extra.translation_source_hash', '校对时的原文版本'),
  field('extra.topics', '关联话题', [], 'structured'),
  field('extra.references', '引用文章', [], 'structured'),
  field('title', '标题'), field('description', '摘要', '', 'textarea'), field('path', '公开 URL 路径'),
  field('slug', '网址标识（slug）', '', 'text', '只填写网址的最后一段，例如 first-song。留空时使用文件名或目录名。公开 URL 路径（path）优先。'),
  field('date', '发布时间'), field('updated', '更新时间'), field('draft', '草稿', true, 'boolean'),
  field('taxonomies.tags', '标签', [], 'structured'), field('taxonomies.categories', '分类', [], 'structured'),
  field('extra.tags', '合集展示标签', [], 'structured'),
  field('extra.cover', '文章封面'), field('extra.global_cover', '公共封面'),
  field('weight', '排序权重', 0, 'number', '权重小的排在前面。同级权重相同时，文件夹按目录路径排序，章节按标题排序。'),
  field('layout', '页面模板'),
  field('extra.wechat_url', '微信公众号链接'),
  field('generate_feeds', '生成合集订阅', null, 'boolean'),
  field('extra.in_feed', '加入 RSS 和 Atom 订阅', true, 'boolean'),
  field('extra.allow_crawling', '允许抓取本页', true, 'boolean', '仅在全站和对应页面类型均允许抓取时生效。'),
  field('extra.disable_comment', '关闭本页评论', false, 'boolean'),
  field('child_layout', '合集章节模板'), field('render', '生成合集页面', true, 'boolean'),
  field('insert_anchor_links', '标题锚点位置', 'heading'),
];

export const fieldLabels: Record<string, string> = {
  code: '渠道码', source: '流量来源', medium: '媒介', mode: '参数模式',
  key: '参数名', value: '参数值',
  name: '名称', id: '标识', index: '顺序', title: '标题', description: '描述', href: '链接', url: '地址',
  icon: '图标', target: '打开方式', menus: '子菜单', is_vertical: '纵向排列', display_name: '名称',
  display_style: '展示样式', links: '链接列表', logo: '图标地址', local_logo: '本地图标', enable: '启用',
  content: '内容', image: '图片', cover: '封面', subtitle: '副标题', tips: '提示', color: '颜色',
  authorInfo: '个人信息', authorInfoTitle: '项目', authorInfoContent: '内容', authorInfoColor: '颜色',
  items: '清单', img: '图片', model: '型号', button_title: '按钮文字', button_url: '按钮链接',
  svg_symbol_id: 'SVG 图标标识', svg_sprite: 'SVG 图标集', bg_color: '背景色', widget: '组件',
  amount: '金额', date: '日期', avatar: '头像', occupation: '职业', background: '背景', bg: '背景图片', bg_url: '背景图片',
  tittle: '标题', textarea_up: '上方文字', textarea_down: '下方文字', bottom: '底部文字',
  wxPay: '微信收款码', alipay: '支付宝收款码', enable_wz: '显示赞赏文字', StrengthenTitle: '居住地', backgroundDark: '深色地图背景', link: '链接', class: '卡片样式', uid: '账号标识', tags: '职业标签',
};
