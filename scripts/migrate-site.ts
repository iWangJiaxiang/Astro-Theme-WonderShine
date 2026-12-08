import { cp, mkdir, readFile, readdir, realpath, lstat, writeFile } from 'node:fs/promises';
import { resolve, join, dirname, relative, basename, sep, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'smol-toml';
import { patchToml, removeTomlFields, splitDocument } from '../apps/studio/server/content.js';

export async function migrateSite(sourcePath: string, destinationPath: string, themeArchive: string, headingAliases?: string) {
  const source = await realpath(sourcePath);
  const destination = resolve(destinationPath);
  const parent = await realpath(dirname(destination));
  const fromSource = relative(source, join(parent, basename(destination)));
  if (!fromSource || (!isAbsolute(fromSource) && fromSource !== '..' && !fromSource.startsWith('..' + sep))) {
    throw new Error('Choose a new directory outside the source site.');
  }
  const configPath = join(source, 'config.toml');
  if (!(await lstat(configPath)).isFile()) throw new Error('Expected a regular config.toml file.');
  if (!(await lstat(join(source, 'content'))).isDirectory()) throw new Error('Expected a content directory.');
  const sourceConfig = await readFile(configPath, 'utf8');
  const archive = await realpath(themeArchive);
  if (!(await lstat(archive)).isFile()) throw new Error('Expected a theme package file.');
  await mkdir(destination); // Exclusive creation: an existing site is never overwritten.
  const copy = (from: string, to: string) => cp(from, to, {
    recursive: true,
    filter: async file => {
      const parts = relative(source, file).split(sep);
      if (parts.some(part => part.startsWith('.') || part === 'node_modules')) return false;
      if (['static', 'public'].includes(parts[0]) && ['admin', 'admin-sveltia'].includes(parts[1])) return false;
      return !(await lstat(file)).isSymbolicLink();
    },
  });
  await copy(join(source, 'content'), join(destination, 'content'));
  // Studio also opens migrated sites whose old theme had no data file.
  await writeFile(join(destination, 'data.toml'), '');
  for (const file of await readdir(source)) if (/^data(?:\.[\w-]+)?\.toml$/.test(file)) await copy(join(source, file), join(destination, file));
  for (const dir of ['static', 'public']) {
    try { const stat = await lstat(join(source, dir)); if (stat.isDirectory()) await copy(join(source, dir), join(destination, 'public')); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
  const config = removeTomlFields(sourceConfig, ['theme', 'compile_sass', 'build_search_index', 'minify_html']);
  await writeFile(join(destination, 'config.toml'), config);
  let documents = 0;
  async function convert(directory: string) {
    for (const item of await readdir(directory, { withFileTypes: true })) {
      const file = join(directory, item.name);
      if (item.isDirectory()) await convert(file);
      else if (item.name.endsWith('.md')) {
        const text = await readFile(file, 'utf8'), doc = splitDocument(text), meta = parse(doc.header);
        const changes: Record<string, string> = {};
        for (const [oldKey, newKey] of [['template', 'layout'], ['page_template', 'child_layout']]) {
          if (typeof meta[oldKey] === 'string' && !Object.hasOwn(meta, newKey)) changes[newKey] = String(meta[oldKey]).replace(/^page\//, '').replace(/\.html$/, '');
        }
        if (Object.hasOwn(meta, 'template') || Object.hasOwn(meta, 'page_template')) {
          const header = patchToml(removeTomlFields(doc.header, ['template', 'page_template']), changes);
          await writeFile(file, text.slice(0, doc.start) + header + text.slice(doc.end));
        }
        documents++;
      }
    }
  }
  await convert(join(destination, 'content'));
  if (headingAliases) {
    const text = await readFile(headingAliases, 'utf8'); JSON.parse(text);
    await mkdir(join(destination, 'compatibility'), { recursive: true });
    await writeFile(join(destination, 'compatibility/heading-aliases.json'), text);
  }
  const archiveName = basename(archive);
  await mkdir(join(destination, 'vendor'));
  await cp(archive, join(destination, 'vendor', archiveName));
  const starter = new URL('../examples/starter/', import.meta.url);
  const starterManifest = JSON.parse(await readFile(new URL('package.json', starter), 'utf8'));
  const manifest = {
    name: 'wondershine-site',
    private: true,
    type: 'module',
    scripts: { dev: 'astro dev', build: 'astro build', preview: 'astro preview' },
    dependencies: {
      '@wondershine/theme': 'file:vendor/' + archiveName,
      astro: starterManifest.dependencies.astro,
    },
  };
  await writeFile(join(destination, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
  for (const name of ['astro.config.mjs', '.gitignore']) {
    await cp(new URL(name, starter), join(destination, name));
  }
  return { documents, destination };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const values = Object.fromEntries(process.argv.slice(2).reduce<string[][]>((items, value, index, args) => index % 2 ? items : [...items, [value, args[index + 1]]], []));
  if (!values['--source'] || !values['--destination'] || !values['--theme']) throw new Error('Usage: npm run migrate:site -- --source OLD_SITE --destination NEW_SITE --theme THEME.tgz [--heading-aliases FILE.json]');
  console.log(JSON.stringify(await migrateSite(values['--source'], values['--destination'], values['--theme'], values['--heading-aliases']), null, 2));
}
