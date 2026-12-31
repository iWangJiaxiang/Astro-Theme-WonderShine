import { activeOverlay } from './mobile-back';
type Position = {
  x: number;
  y: number;
  focus: HTMLElement | null;
  menuView?: string;
  returnPath?: string;
  row?: { path: string; index: number; action: string };
};

function restoredControl(main: HTMLElement, saved?: Position) {
  if (saved?.returnPath) {
    const link = main.querySelector<HTMLElement>(`[data-return-path="${CSS.escape(saved.returnPath)}"]`);
    if (link?.getClientRects().length) return link;
  }
  if (saved?.menuView) {
    const target = main.querySelector<HTMLElement>(`.more-groups button[data-view="${CSS.escape(saved.menuView)}"]`);
    if (target?.getClientRects().length) return target;
    return main.querySelector<HTMLElement>('.more-groups input[type="search"]');
  }
  if (saved?.focus?.isConnected && !saved.focus.closest('[inert]')) return saved.focus;
  if (!saved?.row) return;
  const { path, index, action } = saved.row;
  const rows = Array.from(main.querySelectorAll<HTMLElement>('.library-row .content-row[data-path]'));
  const item = rows.find(button => button.dataset.path === path);
  if (!item) {
    return rows[Math.min(index, rows.length - 1)] ?? main.querySelector<HTMLElement>('.library-filters button:enabled');
  }
  const control = item.closest('.library-row')?.querySelector<HTMLElement>(action);
  return control?.getClientRects().length ? control : item;
}

/** Keep viewport context in memory only; never put editor data into history/URLs. */
export function navigationPosition() {
  const positions = new Map<string, Position>();
  let cancelPending = () => {};
  return {
    remember(key: string, origin = document.activeElement) {
      // Viewport memory is small and bounded even in long editing sessions. The
      // page being left always becomes the newest entry before opening another.
      positions.delete(key);
      const focus = origin instanceof HTMLElement ? origin : null;
      const position: Position = { x: window.scrollX, y: window.scrollY, focus };
      if (focus?.dataset.returnPath) {
        position.returnPath = focus.dataset.returnPath;
        position.focus = null;
      }
      if (focus?.matches('.more-groups button[data-view]')) {
        position.menuView = focus.dataset.view;
        position.focus = null;
      }
      const row = focus?.closest('.library-row')?.querySelector<HTMLElement>('.content-row[data-path]');
      if (row?.dataset.path) {
        const rows = Array.from(document.querySelectorAll('.main-content .library-row .content-row[data-path]'));
        const action = focus?.matches('.section-edit') ? '.section-edit' : focus?.matches('.list-open') ? '.list-open' : '.content-row';
        position.row = { path: row.dataset.path, index: rows.indexOf(row), action };
        position.focus = null;
      }
      positions.set(key, position);
      if (positions.size > 64) positions.delete(positions.keys().next().value!);
    },
    enter(key: string, restore = false) {
      cancelPending();
      const saved = restore ? positions.get(key) : undefined;
      // A fresh destination starts at the top even while its heading or list is loading.
      if (!saved) window.scrollTo(0, 0);
      let frame = 0, cancelled = false;
      const observer = new MutationObserver(() => schedule());
      const stop = () => {
        cancelled = true;
        window.cancelAnimationFrame(frame);
        observer.disconnect();
        window.removeEventListener('wheel', stop);
        window.removeEventListener('touchstart', stop);
        window.removeEventListener('pointerdown', stop);
        window.removeEventListener('keydown', stop);
        window.removeEventListener('focusin', focusIntent, true);
      };
      const focusIntent = (event: FocusEvent) => {
        const target = event.target;
        if (target instanceof HTMLElement && target.closest('.main-content, .page-actions') && !target.closest('[inert]') &&
          (target.isContentEditable || target.matches('input, button, select, textarea, a[href], summary, [tabindex]'))) stop();
      };
      const place = () => {
        if (cancelled) return;
        const main = document.querySelector<HTMLElement>('.main-content');
        const heading = main?.querySelector<HTMLElement>('h1');
        // Controllers mount after commit; async settings/editor headings arrive
        // later still. Wait for the destination, not a loading skeleton.
        if (!main || !heading || main.querySelector('.loading-panel') || activeOverlay()) return;
        if (saved?.row && main.querySelector('.list-card[aria-busy="true"]')) return;
        if (saved && !saved.row && !saved.menuView && !saved.returnPath && document.documentElement.scrollHeight - innerHeight + 1 < saved.y) return;
        const target = restoredControl(main, saved) ?? heading;
        // Our own heading/saved-control focus must not count as new input intent.
        stop();
        if (!target.matches('button, a[href], input, select, textarea, [tabindex]')) target.tabIndex = -1;
        target.focus({ preventScroll: true });
        if (saved) window.scrollTo(saved.x, saved.y);
        // A collapsed comparison can move the file name above the restored button.
        if (saved?.returnPath) target.closest('[data-return-context]')?.scrollIntoView({ block: 'nearest' });
        if ((saved?.row || saved?.menuView || saved?.returnPath) && target !== heading) {
          const rect = target.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          if (!target.contains(hit)) target.scrollIntoView({ block: 'center' });
        }
      };
      const schedule = () => {
        if (cancelled) return;
        window.cancelAnimationFrame(frame);
        frame = window.requestAnimationFrame(place);
      };
      // Readiness, not elapsed time, owns restoration. Slow successful reads
      // must behave like fast ones; input/navigation/session/unmount cancel it.
      observer.observe(document.getElementById('app') || document.body, {
        childList: true, subtree: true, attributeFilter: ['aria-busy'],
      });
      window.addEventListener('wheel', stop, { passive: true });
      window.addEventListener('touchstart', stop, { passive: true });
      window.addEventListener('pointerdown', stop, { passive: true });
      window.addEventListener('keydown', stop);
      window.addEventListener('focusin', focusIntent, true);
      cancelPending = stop;
      schedule();
    },
    clear() { cancelPending(); positions.clear(); },
    dispose() { cancelPending(); positions.clear(); },
  };
}
