import { Notifications } from './notifications';
import type { WorkspaceStatus } from '../shared/workspace';

// Fetch changes tracking refs but never checks out new working files.
export const remoteChecked = new Notifications();

type PendingChanges = { commits: number; files: number };
type WorkspaceChangedListener = (pending?: PendingChanges | null) => void | Promise<void>;
const listeners = new Set<WorkspaceChangedListener>();

export function pendingChanges(status: WorkspaceStatus): PendingChanges | null {
  const files = status.managedChanges?.length ?? 0;
  if (status.canSync === false || (!status.ahead && !files)) return null;
  return { commits: status.ahead, files };
}

/** Call after any attempted sync, including failure after a partial checkout. */
export function notifyWorkspaceChanged(status?: WorkspaceStatus | null): Promise<void> {
  // Share only the counts from the completed check. No file data or review
  // tokens leave the panel. An omitted status asks subscribers to recheck.
  const pending = status && pendingChanges(status);
  return Promise.all([...listeners].map(listener => {
    try {
      // Refresh failures belong to each subscriber's UI, not the sync outcome.
      return Promise.resolve(listener(pending)).catch(() => {});
    } catch {
      // A disposed or failed subscriber must not interrupt other subscribers.
    }
  })).then(() => {});
}

/** Notifications carry no cached content and never trigger another sync. */
export function subscribeWorkspaceChanged(listener: WorkspaceChangedListener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
