import { cp, mkdir, readdir } from 'node:fs/promises';
import { findPackageJSON } from 'node:module';
import path from 'node:path';
import { themePath } from '../src/lib/theme-paths';

interface BrowserPackage {
  name: string;
  directory: string;
  files: Record<string, string>;
  notice?: string;
}

const packages: BrowserPackage[] = [
  { name: 'jquery', directory: 'jquery', notice: 'LICENSE.txt', files: { 'dist/jquery.min.js': 'jquery-3.7.1.min.js' } },
  { name: 'aplayer', directory: 'aplayer', files: { 'dist/APlayer.min.js': 'APlayer.min.js', 'dist/APlayer.min.css': 'APlayer.min.css' } },
  { name: 'twikoo', directory: 'twikoo', files: {
    'dist/twikoo.all.min.js': 'twikoo.all.min.js',
    'dist/twikoo.all.min.js.LICENSE.txt': 'twikoo.all.min.js.LICENSE.txt',
  } },
  { name: 'countup.js', directory: 'countup', notice: 'LICENSE.md', files: { 'dist/countUp.min.js': 'countup.js' } },
  { name: '@fancyapps/fancybox', directory: 'fancybox', notice: 'README.md', files: { 'dist/jquery.fancybox.min.js': 'jquery.fancybox.min.js' } },
  { name: 'flickr-justified-gallery', directory: 'justified-gallery', files: { 'dist/fjGallery.min.js': 'fjGallery.min.js', 'dist/fjGallery.css': 'fjGallery.css' } },
  { name: 'fast-average-color', directory: 'fast-average-color', files: { 'dist/index.browser.min.js': 'index.browser.min.js' } },
  { name: 'katex', directory: 'katex', files: {
    'dist/katex.min.js': 'katex.min.js',
    'dist/katex.min.css': 'katex.min.css',
    'dist/contrib/auto-render.min.js': 'auto-render.min.js',
    'dist/fonts': 'fonts',
  } },
  { name: 'node-snackbar', directory: 'snackbar', files: { 'dist/snackbar.min.js': 'snackbar.min.js', 'dist/snackbar.min.css': 'snackbar.min.css' } },
  { name: 'pace-js', directory: 'pace', files: { 'pace.min.js': 'pace.min.js' } },
  { name: 'prismjs', directory: 'prism', files: {
    'themes/prism.min.css': 'prism.min.css',
    'plugins/line-numbers/prism-line-numbers.min.css': 'line-numbers.min.css',
  } },
  { name: 'prism-themes', directory: 'prism/themes', files: {} },
  { name: 'qrcodejs', directory: 'qrcode', files: { 'qrcode.min.js': 'qrcode.min.js' } },
  { name: 'tocbot', directory: 'tocbot/4.18.2', files: { 'dist/tocbot.min.js': 'tocbot.min.js', 'dist/tocbot.css': 'tocbot.css' } },
  { name: 'typed.js', directory: 'typed', notice: 'LICENSE.txt', files: { 'lib/typed.min.js': 'typed.min.js' } },
  { name: 'waterfall.js', directory: 'waterfall', notice: 'README.md', files: { 'waterfall.min.js': 'waterfall.min.js' } },
];

export async function copyBrowserAssets(staging: string) {
  for (const entry of packages) {
    const manifest = findPackageJSON(entry.name, themePath('package.json'));
    if (!manifest) throw new Error('Missing browser dependency: ' + entry.name);
    const root = path.dirname(manifest);
    const destination = path.join(staging, 'libs', entry.directory);
    await mkdir(destination, { recursive: true });
    const notice = entry.notice ?? 'LICENSE';
    const files = { ...entry.files, [notice]: notice };
    if (entry.name === 'prism-themes') {
      for (const filename of await readdir(path.join(root, 'themes'))) {
        if (filename.endsWith('.min.css')) files['themes/' + filename] = filename.replace('.min.css', '.css');
      }
    }
    const copies = Object.entries(files).map(([source, target]) =>
      cp(path.join(root, source), path.join(destination, target), { recursive: true }));
    // Finish writing before the caller can remove a failed staging directory.
    for (const result of await Promise.allSettled(copies)) {
      if (result.status === 'rejected') throw result.reason;
    }
  }
}
