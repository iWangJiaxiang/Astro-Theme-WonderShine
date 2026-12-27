// This also runs inside Chromium via page.evaluate. Keep it independent of the test runner.
export function requireStudioPage(root: ParentNode = document) {
  const shell = root.querySelector('.studio-shell');
  const header = shell?.querySelector('[data-slot="navigation-bar"]');
  const title = header?.querySelector('.topbar-title')?.textContent?.trim();
  if (!shell?.querySelector('#studio-main') || !header?.getClientRects().length || !title) {
    throw new Error('整页截图缺少 Studio 工作台或顶栏，请从 Design / Application 进入页面');
  }

  // Use the active layout, including touch tablets. Editing can temporarily hide the dock.
  const sidebarToggle = header.querySelector('.sidebar-toggle');
  const dock = shell.querySelector('.mobile-tabbar:not([hidden]) .mobile-menu');
  if (!sidebarToggle?.getClientRects().length && !dock?.getClientRects().length) {
    throw new Error('整页截图缺少桌面侧栏开关或手机底部导航');
  }

  // Device preferences save immediately. Embedded forms own their local actions.
  const settings = shell.querySelector('.studio-view > .settings-page[data-settings-group]:not(.studio-settings, .embedded-settings)');
  if (settings) {
    const back = header.querySelector('.page-back');
    const save = header.querySelector('.settings-save-actions .save-button-toggle');
    if (!back?.getClientRects().length || !save?.getClientRects().length) {
      throw new Error('设置页的返回或保存操作未挂载到统一顶栏');
    }
  }
}
