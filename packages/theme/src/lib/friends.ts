import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { friendFiles } from './site-config';
import type { FriendGroup } from '../components/special/types';

export function friendsFile(root: string, lang: string) {
  for (const { localized, shared } of friendFiles(lang)) {
    for (const path of [localized, shared]) {
      const file = resolve(root, path);
      if (existsSync(file)) return { file, path: '/data/' + basename(file) };
    }
  }
}

export function readFriends(root: string, lang: string) {
  const source = friendsFile(root, lang);
  if (!source) return;
  const groups: FriendGroup[] = JSON.parse(readFileSync(source.file, 'utf8')).groups || [];
  return { path: source.path, groups };
}
