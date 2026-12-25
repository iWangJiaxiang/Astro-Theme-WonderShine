import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

// Use the shipped CSS entry and the same cascade in isolated browser fixtures.
// They exercise native controls, dialogs and uploads without mounting Vditor.
export async function studioStyles(native = false) {
  const result = await build({
    stdin: {
      resolveDir: fileURLToPath(new URL('../../', import.meta.url)),
      loader: 'css',
      contents: [
        ...(native ? ['platform/native.css'] : []),
        'platform/mobile.css',
        'src/studio.css',
        'src/components/design/design.css',
        'src/components/design/status.css',
        'src/components/modal.css',
      ].map(file => `@import './${file}';`).join('\n'),
    },
    bundle: true,
    loader: { ".woff": "dataurl", ".woff2": "dataurl", ".webp": "dataurl" },
    write: false,
    logLevel: 'silent',
    plugins: [{
      name: 'omit-unmounted-editor',
      setup(builder) {
        builder.onResolve({ filter: /^vditor\/dist\/index\.css$/ }, () => ({ path: 'index.css', namespace: 'editor' }));
        builder.onLoad({ filter: /.*/, namespace: 'editor' }, () => ({ contents: '', loader: 'css' }));
      },
    }],
  });
  return result.outputFiles[0].text;
}
