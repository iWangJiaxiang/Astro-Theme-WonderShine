import { vditorRoot } from './vendor.js';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createViteServer } from 'vite';
import { getRequestListener } from '@hono/node-server';
import { createApp } from './app.js';
import { loadStartupConfig } from './startup.js';
// Each local site needs its own dependency cache and hot-reload connection.
// Otherwise a second editor can invalidate a lazy import in the first one.
// Leave validation and safe error reporting to loadStartupConfig below.
const cachePort = URL.parse(process.env.STUDIO_ORIGIN || '')?.port || '5173';
const server = createHttpServer();
const vite = await createViteServer({
  cacheDir: 'node_modules/.vite/studio-' + cachePort,
  server: { middlewareMode: true, hmr: { server } },
  optimizeDeps: { include: ['vditor', 'markdown-it', 'markdown-it-footnote', 'markdown-it-task-lists'] },
  appType: 'spa',
});
// Vite serves source through /@fs as well as its configured root/publicDir.
// Do not widen Vite's allowlist for optional preview persistence.
const options = loadStartupConfig(vite.config.server.fs.strict ? { servingRoots: [vite.config.root, ...vite.config.server.fs.allow,
  ...(vite.config.publicDir ? [vite.config.publicDir] : []), vditorRoot] } : undefined);
const port = Number(new URL(options.config.origin).port || 5173);
const app = createApp(options);
const listener = getRequestListener(app.fetch);
server.on('request', (req, res) => {
  if (req.url?.startsWith('/api/')) void listener(req, res);
  else vite.middlewares(req, res);
}).listen(port, '127.0.0.1', () => console.log(`Creator Studio: ${options.config.origin}`));
