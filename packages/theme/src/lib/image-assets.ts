import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type { Site } from './types';

export interface ImageVariant { src: string; width: number; height: number; bytes: number }
export interface ImageMetadata { width: number; height: number; originalBytes: number; webp: ImageVariant[]; avif: ImageVariant[] }
export type ImageManifest = Record<string, ImageMetadata>;
const cache = new Map<string, { version: string; images: ImageManifest }>();

export function imageManifestPath(root: string): string { return path.join(root, '.astro/images/manifest.json'); }

/** Resolve only known local assets. Remote URLs are never fetched by this helper. */
export function localImagePath(src: string, baseUrl?: string): string | undefined {
  if (!src || /^(?:data:|blob:)/i.test(src) || src.startsWith('//')) return;
  try {
    let value = src;
    if (/^https?:\/\//i.test(value)) {
      const url = new URL(value);
      if (!baseUrl || url.origin !== new URL(baseUrl).origin) return;
      value = url.pathname;
    }
    if (!value.startsWith('/') || value.includes('\\')) return;
    const pathname = decodeURIComponent(value.split(/[?#]/)[0]);
    if (pathname.includes('\\') || pathname.split('/').some(part => part === '..' || part === '.') || /[\u0000-\u001f]/.test(pathname)) return;
    return pathname;
  } catch { return; }
}

export function readImageManifest(root: string): ImageManifest {
  const filename = process.env.ASTRO_IMAGE_MANIFEST_PATH || imageManifestPath(root);
  try {
    const cached = cache.get(filename);
    const build = process.env.WONDERSHINE_BUILD_ID;
    if (build && cached?.version === build) return cached.images;
    const stat = statSync(filename);
    const version = build || `${stat.ino}:${stat.mtimeMs}:${stat.size}`;
    if (cached?.version === version) return cached.images;
    const images = JSON.parse(readFileSync(filename, 'utf8')) as ImageManifest;
    cache.set(filename, { version, images });
    return images;
  } catch { return {}; }
}

/** Metadata is shared by Astro components and string-based Markdown/shortcode renderers. */
export function responsiveImage(site: Pick<Site, 'root' | 'config' | 'publication'>, src: string, preferredWidth = 800) {
  const key = site.publication ? undefined : localImagePath(src, site.config.base_url);
  const metadata = key ? readImageManifest(site.root)[key] : undefined;
  const fallback = metadata?.webp.find(item => item.width >= preferredWidth) || metadata?.webp.at(-1);
  const srcset = (variants?: ImageVariant[]) => variants?.length ? variants.map(item => `${item.src} ${item.width}w`).join(', ') : undefined;
  return {
    original: src,
    src: fallback?.src || src,
    width: metadata?.width,
    height: metadata?.height,
    webpSrcset: srcset(metadata?.webp),
    avifSrcset: site.config.extra?.other?.avif_enable === false ? undefined : srcset(metadata?.avif),
    metadata,
  };
}

/** Native auto-sizing follows the actual lazy-image box; older browsers use the explicit fallback. */
export function responsiveSizes(fallback: string, loading: 'lazy' | 'eager' = 'lazy'): string {
  const explicit = fallback.replace(/^auto(?:\s*,\s*|$)/i, '') || '100vw';
  return loading === 'lazy' ? `auto, ${explicit}` : explicit;
}

/** Conservative content fallback for browsers without auto-sized lazy images. */
export function contentImageSizes(maxWidth = 960): string {
  const width = Number.isFinite(maxWidth) && maxWidth > 0 ? Math.round(maxWidth) : 960;
  return `(max-width: 768px) min(${width}px, calc(100vw - 38px)), (max-width: 1200px) min(${width}px, calc(100vw - 112px)), ${width}px`;
}
