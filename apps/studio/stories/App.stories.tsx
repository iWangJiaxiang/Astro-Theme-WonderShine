import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, useState } from 'react';
import { waitFor } from 'storybook/test';
import { requireStudioPage } from '../scripts/review-page';
import App from '../src/App';
import { LoginView } from '../src/components';
import { prepareStudio } from './studio-fixture';

const meta = {
  title: 'Design/Application',
  tags: ['studio-page'],
  decorators: [
    function Application(Story, context) {
      const nativeAi = context.parameters.nativeAi === true;
      const [ready, setReady] = useState(false);
      // Storybook reruns beforeEach on toolbar changes. Keep one session per mounted example.
      useLayoutEffect(() => {
        const cleanup = prepareStudio(false, true, false, nativeAi);
        setReady(true);
        return cleanup;
      }, [nativeAi]);
      return ready ? <Story /> : <></>;
    },
  ],
  render: () => <App />,
  async afterEach({ canvasElement, parameters }) {
    if (parameters.login) return;
    await waitFor(() => requireStudioPage(canvasElement), { container: canvasElement, timeout: 5000 });
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

// Enter through Studio's own menu so history, the action host and the dock match the running app.
function openSettings(view: string): Story['play'] {
  return async ({ canvasElement, userEvent }) => {
    function visibleElement(selector: string) {
      return waitFor(() => {
        const element = canvasElement.querySelector<HTMLElement>(selector);
        if (!element?.getClientRects().length) throw new Error('Studio 未显示 ' + selector);
        return element;
      }, { container: canvasElement, timeout: 5000 });
    }

    await visibleElement('.studio-shell .topbar');
    const openMenu = canvasElement.querySelector<HTMLButtonElement>(
      '.mobile-tabbar:not([hidden]) .mobile-menu, .sidebar-toggle[aria-expanded="false"]',
    );
    if (openMenu) await userEvent.click(openMenu);

    const item = await visibleElement(`:is(#studio-navigation:not([hidden]), .more-groups) button[data-view="${view}"]`);
    await userEvent.click(item);
    const destination = view === 'git-maintenance' ? '.git-maintenance' : `[data-settings-group="${view}"]`;
    // Wait for navigationPosition to focus this heading, not just for the form to mount.
    // A simulated click can leave a keyboard cue. Only clear the initial heading focus.
    const heading = await visibleElement(`#studio-main ${destination} h1[tabindex="-1"]`);
    if (heading.matches(':focus-visible')) heading.blur();
  };
}

export const Workspace: Story = {
  name: '工作台与正式导航',
};

export const Mobile: Story = {
  name: '手机导航 / 滚动收放与更多',
  globals: { viewport: { value: '390', isRotated: false } },
};

export const Maintenance: Story = {
  name: '本地 Git 瘦身',
  play: openSettings('git-maintenance'),
};

export const Login: Story = {
  name: '登录与语言切换',
  parameters: { login: true },
  render: () => <LoginView />,
};

export const Site: Story = {
  name: '站点设置',
  play: openSettings('site'),
};

export const Promotion: Story = {
  name: '推广与短链',
  play: openSettings('promotion'),
};

export const Analytics: Story = {
  name: '访问统计',
  play: openSettings('analytics'),
};

export const Robots: Story = {
  name: '抓取许可与 GEO',
  play: openSettings('robots'),
};

export const GeoRecommendations: Story = {
  name: 'GEO 管理与线上链接',
  play: openSettings('geo'),
};

export const Social: Story = {
  name: '社交媒体与页脚 Logo 两侧',
  play: openSettings('social'),
};

export const Activity: Story = {
  name: '动态设置与语言覆盖',
  play: openSettings('activity'),
};

export const AppSettings: Story = {
  name: '设置 / 设备外观与 AI 接口',
  parameters: { nativeAi: true },
  render: () => <App workspaceSwitcher updateControls={<span className="native-version">Studio 1.0.0 (TestFlight)</span>} />,
  play: openSettings('appearance'),
};
