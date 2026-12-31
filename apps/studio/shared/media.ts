export interface MediaItem { path: string; name: string; directory: string; mime: string; size: number; unavailable?: string; sourceVersion?: string }
export interface MediaListing { items: MediaItem[]; truncated: boolean; maxFileSize?: number }
export interface UnusedMedia extends MediaListing {
  localOnly: boolean;
  canDelete: boolean;
}
export interface MediaFile { data: Uint8Array; mime: string; sourceVersion?: string }

// A scan records cheap file metadata. Only selected images need a content digest.
export function fileVersion(info: { mtimeMs: number; ctimeMs: number; size: number }) {
  return [info.size, info.mtimeMs, info.ctimeMs].join(':');
}

export function mediaChanged(item: MediaItem, review: { sourceVersion?: string; fingerprint: string }) {
  if (!item.sourceVersion) return false;
  if (item.sourceVersion.startsWith('sha256:')) return item.sourceVersion !== 'sha256:' + review.fingerprint;
  return item.sourceVersion !== review.sourceVersion;
}

export interface MediaUploadResult { item: MediaItem; message: string; commit?: string }
export const MAX_UPLOAD_SIZE = 20 * 1024 * 1024;
// Leave room below the platform's 6 MB request/response envelope.
export const MAKERS_MEDIA_SIZE = 4 * 1024 * 1024;
export type MediaMode = 'library' | 'public' | 'colocated' | 'document' | 'equipment';
export const equipmentImageDirectory = 'src/assets/equipments';
export const equipmentImageExtensions = ['jpg', 'jpeg', 'png', 'webp', 'avif'];
export const mediaDirectories = ['public', 'content', equipmentImageDirectory];
// These paths can be selected by the theme or browser without a content reference.
export const implicitImages = /^public\/(?:favicon\.ico$|img\/(?:mbti\/|(?:404|avatar|default-cover|lazyload|logo|mail|rss|wechat)\.svg$))/i;
export function isSafeMediaPath(path: string): boolean {
  return path.length <= 1000 && !/[\\\x00-\x1f\x7f%?#]/.test(path)
    && path.split('/').every(part => part.length > 0 && !part.startsWith('.'));
}
export function mediaFilenameError(name: string): string | undefined {
  if (typeof name !== 'string' || !name.trim()) return '请填写图片文件名。';
  if (new TextEncoder().encode(name).byteLength > 200) return '图片文件名过长，请缩短到 200 字节以内。';
  if (name.includes('/') || !isSafeMediaPath(name)) {
    return '请重命名图片后再试。文件名不能以点开头，也不能包含斜杠、反斜杠、控制字符或 #、?、%。';
  }
}
export function isEquipmentImage(path: string): boolean {
  return path.startsWith(equipmentImageDirectory + '/')
    && equipmentImageExtensions.includes(imageExtension(path)) && isSafeMediaPath(path);
}
export const mediaTypes: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', svg: 'image/svg+xml', ico: 'image/x-icon', bmp: 'image/bmp' };
export function numberedImageName(name: string, suffix: number): string {
  if (suffix === 0) return name;
  const extensionStart = name.lastIndexOf('.');
  return name.slice(0, extensionStart) + suffix + name.slice(extensionStart);
}

export const imageExtension = (path: string) => path.split('.').at(-1)?.toLowerCase() || '';
export const imageMime = (path: string) => Object.hasOwn(mediaTypes, imageExtension(path)) ? mediaTypes[imageExtension(path)] : undefined;
export function isMediaPath(path: string): boolean {
  return typeof path === 'string' && isSafeMediaPath(path) && !!imageMime(path)
    && (/^(public|content)\//.test(path) || isEquipmentImage(path));
}
export const documentDirectory = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);
export const supportsColocatedMedia = (path: string) => /\/(?:_)?index(?:\.[A-Za-z0-9-]+)?\.md$/.test(path);
export function mediaValue(item: MediaItem, mode: MediaMode, documentPath = ''): string | null {
  if (item.unavailable) return null;
  if (mode === 'equipment') return isEquipmentImage(item.path) ? item.path : null;
  if (mode === 'library') return item.path.startsWith('public/') ? '/' + item.path.slice(7) : item.path;
  if (item.path.startsWith('public/')) return mode !== 'colocated' ? '/' + item.path.slice(7) : null;
  const directory = documentDirectory(documentPath);
  // Only bundle pages and sections publish direct siblings at their own URL.
  if ((mode === 'colocated' || mode === 'document') && supportsColocatedMedia(documentPath) && directory && item.directory + '/' === directory) return item.name;
  return null;
}
export function isImageField(path: string): boolean {
  const key = path.split('.').at(-1) || '';
  if (/^extra\.about\.photos\.\d+\.url$/.test(path)) return true;
  if (/^extra\.about\.careers\.tags\.\d+\.background$/.test(path)) return false;
  return ['cover', 'global_cover', 'default_cover', 'logo', 'local_logo', 'favicon', 'avatar', 'image', 'img', 'bg', 'background', 'backgroundDark', 'qrcode', 'wxPay', 'alipay', 'svg_sprite', 'loading_bar', 'wechatImg', 'wechatImgFace', 'wechatImgBack', 'siteshot', 'poster', 'photo', 'picture'].includes(key) || /(?:_image|_img|_cover|_logo|_avatar|_qrcode|_photo|_picture|bg_url)$/.test(key);
}
export function isBackupImageField(path: string): boolean {
  return /^(?:groups\.\d+\.links|friend\.groups\.\d+\.items)\.\d+\.logo$/.test(path);
}
export function isEquipmentImageField(path: string): boolean {
  return /^equipment\.groups\.\d+\.items\.\d+\.img$/.test(path);
}
// Match both literal filenames and the URL a writer copies from the editor.
export function mediaSearchTerms(search: string): string[] {
  const text = search.trim();
  if (!text) return [];
  const literal = text.toLocaleLowerCase();
  try {
    const path = /^https?:\/\//i.test(text) ? new URL(text).pathname : text.split(/[?#]/, 1)[0];
    const decoded = decodeURIComponent(path).replace(/^(?:\.\/)+/, '').toLocaleLowerCase();
    if (decoded && decoded !== '/' && decoded !== literal) return [literal, decoded];
  } catch {
    // A literal percent sign and an unfinished escape are both valid search input.
  }
  return [literal];
}

export function storedMediaPath(value: string, mode: MediaMode, documentPath = ''): string | null {
  if (typeof value !== 'string' || !value || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(value)) return null;
  // Query strings and fragments belong to the URL, not the repository filename.
  let filename: string;
  try {
    filename = decodeURIComponent(value.split(/[?#]/, 1)[0]).replace(/^(?:\.\/)+/, '');
  } catch {
    return null;
  }
  if (mode === 'equipment') return isEquipmentImage(filename) ? filename : null;
  let path: string;
  if (filename.startsWith('/')) {
    path = 'public/' + filename.slice(1);
  } else if (mode !== 'colocated' && filename.startsWith('public/')) {
    path = filename;
  } else if ((mode === 'document' || mode === 'colocated') && supportsColocatedMedia(documentPath)) {
    path = documentDirectory(documentPath) + filename;
  } else {
    return null;
  }
  return isMediaPath(path) ? path : null;
}
// Library selections keep the original filename, including spaces.
export function isPublicImageValue(value: unknown): boolean {
  return typeof value === 'string' && storedMediaPath(value, 'public') !== null;
}
let mediaResolver: ((path: string, version: number) => string) | undefined;
export function setMediaResolver(resolver?: (path: string, version: number) => string): void { mediaResolver = resolver; }
export const mediaURL = (path: string, version = 0) => mediaResolver ? mediaResolver(path, version) : `/api/media/file?path=${encodeURIComponent(path)}&v=${version}`;
export function formatBytes(size: number): string { return size < 1024 ? `${size} B` : size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`; }
export function markdownImagePath(path: string) {
  return path.split('/').map(part =>
    encodeURIComponent(part).replaceAll('(', '%28').replaceAll(')', '%29'),
  ).join('/');
}
export function markdownImage(item: MediaItem, path: string, altText?: string) {
  const description = altText?.trim().replace(/[\r\n]+/g, ' ');
  const label = description
    ? description.replace(/[\\\[\]*_`<>~&]/g, '\\$&')
    : item.name.replace(/[\[\]\\\r\n]/g, '');
  return `![${label}](${markdownImagePath(path)})`;
}
