import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { parse } from 'smol-toml';
import { assetSourceDirectories, equipmentImagePattern, isSiteInput, prepareAssets, siteConfigurationFiles } from './dist/assets.mjs';

// Anchor the glob at the authored site, including when the integration lives in node_modules.
function equipmentImageImports(siteRoot) {
  const moduleId = path.join(siteRoot, 'config.toml').split(path.sep).join('/') + '?wondershine-equipment-images.mjs';
  return {
    name: 'wondershine-equipment-images',
    resolveId(id) {
      if (id === 'virtual:wondershine/equipment-images') return moduleId;
    },
    load(id) {
      if (id === moduleId) return `export default import.meta.glob('./${equipmentImagePattern}', {
        import: 'default', caseSensitive: false
      });`;
    },
  };
}

// Resolve the optional storage SDK from the site, even with strict workspaces.
function serverSource(root, options) {
  const platform = options.platform ?? 'edgeone';
  const maxAge = options.maxAge ?? 300;
  const swr = options.swr ?? 600;
  if (!['edgeone', 'astro'].includes(platform)) throw new Error('Expected platform edgeone or astro');
  if (platform !== 'edgeone' && !options.source) throw new Error('Configure a content source for this adapter');
  if (!Number.isSafeInteger(maxAge) || maxAge < 1 || !Number.isSafeInteger(swr) || swr < 0) {
    throw new Error('maxAge must be positive and swr nonnegative, in whole seconds');
  }
  const moduleId = path.join(root, 'config.toml').split(path.sep).join('/') + '?wondershine-source.mjs';
  return {
    name: 'wondershine:server',
    resolveId(id) {
      if (id === 'virtual:wondershine/policy') return '\0' + id;
      if (id === 'virtual:wondershine/source') {
        return options.source ? path.resolve(root, options.source) : moduleId;
      }
    },
    load(id) {
      if (id === '\0virtual:wondershine/policy') return 'export default ' + JSON.stringify({ platform, maxAge, swr });
      if (id === moduleId) return fs.readFile(new URL('./src/runtime/edgeone.mjs', import.meta.url), 'utf8');
    },
  };
}

/** Theme assets and routes are package-owned; authored files always remain in siteRoot. */
export default function wondershine(options = {}) {
  const mode = options.mode ?? 'static';
  if (!['static', 'server'].includes(mode)) throw new Error('Expected WonderShine mode static or server');
  let root, files, user, publicDir, timer;
  let stylesheets = {};
  const stylesheetModule = {
    name: 'wondershine:stylesheets',
    resolveId(id) {
      if (id === 'virtual:wondershine/stylesheets') return '\0' + id;
    },
    load(id) {
      if (id === '\0virtual:wondershine/stylesheets') return 'export default ' + JSON.stringify(stylesheets);
    },
  };
  return { name: '@wondershine/theme', hooks: {
    'astro:config:setup': async ({ config, command, updateConfig, addWatchFile, injectRoute }) => {
      root = path.resolve(options.siteRoot || process.env.ASTRO_SITE_ROOT || fileURLToPath(config.root));
      user = parse(await fs.readFile(path.join(root, 'config.toml'), 'utf8'));
      process.env.ASTRO_SITE_ROOT = root;
      process.env.WONDERSHINE_BUILD_ID = command === 'build' ? randomUUID() : '';
      const output = path.resolve(process.env.ASTRO_OUT_DIR || fileURLToPath(config.outDir));
      const identity = createHash('sha256').update(root + '\0' + output).digest('hex').slice(0, 16);
      publicDir = path.join(root, '.astro-assets', identity, command);
      process.env.ASTRO_IMAGE_MANIFEST_PATH = path.join(publicDir, '_images/manifest.json');
      files = siteConfigurationFiles(root, user.extra?.i18n?.catalog_path, user.extra?.i18n?.activity_catalog_path);
      // Development always previews the local working tree, without credentials.
      const server = mode === 'server' && command !== 'dev';
      const plugins = [equipmentImageImports(root), stylesheetModule];
      // A workspace can resolve Astro outside both the site and theme directories.
      const transitionsCss = fileURLToPath(new URL('./viewtransitions.css', import.meta.resolve('astro/components')));
      if (server) plugins.push(serverSource(root, options));
      updateConfig({ site: process.env.ASTRO_SITE_URL || user.base_url, output: server ? 'server' : 'static', trailingSlash: 'ignore',
        publicDir: pathToFileURL(publicDir + path.sep), outDir: pathToFileURL(output + path.sep),
        devToolbar: { enabled: false }, vite: { plugins, server: { fs: { allow: [root, fileURLToPath(new URL('.', import.meta.url)), fileURLToPath(config.root), transitionsCss] },
          watch: { ignored: ['**/.astro-assets/**'] } } } });
      for (const file of files) addWatchFile(file);
      // Group changes outside the module graph into one Astro site refresh.
      if (command === 'dev') addWatchFile(root);
      const routes = server ? [['/[...path]', 'server.astro']] : [
        ['/[...path]', '[...path].astro'], ['/[...feed].xml', '[...feed].xml.ts'],
        ['/[...geo].txt', '[...geo].txt.ts'], ['/[...geo].md', '[...geo].md.ts'],
        ['/.well-known/[geo].json', '[geo].json.ts'],
        ['/[...alias].html', '[...alias].html.ts'], ['/sitemap.xml', 'sitemap.xml.ts'],
        ['/robots.txt', 'robots.txt.ts'], ['/robot.txt', 'robot.txt.ts'], ['/404', '404.astro']];
      for (const [pattern, component] of routes) {
        injectRoute({ pattern, entrypoint: fileURLToPath(new URL('./src/pages/' + component, import.meta.url)), prerender: !server });
      }
      if (command === 'dev' || command === 'build') {
        stylesheets = await prepareAssets(root, publicDir, { server, buildId: process.env.WONDERSHINE_BUILD_ID });
      }
    },
    'astro:server:setup': ({ server }) => {
      server.watcher.add([path.join(root, 'src/assets/equipments'), path.join(root, 'content'), ...assetSourceDirectories(root), ...files,
        ...['data.toml', '_headers', '_redirects', ...Object.keys(user.languages || {}).map(lang => 'data.' + lang + '.toml')].map(file => path.join(root, file))]);
      server.watcher.on('all', (event, file) => {
        if (!['add', 'change', 'unlink', 'addDir', 'unlinkDir'].includes(event)) return;
        if (!isSiteInput(file, root, user.extra?.i18n?.catalog_path, user.extra?.i18n?.activity_catalog_path)) return;
        clearTimeout(timer);
        if (files.includes(path.resolve(file))) return;
        // Restarting Vite directly drops Astro's config listeners. Let Astro
        // refresh the public assets, static paths and watchers together.
        timer = setTimeout(() => server.watcher.emit('change', root), 150);
      });
    },
    'astro:server:done': () => { clearTimeout(timer); },
  } };
}
