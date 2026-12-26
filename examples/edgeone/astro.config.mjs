import { defineConfig } from 'astro/config';
import edgeone from '@edgeone/astro';
import wondershine from '@wondershine/theme';

const mode = process.env.WONDERSHINE_MODE ?? 'static';

export default defineConfig({
  output: mode,
  adapter: mode === 'server' ? edgeone() : undefined,
  integrations: [wondershine({ mode, platform: 'edgeone', maxAge: 300, swr: 600 })],
});
