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
  appearance: ['外观样式', '界面设置', '本机设置', '深色', '浅色', '字体', '语言', '个人偏好', '偏好'],
  theme: ['博客样式', '博客主题', '博客外观', '站点外观', '版本更新'],
  'photo-optimize': ['压缩', '图片优化', '图片压缩', '照片压缩'],
  'media-cleanup': ['删除', '清理'],
  promotion: ['投放渠道', '渠道', '二维码', '外站短链', '推广链接', '短网址', 'UTM'],
  navigation: ['页眉', '页脚', '博客导航'],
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
