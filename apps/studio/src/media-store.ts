import { createContext, useContext, useSyncExternalStore } from 'react';
import { Notifications } from './notifications';
import { subscribeConnection, subscribeWrites, workspaceWrite } from './api';
import type { Message } from './i18n';
import { api, ApiError, apiTransportGeneration, errorMessage, identityEpoch } from './api';
import {
  documentDirectory,
  supportsColocatedMedia,
  mediaValue,
  type MediaItem,
  type MediaListing,
  type MediaUploadResult,
} from '../shared/media';
import { subscribeWorkspaceChanged } from './workspace-events';
import { saveContext, subscribeSaving } from './save-preferences';
const changes = new Notifications();

// Only an unsaved original reserves a new bundle. Existing posts and translations
// intentionally share their document directory.
export const newArticleMedia = createContext<{ path: string; conflict?: Message } | undefined>(undefined);

export function useNewArticleTarget(directory: string) {
  const article = useContext(newArticleMedia);
  if (article && documentDirectory(article.path) === directory + '/') return article;
}

// A temporary paint layer only. Images still load through the authenticated URL,
// the native thumbnail loader or the existing Git queue on each visit.
export let thumbnailPreviews = new Map<string, HTMLCanvasElement>();
function clearThumbnailPreviews() {
  thumbnailPreviews = new Map();
}
let thumbnailScope = saveContext.value.scope;
subscribeSaving(() => {
  if (thumbnailScope === saveContext.value.scope) return;
  thumbnailScope = saveContext.value.scope;
  clearThumbnailPreviews();
});
export const media = {
  listing: { items: [], truncated: false } as MediaListing,
  loading: false,
  uploading: false,
  error: '' as Message,
  version: 0,
};
export function useMediaState() {
  useSyncExternalStore(changes.subscribe, changes.version);
}
export function setUploading(uploading: boolean) {
  media.uploading = uploading;
  changes.publish();
  if (!uploading && rescanAfterUpload) {
    rescanAfterUpload = false;
    void loadMedia(true);
  }
}
export function invalidateMediaImages() {
  media.version++;
  changes.publish();
}
let request: { done: Promise<void>; uploads: Map<string, MediaItem> } | undefined;
let loadedAt = 0;
let rescanAfterUpload = false;

// Other tabs may still have an open picker or a cached listing. Send no paths or account data.
const channel = typeof window !== 'undefined' && typeof window.BroadcastChannel === 'function'
  ? new BroadcastChannel('studio-media')
  : undefined;
const unsubscribe = subscribeWrites(() => {
  if (workspaceWrite && /^\/media\/(upload|import|manage|optimize|delete)$/.test(workspaceWrite.path)) {
    clearThumbnailPreviews();
    channel?.postMessage('changed');
  }
});
if (channel) {
  channel.onmessage = ({ data }) => {
    if (data !== 'changed') return;
    clearThumbnailPreviews();
    if (!loadedAt && !request && !media.uploading) return;
    invalidateMediaListing();
    if (media.uploading) rescanAfterUpload = true;
    else void loadMedia(true);
  };
}
import.meta.hot?.dispose(() => {
  unsubscribe();
  channel?.close();
});
function withUploads(listing: MediaListing, uploads: ReadonlyMap<string, MediaItem>): MediaListing {
  if (!uploads.size) return listing;
  const items = listing.items.filter((item) => !uploads.has(item.path));
  items.push(...uploads.values());
  return { ...listing, items: items.sort((a, b) => a.path.localeCompare(b.path)) };
}
export async function uploadMedia(
  directory: string,
  filename: string,
  data: Blob | { url: string; svgOnly: boolean },
  newArticlePath?: string,
): Promise<MediaItem> {
  const identity = identityEpoch.value,
    transport = apiTransportGeneration.value;
  const target = { directory, filename, ...(newArticlePath && { newArticlePath }) };
  const { item } = 'url' in data
    ? await api<MediaUploadResult>('/media/import', 'POST', { ...target, ...data })
    : await api<MediaUploadResult>(
        '/media/upload?' + new URLSearchParams(target),
        'POST',
        data,
      );
  // The write can finish after a session switch. Only its owner may apply the result.
  if (identity !== identityEpoch.value || transport !== apiTransportGeneration.value) {
    throw new ApiError('连接已更换，请重试', 409);
  }
  request?.uploads.set(item.path, item);
  media.listing = withUploads(media.listing, new Map([[item.path, item]]));
  // A generated cover can arrive before the first complete directory scan.
  // Do not mark that single-item cache as a fresh complete media listing.
  if (loadedAt) loadedAt = Date.now();
  media.error = '';
  invalidateMediaImages();
  return item;
}

