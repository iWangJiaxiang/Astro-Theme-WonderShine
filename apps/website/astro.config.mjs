import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { siteOptions, websiteRoot } from '../public-sites.mjs';

export default defineConfig({
  ...siteOptions(websiteRoot),
  trailingSlash: 'always',
  vite: { plugins: [tailwindcss()] },
});
