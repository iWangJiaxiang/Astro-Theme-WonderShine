import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import App from '../src/App';
import { Glass, GitMaintenance, LanguageSwitcher, LoginView, LocalizedSettings, SettingsView, WorkspaceChoices } from '../src/components';
import { useTranslation } from '../src/i18n';
import { prepareNewBlog, prepareStudio } from './studio-fixture';

const meta = {
  title: 'Design/Application',
  beforeEach: () => prepareStudio(false, true),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Workspace: Story = {
  name: '工作台与正式导航',
  render: (_args, context) => <App key={context.globals.theme} />,
};

function FirstConnectionExample() {
  const t = useTranslation();
  const [selection, setSelection] = useState('');
  return (
    <Glass style={{ maxWidth: 560, margin: 'auto', padding: 20 }}>
      <LanguageSwitcher />
      <h1>{t('连接创作工作区')}</h1>
      <WorkspaceChoices onChoose={setSelection} />
      <output>{selection}</output>
    </Glass>
  );
}

export const FirstConnection: Story = {
  name: '首次使用 / 选择博客',
  render: () => <FirstConnectionExample />,
};

export const NewBlog: Story = {
  ...Workspace,
  name: '首次建站与部署指引',
  beforeEach: prepareNewBlog,
};

export const NewBlogNarrow: Story = {
  ...NewBlog,
  name: '首次建站 / 窄屏',
  globals: { viewport: { value: '320', isRotated: false } },
};

export const Mobile: Story = {
  ...Workspace,
  name: '手机导航 / 滚动收放与更多',
  globals: { viewport: { value: '390', isRotated: false } },
};

export const BlogFolder: Story = {
  name: '博客目录与远程仓库',
  render: () => <App createdSite blogFolder="/Users/author/我的博客" onReconnect={async () => {
    throw new Error('尚未找到 origin。请填写 HTTPS 仓库地址或先让 AI 完成连接。');
  }} />,
};

export const Maintenance: Story = {
  name: '本地 Git 瘦身',
  render: () => <main className="main-content"><GitMaintenance /></main>,
};

export const Login: Story = {
  name: '登录与语言切换',
  render: () => <LoginView />,
};

export const Site: Story = {
  name: '站点设置',
  render: () => <main className="main-content"><SettingsView group="site" /></main>,
};

export const Robots: Story = {
  name: '抓取许可与 GEO',
  render: () => <main className="main-content"><SettingsView group="robots" /></main>,
};

export const GeoRecommendations: Story = {
  name: 'GEO 管理与线上链接',
  render: () => <main className="main-content"><LocalizedSettings group="geo" /></main>,
};

export const Social: Story = {
  name: '社交媒体与页脚 Logo 两侧',
  render: () => <main className="main-content"><SettingsView group="social" /></main>,
};

export const Activity: Story = {
  name: '动态设置与语言覆盖',
  render: () => <main className="main-content"><LocalizedSettings group="activity" /></main>,
};

export const AppSettings: Story = {
  name: '设置 / 设备外观与 AI 接口',
  beforeEach: () => prepareStudio(false, true, false, true),
  render: () => <App workspaceSwitcher updateControls={<span className="native-version">Studio 1.0.0 (TestFlight)</span>} />,
};
