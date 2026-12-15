// Repository images in lists, fields and Markdown share the same budget.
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

export function queueRepositoryImage(element: HTMLImageElement, src: string) {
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
}
