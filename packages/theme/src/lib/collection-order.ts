type CollectionEntry = { weight?: number; title: string };

type CollectionFolder = { weight?: number; path: string; relativePath?: string };

// Ties follow the source directory, even if the public URL or translated title changes.
export function compareCollectionFolders(left: CollectionFolder, right: CollectionFolder): number {
  const weightDifference = (left.weight ?? 0) - (right.weight ?? 0);
  if (weightDifference) return weightDifference;
  const leftPath = left.relativePath ?? left.path;
  const rightPath = right.relativePath ?? right.path;
  return leftPath.localeCompare(rightPath);
}

// Authors see the same order in Studio and on the published table of contents.
export function compareCollectionEntries(left: CollectionEntry, right: CollectionEntry): number {
  const weightDifference = (left.weight ?? 0) - (right.weight ?? 0);
  if (weightDifference) return weightDifference;
  return left.title.localeCompare(right.title, 'zh-CN', { numeric: true });
}
