export function documentLayout(metadata: Record<string, unknown>, key: 'layout' | 'child_layout' = 'layout'): string | undefined {
  const layout = metadata[key] || metadata[key === 'layout' ? 'template' : 'page_template'];
  return typeof layout === 'string' ? layout.replace(/^page\//, '').replace(/\.html$/, '') : undefined;
}
