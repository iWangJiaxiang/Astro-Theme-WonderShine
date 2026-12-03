import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { mediaURL, storedMediaPath } from '../shared/media';

export function markdownPreview(source: string, documentPath: string): Document {
  const html = DOMPurify.sanitize(marked.parse(source, { async: false }));
  const document = new DOMParser().parseFromString(html, 'text/html');
  for (const image of document.querySelectorAll('img')) {
    try {
      const src = image.getAttribute('src') || '';
      const pathname = src.split(/[?#]/, 1)[0];
      const path = storedMediaPath(decodeURIComponent(pathname), 'document', documentPath);
      const fragment = src.indexOf('#');
      if (path) image.setAttribute('src', mediaURL(path) + (fragment < 0 ? '' : src.slice(fragment)));
    } catch {
      // An unrecognized image URL keeps its sanitized source.
    }
  }
  return document;
}
