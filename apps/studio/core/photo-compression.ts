import crc32 from 'crc-32';
import { Deflate, Inflate } from 'pako';
import { StudioError } from './errors.js';

const unsupported = () => new StudioError(400, '无法安全压缩这张图片，已保留原图');

const maxExpandedSize = 64 * 1024 * 1024;

function predict(filter: number, row: Uint8Array, previous: Uint8Array, index: number, channels: number) {
  if (filter === 0) return 0;
  const left = row[index - channels] ?? 0;
  if (filter === 1) return left;
  const above = previous[index];
  if (filter === 2) return above;
  if (filter === 3) return Math.floor((left + above) / 2);
  if (filter !== 4) throw unsupported();

  // PNG Paeth predictor, with ties resolved in left, above, diagonal order.
  const diagonal = previous[index - channels] ?? 0;
  const estimate = left + above - diagonal;
  const leftDistance = Math.abs(estimate - left);
  const aboveDistance = Math.abs(estimate - above);
  const diagonalDistance = Math.abs(estimate - diagonal);
  if (leftDistance <= aboveDistance && leftDistance <= diagonalDistance) return left;
  return aboveDistance <= diagonalDistance ? above : diagonal;
}

// Restore the original scanline before rounding RGB. Reapply its filter against
// the reduced colors so that neither prediction errors nor alpha changes accumulate.
function reduceColors(rows: Uint8Array, rowBytes: number, channels: number, quality: number) {
  const levels = Math.round(2 ** (2 + quality * 0.055)) - 1;
  const colors = Uint8Array.from({ length: 256 }, (_, value) =>
    Math.round(Math.round(value * levels / 255) * 255 / levels));
  const original = new Uint8Array(rowBytes);
  const previousOriginal = new Uint8Array(rowBytes);
  const reduced = new Uint8Array(rowBytes);
  const previousReduced = new Uint8Array(rowBytes);
  for (let offset = 0; offset < rows.length; offset += rowBytes + 1) {
    const filter = rows[offset];
    for (let index = 0; index < rowBytes; index++) {
      const position = offset + 1 + index;
      original[index] = rows[position] + predict(filter, original, previousOriginal, index, channels);
      const alpha = channels === 4 && index % channels === 3;
      reduced[index] = alpha ? original[index] : colors[original[index]];
      rows[position] = reduced[index] - predict(filter, reduced, previousReduced, index, channels);
    }
    previousOriginal.set(original);
    previousReduced.set(reduced);
  }
}

// Only rewrite IDAT. Keep metadata and the original PNG color type.
function compressPng(bytes: Uint8Array, quality?: number) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let rows: Uint8Array | undefined;
  const channels = bytes[25] === 6 ? 4 : 3;
  const rowBytes = view.getUint32(16) * channels;
  if (quality !== undefined) {
    const height = view.getUint32(20);
    const expandedSize = height * (rowBytes + 1);
    if (bytes[24] !== 8 || ![2, 6].includes(bytes[25]) || bytes[28] !== 0 ||
        !height || !rowBytes || rowBytes > 1024 * 1024 || expandedSize > maxExpandedSize) throw unsupported();
    rows = new Uint8Array(expandedSize);
  }
  let first = -1;
  let end = -1;
  const inflater = new Inflate({ windowBits: 15 });
  const compressor = new Deflate({ level: 9 });
  let length = 0;
  let finished = false;
  let hasEnd = false;
  inflater.onData = chunk => {
    if (length + chunk.byteLength > maxExpandedSize) throw unsupported();
    if (rows) rows.set(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk), length);
    else if (!compressor.push(chunk)) throw unsupported();
    length += chunk.byteLength;
  };
  inflater.onEnd = status => { finished = status === 0; };
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const size = view.getUint32(offset);
    const next = offset + 12 + size;
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (next > bytes.length || type === 'acTL') throw unsupported();
    if ((crc32.buf(bytes.subarray(offset + 4, next - 4)) >>> 0) !== view.getUint32(next - 4)) throw unsupported();
    if (offset === 8 && (type !== 'IHDR' || size !== 13)) throw unsupported();
    if (rows && type === 'tRNS') throw unsupported();
    if (type === 'IDAT') {
      if (first < 0) first = offset;
      else if (offset !== end) throw unsupported();
      end = next;
      if (size && !inflater.push(bytes.subarray(offset + 8, next - 4))) throw unsupported();
    }
    offset = next;
    if (type === 'IEND') {
      hasEnd = size === 0 && offset === bytes.length;
      break;
    }
  }
  if (first < 0 || !hasEnd || !finished || !length) throw unsupported();
  if (rows && quality !== undefined) {
    if (length !== rows.length) throw unsupported();
    reduceColors(rows, rowBytes, channels, quality);
  }
  if (!compressor.push(rows ?? new Uint8Array(), true)) throw unsupported();
  const compressed = compressor.result;
  const result = new Uint8Array(first + 12 + compressed.length + bytes.length - end);
  const output = new DataView(result.buffer);
  result.set(bytes.subarray(0, first + 8));
  output.setUint32(first, compressed.length);
  result.set(compressed, first + 8);
  const checksum = first + 8 + compressed.length;
  output.setUint32(checksum, crc32.buf(result.subarray(first + 4, checksum)));
  result.set(bytes.subarray(end), checksum + 4);
  return result;
}

