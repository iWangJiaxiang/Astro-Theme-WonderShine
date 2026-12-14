import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

export interface SiteOptions {
  /** Directory containing astro.config.mjs and package.json. */
  root?: string;
  /** Relative to root unless absolute. Defaults to ASTRO_OUT_DIR or dist. */
  outDir?: string;
}

export function sitePaths(options: SiteOptions) {
  const root = path.resolve(options.root ?? process.cwd());
  const outDir = path.resolve(root, options.outDir ?? (process.env.ASTRO_OUT_DIR || 'dist'));
  const contentRoot = path.resolve(root, process.env.ASTRO_SITE_ROOT || '.');
  const requireSite = createRequire(path.join(root, 'package.json'));
  return { root, contentRoot, outDir, requireSite };
}

export async function build(options: SiteOptions = {}): Promise<void> {
  const { root, contentRoot, outDir, requireSite } = sitePaths(options);
  for (const source of [root, contentRoot]) {
    const relative = path.relative(outDir, source);
    const outside = path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep);
    if (!outside) {
      throw new Error(`Build output must not contain the site root: ${outDir}`);
    }
  }
  for (const directory of ['content', 'public', 'static', 'src']) {
    const source = path.join(contentRoot, directory);
    if (outDir === source || outDir.startsWith(source + path.sep)) {
      throw new Error(`Build output overlaps source files: ${source}`);
    }
  }
  const astroPackage = requireSite.resolve('astro/package.json');
  const executable = path.join(path.dirname(astroPackage), 'bin/astro.mjs');

  // Run Astro directly so a site's "build" script can itself call wondershine.
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [executable, 'build'], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, ASTRO_OUT_DIR: outDir },
    });
    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`Astro build failed (${signal ?? code})`));
    });
  });
}
