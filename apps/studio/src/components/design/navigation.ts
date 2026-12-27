export const navigation = [
  { id: 'home', label: '工作台', icon: 'home' },
  { id: 'article', label: '文章', icon: 'pen' },
  { id: 'thread', label: '动态', icon: 'thread' },
  { id: 'topic', label: '话题管理', icon: 'tag' },
  { id: 'collection', label: '合集管理', icon: 'book' },
  { id: 'page', label: '页面', icon: 'file' },
  { id: 'media', label: '媒体库', icon: 'image' },
  { id: 'cover-generator', label: '封面生成', icon: 'palette' },
  { id: 'photo-optimize', label: '照片优化', icon: 'image' },
  { id: 'media-cleanup', label: '清理未引用图片', icon: 'image' },
  { id: 'git-maintenance', label: '本地 Git 瘦身', icon: 'layers' },
  { id: 'appearance', label: '设置', icon: 'sliders' },
  { id: 'workspace', label: '工作区同步', icon: 'globe' },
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
  items: { id: Id; label: string; icon: string }[];
}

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

  const writing = take(['home', 'article', 'thread', 'topic', 'collection', 'taxonomies', 'media', 'promotion']);
  const pages = take(['page', 'recommendations', 'activity', 'about', 'friends', 'navigation']);
  const site = take(['site', 'social', 'analytics', 'robots', 'geo', 'theme', 'workspace']);
  const tools = take(['cover-generator', 'photo-optimize', 'media-cleanup', 'git-maintenance', 'help', 'appearance']);
  // Newly introduced settings remain accessible before they have a dedicated group.
  return [
    { label: '创作空间', accessibleName: '内容导航', items: writing },
    { label: '页面与布局', items: pages },
    { label: '站点管理', accessibleName: '站点设置', items: [...site, ...routes.values()] },
    { label: '工具与帮助', items: tools },
  ];
}
