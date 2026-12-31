import { useEffect, useRef, useState } from 'react';
import type { MergeChoices, WorkspaceStatus } from '../shared/workspace';
import { api, errorMessage } from '../src/api';
import { useTranslation, type Message } from '../src/i18n';
import { notifyWorkspaceChanged } from '../src/workspace-events';
import { Action } from '../src/components/design/Controls';
import { ErrorNotice } from '../src/components/ErrorNotice';
import LoadingState from '../src/components/LoadingState';
import Modal from '../src/components/Modal';
import { WorkspaceBranches, WorkspaceFiles } from '../src/components/WorkspaceFiles';
import { mergeOwner, rememberMerge } from './merge-review';

export function isMergeConflict(failure: Message) {
  const key = typeof failure === 'string' ? failure : failure.key;
  // Mobile Git and the desktop/server engine use different suffixes.
  return key.startsWith('文件存在合并冲突');
}

interface MergeProps {
  onCancel(): void;
  onMerged(status: WorkspaceStatus, hasDocuments: boolean): void;
}

export function WorkspaceMerge({ onCancel, onMerged }: MergeProps) {
  const t = useTranslation();
  const [review, setReview] = useState<WorkspaceStatus>();
  const [choices, setChoices] = useState<MergeChoices>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Message>('');
  const heading = useRef<HTMLHeadingElement>(null);
  const owner = useRef(mergeOwner());
  const files = review?.mergeFiles ?? [];
  const selected = Object.keys(choices).length;

  useEffect(() => {
    if (!loading) return;
    let active = true;
    async function load() {
      try {
        const current = await api<WorkspaceStatus>('/workspace/merge/review', 'POST');
        if (!active) return;
        if (!current.confirmation || !current.mergeFiles) {
          throw new Error('工作区已变化，请刷新并重新确认提交范围');
        }
        setReview(current);
        setChoices({});
        setFailure('');
      } catch (reason) {
        if (active) setFailure(errorMessage(reason));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [loading]);

  async function merge() {
    if (saving || !review?.confirmation || !files.length || selected !== files.length) return;
    setSaving(true);
    try {
      const status = await api<WorkspaceStatus>('/workspace/merge', 'POST', {
        confirmation: review.confirmation, choices,
      });
      const hasDocuments = rememberMerge(owner.current, status, review, choices);
      if (heading.current) onMerged(status, hasDocuments);
      void notifyWorkspaceChanged(status);
    } catch (reason) {
      // A stale or consumed confirmation must never be replayed.
      setFailure(errorMessage(reason));
      setSaving(false);
      heading.current?.focus();
      void notifyWorkspaceChanged();
    }
  }

  return (
    <Modal className="publish-dialog workspace-confirm" label={t('处理合并冲突')}
      initialFocus="h2" preventCancel={saving} onCancel={onCancel}>
      <h2 ref={heading} tabIndex={-1}>{t('处理合并冲突')}</h2>
      {loading ? <LoadingState layout="operation" label="正在检查工作区…" /> : failure ? (
        <ErrorNotice source="WorkspaceMerge" message={failure} />
      ) : review && files.length ? (
        <>
          <WorkspaceBranches status={review} />
          <p>{t('每个文件选一个完整版本。合并只保存在本地，双方的历史版本都会保留。')}</p>
          {!!review.documentChanges?.length && <p className="muted">{t('如需两边的文字，请先复制另一版的片段，合并后再补入。')}</p>}
          <WorkspaceFiles changes={review.documentChanges}
            merge={{ files, choices, onChange: setChoices, disabled: saving }} />
          <p role="status">{t('已选 {selected}/{count} 项', { selected, count: files.length })}</p>
        </>
      ) : <p>{t('没有需要手动处理的文件，可以同步 Git。')}</p>}
      <div className="publish-actions">
        <Action disabled={saving} onClick={onCancel}>{t('取消')}</Action>
        {!loading && (failure ? (
          <Action tone="primary" className="primary" onClick={() => {
            setLoading(true);
            heading.current?.focus();
          }}>{t('重新检查')}</Action>
        ) : files.length > 0 && (
          <Action tone="primary" className="primary" disabled={saving || selected !== files.length} onClick={merge}>
            {t(saving ? '正在合并冲突文件…' : '提交本地合并')}
          </Action>
        ))}
      </div>
    </Modal>
  );
}
