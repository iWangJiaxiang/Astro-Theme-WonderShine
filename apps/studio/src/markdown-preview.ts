import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { mediaPreviewURL, mediaReference } from '../shared/media';

export function markdownPreview(source: string, documentPath: string): Document {
  const html = DOMPurify.sanitize(marked.parse(source, { async: false }));
  const document = new DOMParser().parseFromString(html, 'text/html');
  for (const image of document.querySelectorAll('img')) {
    const reference = mediaReference(image.getAttribute('src') || '', 'document', documentPath);
    const url = mediaPreviewURL(reference);
    if (url) image.setAttribute('src', url);
  }
  return document;
}
