import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FriendGroup } from '../components/special/types';

export function readFriends(root: string, lang: string) {
  for (const directory of ['public', 'static']) {
    for (const name of [`friends.${lang}.json`, 'friends.json']) {
      const file = resolve(root, directory, 'data', name);
      if (!existsSync(file)) continue;
      const groups: FriendGroup[] = JSON.parse(readFileSync(file, 'utf8')).groups || [];
      return { path: '/data/' + name, groups };
    }
  }
}
