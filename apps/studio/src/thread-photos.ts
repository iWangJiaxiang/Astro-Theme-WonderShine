import type { PhotoUpload } from '../shared/publication';
import { imageExtension, imageMime } from '../shared/media';
import { ApiError } from './api';
import { privateJpeg } from './photo-privacy';

export function photoPreview(photo: PhotoUpload) {
  return 'data:' + imageMime(photo.name) + ';base64,' + photo.base64;
}

export async function preparePhoto(file: File): Promise<PhotoUpload> {
  const extension = imageExtension(file.name);
  if (!['jpg', 'jpeg', 'gif', 'png', 'avif', 'webp', 'bmp'].includes(extension))
    throw new ApiError('请选择支持的图片格式', 400);
  const upload = await privateJpeg(file);
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(upload);
  });
  return { name: file.name, base64 };
}

// Store binary attachments separately from the existing small, synchronous text backup.
// A transaction must finish before the editor advertises that a photo was saved.
export async function draftPhotos(key: string, next?: PhotoUpload[]): Promise<PhotoUpload[]> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('studio-local-attachments', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('photos');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<PhotoUpload[]>((resolve, reject) => {
      const transaction = database.transaction('photos', next ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('photos');
      const read = next ? undefined : store.get(key);
      if (next?.length) store.put(next, key);
      else if (next) store.delete(key);
      transaction.oncomplete = () => resolve(next ?? read?.result ?? []);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}
