import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, useState } from 'react';
import { waitFor } from 'storybook/test';
import { requireStudioPage } from '../scripts/review-page';
import App from '../src/App';
import { Glass, LanguageSwitcher, LoginView, WorkspaceChoices } from '../src/components';
import { locale, setLocale, useTranslation } from '../src/i18n';
import type { StoredPromotion } from '../../../packages/theme/src/lib/promotion';
import { prepareNewBlog, prepareStudio } from './studio-fixture';

const download = {
  code: 'mac', name: '下载桌面版', url: 'https://app.example.com/download?id=123#install', enabled: true,
};
const aliases = { utm_source: 'src', utm_medium: 'via' };
const promotionExamples = {
  empty: {},
  current: {
    aliases,
    links: [
      { ...download, mode: 'standard', utm: { utm_campaign: 'spring_launch' } },
      { code: 'try', name: '免费试用', url: 'https://app.example.com/trial', enabled: true, mode: 'mapped' },
      { code: 'file', name: '下载签名文件', url: 'https://app.example.com/file?signature=demo', enabled: true, mode: 'none' },
    ],
  },
  legacy: {
    aliases,
    sites: [{ name: '旧版配置', domain: 'APP.example.com', mode: 'mapped' }],
    links: [download],
  },
  long: {
    aliases,
    links: [{
      ...download, mode: 'mapped', name: 'Download the desktop client for the international developer conference',
      url: 'https://app.example.com/download?edition=professional&ref=' + 'InternationalConference'.repeat(5) + '#install',
    }],
  },
} satisfies Record<string, StoredPromotion>;

const meta = {
  title: 'Design/Application',
  tags: ['studio-page'],
  decorators: [
    function Application(Story, context) {
      const nativeAi = context.parameters.nativeAi === true;
      const newBlog = context.parameters.newBlog === true;
      const example = context.parameters.promotion as keyof typeof promotionExamples | undefined;
      const english = context.parameters.english === true;
      const [ready, setReady] = useState(false);
      // Storybook reruns beforeEach on toolbar changes. Keep one session per mounted example.
      useLayoutEffect(() => {
        const previousLocale = locale.value;
        // Reset only this example's drafts and channel choices when replaying it.
        const saveScope = example && `storybook/${context.id}/`;
        if (saveScope) {
          for (const key of Object.keys(sessionStorage)) {
            if (key.startsWith('studio-') && key.includes(saveScope)) sessionStorage.removeItem(key);
          }
        }
        if (english) setLocale('en');
        const cleanup = newBlog ? prepareNewBlog() : prepareStudio({
          showMedia: true,
          syncConflict: context.parameters.syncConflict === true,
          nativeAi,
          promotion: example && promotionExamples[example],
          saveScope,
        });
        setReady(true);
        return () => {
          cleanup();
          if (english) setLocale(previousLocale);
        };
      }, [nativeAi, newBlog, example, english, context.id]);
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
function openSettings(view: string): NonNullable<Story['play']> {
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

    const menu = ':is(#studio-navigation:not([hidden]), .more-groups)';
    const selector = `${menu} button[data-view="${view}"]`;
    const destinationButton = await waitFor(() => {
      const button = canvasElement.querySelector<HTMLButtonElement>(selector);
      if (!button) throw new Error('菜单中没有 ' + view);
      return button;
    }, { container: canvasElement, timeout: 5000 });
    const panel = destinationButton.closest<HTMLElement>('[data-panel][hidden]');
    if (panel) {
      const trigger = await visibleElement(`${menu} button[data-submenu="${panel.dataset.panel}"]`);
      await userEvent.click(trigger);
    }
    const item = await visibleElement(selector);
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
  parameters: { promotion: 'empty' },
};

export const GitSync: Story = {
  name: '工作区同步与冲突处理',
  parameters: { syncConflict: true },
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
  globals: { viewport: { value: '390', isRotated: false } },
};

export const Mobile: Story = {
  name: '手机导航 / 收起后展开菜单与进入更多',
  globals: { viewport: { value: '390', isRotated: false } },
};

export const BlogFolder: Story = {
  name: '博客目录、本地页面预览与远程仓库',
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
  name: '站点设置与分语言版权声明',
  play: openSettings('site'),
};

const openPromotion = openSettings('promotion');

function editShortLink(action: 'create' | 'invalid' | 'edit'): Story['play'] {
  return async context => {
    await openPromotion(context);
    const { canvasElement, userEvent } = context;
    const selector = action === 'edit' ? '.promotion-item > .ws-row' : '.promotion-stack > .row button';
    const button = await waitFor(() => {
      const button = canvasElement.querySelector<HTMLButtonElement>(selector);
      if (!button) throw new Error('短链操作未加载');
      return button;
    }, { container: canvasElement });
    await userEvent.click(button);
    if (action === 'invalid') {
      await userEvent.type(canvasElement.querySelector('input[name="shortlinks.links.0.name"]')!, '下载桌面版');
      await userEvent.type(canvasElement.querySelector('input[name="shortlinks.links.0.url"]')!, 'http://app.example.com/file');
      await userEvent.click(canvasElement.querySelector('.settings-save-actions .save-button-main')!);
    }
  };
}

export const Promotion: Story = {
  name: '推广与短链 / 同一域名的三种模式',
  parameters: { promotion: 'current' },
  play: openPromotion,
};

export const PromotionEmpty: Story = {
  name: '推广与短链 / 空配置',
  parameters: { promotion: 'empty' },
  play: openPromotion,
};

export const PromotionCreate: Story = {
  ...PromotionEmpty,
  name: '推广与短链 / 首次创建',
  play: editShortLink('create'),
};

export const PromotionInvalid: Story = {
  ...PromotionEmpty,
  name: '推广与短链 / 网址报错与修正',
  play: editShortLink('invalid'),
};

export const PromotionLegacy: Story = {
  name: '推广与短链 / 编辑旧版配置',
  parameters: { promotion: 'legacy' },
  play: editShortLink('edit'),
};

export const PromotionLong: Story = {
  name: '推广与短链 / 英文长网址与窄屏',
  parameters: { promotion: 'long', english: true },
  globals: { viewport: { value: '390', isRotated: false } },
  play: editShortLink('edit'),
};

export const PromotionQR: Story = {
  name: '推广与短链 / 核对扫码渠道与目标',
  parameters: { promotion: 'current' },
  play: async context => {
    await editShortLink('edit')!(context);
    const { canvasElement, userEvent } = context;
    const generate = await waitFor(() => {
      const button = [...canvasElement.querySelectorAll('button')].find(button => button.textContent?.trim() === '生成二维码');
      if (!button) throw new Error('二维码入口未加载');
      return button;
    }, { container: canvasElement });
    await userEvent.click(generate);
  },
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
