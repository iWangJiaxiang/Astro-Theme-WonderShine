import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  site: process.env.SITE_ORIGIN || undefined,
  base: process.env.SITE_BASE || '/',
  trailingSlash: 'always',
  // Keep demo assets addressable even when an image is small enough to inline.
  vite: { build: { assetsInlineLimit: 0 } },
});
