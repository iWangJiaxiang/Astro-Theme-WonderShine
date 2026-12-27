import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, useState } from 'react';
import { waitFor } from 'storybook/test';
import { requireStudioPage } from '../scripts/review-page';
import App from '../src/App';
import { Glass, LanguageSwitcher, LoginView, WorkspaceChoices } from '../src/components';
import { useTranslation } from '../src/i18n';
import { prepareNewBlog, prepareStudio } from './studio-fixture';

const meta = {
  title: 'Design/Application',
  tags: ['studio-page'],
  decorators: [
    function Application(Story, context) {
      const nativeAi = context.parameters.nativeAi === true;
      const newBlog = context.parameters.newBlog === true;
      const [ready, setReady] = useState(false);
      // Storybook reruns beforeEach on toolbar changes. Keep one session per mounted example.
      useLayoutEffect(() => {
        const cleanup = newBlog ? prepareNewBlog() : prepareStudio(false, true, false, nativeAi);
        setReady(true);
        return cleanup;
      }, [nativeAi, newBlog]);
      return ready ? <Story /> : <></>;
    },
  ],
  render: () => <App />,
  async afterEach({ canvasElement, parameters }) {
    if (parameters.login) return;
    await waitFor(() => {
      // The connection and setup screens appear before workspace navigation exists.
      if (parameters.firstConnection && canvasElement.querySelector('.workspace-choices')) return;
      if (parameters.newBlog && canvasElement.querySelector('.new-site-form')) return;
      requireStudioPage(canvasElement);
    }, { container: canvasElement, timeout: 5000 });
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
  parameters: { firstConnection: true },
  render: () => <FirstConnectionExample />,
};

export const NewBlog: Story = {
  ...Workspace,
  name: '首次建站与部署指引',
  parameters: { newBlog: true },
};

export const NewBlogNarrow: Story = {
  ...NewBlog,
  name: '首次建站 / 窄屏',
  globals: { viewport: { value: '320', isRotated: false } },
};

export const Mobile: Story = {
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
