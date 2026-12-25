import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localImagePath } from '../../lib/image-assets';

const fallbackColor = 'var(--wjx-main)';

export async function coverColor(src: string | undefined, configured: unknown, baseUrl: string, publicDir?: URL) {
  if (typeof configured === 'string' && /^#[0-9a-f]{6}$/i.test(configured)) return configured;
  if (!publicDir) return fallbackColor;

  const pathname = src && localImagePath(src, baseUrl);
  if (!pathname) return fallbackColor;
  try {
    const { default: sharp } = await import('sharp');
    const file = join(fileURLToPath(publicDir), pathname);
    const thumbnail = await sharp(file, { limitInputPixels: 80_000_000 })
      .resize(48, 48, { fit: 'fill' })
      .flatten({ background: '#222' })
      .png().toBuffer();
    const { dominant } = await sharp(thumbnail).stats();
    return '#' + Buffer.from([dominant.r, dominant.g, dominant.b]).toString('hex');
  } catch {
    return fallbackColor;
  }
}
