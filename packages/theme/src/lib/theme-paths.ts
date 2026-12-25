import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

let root: string | undefined;

// The request renderer receives catalogs in the snapshot and has no package tree.
export function themePath(...parts: string[]) {
  root ??= dirname(createRequire(import.meta.url).resolve('@wondershine/theme/package.json'));
  return join(root, ...parts);
}
