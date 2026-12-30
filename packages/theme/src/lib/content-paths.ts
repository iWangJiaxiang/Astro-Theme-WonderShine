/** Shared by the site builder and Studio's link previews. */
export function canonicalPath(value: string): string {
  const parts = value.replace(/\\/g, '/').split('/').filter(Boolean);
  if (parts.some(part => part === '.' || part === '..')) {
    throw new Error(`Unsafe public content path: ${value}`);
  }
  if (/[?#\u0000-\u001f]/.test(value)) {
    throw new Error(`Invalid public content path: ${value}`);
  }
  return parts.length ? `/${parts.join('/')}/` : '/';
}

// Legacy file routes such as /archive.html do not end with a directory slash.
export function aliasPath(value: string): string {
  const path = canonicalPath(value);
  return /\.[a-z0-9]+\/$/i.test(path) ? path.slice(0, -1) : path;
}

export function stripDatePrefix(stem: string): string {
  return stem.replace(/^\d{4}-\d{2}-\d{2}[-_]/, '');
}

export function safePathSegment(value: string): string {
  return value.replace(/[<>:"|?*\u0000-\u001f]/g, '').trim();
}

export function asciiSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
