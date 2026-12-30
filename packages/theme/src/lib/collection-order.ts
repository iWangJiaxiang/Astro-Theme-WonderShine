type CollectionEntry = { weight?: number; title: string };

// Authors see the same order in Studio and on the published table of contents.
export function compareCollectionEntries(left: CollectionEntry, right: CollectionEntry): number {
  const weightDifference = (left.weight ?? 0) - (right.weight ?? 0);
  if (weightDifference) return weightDifference;
  return left.title.localeCompare(right.title, 'zh-CN', { numeric: true });
}
