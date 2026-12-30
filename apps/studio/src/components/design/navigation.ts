import { childLayoutChoices } from '../../../shared/page-settings';

export function hasLocalPreview(mode?: string, blogFolder?: string) {
  return !!blogFolder || (mode === 'local' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname));
}

export const navigation = [
  { id: 'home', label: '工作台', icon: 'home' },
  { id: 'article', label: '文章', icon: 'pen' },
  { id: 'thread', label: '动态', icon: 'thread' },
  { id: 'topic', label: '话题管理', icon: 'hash' },
  { id: 'collection', label: '合集管理', icon: 'book' },
  { id: 'page', label: '页面', icon: 'file' },
  { id: 'media', label: '媒体库', icon: 'image' },
  { id: 'cover-generator', label: '封面生成', icon: 'palette' },
  { id: 'photo-optimize', label: '照片优化', icon: 'camera' },
  { id: 'media-cleanup', label: '清理未引用图片', icon: 'trash' },
  { id: 'git-maintenance', label: '本地 Git 瘦身', icon: 'layers' },
  { id: 'appearance', label: '设置', icon: 'sliders' },
  { id: 'workspace', label: '工作区同步', icon: 'sync' },
  { id: 'help', label: '使用指南', icon: 'help' },
];

export const primaryNavigation = navigation.filter(item =>
  ['home', 'article', 'thread', 'media'].includes(item.id),
);

const settingIcons: Record<string, string> = {
  site: 'globe',
  promotion: 'link',
  analytics: 'globe',
  social: 'link',
  robots: 'search',
  geo: 'star',
  navigation: 'menu',
  friends: 'link',
  about: 'user',
  taxonomies: 'tag',
  recommendations: 'star',
  activity: 'thread',
  theme: 'palette',
};

export interface MenuGroup<Id extends string = string> {
  label: string;
  accessibleName?: string;
  submenuIcon?: string;
  items: { id: Id; label: string; icon: string }[];
}

export type MenuPosition = { group: string; query: string };
export const menuRoot: MenuPosition = { group: '', query: '' };

// Search terms describe the task, including words that are absent from the route title.
export const menuKeywords: Record<string, string[]> = {
  article: ['旧址', '旧链接', '旧网址', '旧地址', '别名', 'URL'],
  topic: ['专题'],
  collection: ['系列', '章节', '专辑'],
  page: ['页面模板', '模板选择'],
  friends: ['Friends'],
  'photo-optimize': ['压缩', '图片优化', '图片压缩', '照片压缩'],
  'media-cleanup': ['删除', '清理'],
  navigation: ['博客导航'],
  social: ['侧栏资料卡', '侧边栏', '页脚 Logo 左侧', '页脚 Logo 右侧'],
  analytics: ['自定义统计脚本', '网页追踪脚本（自定义 JS）', '统计脚本', '自定义 JS', '脚本', 'JavaScript', 'JS'],
};

export interface MenuSection {
  key: string;
  id: string;
  label: string;
  keywords?: string[];
  defaultLanguage?: boolean;
}

function settingsSection(group: string, title: string, keywords?: string[]): MenuSection {
  return { key: 'settings:' + group, id: title, label: title, keywords };
}

export const deploymentSection: MenuSection = {
  key: 'help', id: 'deploy', label: '上线与部署', keywords: ['部署', '首次上线检查', '配置检查'],
};

export const promotionTrackingSection: MenuSection = {
  key: 'promotion', id: 'redirect', label: '跳转与统计',
};

