import type { Meta, StoryObj } from '@storybook/react-vite';
import App from '../src/App';
import { LoginView, LocalizedSettings, SettingsView } from '../src/components';
import { prepareStudio } from './studio-fixture';

const meta = {
  title: 'Design/Application',
  beforeEach: () => prepareStudio(false, true),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Workspace: Story = {
  name: '工作台与正式导航',
  beforeEach() {
    const root = document.documentElement;
    const appearance = localStorage.getItem('studio-appearance');
    const scheme = localStorage.getItem('studio-site-scheme');
    const previousStyle = root.style.cssText;
    // Let the fixture supply the toolbar theme even after trying the in-app switch.
    localStorage.setItem('studio-appearance', '{}');
    return () => {
      root.style.cssText = previousStyle;
      if (appearance === null) localStorage.removeItem('studio-appearance');
      else localStorage.setItem('studio-appearance', appearance);
      if (scheme === null) localStorage.removeItem('studio-site-scheme');
      else localStorage.setItem('studio-site-scheme', scheme);
    };
  },
  render: (_args, context) => <App key={context.globals.theme} />,
};

export const Mobile: Story = {
  ...Workspace,
  name: '手机导航与更多',
  globals: { viewport: { value: '390', isRotated: false } },
};

export const Login: Story = {
  name: '登录与语言切换',
  render: () => <LoginView />,
};

export const Site: Story = {
  name: '站点设置',
  render: () => <main className="main-content"><SettingsView group="site" /></main>,
};

export const Activity: Story = {
  name: '动态设置与语言覆盖',
  render: () => <main className="main-content"><LocalizedSettings group="activity" /></main>,
};
