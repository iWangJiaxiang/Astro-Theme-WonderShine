import { isAccentColor } from '../../../../packages/theme/src/lib/accent';

export const schemePath = 'extra.style.color_scheme';
export const backdropPath = 'studio.coast_overlay';
export const backdropChoices = [
  { value: 'off', label: '关' },
  { value: 'low', label: '低' },
  { value: 'medium', label: '中' },
  { value: 'high', label: '高' },
];

export const appearanceDefaults: Record<string, string> = {
  [schemePath]: 'system',
  [backdropPath]: 'medium',
  'extra.style.theme_light_skin': '#2563eb',
  'extra.style.theme_dark_skin': '#72a7ff',
  'extra.style.font_family': 'Noto Sans SC',
};

export function readAppearance(storage: Pick<Storage, 'getItem'>) {
  const saved = JSON.parse(storage.getItem('studio-appearance') ?? '{}');
  const result: Record<string, string> = {};
  for (const key of Object.keys(appearanceDefaults)) {
    const value = saved?.[key];
    if (typeof value !== 'string' || !value.trim()) continue;
    if (key === schemePath && !['system', 'light', 'dark'].includes(value)) continue;
    if (key === backdropPath && !backdropChoices.some(option => option.value === value)) continue;
    if (key.endsWith('_skin') && !isAccentColor(value)) continue;
    result[key] = value;
  }
  return result;
}

export { accentForeground } from '../../../../packages/theme/src/lib/accent';
