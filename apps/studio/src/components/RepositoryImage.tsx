import { useEffect, useRef, type ImgHTMLAttributes } from 'react';
import { hasGitDashboard } from '../api';
import { queueRepositoryImage } from '../repository-images';

type Props = ImgHTMLAttributes<HTMLImageElement> & { defer?: boolean };

export default function RepositoryImage({ src, defer, ...props }: Props) {
  const image = useRef<HTMLImageElement>(null);
  const queued = defer ?? (hasGitDashboard && src?.startsWith('/api/media/file?'));
  useEffect(() => {
    const element = image.current;
    if (!element || !queued || !src) return;
    return queueRepositoryImage(element, src);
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
