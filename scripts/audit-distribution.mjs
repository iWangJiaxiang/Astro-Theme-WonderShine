import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const excluded = new Set(['node_modules', '.git', 'dist', '.astro', '.astro-assets', 'temp', 'test-results']);
const privateState = /^(?:\.state|\.studio-history|\.studio-write-lock|\.studio-review-owner-v1|content-revisions-v1|summary-preview-v1|reviews-v1|.+\.studio-(?:reviews|revisions)-v1)$/;
const sourceFile = /\.(?:[cm]?js|tsx?|rs|astro|vue|toml|json|css|html)$/;

async function auditDirectory(directory) {
  let fileCount = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (excluded.has(entry.name)) continue;
    const file = path.posix.join(directory, entry.name);
    assert.ok(!entry.isSymbolicLink(), 'Unexpected source symlink: ' + file);
    assert.notEqual(entry.name, '.gitmodules', file);
    if (entry.name !== '.env.example') {
      assert.doesNotMatch(entry.name, /^\.env(?:\.|$)/, 'Environment file in source distribution: ' + file);
    }
    assert.doesNotMatch(entry.name, privateState, 'Private Studio state in source distribution: ' + file);
    if (entry.isDirectory()) {
      fileCount += await auditDirectory(file);
      continue;
    }
    fileCount++;
    if (!sourceFile.test(file) || file === 'package-lock.json' || file.startsWith('scripts/')) continue;
    const source = await readFile(file, 'utf8');
    assert.ok(!/blog\.jiaxiang\.wang|89889813571729408|王嘉祥|\/Users\/wjx/.test(source), 'Personal production data: ' + file);
    assert.ok(!/themes\/zola-theme|zola (?:serve|build)|git submodule/.test(source), 'Legacy runtime dependency: ' + file);
  }
  return fileCount;
}

const fileCount = await auditDirectory('.');
console.log('Distribution audit passed for ' + fileCount + ' files.');
