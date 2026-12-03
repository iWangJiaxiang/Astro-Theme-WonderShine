import { ref, shallowRef, watch } from './reactivity';
import type { Message } from './i18n';
import { api, ApiError, apiTransportGeneration, errorMessage, identityEpoch } from './api';
import type { MediaItem, MediaListing, MediaUploadResult } from '../shared/media';
import { subscribeWorkspaceChanged } from './workspace-events';
export const mediaListing = shallowRef<MediaListing>({ items: [], truncated: false });
export const mediaLoading = ref(false), mediaError = ref<Message>(''), mediaVersion = ref(0);
export const mediaUploading = ref(false);

let request: { done: Promise<void>; uploads: Map<string, MediaItem> } | undefined;
let loadedAt = 0;
function withUploads(listing: MediaListing, uploads: ReadonlyMap<string, MediaItem>): MediaListing {
  if (!uploads.size) return listing;
  const items = listing.items.filter(item => !uploads.has(item.path));
  items.push(...uploads.values());
  return { ...listing, items: items.sort((a, b) => a.path.localeCompare(b.path)) };
}
export async function uploadMedia(directory: string, filename: string, data: Blob): Promise<MediaItem> {
  const identity = identityEpoch.value, transport = apiTransportGeneration.value;
  const { item } = await api<MediaUploadResult>('/media/upload?' + new URLSearchParams({ directory, filename }), 'POST', data);
  // The write can finish after a session switch. Only its owner may apply the result.
  if (identity !== identityEpoch.value || transport !== apiTransportGeneration.value) {
    throw new ApiError('连接已更换，请重试', 409);
  }
  request?.uploads.set(item.path, item);
  mediaListing.value = withUploads(mediaListing.value, new Map([[item.path, item]]));
  // A generated cover can arrive before the first complete directory scan.
  // Do not mark that single-item cache as a fresh complete media listing.
  if (loadedAt) loadedAt = Date.now();
  mediaError.value = ''; mediaVersion.value++;
  return item;
}
export function hasLoadedMediaListing(): boolean { return loadedAt > 0; }
let preview: (() => Promise<MediaListing | null>) | undefined;
export function setMediaPreviewLoader(load?: () => Promise<MediaListing | null>) { preview = load; }
export function invalidateMediaListing() {
  request = undefined; loadedAt = 0; mediaLoading.value = false;
}
subscribeWorkspaceChanged(invalidateMediaListing);
watch([identityEpoch, apiTransportGeneration], () => {
  invalidateMediaListing(); mediaListing.value = { items: [], truncated: false }; mediaError.value = '';
});
export function loadMedia(refresh = false): Promise<void> {
  if (mediaUploading.value) return request?.done || Promise.resolve();
  if (request) return request.done;
  if (!refresh && loadedAt && Date.now() - loadedAt < 60_000) return Promise.resolve();

  const uploads = new Map<string, MediaItem>();
  const current = { uploads, done: Promise.resolve().then(readListing) };
  request = current;
  mediaLoading.value = true; mediaError.value = '';
  return current.done;

  async function readListing() {
    if (request !== current) return;
    try {
      if (!refresh && !mediaListing.value.items.length && preview) {
        const previous = await preview().catch(() => null);
        if (request !== current) return;
        if (previous) { mediaListing.value = withUploads(previous, uploads); mediaVersion.value++; }
      }
      // This scan sees uploads completed before it started. Only overlay later writes.
      uploads.clear();
      const result = await api<MediaListing>('/media' + (refresh ? '?refresh=1' : ''));
      if (request !== current) return;
      mediaListing.value = withUploads(result, uploads); loadedAt = Date.now(); mediaVersion.value++;
    } catch (error) { if (request === current) mediaError.value = errorMessage(error); }
    finally { if (request === current) { request = undefined; mediaLoading.value = false; } }
  }
}
