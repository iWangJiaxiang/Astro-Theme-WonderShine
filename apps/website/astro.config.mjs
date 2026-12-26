import { defineConfig } from 'astro/config';
import { websiteOptions } from '../public-sites.mjs';

export default defineConfig({
  ...websiteOptions,
  trailingSlash: 'always',
});
