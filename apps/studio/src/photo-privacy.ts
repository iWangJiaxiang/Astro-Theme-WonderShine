// Keep the JPEG pixels, color profile and display orientation. Do not copy
// embedded thumbnails, GPS, comments, IPTC or XMP from the camera.
function exifOrientation(payload: Uint8Array) {
  if (payload.length < 16 || String.fromCharCode(...payload.subarray(0, 6)) !== 'Exif\0\0') return;
  const tiff = new DataView(payload.buffer, payload.byteOffset + 6, payload.length - 6);
  const littleEndian = tiff.getUint16(0) === 0x4949;
  if (tiff.getUint16(2, littleEndian) !== 42) return;
  const directory = tiff.getUint32(4, littleEndian);
  if (directory + 2 > tiff.byteLength) return;
  const count = tiff.getUint16(directory, littleEndian);
  for (let index = 0; index < count; index++) {
    const entry = directory + 2 + index * 12;
    if (entry + 12 > tiff.byteLength) return;
    if (tiff.getUint16(entry, littleEndian) !== 0x0112) continue;
    const orientation = tiff.getUint16(entry + 8, littleEndian);
    if (orientation >= 2 && orientation <= 8) return orientation;
  }
}

export async function privateJpeg(file: File): Promise<File> {
  if (!/\.jpe?g$/i.test(file.name)) return file;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return file;
  const parts: BlobPart[] = [];
  let cursor = 2;
  let start = 0;
  while (cursor < bytes.length && bytes[cursor] === 0xff) {
    const markerStart = cursor;
    while (bytes[cursor] === 0xff) cursor++;
    const marker = bytes[cursor++];
    if (marker === 0xda || marker === 0xd9) break;
    const length = bytes[cursor] * 256 + bytes[cursor + 1];
    const end = cursor + length;
    if (!Number.isInteger(length) || length < 2 || end > bytes.length) {
      throw new Error('无法安全移除 JPEG 信息，请检查原图。');
    }
    if (marker === 0xe1 || marker === 0xed || marker === 0xfe) {
      parts.push(bytes.subarray(start, markerStart));
      const orientation = marker === 0xe1 && exifOrientation(bytes.subarray(cursor + 2, end));
      if (orientation) {
        // A fresh little-endian TIFF directory containing just tag 0x0112.
        parts.push(new Uint8Array([
          0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0,
          73, 73, 42, 0, 8, 0, 0, 0, 1, 0,
          18, 1, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0, 0, 0, 0,
        ]));
      }
      start = end;
    }
    cursor = end;
  }
  if (!parts.length) return file;
  parts.push(bytes.subarray(start));
  return new File(parts, file.name, { type: 'image/jpeg' });
}
