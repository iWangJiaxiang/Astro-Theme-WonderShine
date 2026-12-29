import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

let root: string | undefined;

export const equipmentImagePattern = 'src/assets/equipments/**/*.{jpg,jpeg,png,webp,avif}';

// The request renderer receives catalogs in the snapshot and has no package tree.
export function themePath(...parts: string[]) {
  root ??= dirname(createRequire(import.meta.url).resolve('@wondershine/theme/package.json'));
  return join(root, ...parts);
}

export function assetSourceDirectories(siteRoot: string) {
  return [themePath('assets'), resolve(siteRoot, 'static'), resolve(siteRoot, 'public')];
}
