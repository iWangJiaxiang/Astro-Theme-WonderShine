export function studioWorkflow(path) {
  return /^\.github\/(workflows\/studio(?:-[a-z-]+)?\.yml|actions\/(studio-[a-z-]+|browser-fonts)\/)/.test(path);
}

// Manual and release runs exercise every Apple check. On a PR or push, keep the
// launch check for Studio changes and run interaction tests for the UI they cover.
export function appleChecks(paths) {
  if (paths === null) return { mac: true, ios: true, webview: true, accessibility: true };
  const relevant = paths.filter(path => !path.endsWith('.md'));
  const full = relevant.some(path =>
    studioWorkflow(path) || ['package.json', 'package-lock.json'].includes(path) ||
    /^apps\/studio\/(?:package\.json|vite\.config\.ts|index\.html|scripts\/|src-tauri\/)/.test(path));
  const studio = relevant.filter(path => path.startsWith('apps/studio/') &&
    !/^apps\/studio\/(?:tests|server|cloud-functions)\//.test(path));
  const nativeTest = relevant.some(path => path.startsWith('apps/studio/tests/native/macos'));
  const iosTest = relevant.some(path => path.startsWith('apps/studio/tests/native/ios-accessibility/'));
  const webview = full || nativeTest || studio.some(path =>
    path.startsWith('apps/studio/platform/') || /workspace|permission|native/i.test(path));
  const accessibility = full || iosTest || studio.some(path =>
    /^apps\/studio\/platform\/(?:NativeConnection\.tsx|NativeShell\.tsx|AccountLogin\.tsx|mobile\.ts|app-platform\.ts)$/.test(path) ||
    path.endsWith('.css') ||
    /\/(?:App\.tsx|main\.ts|messages\.ts|i18n\.ts)$/.test(path));
  return { mac: full || nativeTest || studio.length > 0, ios: full || iosTest || studio.length > 0, webview, accessibility };
}

export function desktopMatrix(includeMac) {
  const platforms = [
    { platform: 'linux-x64', runner: 'ubuntu-24.04', target: 'x86_64-unknown-linux-gnu', bundles: 'deb,rpm,appimage' },
    { platform: 'linux-arm64', runner: 'ubuntu-24.04-arm', target: 'aarch64-unknown-linux-gnu', bundles: 'deb,rpm,appimage' },
    { platform: 'macos-x64', runner: 'macos-15', target: 'x86_64-apple-darwin', bundles: 'app,dmg' },
    { platform: 'macos-arm64', runner: 'macos-15', target: 'aarch64-apple-darwin', bundles: 'app,dmg' },
    { platform: 'windows-x64', runner: 'windows-2022', target: 'x86_64-pc-windows-msvc', bundles: 'nsis' },
    { platform: 'windows-arm64', runner: 'windows-2022', target: 'aarch64-pc-windows-msvc', bundles: 'nsis' },
  ];
  return { include: platforms.filter(entry => includeMac || !entry.platform.startsWith('macos-')) };
}
