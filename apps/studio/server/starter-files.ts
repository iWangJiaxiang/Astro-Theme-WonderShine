import { readFileSync } from 'node:fs';

// Only template infrastructure belongs in Studio. Never copy a checkout's
// .env, dependencies, build output or example posts into a new repository.
export function readStarterFiles(): Record<string, string> {
  const paths = [
    '.gitignore', 'package.json', 'astro.config.mjs', 'tsconfig.json', 'src/env.d.ts',
    'scripts/install-stable.mjs', 'scripts/theme-channel.mjs',
    'public/css/custom.css', 'public/data/friends.json',
    'content/_index.md', 'content/articles/_index.md', 'content/pages/_index.md',
    'content/threads/_index.md', 'content/timeline/_index.md',
    'content/collections/_index.md', 'content/topics/_index.md',
  ];
  const starter = new URL('../../../examples/starter/', import.meta.url);
  const files = Object.fromEntries(paths.map(path => [path, readFileSync(new URL(path, starter), 'utf8')]));
  files['.gitignore'] += '\nstudio-draft*.json\nstudio-writing-*.json\n';
  files['scripts/site-address.mjs'] = readFileSync(new URL('../shared/site-address.mjs', import.meta.url), 'utf8');
  files['scripts/check-site-address.mjs'] = readFileSync(new URL('../shared/check-site-address.mjs', import.meta.url), 'utf8');
  // Do not ship the monorepo's canary or its Astro version. The stable
  // theme declares its own Astro peer. theme:install pins both, plus the
  // matching CLI for releases that support it.
  const manifest = JSON.parse(files['package.json']);
  manifest.name = 'my-blog';
  manifest.scripts.prebuild = 'node scripts/check-site-address.mjs';
  manifest.scripts.preverify = manifest.scripts.prebuild;
  manifest.dependencies['@wondershine/theme'] = 'latest';
  delete manifest.dependencies.astro;
  delete manifest.dependencies['@wondershine/cli'];
  files['package.json'] = JSON.stringify(manifest, null, 2) + '\n';
  return files;
}
