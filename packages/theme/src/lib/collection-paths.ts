export type CollectionSections = Map<string, { slug?: unknown; path?: unknown }>;

/** Resolve each directory by its source path so renaming one level keeps nested lookups intact. */
export function collectionDirectorySegments(
  directories: string[],
  sections: CollectionSections,
  language: string,
  defaultLanguage: string,
): string[] {
  const localizedIndex = language === defaultLanguage ? '_index.md' : `_index.${language}.md`;
  let source = '';
  return directories.map(directory => {
    source += directory + '/';
    const section = sections.get(source + localizedIndex) ?? sections.get(source + '_index.md');
    // A full path overrides only its own page. Do not treat it as a directory prefix.
    if (typeof section?.path === 'string' || typeof section?.slug !== 'string') return directory;
    return section.slug.trim() || directory;
  });
}
