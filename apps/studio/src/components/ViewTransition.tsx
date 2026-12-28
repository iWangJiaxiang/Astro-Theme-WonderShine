import { useAnimate } from 'motion/react-mini';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

type Props = {
  viewId: string;
  mode: 'section' | 'detail' | 'edit';
  children: ReactNode;
};

export default function ViewTransition({ viewId, mode, children }: Props) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const previous = useRef({ viewId, mode });

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { viewId, mode };
    if (from.viewId === viewId && from.mode === mode) return;
    // Section changes and returns must stay opaque, even when a document animation is interrupted.
    if (mode === 'section' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const animation = animate(scope.current, { opacity: [0.94, 1] }, { duration: 0.15, ease: 'easeOut' });
    return () => animation.cancel();
  }, [viewId, mode, scope, animate]);

  return <div className="studio-view" ref={scope}>{children}</div>;
}
