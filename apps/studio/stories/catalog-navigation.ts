// Navigation labels describe the task. IDs are independent of the storage schema.
export const navigation = [
  { title: '创作', icon: 'pen', items: {
    home: '工作台', article: '文章', thread: '动态', topic: '话题', collection: '合集',
    taxonomies: '标签与分类', media: '媒体库', promotion: '推广与短链',
  } },
  { title: '页面与布局', icon: 'file', items: {
    page: '全部页面', recommendations: '首页与推荐', activity: '动态与时间线',
    about: '关于页', friends: '友链页', equipment: '装备页', music: '音乐页',
    wechat: '公众号页', subscribe: '订阅页', navigation: '导航与页脚', sidebar: '侧栏与归档', post: '文章布局',
  } },
  { title: '站点设置', icon: 'globe', items: {
    site: '基本信息与语言', identity: '品牌与作者', social: '社交媒体', style: '博客外观', robots: '搜索收录', geo: 'GEO 管理',
    feeds: '订阅与分发', integrations: '搜索、评论与统计', tools: '阅读工具',
  } },
  { title: '发布与维护', icon: 'sync', items: {
    workspace: '工作区与发布', version: '主题版本',
  } },
  { title: '个人设置与帮助', icon: 'user', items: {
    appearance: 'Studio 外观与语言', account: '账号与调试', help: '使用指南',
  } },
] as const;

type KeysOfUnion<Group> = Group extends { items: infer Items } ? keyof Items : never;
export type Destination = KeysOfUnion<typeof navigation[number]>;

export const destinations = navigation.flatMap(group =>
  Object.entries(group.items).map(([id, label]) => ({
    id: id as Destination, label, group: group.title, icon: group.icon,
  })),
);

export function settingsDestination(group: string, path: string): Destination {
  if (path === 'generate_feeds' || path.startsWith('extra.feed.')) return 'feeds';
  if (path === 'extra.site.author.about_image') return 'about';
  if (path === 'author' || /^extra\.site\.(author\.(avatar|alternate_name|bio|same_as)|logo|favicon|default_cover)$/.test(path)) return 'identity';
  if (path.startsWith('extra.theme.')) return 'version';
  switch (group) {
    case 'analytics': return 'integrations';
    case 'promotion': return 'promotion';
    case 'site': case 'social': case 'robots': case 'geo': case 'navigation': case 'taxonomies': case 'activity':
    case 'recommendations': case 'about': case 'friends': return group;
    case 'theme': return 'style';
    case 'page-about-profile': case 'page-about-skills': case 'page-about-reward': return 'about';
    case 'page-equipment-header': case 'page-equipment-items': return 'equipment';
    case 'page-friends-layout': case 'page-friends-static': return 'friends';
    case 'page-music': return 'music';
    case 'page-wechat': return 'wechat';
    case 'page-archives': return 'sidebar';
    case 'page-subscribe': return 'subscribe';
    default: throw new Error('请为设置组指定菜单位置 ' + group);
  }
}