export async function uploadCover(path: string, filename: string, data: Blob, newArticlePath?: string) {
  const bundled = supportsColocatedMedia(path);
  const directory = bundled ? documentDirectory(path).replace(/\/$/, '') : 'public/uploads';
  const item = await uploadMedia(directory, filename, data, path === newArticlePath ? newArticlePath : undefined);
  const value = mediaValue(item, bundled ? 'colocated' : 'public', path);
  if (!value) throw new Error('上传目录或文件名无效');
  return { field: bundled ? 'extra.cover' : 'extra.global_cover', value };
}

export function hasLoadedMediaListing(): boolean {
  return loadedAt > 0;
}
let preview: (() => Promise<MediaListing | null>) | undefined;
export function setMediaPreviewLoader(load?: () => Promise<MediaListing | null>) {
  preview = load;
}
export function invalidateMediaListing(removed?: ReadonlySet<string>) {
  clearThumbnailPreviews();
  request = undefined;
  loadedAt = 0;
  media.loading = false;
  if (removed?.size) {
    // Avoid requesting deleted thumbnails while the updated listing is loading.
    media.listing = {
      ...media.listing,
      items: media.listing.items.filter(item => !removed.has(item.path)),
    };
  }
  changes.publish();
}
subscribeWorkspaceChanged(() => invalidateMediaListing());
let identity = identityEpoch.value,
  transport = apiTransportGeneration.value;
subscribeConnection(() => {
  if (identity === identityEpoch.value && transport === apiTransportGeneration.value) return;
  identity = identityEpoch.value;
  transport = apiTransportGeneration.value;
  rescanAfterUpload = false;
  invalidateMediaListing();
  media.listing = { items: [], truncated: false };
  media.error = '';
  changes.publish();
});
export function loadMedia(refresh = false): Promise<void> {
  if (media.uploading) return request?.done || Promise.resolve();
  if (request) return request.done;
  if (!refresh && loadedAt && Date.now() - loadedAt < 60_000) return Promise.resolve();

  if (refresh) clearThumbnailPreviews();
  const uploads = new Map<string, MediaItem>();
  const current = { uploads, done: Promise.resolve().then(readListing) };
  request = current;
  media.loading = true;
  media.error = '';
  changes.publish();
  return current.done;

  async function readListing() {
    if (request !== current) return;
    try {
      if (!refresh && !media.listing.items.length && preview) {
        const previous = await preview().catch(() => null);
        if (request !== current) return;
        if (previous) {
          media.listing = withUploads(previous, uploads);
          invalidateMediaImages();
        }
      }
      // This scan sees uploads completed before it started. Only overlay later writes.
      uploads.clear();
      const result = await api<MediaListing>('/media' + (refresh ? '?refresh=1' : ''));
      if (request !== current) return;
      media.listing = withUploads(result, uploads);
      loadedAt = Date.now();
      invalidateMediaImages();
    } catch (error) {
      if (request === current) media.error = errorMessage(error);
    } finally {
      if (request === current) {
        request = undefined;
        media.loading = false;
        changes.publish();
      }
    }
  }
}
