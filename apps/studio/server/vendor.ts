import { cp, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
export const vditorRoot = dirname(createRequire(import.meta.url).resolve('vditor/package.json'));

export async function copyEditorAssets(destination: string) {
  await mkdir(destination, { recursive: true });
  await cp(join(vditorRoot, 'dist'), join(destination, 'dist'), { recursive: true });
  await cp(join(vditorRoot, 'LICENSE'), join(destination, 'LICENSE'));
}
