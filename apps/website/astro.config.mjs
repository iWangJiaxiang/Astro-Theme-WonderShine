import { defineConfig } from 'astro/config';
import { siteOptions, websiteRoot } from '../public-sites.mjs';

export default defineConfig({
  ...siteOptions(websiteRoot),
  trailingSlash: 'always',
});
