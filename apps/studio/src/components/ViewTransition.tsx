import { useAnimate } from 'motion/react-mini';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

type Props = {
  viewId: string;
  mode: 'section' | 'detail' | 'edit';
  mobileTab?: number;
  children: ReactNode;
};

export default function ViewTransition({ viewId, mode, mobileTab, children }: Props) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const previous = useRef({ viewId, mode, mobileTab });

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = { viewId, mode, mobileTab };
    if (from.viewId === viewId && from.mode === mode) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    if (mode === 'detail') {
      const animation = animate(scope.current, { opacity: [0.94, 1] }, { duration: 0.15, ease: 'easeOut' });
      return () => animation.cancel();
    }
    if (mode !== 'section' || from.mode !== 'section') return;
    if (mobileTab === undefined || from.mobileTab === undefined) return;

    // Move only the incoming content. Leave no transform around sticky or fixed controls.
    const backwards = mobileTab >= 0 && (from.mobileTab < 0 || mobileTab < from.mobileTab);
    const animation = scope.current.animate(
      [{ transform: `translateX(${backwards ? -12 : 12}px)` }, { transform: 'none' }],
      { duration: 220, easing: 'cubic-bezier(0.22, 0.8, 0.25, 1)' },
    );
    return () => animation.cancel();
  }, [viewId, mode, mobileTab, scope, animate]);

  const mobileSection = mobileTab !== undefined && mode === 'section';
  return (
    <div className="studio-view" data-mobile-section={mobileSection || undefined} ref={scope}>
      {children}
    </div>
  );
}
