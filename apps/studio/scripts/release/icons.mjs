import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const studio = fileURLToPath(new URL('../../', import.meta.url));
const tauri = path.join(studio, 'src-tauri');
const cli = fileURLToPath(new URL('../../../../node_modules/@tauri-apps/cli/tauri.js', import.meta.url));
const platform = process.argv[2] || 'desktop';
// Run AFTER mobile init: Tauri writes directly into the generated native projects.
execFileSync(process.execPath, [cli, 'icon', 'src-tauri/app-icon.json', '--output', 'src-tauri/icons'], {
  cwd: studio,
  stdio: 'inherit',
});

async function checkIcon(file, size, { opaque = false, masked = false } = {}) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, size);
  assert.equal(info.height, size);
  if (opaque) {
    for (let offset = 3; offset < data.length; offset += info.channels) {
      assert.equal(data[offset], 255, 'iOS icons must be opaque');
    }
  }

  function pixel(x, y) {
    const offset = (Math.floor(y * size) * size + Math.floor(x * size)) * info.channels;
    return [...data.subarray(offset, offset + 3)];
  }

  if (!masked) {
    assert.deepEqual(pixel(0, 0), [83, 139, 255], 'Brand gradient must reach the top left corner');
    assert.deepEqual(pixel(0.99, 0.99), [28, 75, 223], 'Brand gradient must reach the bottom right corner');
  }
  // Android recenters the artwork before masking. Allow for resampling at small sizes.
  const star = pixel(0.5, masked ? 0.32 : 0.25);
  assert.ok(star.every(channel => channel > 220), 'WonderShine star missing');
  const [red, green, blue] = pixel(0.5, 0.56);
  assert.ok(Math.abs(red - 181) < 15 && Math.abs(green - 218) < 15 && blue > 240, 'WonderShine fold missing');
  assert.ok(pixel(0.27, 0.41).every(channel => channel > 220), 'WonderShine page missing');
}

if (platform === 'ios') {
  const directory = path.join(tauri, 'gen/apple/Assets.xcassets/AppIcon.appiconset');
  const catalog = JSON.parse(await readFile(path.join(directory, 'Contents.json'), 'utf8'));
  assert.ok(catalog.images.length > 0, 'Xcode must have an AppIcon catalog');
  for (const item of catalog.images) {
    assert.ok(item.filename, 'Every AppIcon slot must have an image');
    const size = Math.round(Number(item.size.split('x')[0]) * Number(item.scale.replace('x', '')));
    await checkIcon(path.join(directory, item.filename), size, { opaque: true });
  }
} else if (platform === 'android') {
  const directory = path.join(tauri, 'gen/android/app/src/main/res');
  const folders = (await readdir(directory)).filter(name => /^mipmap-(mdpi|hdpi|xhdpi|xxhdpi|xxxhdpi)$/.test(name));
  assert.equal(folders.length, 5);
  for (const folder of folders) {
    const file = path.join(directory, folder, 'ic_launcher.png');
    const { width } = await sharp(file).metadata();
    await checkIcon(file, width, { masked: true });
  }
} else {
  await checkIcon(path.join(tauri, 'icons/128x128.png'), 128);
}
console.log(`Verified WonderShine ${platform} icons in build inputs.`);
