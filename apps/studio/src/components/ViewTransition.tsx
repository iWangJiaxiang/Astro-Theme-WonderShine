import { useAnimate } from 'motion/react-mini';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

type Props = {
  viewId: string;
  mode: 'section' | 'detail' | 'edit';
  children: ReactNode;
};

function pageTransitionName() {
  return getComputedStyle(document.documentElement).getPropertyValue('--studio-page-transition').trim();
}

// Capture the outgoing page without keeping a second editor or its subscriptions alive.
export function transitionPage(changePage: () => void) {
  const outgoing = document.querySelector<HTMLElement>('.studio-view');
  const name = pageTransitionName();
  // WebKitGTK 2.52 can crash the Linux app while capturing the old page.
  // Keep the incoming fade, which does not need a native snapshot.
  const linuxApp = document.documentElement.dataset.nativePlatform === 'linux';
  if (!outgoing || !document.startViewTransition || !name || linuxApp) {
    changePage();
    return;
  }
  // Snapshot only the old page. A named snapshot of the incoming page prevents
  // hit testing its real controls until the animation finishes.
  outgoing.style.viewTransitionName = name;
  const transition = document.startViewTransition(() => {
    outgoing.style.removeProperty('view-transition-name');
    flushSync(changePage);
  });
  // Resizing, navigating again or missing the capture deadline skips the animation.
  // The browser still runs the page update, so never retry that update here.
  void transition.ready.catch(error => {
    if (!['AbortError', 'InvalidStateError', 'TimeoutError'].includes(error.name)) throw error;
  });
}

export default function ViewTransition({ viewId, mode, children }: Props) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const previous = useRef({ viewId, mode });

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { viewId, mode };
    if (from.viewId === viewId && from.mode === mode) return;
    if (!pageTransitionName()) return;

    const animation = animate(scope.current, { opacity: [0, 1] }, { duration: 0.18, ease: 'easeOut' });
    return () => animation.cancel();
  }, [viewId, mode, scope, animate]);

  return <div className="studio-view" ref={scope}>{children}</div>;
}
