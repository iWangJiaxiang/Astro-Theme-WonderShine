// Keep the same page boundaries when App imports through the shared component entry.
export function appChildImport({ importer, path }) {
  const file = importer.replaceAll('\\', '/');
  // Glass wraps its children throughout the shell and must render in isolated page fixtures.
  if (path.startsWith('./glass/')) return undefined;
  if (file.endsWith('/src/App.tsx') && path.startsWith('../platform/') && !path.endsWith('.css')) return path;
  if (file.endsWith('/src/components/index.ts') && path.startsWith('./')) {
    return './components/' + path.slice(2);
  }
  return undefined;
}
