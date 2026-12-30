import { Action } from './design/Controls';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { WorkspacePanel } from '../../platform/WorkspacePanel';
import type { WorkspaceStatus } from '../../shared/workspace';
import { api, subscribeWrites, workspaceWrite } from '../api';
import { useTranslation } from '../i18n';
import { pendingChanges, subscribeWorkspaceChanged } from '../workspace-events';

export default function HeaderPublish({ disabled, host }: { disabled: boolean; host: HTMLElement | null }) {
  const t = useTranslation();
  const [pending, setPending] = useState<{ commits: number; files: number }>();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const checkStatus = useRef<() => void>(() => {});
  const hasHost = !!host;
  useEffect(() => {
    if (!hasHost) return;
    let sequence = 0;
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      const current = ++sequence;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const status = await api<WorkspaceStatus>('/workspace');
          if (sequence !== current) return;
          setPending(pendingChanges(status) ?? undefined);
        } catch {
          if (sequence === current) setPending(undefined);
        }
      }, 0);
    }
    // The publish review owns the exact file snapshot until its dialog closes.
    function refreshOutsideReview() {
      if (!document.querySelector('.publish-dialog[open]')) refresh();
    }
    checkStatus.current = refresh;
    const stopWrites = subscribeWrites(() => {
      const write = workspaceWrite;
      // Isolated publications preserve unrelated pending edits. A second full
      // checkout scan on the phone would only rediscover the same pending set.
      if (write?.path === '/thread/publish' || write?.path === '/media/references') return;
      if (write?.path === '/workspace/publish' || write?.path === '/workspace/sync') {
        ++sequence;
        clearTimeout(timer);
        setPending(undefined);
      } else if (write?.path.startsWith('/workspace/')) {
        refresh();
      } else {
        refreshOutsideReview();
      }
    });
    const stopSync = subscribeWorkspaceChanged(counts => {
      if (counts === undefined) return refreshOutsideReview();
      // A failed push may have committed locally. Supersede any earlier read
      // even if the confirmation dialog has not finished closing.
      ++sequence;
      clearTimeout(timer);
      setPending(counts ?? undefined);
    });
    window.addEventListener('focus', refreshOutsideReview);
    refresh();
    return () => {
      ++sequence;
      checkStatus.current = () => {};
      clearTimeout(timer);
      stopWrites();
      stopSync();
      window.removeEventListener('focus', refreshOutsideReview);
    };
  }, [hasHost]);
  const description = pending && t('待推送 {commits} 个提交，本地修改 {files} 个文件', pending);
  // Move just the button between the sidebar and the mobile bar. The review
  // owns the confirmed Git snapshot and must survive a screen rotation.
  return <>
    {host && (pending || open) && createPortal(
      <Action
        ref={trigger}
        tone="quiet"
        className="header-publish"
        icon="upload"
        disabled={disabled}
        aria-label={t('发布全部更改')}
        aria-description={description}
        title={description ? t('发布全部更改') + '\n' + description : t('发布全部更改')}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span>{t('发布全部更改')}</span>
        {pending && pending.commits > 0 && (
          <small className="pending-commits" aria-hidden="true">{pending.commits > 99 ? '99+' : pending.commits}</small>
        )}
      </Action>,
      host,
    )}
    {open && <WorkspacePanel publishWorkspace onClose={pushed => {
      setOpen(false);
      checkStatus.current();
      if (!pushed) requestAnimationFrame(() => trigger.current?.focus());
    }} />}
  </>;
}
