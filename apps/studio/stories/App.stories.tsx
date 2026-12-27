import type { Meta, StoryObj } from '@storybook/react-vite';
import App from '../src/App';
import { GitMaintenance, LoginView, LocalizedSettings, SettingsView } from '../src/components';
import { configureSaving } from '../src/save-preferences';
import { prepareStudio } from './studio-fixture';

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

export const Mobile: Story = {
  ...Workspace,
  name: '手机导航 / 滚动收放与更多',
  globals: { viewport: { value: '390', isRotated: false } },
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

export const Promotion: Story = {
  name: '推广与短链',
  beforeEach() {
    configureSaving('storybook', { modes: ['local'] }, false, 'https://blog.example.com');
  },
  render: () => <main className="main-content"><SettingsView group="promotion" /></main>,
};

export const Analytics: Story = {
  name: '访问统计',
  render: () => <main className="main-content"><SettingsView group="analytics" /></main>,
};

export const Robots: Story = {
  name: '抓取许可与 GEO',
  render: () => <main className="main-content"><SettingsView group="robots" /></main>,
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
