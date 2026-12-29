import { Action } from './design/Controls';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { WorkspacePanel } from '../../platform/WorkspacePanel';
import type { WorkspaceStatus } from '../../shared/workspace';
import { api, subscribeWrites, workspaceWrite } from '../api';
import { useTranslation } from '../i18n';
import { subscribeWorkspaceChanged } from '../workspace-events';

export default function HeaderPublish({ disabled, host }: { disabled: boolean; host: HTMLElement | null }) {
  const t = useTranslation();
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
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
          if (sequence === current) setPending(status.canSync !== false && (status.ahead > 0 || !!status.managedChanges?.length));
        } catch {
          if (sequence === current) setPending(false);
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
        setPending(false);
      } else if (write?.path.startsWith('/workspace/')) {
        refresh();
      } else {
        refreshOutsideReview();
      }
    });
    const stopSync = subscribeWorkspaceChanged(refreshOutsideReview);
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
  // Move just the button between the sidebar and the mobile bar. The review
  // owns the confirmed Git snapshot and must survive a screen rotation.
  return <>
    {host && (pending || open) && createPortal(
      <Action
        tone="quiet"
        className="header-publish"
        icon="upload"
        disabled={disabled}
        aria-label={t('发布全部更改')}
        title={t('发布全部更改')}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span>{t('发布全部更改')}</span>
      </Action>,
      host,
    )}
    {open && <WorkspacePanel publishWorkspace onClose={() => { setOpen(false); checkStatus.current(); }} />}
  </>;
}
