import type { Json } from '../shared/types';

// Older releases used only the login for thread drafts. Move just those keys
// once, before the composer mounts. A newer, scoped backup always wins.
export function scopeThreadDrafts(owner: string, scope: string) {
  const scoped = JSON.stringify([owner, scope]);
  const session = 'studio-thread-session:';
  const draft = 'studio-draft:';
  try {
    for (const key of Object.keys(localStorage)) {
      let prefix: string;
      if (key === session + owner || key === session + owner + ':unsaved') prefix = session;
      else if (key.startsWith(draft + owner + ':content/threads/')) prefix = draft;
      else continue;
      const target = prefix + scoped + key.slice(prefix.length + owner.length);
      const value = localStorage.getItem(key);
      if (value === null || localStorage.getItem(target) !== null) continue;
      localStorage.setItem(target, value);
      localStorage.removeItem(key);
    }
  } catch {
    // The editor reports storage errors when saving a new backup.
  }
  return scoped;
}


export interface ThreadDraft {
  path: string;
  initial?: Record<string, Json>;
  initialBody?: string;
  backupMetadata?: Record<string, unknown>;
}
export interface ThreadTransfer {
  threadAdvanced: boolean;
  backup?: { key: string; stored: string };
  selection?: Pick<HTMLTextAreaElement, 'selectionStart' | 'selectionEnd' | 'selectionDirection' | 'scrollTop'>;
  newTerms: Record<string, string[]>;
  dateEdits: number;
}
export interface EditorDraft {
  initial: Record<string, Json>;
  initialBody: string;
  transfer?: ThreadTransfer;
}

// This is a layout hint only. The editor rechecks the backup after loading the document.
export function composerLoadingLayout(owner: string, path?: string) {
  try {
    if (path && localStorage.getItem(`studio-draft:${owner}:${path}`)) return 'composer-recovery';
  } catch {
    // Storage can be unavailable.
  }
  return 'composer';
}

// Vditor represents an untouched empty document with a newline on mode changes.
export function richEditorBody(previous: string, value: string): string {
  return previous === '' && value === '\n' ? '' : value;
}

// An explicit initialBody marks a carried user draft, including reference-only drafts.
export function unsavedThreadChanged(initialBody: string | undefined, body: string, values: Record<string, Json>, pristine: string): boolean {
  return initialBody !== undefined || !!body || JSON.stringify(values) !== pristine;
}

export function retargetThreadDraft(path: string, snapshot: EditorDraft, dirty: boolean): ThreadDraft {
  return { path, initial: snapshot.initial, ...(dirty ? { initialBody: snapshot.initialBody } : {}) };
}

export function retainThreadDraft(drafts: ThreadDraft[], draft: ThreadDraft): ThreadDraft[] {
  return [...drafts.filter(item => item.path !== draft.path), draft];
}