// Only offer sections on routes present in this workspace. Titles use the same
// message keys as the page controls so translated searches land in the same place.
export const menuSections: Record<string, MenuSection[]> = {
  page: childLayoutChoices
    .filter(template => !['about', 'friends', 'empty'].includes(template.value))
    .map(template => ({
      key: 'page-template', id: template.value, label: template.label,
      keywords: template.value === 'subscribe' ? ['subscribe', 'RSS', 'Atom', 'Feeds', '订阅渠道'] : [template.value],
    })),
  appearance: [
    { key: 'appearance', id: 'interface', label: '界面设置', keywords: ['外观样式', '本机设置', '深色', '浅色', '字体', '语言', '个人偏好', '偏好', '配色'] },
    { key: 'appearance', id: 'ai', label: 'AI 接口', keywords: ['AI 翻译'] },
    { key: 'appearance', id: 'advanced', label: '高级设置', keywords: ['调试模式', '诊断'] },
  ],
  help: [
    { key: 'help', id: 'start', label: '建站步骤' },
    deploymentSection,
    { key: 'help', id: 'tools', label: '备份与恢复', keywords: ['预览与备份', '恢复文稿'] },
    { key: 'help', id: 'faq', label: '常见问题', keywords: [
      '连接远程仓库', '仓库连接', '账号权限', 'OIDC', '工作区', '切换工作区', '反馈', '问题反馈',
      '登录过期', '会话',
    ] },
  ],
  site: [
    { ...settingsSection('site', '基本信息', ['站点地址', '站点时区', '默认语言']), defaultLanguage: true },
    settingsSection('site', '作者身份'),
    settingsSection('site', '文章版权', ['原创文章声明', '转载文章声明']),
    settingsSection('site', '站点视觉', ['站点图标', 'Logo']),
    { ...settingsSection('site', '联系与备案', ['备案', '联系邮箱', '建站年份']), defaultLanguage: true },
  ],
  theme: [
    settingsSection('theme', '主题版本', ['博客主题', '版本更新']),
    settingsSection('theme', '博客样式', ['博客外观', '站点外观']),
  ],
  navigation: [
    settingsSection('navigation', '顶部导航', ['页眉']),
    settingsSection('navigation', '左侧折叠菜单', ['侧栏菜单', '侧边栏菜单']),
    settingsSection('navigation', '页脚菜单'),
  ],
  promotion: [
    { key: 'promotion', id: 'links', label: '短链列表', keywords: ['二维码', '推广链接', '短网址', '外站短链', '本站短链', '短码'] },
    { key: 'promotion', id: 'channels', label: '投放渠道', keywords: ['渠道'] },
    { key: 'promotion', id: 'utm', label: 'UTM 参数映射' },
    promotionTrackingSection,
  ],
  about: [
    { key: 'template:about', id: 'page-about-skills', label: '技能清单' },
    { key: 'template:about', id: 'page-about-profile', label: '个人信息' },
    { key: 'template:about', id: 'page-about-reward', label: '赞赏名单' },
  ],
  friends: [
    { key: 'template:friends', id: 'page-friends-layout', label: '展示方式' },
    { key: 'template:friends', id: 'page-friends-static', label: '静态友链清单' },
    { key: 'template:friends', id: 'friends', label: '动态友链清单' },
  ],
  recommendations: [
    settingsSection('recommendations', '今日推荐'),
  ],
  activity: [
    settingsSection('activity', '首页动态'),
    settingsSection('activity', '页面说明', ['时间线说明']),
    settingsSection('activity', '动态订阅标题', ['标题前缀', '标题总长度', '订阅标题', 'Feed title']),
  ],
  robots: [
    settingsSection('robots', '内容与列表'),
    settingsSection('robots', '特殊页面'),
  ],
  taxonomies: [
    settingsSection('taxonomies', '分类'),
    settingsSection('taxonomies', '标签'),
  ],
};

interface MenuOptions {
  groups: { id: string; title: string }[];
  workspace?: boolean;
  gitMaintenance?: boolean;
}

export function studioMenuGroups(options: MenuOptions | null): MenuGroup[] {
  const available = navigation.filter(item => {
    if (item.id === 'workspace') return options?.workspace;
    if (item.id === 'git-maintenance') return options?.gitMaintenance;
    return true;
  });
  for (const group of options?.groups ?? []) {
    if (group.id === 'appearance') continue;
    available.push({ id: group.id, label: group.title, icon: settingIcons[group.id] || 'file' });
  }

  const routes = new Map(available.map(item => [item.id, item]));
  function take(ids: string[]) {
    return ids.flatMap(id => {
      const item = routes.get(id);
      routes.delete(id);
      return item ? [item] : [];
    });
  }

  const writing = take([...primaryNavigation.map(item => item.id), 'page', 'promotion']);
  const organize = take(['topic', 'collection', 'taxonomies']);
  const pages = take(['recommendations', 'navigation', 'activity', 'about', 'friends']);
  const site = take(['site', 'social', 'theme', 'analytics', 'robots', 'geo', 'git-maintenance']);
  const images = take(['cover-generator', 'photo-optimize', 'media-cleanup']);
  const studio = take(['appearance', 'help', 'workspace']);
  // Newly introduced settings remain accessible before they have a dedicated group.
  return [
    { label: '创作空间', accessibleName: '内容导航', items: writing },
    { label: '内容整理', submenuIcon: 'folder', items: organize },
    { label: '页面与布局', submenuIcon: 'layers', items: pages },
    { label: '站点管理', submenuIcon: 'globe', accessibleName: '站点设置', items: [...site, ...routes.values()] },
    { label: '图片工具', submenuIcon: 'image', items: images },
    { label: 'Studio', items: studio },
  ].filter(group => group.items.length > 0);
}
