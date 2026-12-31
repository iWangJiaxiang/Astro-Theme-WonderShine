import type { Route } from './routes';
import type { DataRecord, Site, TocEntry } from './types';

// At import, the mapping belongs to the public path. Later moves keep that
// path as one of the document's aliases, alongside older permalinks.
export function legacyHeadingIds(config: DataRecord, document: { path: string; aliases?: string[] }) {
  const legacyIds = new Map<string, Set<string>>();
  if (!config.headingAliases) return legacyIds;
  for (const path of [document.path, ...(document.aliases ?? [])]) {
    for (const [current, legacy] of Object.entries(config.headingAliases[path] ?? {})) {
      if (typeof legacy !== 'string' || !legacy) continue;
      const targets = legacyIds.get(current) ?? new Set<string>();
      targets.add(legacy);
      legacyIds.set(current, targets);
    }
  }
  return legacyIds;
}

// A migrated bookmark and a newly added heading may share the same ID.
// Only the original URL can tell us which section the bookmark referred to.
export function movedHeadingIds(site: Site, route: Route): string | undefined {
  if (!route.document) return;
  const aliases = legacyHeadingIds(site.config, route.document);
  if (!aliases.size) return;
  const headings = new Set<string>();
  function collect(entries: TocEntry[]) {
    for (const entry of entries) {
      headings.add(entry.id);
      collect(entry.children);
    }
  }
  collect(route.document.toc);
  const conflicts = headingRedirects(aliases, headings, site.config.headingAliases[route.path]);
  return conflicts.size ? JSON.stringify([...conflicts]) : undefined;
}

export function headingRedirects(
  aliases: Map<string, Set<string>>,
  headings: ReadonlySet<string>,
  pathAliases?: Record<string, string>,
) {
  const conflicts = new Map<string, string>();
  for (const [current, oldIds] of aliases) {
    if (!headings.has(current)) continue;
    for (const legacy of oldIds) {
      if (legacy === current || !headings.has(legacy)) continue;
      // Prefer the mapping for the requested path when two old paths disagree.
      if (!conflicts.has(legacy) || pathAliases?.[current] === legacy) {
        conflicts.set(legacy, current);
      }
    }
  }
  return conflicts;
}

// A meta refresh loses the incoming bookmark. Ordinary aliases point to local
// pages. Promotional links have their own query and tracking rules.
export const aliasRedirect = `
  const target = new URL(document.currentScript.dataset.target, location.href);
  if (target.origin === location.origin) {
    if (!target.search) target.search = location.search;
    if (!target.hash && location.hash) {
      target.hash = location.hash;
      const headings = document.currentScript.dataset.headings;
      if (headings) {
        try {
          const fragment = decodeURIComponent(location.hash.slice(1));
          const current = new Map(JSON.parse(headings)).get(fragment);
          if (current) target.hash = encodeURIComponent(current);
        } catch {
          // Preserve malformed fragments as supplied by the browser.
        }
      }
    }
    location.replace(target.href);
  }
`;
