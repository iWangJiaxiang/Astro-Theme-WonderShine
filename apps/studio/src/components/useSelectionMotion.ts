import { useLayoutEffect, useRef } from 'react';

// Only the background travels. The selected button, focus and hit area change immediately.
export function useSelectionMotion(current: string, group = '') {
  const selected = useRef<HTMLSpanElement>(null);
  const previous = useRef<HTMLSpanElement | null>(null);
  const motion = useRef<Animation | undefined>(undefined);

  useLayoutEffect(() => {
    const from = previous.current;
    const to = selected.current;
    previous.current = to;
    if (!from?.isConnected || !to || from === to || !to.animate ||
        from.closest('nav') !== to.closest('nav') ||
        window.matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches) {
      motion.current?.cancel();
      return;
    }

    // Read the in-flight position before cancelling so a rapid reversal starts there.
    const start = from.getBoundingClientRect();
    const end = to.getBoundingClientRect();
    motion.current?.cancel();
    if (!start.width || !end.width || !start.height || !end.height) return;
    const dx = start.left - end.left;
    const dy = start.top - end.top;
    // Skip wrapped tabs and long jumps through a scrolled menu.
    if (to.closest('.section-nav')) {
      if (Math.abs(dy) > 1) return;
    } else if (Math.abs(dy) > end.height * 6) return;
    motion.current = to.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${start.width / end.width}, ${start.height / end.height})` },
      { transform: 'none' },
    ], { duration: 210, easing: 'cubic-bezier(.22, .85, .25, 1)' });
  }, [current, group]);

  useLayoutEffect(() => () => motion.current?.cancel(), []);
  return selected;
}
