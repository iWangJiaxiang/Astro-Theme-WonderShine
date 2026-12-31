import { useEffect, useSyncExternalStore } from 'react';
import type { DocumentChange, MergeChoices, MergeFile, WorkspaceStatus } from '../shared/workspace';
import { apiTransportGeneration, identityEpoch, subscribeConnection, subscribeWrites, workspaceWrite } from '../src/api';
import { Notifications } from '../src/notifications';
import { saveContext, subscribeSaving } from '../src/save-preferences';

interface MergedDocument {
  file: MergeFile;
  kept: 'local' | 'remote';
  change?: DocumentChange;
  opened: boolean;
}

interface MergeReview {
  owner: string;
  branch: string;
  head: string;
  documents: MergedDocument[];
}

// Comparisons can include private drafts. Keep only the latest merge in memory,
// without its confirmation token, while the author visits individual editors.
const changes = new Notifications();
let review: MergeReview | undefined;

export function mergeOwner() {
  return JSON.stringify([identityEpoch.value, apiTransportGeneration.value, saveContext.value.scope]);
}

function clearReview() {
  if (!review) return;
  review = undefined;
  changes.publish();
}

function checkOwner() {
  if (review && review.owner !== mergeOwner()) clearReview();
}

subscribeConnection(checkOwner);
subscribeSaving(checkOwner);
subscribeWrites(() => {
  const path = workspaceWrite?.path;
  if (path === '/workspace/sync' || path === '/workspace/publish' ||
      path === '/workspace/commit' || path === '/workspace/uncommit') {
    clearReview();
  }
});

export function rememberMerge(owner: string, current: WorkspaceStatus, reviewed: WorkspaceStatus, choices: MergeChoices) {
  if (owner !== mergeOwner()) return false;
  const documents: MergedDocument[] = [];
  for (const file of reviewed.mergeFiles ?? []) {
    const kept = choices[file.path];
    if (!file.path.startsWith('content/') || !file.path.endsWith('.md') || !file[kept]) continue;
    const change = reviewed.documentChanges?.find(item => item.path === file.path);
    documents.push({ file, kept, change, opened: false });
  }
  const { branch, head, ahead } = current;
  review = head && ahead > 0 && documents.length ? { owner, branch, head, documents } : undefined;
  changes.publish();
  return !!review;
}

export function rememberOpenedDocument(file: MergeFile) {
  if (!review) return;
  const documents = review.documents.map(document =>
    document.file === file ? { ...document, opened: true } : document,
  );
  review = { ...review, documents };
  changes.publish();
}

function matchesMerge(status: WorkspaceStatus, snapshot: MergeReview) {
  return status.ahead > 0 && status.branch === snapshot.branch && status.head === snapshot.head;
}

export function useMergedDocuments(status: WorkspaceStatus | null) {
  const snapshot = useSyncExternalStore(changes.subscribe, () => review);
  useEffect(() => {
    // Check fresh status responses only. Another sync entry point can finish
    // a merge while this panel still shows the previous local commit.
    if (status && review && !matchesMerge(status, review)) clearReview();
  }, [status]);
  return status && snapshot && matchesMerge(status, snapshot) ? snapshot.documents : [];
}
