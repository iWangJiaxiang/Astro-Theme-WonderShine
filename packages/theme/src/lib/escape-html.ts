export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

// Studio stores these generated values in older sites with an article-only homepage.
export function siteBanner(title: string, description: string) {
  return {
    title_big: '<div class="banners-title-big">' + escapeHtml(title) + '</div>',
    title_small: escapeHtml(description),
  };
}
