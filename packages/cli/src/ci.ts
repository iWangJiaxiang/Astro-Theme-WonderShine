import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const templates = [
  { platform: 'github', file: 'github.yml', target: '.github/workflows/wondershine.yml' },
  { platform: 'gitlab', file: 'gitlab.yml', target: '.gitlab-ci.yml' },
  { platform: 'cnb', file: 'cnb.yml', target: '.cnb.yml' },
  { platform: 'forgejo', file: 'forgejo.yml', target: '.forgejo/workflows/wondershine.yml' },
  { platform: 'jenkins', file: 'Jenkinsfile', target: 'Jenkinsfile' },
];

export const platforms = templates.map(template => template.platform);

export function initCi(platform: string | undefined, root = process.cwd(), print = false) {
  const template = templates.find(candidate => candidate.platform === platform);
  if (!template) {
    throw new Error(`Expected --platform to be one of: ${platforms.join(', ')}`);
  }

  const source = new URL(`../templates/ci/${template.file}`, import.meta.url);
  const contents = readFileSync(source, 'utf8');
  if (print) {
    process.stdout.write(contents);
    return;
  }

  // Avoid following a checkout's .github or .forgejo symlink outside the blog.
  let directory = path.resolve(root);
  for (const segment of template.target.split('/').slice(0, -1)) {
    directory = path.join(directory, segment);
    const entry = lstatSync(directory, { throwIfNoEntry: false });
    if (!entry) {
      mkdirSync(directory);
    } else if (!entry.isDirectory()) {
      throw new Error(`Expected a directory, not a file or symlink: ${directory}`);
    }
  }

  const destination = path.resolve(root, template.target);
  const existing = lstatSync(destination, { throwIfNoEntry: false });
  if (existing) {
    if (existing.isFile() && readFileSync(destination, 'utf8') === contents) {
      console.log(`Already configured: ${destination}`);
      return;
    }
    throw new Error(`Refusing to overwrite ${destination}. Use --print to review the template.`);
  }

  writeFileSync(destination, contents, { flag: 'wx' });
  console.log(`Created ${destination}`);
}
