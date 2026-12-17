import { useState } from 'react';
import { GitFailure } from '../../platform/GitFailure';
import { formatBytes } from '../../shared/media';
import type { GitCompactionResult, GitCompactionReview } from '../../shared/workspace';
import { api, errorMessage, useApiState } from '../api';
import { useTranslation, type Message } from '../i18n';
import { Action, TaskHeader } from './design/Controls';
import { useStudioPrompt } from './design/Prompt';
import { Glass } from './glass/glass';
import { Toast } from './Toast';

export default function GitMaintenance() {
  const t = useTranslation();
  useApiState();
  const { prompt, showPrompt } = useStudioPrompt();
  const [review, setReview] = useState<GitCompactionReview>();
  const [result, setResult] = useState<GitCompactionResult>();
  const [stage, setStage] = useState<'checking' | 'packing'>();
  const [error, setError] = useState<Message>('');

  async function check() {
    setStage('checking');
    setReview(undefined);
    setResult(undefined);
    setError('');
    try {
      setReview(await api<GitCompactionReview>('/workspace/compact/review', 'POST'));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setStage(undefined);
    }
  }

  async function compact(confirmation: string) {
    setStage('packing');
    try {
      setResult(await api<GitCompactionResult>('/workspace/compact', 'POST', { confirmation }));
    } catch (reason) {
      setReview(undefined);
      setError(errorMessage(reason));
    } finally {
      setStage(undefined);
    }
  }

  function confirm() {
    const confirmation = review?.confirmation;
    if (!confirmation || !review) return;
    showPrompt({
      title: t('只保留最新提交？'),
      message: t('本机将只保留 {branch} 分支的提交 {head}。更早的本地 Git 历史和引用日志将被移除，此操作无法撤销。远端不变。', {
        branch: review.branch, head: review.head.slice(0, 10),
      }),
      action: t('确认瘦身'),
      destructive: true,
      onConfirm: () => void compact(confirmation),
    });
  }

  return (
    <section className="settings-page workspace-panel git-maintenance">
      <TaskHeader title={t('本地 Git 瘦身')} scope={t('工具与帮助')} />
      <Glass intensity="strong" className="workspace-sync-card">
        <h2>{t('仅保留最新提交')}</h2>
        <p>{t('清理这台设备上的旧 Git 对象。工作区文件、草稿和远端仓库不变。')}</p>
        <p className="muted small">{t('需要联网核对分支，且所有修改都已提交并推送。重新打包需要临时磁盘空间。')}</p>
        {review && (
          <>
            <p className="git-branch">{t('分支')} <strong>{review.branch}</strong> · <code>{review.head.slice(0, 10)}</code></p>
            {result ? (
              <dl className="workspace-status-grid">
                <div><dt>{t('瘦身前')}</dt><dd>{formatBytes(result.beforeBytes)}</dd></div>
                <div><dt>{t('瘦身后')}</dt><dd>{formatBytes(result.afterBytes)}</dd></div>
                <div><dt>{t('已释放')}</dt><dd>{formatBytes(result.beforeBytes - result.afterBytes)}</dd></div>
              </dl>
            ) : <p>{t('Git 对象占用 {size}', { size: formatBytes(review.beforeBytes) })}</p>}
            {!review.confirmation && <Toast inline persistent severity="info">{t('当前已是单次提交，无需瘦身。')}</Toast>}
          </>
        )}
        {stage && <p role="status">{t(stage === 'checking' ? '正在检查工作区…' : '正在重新打包 Git 对象，请保持应用打开。')}</p>}
        {result && <Toast inline persistent>{t('瘦身完成，已保留最新提交。')}</Toast>}
        {error && <GitFailure source="GitMaintenance" message={error} disabled={!!stage} onAuthorized={check} />}
        <div className="row workspace-sync-actions">
          <Action icon="sync" tone={review ? 'secondary' : 'primary'} onClick={check} disabled={!!stage}>
            {t(review ? '重新检查' : '检查工作区')}
          </Action>
          {review?.confirmation && !result && (
            <Action tone="primary" icon="layers" onClick={confirm} disabled={!!stage}>{t('开始瘦身')}</Action>
          )}
        </div>
      </Glass>
      {prompt}
    </section>
  );
}
