import { useEffect, useRef, useState } from 'react';
import { formatBytes, type MediaItem, type UnusedMedia } from '../../shared/media';
import type { MediaReview } from '../../shared/publication';
import { api, apiTransportGeneration, errorMessage, identityEpoch } from '../api';
import { Action, ErrorNotice, LibraryPagination, TaskHeader, Toast, useStudioPrompt } from '../components';
import MediaPreviewImage from '../components/MediaPreviewImage';
import { useTranslation, type Message } from '../i18n';
import { invalidateMediaImages, invalidateMediaListing, media } from '../media-store';

export function MediaCleanup() {
  const t = useTranslation();
  const { prompt, showPrompt } = useStudioPrompt();
  const [result, setResult] = useState<UnusedMedia>();
  const [selected, setSelected] = useState(new Set<string>());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Message>('');
  const [notice, setNotice] = useState<Message>('');
  const mounted = useRef(false);
  const owner = identityEpoch.value;
  const transport = apiTransportGeneration.value;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function current() {
    return mounted.current && owner === identityEpoch.value && transport === apiTransportGeneration.value;
  }

  async function analyze() {
    setBusy(true);
    setProblem('');
    setNotice('');
    setResult(undefined);
    setPage(1);
    setSelected(new Set());
    try {
      const { draftMediaReferences } = await import('../media-references');
      const listing = await api<UnusedMedia>('/media/unused');
      if (!current()) return;
      const drafts = draftMediaReferences();
      const items = listing.items.filter(item => !drafts.uses(item.path));
      invalidateMediaImages();
      setResult({ ...listing, items });
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function reviewSelection() {
    if (!result || !selected.size || busy) return;
    setProblem('');
    setNotice('');
    setBusy(true);
    try {
      const { privateReferences } = await import('../media-references');
      const reviews: MediaReview[] = [];
      for (const path of selected) {
        if (!current()) return;
        const review = await api<MediaReview>('/media/references', 'POST', { path });
        if (review.references.length || privateReferences(path).length) {
          setProblem('这张照片仍在使用，请先移除引用');
          return;
        }
        reviews.push(review);
      }
      if (!current()) return;
      showPrompt({
        title: t('删除选中的 {count} 张图片？', { count: reviews.length }),
        message: t(result.localOnly ? '只删除工作区中的文件，保留备份。' :
          '将逐张向远端提交删除操作，历史版本及缓存仍可能保留副本。'),
        action: t('删除照片'),
        destructive: true,
        onConfirm: () => void remove(reviews),
      });
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function remove(reviews: MediaReview[]) {
    setBusy(true);
    const removed = new Set<string>();
    try {
      const { privateReferences } = await import('../media-references');
      for (const review of reviews) {
        if (!current()) return;
        if (privateReferences(review.path).length) {
          setProblem('这张照片仍在使用，请先移除引用');
          break;
        }
        const response = await api<{ refreshRequired?: boolean }>('/media/delete', 'POST', review);
        removed.add(review.path);
        if (response.refreshRequired) {
          setProblem('已发送，本机内容待刷新');
          break;
        }
      }
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      if (removed.size && owner === identityEpoch.value && transport === apiTransportGeneration.value) {
        invalidateMediaListing();
        invalidateMediaImages();
        setResult(previous => previous && {
          ...previous,
          items: previous.items.filter(item => !removed.has(item.path)),
        });
        setNotice({ key: '已处理 {count} 张图片', params: { count: removed.size } });
      }
      setSelected(new Set());
      setBusy(false);
    }
  }

  const items = result?.items ?? [];
  const currentPage = Math.min(page, Math.max(1, Math.ceil(items.length / pageSize)));
  const pageItems = items.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const pageSelected = pageItems.every(item => selected.has(item.path));
  const selectedSize = items.reduce((size, item) => selected.has(item.path) ? size + item.size : size, 0);

  function togglePage() {
    const next = new Set(selected);
    for (const item of pageItems) {
      if (pageSelected) next.delete(item.path);
      else next.add(item.path);
    }
    setSelected(next);
  }

  return (
    <section className="media-library media-cleanup">
      <TaskHeader title={t('清理未引用图片')} scope={t('工具与帮助')}>
        <Action tone="primary" busy={busy} disabled={busy} onClick={analyze}>{t('分析图片引用')}</Action>
      </TaskHeader>
      <p>{t('检查站点内容、配置、友链和本机草稿。请确认外部链接、自定义代码和其他设备的草稿未使用所选图片。')}</p>
      {problem && <ErrorNotice source="MediaCleanup" message={problem} />}
      {notice && <Toast inline>{t(notice)}</Toast>}
      {result && <>
        {result.truncated && <Toast inline severity="info">{t('媒体库过大，仅显示部分扫描结果。')}</Toast>}
        <p role="status">{t('可预览图片中有 {count} 张未发现引用', { count: items.length })}</p>
        {items.length > 0 && (result.canDelete ? (
          <div className="row">
            <Action disabled={busy} onClick={togglePage}>
              {t(pageSelected ? '取消本页全选' : '全选本页')}
            </Action>
            <Action tone="danger" disabled={busy || !selected.size} onClick={reviewSelection}>
              {t('清理选中图片（{count} 张，{size}）', { count: selected.size, size: formatBytes(selectedSize) })}
            </Action>
          </div>
        ) : <p>{t('当前工作区不支持删除图片')}</p>)}
        <div className="media-grid">
          {pageItems.map(item => (
            <label key={item.path} className={selected.has(item.path) ? 'media-card selected' : 'media-card'}>
              <Thumbnail item={item} />
              <span>
                <input type="checkbox" disabled={busy || !result.canDelete} checked={selected.has(item.path)}
                  onChange={event => {
                    const next = new Set(selected);
                    if (event.target.checked) next.add(item.path);
                    else next.delete(item.path);
                    setSelected(next);
                  }} />
                {item.path}
              </span>
              <small className="media-size">{formatBytes(item.size)}</small>
            </label>
          ))}
        </div>
        {items.length > 10 && (
          <LibraryPagination
            page={currentPage}
            pageSize={pageSize}
            total={items.length}
            onPage={setPage}
            onPageSize={size => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
      </>}
      {prompt}
    </section>
  );
}

function Thumbnail({ item }: { item: MediaItem }) {
  const t = useTranslation();
  const [failed, setFailed] = useState(false);
  return (
    <span className="media-thumbnail">
      {failed ? <span className="muted">{t('暂时无法预览')}</span> :
        <MediaPreviewImage item={item} version={media.version} thumbnail onError={() => setFailed(true)} />}
    </span>
  );
}
