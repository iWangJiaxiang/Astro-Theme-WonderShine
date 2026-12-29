import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useCallback } from 'react';
import { isMediaPath, mediaURL, storedMediaPath } from '../shared/media';
import { hasGitDashboard } from './api';
import { queueRepositoryImage } from './repository-images';

export function markdownPreview(source: string, documentPath: string): Document {
  const html = DOMPurify.sanitize(marked.parse(source, { async: false }));
  const document = new DOMParser().parseFromString(html, 'text/html');
  for (const image of document.querySelectorAll('img')) {
    image.removeAttribute('data-studio-image');
    try {
      const path = storedMediaPath(image.getAttribute('src') || '', 'document', documentPath);
      if (hasGitDashboard && path) {
        image.removeAttribute('src');
        image.removeAttribute('srcset');
        image.dataset.studioImage = path;
        image.decoding = 'async';
      } else if (path) {
        image.setAttribute('src', mediaURL(path));
      } else if (hasGitDashboard) {
        image.loading = 'lazy';
      }
    } catch {
      // An unrecognized image URL keeps its sanitized source.
    }
  }
  return document;
}

// React replaces the preview's inner HTML when the rendered Markdown changes.
// Reconnect the queue to the new nodes and release the previous ones.
export function usePreviewImages(html: string) {
  return useCallback((container: HTMLElement | null) => {
    if (!container || !html || !hasGitDashboard) return;
    const cleanup: Array<() => void> = [];
    for (const image of container.querySelectorAll<HTMLImageElement>('img[data-studio-image]')) {
      const path = image.dataset.studioImage;
      if (path && isMediaPath(path)) cleanup.push(queueRepositoryImage(image, mediaURL(path)));
    }
    return () => {
      for (const release of cleanup) release();
    };
  }, [html]);
}

// Vditor keeps the Markdown URL in text markers and replaces the rendered
// image as its paragraph changes. Resolve only those images, never the markers.
export function connectRichImages(container: HTMLElement, documentPath: string) {
  const queued = new Map<HTMLImageElement, () => void>();
  function resolveImages() {
    for (const [image, release] of queued) {
      if (!container.contains(image)) {
        release();
        queued.delete(image);
      }
    }
    for (const image of container.querySelectorAll<HTMLImageElement>('[data-type="img"] img[src]')) {
      const path = storedMediaPath(image.getAttribute('src') || '', 'document', documentPath);
      if (!path) continue;
      if (hasGitDashboard) {
        queued.get(image)?.();
        image.removeAttribute('src');
        queued.set(image, queueRepositoryImage(image, mediaURL(path)));
      } else {
        image.src = mediaURL(path);
      }
    }
  }
  resolveImages();
  const observer = new MutationObserver(resolveImages);
  observer.observe(container, { childList: true, subtree: true, attributeFilter: ['src'] });
  return () => {
    observer.disconnect();
    for (const release of queued.values()) release();
  };
}
