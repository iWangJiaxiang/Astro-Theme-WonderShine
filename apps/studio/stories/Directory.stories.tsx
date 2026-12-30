import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { SearchField, TaskHeader, TaskRow } from '../src/components';
import './studio.css';

const meta = { title: 'Components/Directory' } satisfies Meta;
export default meta;

type Examples = {
  'components-library': typeof import('./Components.stories');
  'components-status': typeof import('./Status.stories');
  'design-application': typeof import('./App.stories');
  'editors-studio': typeof import('./Editors.stories');
  'lists-studio': typeof import('./Lists.stories');
};
type Example = {
  [Group in keyof Examples]: [Group, Exclude<keyof Examples[Group], 'default'>, string];
}[keyof Examples];

// Every public component must point to a real story, including controls shown in context.
const directory = {
  Action: ['components-library', 'Button', '操作按钮'],
  ArticlePromotion: ['editors-studio', 'Promotion', '文章原文链接、UTM 与二维码'],
  PromotionSettings: ['design-application', 'Promotion', '短链、渠道、参数模式与二维码'],
  BrandMark: ['design-application', 'Login', '品牌标志'],
  ContentGroupSummary: ['components-library', 'Disclosure', '折叠区域标题'],
  ContentGroupToggle: ['components-library', 'Disclosure', '展开与收起'],
  ContentLibrary: ['lists-studio', 'Articles', '文章与合集列表'],
  ContentStatus: ['lists-studio', 'Articles', '稿件状态'],
  CoverGenerator: ['editors-studio', 'Cover', '封面模板、图层与项目'],
  DebugSettings: ['design-application', 'Login', '调试选项'],
  Dialog: ['components-library', 'Confirmation', '原生顶层玻璃弹窗'],
  Dock: ['design-application', 'Mobile', '手机底部导航与当前页面'],
  DocumentEditor: ['editors-studio', 'Article', '文章编辑器'],
  DocumentIntro: ['editors-studio', 'Article', '标题与摘要'],
  EditorFiles: ['editors-studio', 'Article', '备份与删除内容'],
  EditorPanels: ['editors-studio', 'PanelWidth', '正文与属性切换'],
  ErrorDetails: ['editors-studio', 'SaveError', '保存失败详情'],
  ErrorNotice: ['components-library', 'Feedback', '异常提示与恢复'],
  FormField: ['components-library', 'Fields', '设置表单字段'],
  Glass: ['components-library', 'Material', '内容面板与浮动控制栏'],
  GitMaintenance: ['design-application', 'Maintenance', '本地 Git 瘦身与确认'],
  GettingStarted: ['design-application', 'Workspace', '入门指引'],
  LaunchChecklist: ['design-application', 'NewBlog', '检查建站文件并确认首次上线'],
  BlogTools: ['design-application', 'BlogFolder', '本地预览、打开目录和连接远端'],
  WritingBackup: ['design-application', 'BlogFolder', '导出文稿与只读恢复演练'],
  HeaderPublish: ['design-application', 'Workspace', '发布入口与确认'],
  Icon: ['components-library', 'Button', '按钮图标'],
  ImageAction: ['editors-studio', 'Toolbar', '插入图片'],
  LanguageSwitcher: ['design-application', 'Login', '界面语言'],
  LibraryFilters: ['lists-studio', 'Articles', '筛选与排序'],
  LibraryHeader: ['lists-studio', 'Articles', '列表标题与新建'],
  LibraryList: ['lists-studio', 'Articles', '内容列表容器'],
  LibraryPagination: ['lists-studio', 'Articles', '分页与每页条数'],
  LibraryRow: ['lists-studio', 'Long', '列表行与长标题'],
  LoadingState: ['components-library', 'Loading', '启动页、骨架屏与操作等待状态'],
  LocalizedContentLibrary: ['lists-studio', 'Threads', '多语言动态与话题'],
  LocalizedSettings: ['design-application', 'Activity', '多语言设置'],
  LoginView: ['design-application', 'Login', '登录表单'],
  MediaLibrary: ['editors-studio', 'MediaFolders', '媒体库和多级目录'],
  Modal: ['components-library', 'Confirmation', '确认弹窗'],
  NavigationBar: ['design-application', 'Workspace', '固定顶栏与分组操作'],
  NewSiteForm: ['design-application', 'NewBlog', '首次创建博客与初始导航'],
  StudioResources: ['design-application', 'NewBlog', '官方文档与问题反馈'],
  PageBackButton: ['design-application', 'Mobile', '进入子页面后返回'],
  DateTimeInput: ['components-library', 'DateInputs', '按界面语言显示日期和秒级时间'],
  PublicationDateField: ['components-library', 'DateField', '发布时间与时区'],
  QuickSync: ['design-application', 'Workspace', '工作区同步'],
  RepositoryImage: ['editors-studio', 'LazyImages', '仓库图片 / 滚动加载与并发限制'],
  SaveButton: ['components-library', 'Save', '保存与保存方式'],
  SearchField: ['components-library', 'Menu', '搜索与清空'],
  SelectionField: ['components-library', 'Selection', '多选与长标签'],
  SettingsSection: ['components-library', 'Settings', '设置分组'],
  SectionNav: ['components-library', 'SectionNavigation', '页内分区切换、滑动选中和未保存标记'],
  SettingsView: ['design-application', 'Site', '站点设置'],
  StatusBadge: ['components-status', 'Gallery', '状态标签'],
  StudioMenu: ['components-library', 'Menu', '菜单切换、选中反馈与分组搜索'],
  OrderButtons: ['components-library', 'Disclosure', '列表排序与边界焦点'],
  RecommendationField: ['components-library', 'Recommendations', '按语言选文、排序与收录状态'],
  SwitchField: ['components-library', 'Settings', '开关'],
  TaskHeader: ['components-library', 'Save', '任务标题'],
  TaskRow: ['components-library', 'Feedback', '任务行'],
  ThreadComposer: ['editors-studio', 'QuickThread', '动态快速发布'],
  ThreadDetail: ['editors-studio', 'Detail', '动态详情'],
  ThreadPublishFields: ['editors-studio', 'Thread', '动态发布设置'],
  Toaster: ['components-library', 'Feedback', '自适应通知区域'],
  Toast: ['components-library', 'Feedback', '操作成功提示'],
  useStudioPrompt: ['components-library', 'Confirmation', '确认、提醒与名称输入'],
  ValueEditor: ['components-library', 'Disclosure', '分组列表弹窗与嵌套配置编辑'],
  ViewTransition: ['design-application', 'Workspace', '页面切换'],
  WorkspaceChoices: ['design-application', 'FirstConnection', '首次使用桌面版或添加博客'],
  WorkspaceFiles: ['components-library', 'Disclosure', '工作区变更文件'],
  WritingToolbar: ['editors-studio', 'Toolbar', '写作工具栏'],
} satisfies Record<keyof typeof import('../src/components'), Example>;

function Directory() {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const matches = Object.entries(directory).filter(([name, [, , detail]]) =>
    (name + detail).toLowerCase().includes(query),
  );

  return (
    <main className="spec-page">
      <TaskHeader title="共享组件目录" scope="src/components/index.ts" />
      <SearchField label="搜索组件名或用途" value={search} onChange={setSearch} />
      <p role="status">共 {matches.length} 个组件</p>
      <div className="card">
        {matches.map(([name, [group, example, detail]]) => {
          const story = example.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
          return (
            <TaskRow
              key={name}
              title={name}
              detail={detail}
              onClick={() => window.open('./?path=/story/' + group + '--' + story, '_top')}
            />
          );
        })}
      </div>
    </main>
  );
}

export const Browse: StoryObj<typeof meta> = { name: '按用途查找组件', render: () => <Directory /> };
