export function isAccentColor(color: string) {
  return /^#[0-9a-f]{6}$/i.test(color);
}

// Choose the foreground with the higher contrast against a six-digit RGB color.
export function accentForeground(color: string) {
  if (!isAccentColor(color)) return '#fff';
  const [red, green, blue] = [1, 3, 5].map(offset => {
    const channel = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return (luminance + 0.05) ** 2 > 0.0525 ? '#000' : '#fff';
}
