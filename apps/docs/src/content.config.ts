import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { i18nLoader } from '@astrojs/starlight/loaders';
import { docsSchema, i18nSchema } from '@astrojs/starlight/schema';
import { guides } from '../guides.mjs';

// Exclude stale generated chapters if a guide is removed from the public catalog.
const chapters = guides.map(guide => guide.slug + '.md');
export const collections = {
  docs: defineCollection({
    loader: glob({ base: './src/content/docs', pattern: ['index.mdx', '404.mdx', ...chapters] }),
    schema: docsSchema(),
  }),
  i18n: defineCollection({ loader: i18nLoader(), schema: i18nSchema() }),
};
