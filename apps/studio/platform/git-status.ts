import { validateMediaPath } from '../core/media-validation.js';
import { validateRepositoryPath } from '../shared/repository.js';
import type { WorkspaceStatus } from '../shared/workspace.js';
import type { ReviewRow } from '../shared/workspace-confirmation.js';
import { missingFile, type WorkspaceFiles } from './filesystem.js';

export type Inspection = Pick<WorkspaceStatus, 'head' | 'remoteHead' | 'ahead' | 'behind'> & { rows: ReviewRow[] };

export function managed(path: string): boolean {
  try { validateRepositoryPath(path); return true; } catch { /* Check media next. */ }
  try { validateMediaPath(path); return true; } catch { return false; }
}

// The two Git engines encode changes differently. Only paths and counts are
// shared for display. Review and mutation checks stay with their own engine.
export async function workspaceStatus(
  files: WorkspaceFiles, state: string, branch: string, inspection: Inspection, canSync: boolean,
): Promise<WorkspaceStatus> {
  const { rows, head, remoteHead, ahead, behind } = inspection;
  let lastSync = null;
  try { lastSync = String(await files.readFile(state + '/last-sync', 'utf8')); }
  catch (error) { if (!missingFile(error)) throw error; }
  return {
    branch, head, remoteHead, ahead, behind, diverged: ahead > 0 && behind > 0, lastSync,
    canUncommit: true, canDiscard: true, canSync, canMerge: true, canResolveMerge: canSync,
    changes: rows.length, dirty: rows.length > 0,
    managedChanges: rows.map(([path]) => path).filter(managed),
  };
}
