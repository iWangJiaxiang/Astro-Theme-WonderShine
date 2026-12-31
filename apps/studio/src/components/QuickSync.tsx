import { Action } from './design/Controls';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api, errorMessage, subscribeWrites, workspaceWrite } from '../api';
import { useTranslation, type Message } from '../i18n';
import { notifyWorkspaceChanged, remoteChecked } from '../workspace-events';
import type { WorkspaceStatus } from '../../shared/workspace';
import type { GitSyncAction } from '../navigation-refresh';
import Modal from './Modal';
import LoadingState from './LoadingState';
import { Toast } from './Toast';
import { GitFailure, WorkspaceSettings } from '../../platform/GitFailure';
import { isMergeConflict, WorkspaceMerge } from '../../platform/WorkspaceMerge';
import { PendingCommitFiles, WorkspaceBranches } from './WorkspaceFiles';

type Counts = Pick<WorkspaceStatus, 'ahead' | 'behind'>;
async function check() {
  const counts = await api<Counts>('/workspace/check', 'POST');
  remoteChecked.publish();
  return counts;
}

export default function QuickSync({ onAction, editing, onManage }: { onAction(value:GitSyncAction|null):void; editing: () => boolean; onManage: () => void }) {
  const t = useTranslation();
  const owner = useRef(0), running = useRef(false);
  const [completed, setCompleted] = useState(false);
  const [busy, setBusy] = useState(true), [updates, setUpdates] = useState(false);
  const [visible, setVisible] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [nextAction, setNextAction] = useState<'同步 Git' | '重试同步'>();
  const [canReviewDocuments, setCanReviewDocuments] = useState(false);
  const [summary, setSummary] = useState<Message>('');
  const [firstPush, setFirstPush] = useState<WorkspaceStatus>();
  const [stage, setStage] = useState<Message>('');
  const [error, setError] = useState<Message>('');
  const [hint, setHint] = useState<Message>('同步 Git 并刷新当前内容');
  const retryRefresh = useRef<Parameters<GitSyncAction['run']>[0] | undefined>(undefined);
  useEffect(() => subscribeWrites(() => {
    const operation = workspaceWrite?.path;
    if (operation === '/workspace/publish' || operation === '/workspace/sync') setUpdates(false);
    if (operation === '/workspace/commit' || operation === '/workspace/merge') setUpdates(true);
  }), []);
  useEffect(() => {
    const active = ++owner.current;
    void check().then(({ ahead, behind }) => {
      if (active === owner.current) setUpdates(ahead + behind > 0);
    }).catch(reason => {
      if (active === owner.current) setHint(errorMessage(reason));
    }).finally(() => { if (active === owner.current) setBusy(false); });
    return () => { owner.current++; };
  }, []);
  useLayoutEffect(() => {
    onAction({ busy, updates, hint, run: sync });
    return () => { onAction(null); };
  }, [onAction,busy,updates,hint]);
  async function sync(afterSync = retryRefresh.current, approved?: WorkspaceStatus) {
    if (running.current || busy) return;
    const active = owner.current;
    retryRefresh.current = afterSync;
    running.current = true;
    setCompleted(false);
    setBusy(true);
    setSummary('');
    setFirstPush(undefined);
    setStage('正在检查工作区…');
    setError('');
    setNextAction(undefined);
    setCanReviewDocuments(false);
    setHint('同步 Git 并刷新当前内容');
    let attemptedSync = false;
    let synchronized = false;
    let conflict = false;
    try {
      const { ahead, behind } = await check();
      if (active !== owner.current) return;
      setUpdates(ahead + behind > 0);
      if (!ahead && !behind) {
        synchronized = true;
        return;
      }
      setVisible(true);
      setSummary({ key: '待拉取 {behind} 个提交，待推送 {ahead} 个提交', params: { ahead, behind } });
      const review = await api<WorkspaceStatus>('/workspace/review', 'POST');
      if (active !== owner.current) return;
      if (review.dirty || editing()) throw new Error('请先保存编辑并提交工作区更改，再同步 Git。');
      if (!review.confirmation) throw new Error('工作区已变化，请刷新并重新确认提交范围');
      if (review.ahead && !review.lastSync &&
        (!approved || approved.head !== review.head || approved.branch !== review.branch || approved.ahead !== review.ahead)) {
        setFirstPush(review);
        return;
      }
      setStage({ key: '正在同步分支 {branch}…', params: { branch: review.branch } });
      attemptedSync = true;
      await api('/workspace/sync', 'POST', { confirmation: review.confirmation });
      if (active !== owner.current) return;
      setVisible(false);
      setSummary('');
      setUpdates(false);
      synchronized = true;
    } catch (reason) {
      if (active !== owner.current) return;
      const failure = errorMessage(reason);
      if (attemptedSync && isMergeConflict(failure)) {
        conflict = true;
        setVisible(false);
        setResolving(true);
      } else {
        setError(failure);
        setVisible(true);
      }
    } finally {
      if (active === owner.current) {
        try {
          if (attemptedSync) await notifyWorkspaceChanged();
          if (active === owner.current && !conflict) await afterSync?.(attemptedSync);
          if (synchronized && active === owner.current) {
            setHint('分支已同步');
            setCompleted(true);
          }
        } catch (reason) {
          if (active === owner.current) {
            setError(errorMessage(reason));
            setVisible(true);
          }
        } finally {
          running.current = false;
          if (active === owner.current) setBusy(false);
        }
      }
    }
  }
  function openWorkspace() {
    setVisible(false);
    onManage();
  }
  async function merged(_status: WorkspaceStatus, hasDocuments: boolean) {
    setResolving(false);
    setError('');
    setSummary(hasDocuments ? '冲突已合并到本地。请核对文稿后再同步。' : '冲突已合并到本地。请点「同步 Git」推送。');
    setCanReviewDocuments(hasDocuments);
    setNextAction('同步 Git');
    setVisible(true);
    try {
      await retryRefresh.current?.(true);
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }
  return <>
    {completed && <Toast>{t('分支已同步')}</Toast>}
    {resolving && <WorkspaceMerge onCancel={() => setResolving(false)} onMerged={merged} />}
    {!resolving && visible && (summary || error) && <Modal className="quick-sync-progress workspace-confirm" label={t('同步 Git')} onCancel={() => setVisible(false)}>
      <h2>{t('同步 Git')}</h2>
      {summary && <p className="muted small">{t(summary)}</p>}
      {firstPush && (
        <>
          <WorkspaceBranches status={firstPush} direction="sync" />
          <PendingCommitFiles review={firstPush} />
          <p>{t('请确认仓库可见性。推送会发送历史提交、草稿和图片，公开仓库的读者也能查看。')}</p>
          <WorkspaceSettings missingOnly disabled={busy} />
          <div className="publish-actions">
            <Action onClick={() => setVisible(false)}>{t('稍后')}</Action>
            <Action onClick={openWorkspace}>{t('工作区同步')}</Action>
            <Action tone="primary" className="primary" disabled={busy} onClick={() => sync(retryRefresh.current, firstPush)}>{t('确认同步')}</Action>
          </div>
        </>
      )}
      {busy && !error && (
        <>
          <LoadingState layout="operation" label={stage} />
          <Action tone="quiet" onClick={() => setVisible(false)}>{t('关闭')}</Action>
        </>
      )}
      {error && <GitFailure source="QuickSync" message={error} disabled={busy} onAuthorized={() => {
        setError('');
        setSummary('仓库授权已更新');
        setNextAction('重试同步');
        setHint('同步 Git');
      }} />}
      {error && <div className="error-actions">
        <Action className="secondary" onClick={openWorkspace}>{t('工作区同步')}</Action>
        <Action className="secondary" onClick={() => setVisible(false)}>{t('关闭')}</Action>
      </div>}
      {nextAction && <div className="publish-actions">
        <Action onClick={() => setVisible(false)}>{t('稍后')}</Action>
        {canReviewDocuments && !error && <Action onClick={openWorkspace}>{t('工作区同步')}</Action>}
        <Action tone="primary" className="primary" type="button" disabled={busy} onClick={() => void sync()}>
          {t(nextAction)}
        </Action>
      </div>}
    </Modal>}
  </>;
}
