import { strToU8, zipSync } from 'fflate';
import { stringify } from 'smol-toml';

export interface Drafts {
  thread: string;
  title: string;
  article: string;
}

function markdown(metadata: Record<string, unknown>, body: string) {
  const header = stringify(metadata).trimEnd();
  return '+++\n' + header + '\n+++\n\n' + body + '\n';
}

function threadId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();

  // HTTP previews on a local network only expose getRandomValues.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function draftFiles(drafts: Drafts) {
  const date = new Date().toISOString();
  const articlePath = 'articles/after-the-hike/index.md';
  const id = threadId();
  const threadPath = 'threads/' + id;
  const article = markdown({
    title: drafts.title,
    layout: 'post',
    date,
    draft: true,
  }, drafts.article);
  const thread = markdown({
    title: '',
    layout: 'thread',
    date,
    path: threadPath,
    draft: true,
    extra: {
      kind: 'thread',
      id,
      references: [{ kind: 'internal', path: articlePath }],
    },
  }, drafts.thread);

  return {
    ['content/' + articlePath]: article,
    ['content/' + threadPath + '/index.md']: thread,
  };
}

export function downloadArchive(name: string, files: Record<string, string>) {
  const entries: Record<string, Uint8Array> = {};
  for (const [path, contents] of Object.entries(files)) {
    entries[path] = strToU8(contents);
  }
  const archive = zipSync(entries);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([archive], { type: 'application/zip' }));
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export function downloadDrafts(drafts: Drafts) {
  downloadArchive('wondershine-drafts.zip', draftFiles(drafts));
}
