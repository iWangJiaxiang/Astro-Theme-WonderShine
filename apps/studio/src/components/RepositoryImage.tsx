import { useEffect, useRef, type ImgHTMLAttributes } from 'react';
import { hasGitDashboard } from '../api';

// All visible covers, field previews and thumbnails share the same budget.
// Each online Git image request can otherwise start another cloud instance.
const pending = new Set<() => void>();
const maximumConcurrent = 3;
let active = 0;

function startPendingImages() {
  for (const start of pending) {
    if (active >= maximumConcurrent) break;
    pending.delete(start);
    start();
  }
}

type Props = ImgHTMLAttributes<HTMLImageElement> & { defer?: boolean };

export default function RepositoryImage({ src, defer, ...props }: Props) {
  const image = useRef<HTMLImageElement>(null);
  const queued = defer ?? (hasGitDashboard && src?.startsWith('/api/media/file?'));
  useEffect(() => {
    const element = image.current;
    if (!element || !queued || !src) return;
    let observer: IntersectionObserver | undefined;
    let loading = false;
    let disposed = false;

    function release() {
      if (!loading) return;
      loading = false;
      active--;
      queueMicrotask(startPendingImages);
    }

    const start = () => {
      observer?.disconnect();
      loading = true;
      active++;
      element.addEventListener('load', release, { once: true });
      element.addEventListener('error', release, { once: true });
      element.src = src;
    };
    if (typeof IntersectionObserver === 'undefined') {
      pending.add(start);
      startPendingImages();
    } else {
      observer = new IntersectionObserver(entries => {
        if (disposed || loading) return;
        if (entries.at(-1)?.isIntersecting) {
          pending.add(start);
          startPendingImages();
        } else {
          pending.delete(start);
        }
      }, { rootMargin: '80px' });
      observer.observe(element);
    }
    return () => {
      disposed = true;
      observer?.disconnect();
      pending.delete(start);
      element.removeEventListener('load', release);
      element.removeEventListener('error', release);
      element.removeAttribute('src');
      release();
    };
  }, [queued, src]);
  return (
    <img
      {...props}
      key={queued ? 'queued:' + src : src}
      ref={image}
      src={queued ? undefined : src}
      loading={queued ? 'eager' : props.loading}
    />
  );
}
