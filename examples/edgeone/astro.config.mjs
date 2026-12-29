import { defineConfig } from 'astro/config';
import wondershine from '@wondershine/theme';

const mode = process.env.WONDERSHINE_MODE ?? 'static';
const adapter = mode === 'server' ? (await import('@edgeone/astro')).default() : undefined;

export default defineConfig({
  output: mode,
  adapter,
  integrations: [wondershine({ mode, platform: 'edgeone', maxAge: 300, swr: 600 })],
});