// Reject progressive, multi-picture and oversized JPEGs before allocating component planes.
export function checkBaseline(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.at(-2) !== 255 || bytes.at(-1) !== 217) {
    throw new StudioError(400, 'JPEG 文件结尾异常，可能有附加数据。原图已保留，请重新导出为单张基线 JPEG。');
  }
  let frame = false;
  for (let offset = 2; offset + 4 < bytes.length;) {
    if (bytes[offset] !== 255) throw unsupported();
    const marker = bytes[offset + 1];
    const size = view.getUint16(offset + 2);
    if (size < 2 || offset + 2 + size > bytes.length) throw unsupported();
    if (marker === 0xe2 && size >= 6 && view.getUint32(offset + 4) === 0x4d504600) throw unsupported(); // MPF
    if (marker === 0xc2) throw new StudioError(400, '不支持渐进式 JPEG。原图已保留，请导出为基线 JPEG。');
    if (marker === 0xda && frame) return;
    if (marker === 0xc0) {
      if (size < 8) throw unsupported();
      const pixels = view.getUint16(offset + 5) * view.getUint16(offset + 7);
      if (pixels > 16_000_000) throw new StudioError(400, 'JPEG 超过 1600 万像素。原图已保留，请缩小尺寸后重试。');
      const channels = bytes[offset + 9];
      if (frame || !pixels || ![1, 3].includes(channels) ||
          size !== 8 + 3 * channels || bytes[offset + 4] !== 8) throw unsupported();
      frame = true;
    } else if (marker === 0xdd) {
      // A restart interval is valid in a baseline scan. The codec handles its markers.
      if (size !== 4) throw unsupported();
    } else if (marker !== 0xdb && marker !== 0xc4 && marker !== 0xfe && (marker < 0xe0 || marker > 0xef)) {
      throw unsupported();
    }
    offset += 2 + size;
  }
  throw unsupported();
}

async function compressJpeg(bytes: Uint8Array, quality?: number) {
  const { optimize, decodeComponents } = await import('@threenative/jspeg');
  // Trellis trades detail for fewer bits as lambda increases.
  const result = quality === undefined
    ? optimize(bytes, { strip: false })
    : optimize(bytes, { strip: false, trellis: true, lambda: 2 ** (1 + (100 - quality) / 10) });
  if (result.length >= bytes.length) return bytes;
  const before = decodeComponents(bytes);
  const after = decodeComponents(result);
  if (before.width !== after.width || before.height !== after.height ||
      before.orientation !== after.orientation || before.components.length !== after.components.length) throw unsupported();
  if (quality === undefined) {
    for (const [index, plane] of before.components.entries()) {
      const output = after.components[index];
      if (output.length !== plane.length || plane.some((sample, position) => sample !== output[position])) throw unsupported();
    }
  }
  return result;
}

export async function compressPhoto(bytes: Uint8Array, mime: string, quality?: number) {
  if (quality !== undefined && (!Number.isInteger(quality) || quality < 1 || quality > 100)) {
    throw new StudioError(400, '画质必须是 1 到 100 之间的整数');
  }
  try {
    if (mime === 'image/png') return { data: compressPng(bytes, quality), losslessFallback: false };
    if (mime !== 'image/jpeg') throw unsupported();
    checkBaseline(bytes);
    try {
      return { data: await compressJpeg(bytes, quality), losslessFallback: false };
    } catch (error) {
      if (quality === undefined) throw error;
      // A valid source can produce an unreadable trellis output. Retry from the
      // original and require identical decoded samples before replacing it.
      return { data: await compressJpeg(bytes), losslessFallback: true };
    }
  } catch (error) {
    if (error instanceof StudioError) throw error;
    throw unsupported();
  }
}
