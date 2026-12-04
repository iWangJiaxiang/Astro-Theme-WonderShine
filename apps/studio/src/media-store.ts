import { ref, shallowRef, watch } from './reactivity';
import type { Message } from './i18n';
import { api, apiTransportGeneration, errorMessage, identityEpoch } from './api';
import type { MediaItem, MediaListing } from '../shared/media';
import { subscribeWorkspaceChanged } from './workspace-events';
export const mediaListing = shallowRef<MediaListing>({ items: [], truncated: false });
export const mediaLoading = ref(false), mediaError = ref<Message>(''), mediaVersion = ref(0);
export const mediaUploading = ref(false);
let uploadsDuringLoad: Map<string, MediaItem> | undefined;
function withUploads(listing: MediaListing, uploads: Map<string, MediaItem>): MediaListing {
  if (!uploads.size) return listing;
  const items = [...listing.items.filter(item => !uploads.has(item.path)), ...uploads.values()];
  return { ...listing, items: items.sort((a, b) => a.path.localeCompare(b.path)) };
}
export function addUploadedMedia(item: MediaItem) {
  uploadsDuringLoad?.set(item.path, item);
  mediaListing.value = withUploads(mediaListing.value, new Map([[item.path, item]]));
  // A generated cover can arrive before the first complete directory scan.
  // Do not mark that single-item cache as a fresh complete media listing.
  if (loadedAt) loadedAt = Date.now();
  mediaError.value = ''; mediaVersion.value++;
}
let request: Promise<void> | undefined, generation = 0, loadedAt = 0;
export function hasLoadedMediaListing(): boolean { return loadedAt > 0; }
let preview: (() => Promise<MediaListing | null>) | undefined;
export function setMediaPreviewLoader(load?: () => Promise<MediaListing | null>) { preview = load; }
export function invalidateMediaListing() {
  generation++; uploadsDuringLoad = undefined; request = undefined; loadedAt = 0; mediaLoading.value = false;
}
subscribeWorkspaceChanged(invalidateMediaListing);
watch([identityEpoch, apiTransportGeneration], () => {
  invalidateMediaListing(); mediaListing.value = { items: [], truncated: false }; mediaError.value = '';
});
export function loadMedia(refresh = false): Promise<void> {
  if (mediaUploading.value) return request || Promise.resolve();
  if (request) return request;
  if (!refresh && loadedAt && Date.now() - loadedAt < 60_000) return Promise.resolve();
  const current = generation;
  const uploads = new Map<string, MediaItem>();
  uploadsDuringLoad = uploads;
  mediaLoading.value = true; mediaError.value = '';
  request = Promise.resolve().then(async () => {
    try {
      if (!refresh && !mediaListing.value.items.length && preview) {
        const previous = await preview().catch(() => null);
        if (current !== generation) return;
        if (previous) { mediaListing.value = withUploads(previous, uploads); mediaVersion.value++; }
      }
      const result = await api<MediaListing>('/media' + (refresh ? '?refresh=1' : ''));
      if (current !== generation) return;
      mediaListing.value = withUploads(result, uploads); loadedAt = Date.now(); mediaVersion.value++;
    } catch (error) { if (current === generation) mediaError.value = errorMessage(error); }
    finally { if (current === generation) { mediaLoading.value = false; uploadsDuringLoad = undefined; request = undefined; } }
  });
  return request;
}
