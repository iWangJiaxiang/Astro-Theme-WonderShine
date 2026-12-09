import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { Hono } from 'hono';
import { getRequestListener } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { vditorRoot } from './server/vendor';

export default defineConfig({
  plugins: [react(), {
    name: 'studio-editor-assets',
    configureServer(server) {
      const assets = new Hono();
      assets.get('/dist/*', serveStatic({ root: vditorRoot }));
      assets.get('/LICENSE', serveStatic({ root: vditorRoot }));
      server.middlewares.use('/vendor/vditor', getRequestListener(assets.fetch));
    },
  }],
  build: { outDir: 'dist/client', emptyOutDir: true },
  server: { host: '127.0.0.1' },
});
