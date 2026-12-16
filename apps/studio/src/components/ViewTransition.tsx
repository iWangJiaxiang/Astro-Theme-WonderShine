import { useAnimate } from 'motion/react-mini';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

type Props = {
  viewId: string;
  mode: 'section' | 'detail' | 'edit';
  children: ReactNode;
};

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Capture the outgoing page without keeping a second editor or its subscriptions alive.
export function transitionPage(changePage: () => void) {
  if (!document.startViewTransition || reducedMotion()) {
    changePage();
    return;
  }
  const transition = document.startViewTransition(() => flushSync(changePage));
  // A second navigation can skip the first snapshot without cancelling the update.
  void transition.ready.catch(error => {
    if (error.name !== 'AbortError') throw error;
  });
}

export default function ViewTransition({ viewId, mode, children }: Props) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const previous = useRef({ viewId, mode });

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { viewId, mode };
    if (from.viewId === viewId && from.mode === mode) return;
    if ('startViewTransition' in document || reducedMotion()) return;

    // Older WebViews have no snapshot API. Keep the live page interactive during entry.
    const animation = animate(scope.current, { opacity: [0, 1] }, { duration: 0.18, ease: 'easeOut' });
    return () => animation.cancel();
  }, [viewId, mode, scope, animate]);

  return <div className="studio-view" ref={scope}>{children}</div>;
}
