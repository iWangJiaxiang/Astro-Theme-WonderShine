import DOMPurify from 'dompurify';
import { assignMarkdownHeadings, createMarkdownParser } from '../../../packages/theme/src/lib/markdown-base';
import { useCallback } from 'react';
import { isMediaPath, mediaURL, storedMediaPath } from '../shared/media';
import { hasGitDashboard } from './api';
import { useTranslation } from './i18n';
import { queueRepositoryImage } from './repository-images';
import type { ArticleSummary } from '../shared/types';
import { previewLink } from './thread-detail';

type PreviewContext = {
  items: ArticleSummary[];
  publicPath?: string;
  siteUrl?: string;
  timeZone?: string;
};

const parser = createMarkdownParser();

export function prepareMarkdown(source: string, legacyIds?: Map<string, Set<string>>) {
  const environment = {};
  const tokens = parser.parse(source, environment);
  return { environment, tokens, ...assignMarkdownHeadings(tokens, legacyIds) };
}

export function markdownPreview(source: string | ReturnType<typeof prepareMarkdown>, documentPath: string, context: PreviewContext): string {
  const { tokens, environment } = typeof source === 'string' ? prepareMarkdown(source) : source;
  const html = DOMPurify.sanitize(parser.renderer.render(tokens, parser.options, environment));
  const document = new DOMParser().parseFromString(html, 'text/html');
  for (const link of document.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href') || '';
    if (href.startsWith('#')) continue;
    const target = previewLink(href, context.items, context.publicPath, context.siteUrl, context.timeZone);
    if (!target) {
      // Without a public address, keep the path readable without navigating into Studio.
      link.removeAttribute('href');
      if (href && href !== link.textContent && !/^[a-z][a-z0-9+.-]*:/i.test(href)) {
        link.append(' (' + href + ')');
      }
      continue;
    }
    link.setAttribute('href', target);
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
  }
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
        image.dataset.studioImage = path;
        image.setAttribute('src', mediaURL(path));
      } else if (hasGitDashboard) {
        image.loading = 'lazy';
      }
    } catch {
      // An unrecognized image URL keeps its sanitized source.
    }
  }
  return document.body.innerHTML;
}

// Keep in-document links out of Studio's Back/Forward history. Only this
// preview's own IDs are valid targets, even if the editor has a matching ID.
function connectPreviewLinks(container: HTMLElement, missingTarget: string, hiddenAnchors?: Map<string, string>) {
  const targets = new Map<string, HTMLElement>();
  for (const element of container.querySelectorAll<HTMLElement>('[id]')) {
    if (!targets.has(element.id)) targets.set(element.id, element);
  }
  for (const [legacy, current] of hiddenAnchors ?? []) {
    const heading = targets.get(current);
    if (heading && !targets.has(legacy)) targets.set(legacy, heading);
  }
  const warning = document.createElement('span');
  warning.className = 'notice error';
  warning.setAttribute('role', 'status');
  function followLink(event: MouseEvent) {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]');
    if (!link || !container.contains(link)) return;
    event.preventDefault();
    warning.remove();
    const fragment = link.getAttribute('href')!.slice(1);
    let label = fragment;
    let target = fragment ? targets.get(fragment) : container;
    if (!target) {
      try {
        label = decodeURIComponent(fragment);
        target = targets.get(label);
      } catch {
        // An incomplete percent escape is an unresolved fragment.
      }
    }
    if (!target) {
      warning.textContent = missingTarget + ' #' + label;
      link.after(warning);
      warning.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (target.tabIndex < 0) target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
  container.addEventListener('click', followLink);
  return () => {
    container.removeEventListener('click', followLink);
    warning.remove();
  };
}

// React replaces the rendered Markdown whenever the source changes.
export function useMarkdownPreview(html: string, hiddenAnchors?: Map<string, string>) {
  const translate = useTranslation();
  const loadError = translate('图片未能加载，请检查路径或补充图片文件。');
  const missingTarget = translate('预览中找不到此位置，请检查标题或锚点。');
  return useCallback((container: HTMLElement | null) => {
    if (!container || !html) return;
    const cleanup = [connectPreviewLinks(container, missingTarget, hiddenAnchors)];
    for (const image of container.querySelectorAll<HTMLImageElement>('img[data-studio-image]')) {
      const path = image.dataset.studioImage;
      if (!path || !isMediaPath(path)) continue;
      const warning = document.createElement('span');
      warning.className = 'notice error';
      warning.setAttribute('role', 'status');
      warning.dir = 'auto';
      warning.textContent = loadError + ' ' + path;
      const showError = () => image.after(warning);
      const clearError = () => warning.remove();
      image.addEventListener('error', showError);
      image.addEventListener('load', clearError);
      cleanup.push(() => {
        image.removeEventListener('error', showError);
        image.removeEventListener('load', clearError);
        clearError();
      });
      if (hasGitDashboard) cleanup.push(queueRepositoryImage(image, mediaURL(path)));
      else if (image.complete && !image.naturalWidth) showError();
    }
    return () => {
      for (const release of cleanup) release();
    };
  }, [html, loadError, missingTarget, hiddenAnchors]);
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
