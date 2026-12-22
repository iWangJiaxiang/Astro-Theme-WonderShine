import type { Json } from './types.js';
import { isFriendGroup, isFriendLink, mergeDefaults, newItem } from './form-fields.js';

// Structural defaults expose editable fields even in sparse config files.
const structures: Record<string, Json> = {
  'extra.about.careers': { title: '', bg: '', tags: [] },
  'extra.about.textarea_left': { tittle: '', textarea_up: '', textarea_down: '' },
  'extra.about.textarea_right': { tittle: '', textarea_up: '', textarea_down: '' },
  'extra.about.like': { tips: '', title: '', bottom: '', bg: '' },
  'extra.about.music': { tips: '', title: '', link: '', bg: '' },
  'extra.about.map': { StrengthenTitle: '', background: '', backgroundDark: '', authorInfo: [] },
};
export function fillFieldDefaults(path: string, value: Json | undefined, fallback: Json): Json {
  // Some older friend lists use name for the field the theme reads as display_name.
  if (
    (isFriendGroup(path) || isFriendLink(path)) &&
    value && typeof value === 'object' && !Array.isArray(value) &&
    typeof value.name === 'string' && !Object.hasOwn(value, 'display_name')
  ) {
    value = { ...value, display_name: value.name };
  }
  const merged = mergeDefaults(value, structures[path] ?? fallback);
  if (Array.isArray(merged)) return merged.map((item, index) => fillFieldDefaults(`${path}.${index}`, item, newItem(path, '')));
  if (merged && typeof merged === 'object') return Object.fromEntries(Object.entries(merged).map(([key, item]) => [`${key}`, fillFieldDefaults(`${path}.${key}`, item, item)]));
  return merged;
}
