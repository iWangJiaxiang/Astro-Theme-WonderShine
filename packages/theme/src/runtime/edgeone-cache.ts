// @edgeone/astro treats these characters as route patterns and skips them
// when purging concrete URLs. Do not cache a URL that cannot be purged.
export function isEdgeOneCacheablePath(pathname: string): boolean {
  return !/[*:\[\]]/.test(pathname);
}
