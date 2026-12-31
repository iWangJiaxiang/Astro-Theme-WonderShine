import { useEffect, useLayoutEffect, useRef, type ImgHTMLAttributes, type ReactNode } from 'react';
import { hasGitDashboard } from '../api';
import { queueRepositoryImage } from '../repository-images';
import { thumbnailPreviews } from '../media-store';

type Props = ImgHTMLAttributes<HTMLImageElement> & { defer?: boolean; thumbnail?: string };

function Thumbnail({ name, className, children }: { name: string; className?: string; children: ReactNode }) {
  // Keep a small copy, never a full decoded original or a revoked native blob URL.
  const cache = thumbnailPreviews;
  const preview = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const previous = cache.get(name);
    const canvas = preview.current;
    if (!canvas) return;
    canvas.hidden = true;
    if (!previous) return;
    canvas.width = previous.width;
    canvas.height = previous.height;
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(previous, 0, 0);
    canvas.hidden = false;
  }, [cache, name]);
  function loaded(image: HTMLImageElement) {
    if (preview.current && !preview.current.hidden) {
      preview.current.hidden = true;
      preview.current.width = 1;
    }
    if (cache !== thumbnailPreviews || image.naturalWidth <= 1 || image.naturalHeight <= 1) return;
    const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    cache.delete(name);
    cache.set(name, canvas);
    // About 12 MiB even for square RGBA previews at the maximum size.
    if (cache.size > 48) cache.delete(cache.keys().next().value!);
  }
  return (
    <span
      className={className ? 'thumbnail-frame ' + className : 'thumbnail-frame'}
      onLoadCapture={event => loaded(event.target as HTMLImageElement)}
      onErrorCapture={event => {
        cache.delete(name);
        event.currentTarget.hidden = true;
      }}
    >
      {children}
      <canvas hidden aria-hidden="true" ref={preview} width="1" height="1" />
    </span>
  );
}

export default function RepositoryImage({ src, defer, thumbnail, ...props }: Props) {
  const image = useRef<HTMLImageElement>(null);
  const queued = defer ?? (hasGitDashboard && src?.startsWith('/api/media/file?'));
  useEffect(() => {
    const element = image.current;
    if (!element || !queued || !src) return;
    return queueRepositoryImage(element, src);
  }, [queued, src]);
  const element = (
    <img
      {...props}
      className={thumbnail ? undefined : props.className}
      key={queued ? 'queued:' + src : src}
      ref={image}
      src={queued ? undefined : src}
      loading={queued ? 'eager' : props.loading}
    />
  );
  return thumbnail
    ? <Thumbnail key={thumbnail} name={thumbnail} className={props.className}>{element}</Thumbnail>
    : element;
}
