import {
  implicitImages, isBackupImageField, isEquipmentImage, isEquipmentImageField,
  isImageField, storedMediaPath,
} from '../shared/media.js';
import type { Json } from '../shared/types.js';
import { getValue } from './content.js';
import { StudioError } from './errors.js';

function* settingsImages(field: string, value: unknown): Generator<{ field: string; path: unknown }> {
  if (isEquipmentImageField(field)) {
    if (value !== '' && value !== undefined) yield { field, path: value };
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      yield* settingsImages(field + '.' + key, child);
    }
  } else if (typeof value === 'string' && isImageField(field) && !isBackupImageField(field)) {
    // Backup URLs may point outside the library. Theme assets need no local copy.
    const path = storedMediaPath(value, 'public');
    if (path && !implicitImages.test(path) && path !== 'public/img/icons/sprite.svg') {
      yield { field, path };
    }
  }
}

export function addedSettingsImages(changes: Record<string, Json>, previous: Record<string, unknown>) {
  const added = new Map<string, string>();
  for (const [field, value] of Object.entries(changes)) {
    // Preserve existing broken references across reorders, but don't allow new uses.
    const remaining = new Map<unknown, number>();
    for (const { path } of settingsImages(field, getValue(previous, field))) {
      remaining.set(path, (remaining.get(path) ?? 0) + 1);
    }
    for (const image of settingsImages(field, value)) {
      const count = remaining.get(image.path) ?? 0;
      if (count > 0) {
        remaining.set(image.path, count - 1);
        continue;
      }
      if (typeof image.path !== 'string' || (isEquipmentImageField(image.field) && !isEquipmentImage(image.path))) {
        throw new StudioError(400, '装备图片“{path}”必须是 src/assets/equipments/ 下的 JPEG、PNG、WebP 或 AVIF', { path: String(image.path) });
      }
      added.set(image.path, image.field);
    }
  }
  return added;
}
