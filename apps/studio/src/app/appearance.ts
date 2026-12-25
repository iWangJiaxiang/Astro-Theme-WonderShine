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
    if (key.endsWith('_skin') && !/^#[\da-f]{6}$/i.test(value)) continue;
    result[key] = value;
  }
  return result;
}

export function accentForeground(color: string) {
  const [r, g, b] = [1, 3, 5].map(offset => {
    const channel = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (luminance + 0.05) ** 2 > 0.0525 ? '#000' : '#fff';
}
