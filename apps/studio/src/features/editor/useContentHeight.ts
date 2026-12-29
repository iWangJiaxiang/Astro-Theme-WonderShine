import { useLayoutEffect, type RefObject } from 'react';

function fitContent(field: HTMLTextAreaElement) {
  if (!field.clientWidth) return;
  const scrollTop = field.scrollTop;
  field.style.height = 'auto';
  field.style.height = `${field.scrollHeight}px`;
  field.scrollTop = scrollTop;
}

export function useContentHeight(source: RefObject<HTMLTextAreaElement | null>, value: string, fixedHeight = false) {
  // Older WebViews lack field-sizing. Reflow on edits and changes in line wrapping.
  const needsMeasurement = !fixedHeight && !CSS.supports('field-sizing', 'content');
  useLayoutEffect(() => {
    if (needsMeasurement && source.current) fitContent(source.current);
  }, [value, needsMeasurement]);
  useLayoutEffect(() => {
    const field = source.current;
    if (!needsMeasurement || !field) return;
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === field.clientWidth) return;
      width = field.clientWidth;
      fitContent(field);
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [needsMeasurement]);
}
