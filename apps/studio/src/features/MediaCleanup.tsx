import { useEffect, useRef, useState } from 'react';
import { formatBytes, mediaChanged, type MediaItem, type MediaListing, type UnusedMedia } from '../../shared/media';
import type { MediaReview } from '../../shared/publication';
import { api, ApiError, apiTransportGeneration, errorMessage, identityEpoch } from '../api';
import { Action, ErrorNotice, LibraryPagination, SelectionField, TaskHeader, Toast, useStudioPrompt } from '../components';
import { Slider } from './cover/Inspector';
import MediaPreviewImage from '../components/MediaPreviewImage';
import { useTranslation, type Message } from '../i18n';
import { invalidateMediaImages, invalidateMediaListing, media } from '../media-store';

export function MediaCleanup({ optimize = false }: { optimize?: boolean }) {
  const t = useTranslation();
  const { prompt, showPrompt } = useStudioPrompt();
  const [result, setResult] = useState<MediaListing & { localOnly: boolean; canEdit: boolean }>();
  const [outcomes, setOutcomes] = useState(new Map<string, Message>());
  const [stale, setStale] = useState(new Set<string>());
  const rescan = useRef<HTMLButtonElement>(null);
  const previousStaleCount = useRef(0);
  const [severity, setSeverity] = useState<'success' | 'info' | 'error'>('success');
  const [mode, setMode] = useState('lossless');
  const [preset, setPreset] = useState(75);
  const [customQuality, setCustomQuality] = useState(80);
  const quality = mode === 'lossless' ? undefined : mode === 'custom' ? customQuality : preset;
  const [progress, setProgress] = useState(0);
  const fingerprints = useRef(new Map<string, string>());
  const [selected, setSelected] = useState(new Set<string>());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [working, setWorking] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const busy = working || reviewing;
  const [problem, setProblem] = useState<Message>('');
  const [notice, setNotice] = useState<Message>('');
  const mounted = useRef(false);
  const owner = identityEpoch.value;
  const transport = apiTransportGeneration.value;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (busy) return;
    const changed = stale.size > previousStaleCount.current;
    previousStaleCount.current = stale.size;
    if (!changed) return;
    // The browser blurs a newly disabled checkbox on the next frame.
    const frame = requestAnimationFrame(() => {
      if (document.activeElement !== document.body && !document.activeElement?.matches(':disabled')) return;
      rescan.current?.focus({ preventScroll: true });
      rescan.current?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [stale, busy]);

  function current() {
    return mounted.current && owner === identityEpoch.value && transport === apiTransportGeneration.value;
  }

  async function analyze() {
    setWorking(true);
    setProblem('');
    setNotice('');
    setResult(undefined);
    fingerprints.current.clear();
    setOutcomes(new Map());
    setStale(new Set());
    setSeverity('success');
    setPage(1);
    setSelected(new Set());
    try {
      if (optimize) {
        const listing = await api<MediaListing & { localChanges: boolean }>('/media?refresh=1');
        if (current()) {
          invalidateMediaImages();
          const items = [...listing.items].sort((first, second) =>
            Number(supported(second)) - Number(supported(first)) || second.size - first.size,
          );
          setResult({ ...listing, items, localOnly: listing.localChanges, canEdit: true });
        }
        return;
      }
      const { draftMediaReferences } = await import('../media-references');
      const listing = await api<UnusedMedia>('/media/unused');
      if (!current()) return;
      const drafts = draftMediaReferences();
      const items = listing.items.filter(item => !drafts.uses(item.path));
      invalidateMediaImages();
      setResult({ ...listing, items, canEdit: listing.canDelete });
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setWorking(false);
    }
  }

  function confirmOptimization() {
    if (!result || !selected.size || busy) return;
    const destination = t(result.localOnly ? '只用更小的文件替换原图，工作区会保留备份。' :
      '只用更小的文件替换原图，逐张提交到远端。');
    showPrompt({
      title: t(quality ? '有损压缩选中的 {count} 张照片？' : '无损压缩选中的 {count} 张照片？', { count: selected.size }),
      message: quality ? t('画质 {quality}/100，压缩会丢失部分细节。', { quality }) + ' ' + destination : destination,
      action: t(quality ? '确认有损压缩' : '开始压缩'),
      destructive: !!quality,
      onConfirm: () => void optimizeSelection(),
    });
  }

  async function optimizeSelection() {
    if (!result || !current()) return;
    setWorking(true);
    setProblem('');
    setNotice('');
    let saved = 0;
    let optimized = 0;
    let failed = 0;
    let processed = 0;
    const replacements = new Map<string, MediaItem>();
    const outcomes = new Map<string, Message>();
    const outdated = new Set(stale);
    try {
      for (const item of items) {
        if (!current()) return;
        if (!selected.has(item.path)) continue;
        processed++;
        setProgress(processed);
        try {
          const response = await api<{ size: number; fingerprint?: string; refreshRequired?: boolean }>('/media/optimize', 'POST', {
            path: item.path, size: item.size, quality, fingerprint: fingerprints.current.get(item.path),
          });
          if (response.size < item.size) {
            saved += item.size - response.size;
            optimized++;
            replacements.set(item.path, {
              ...item, size: response.size,
              sourceVersion: response.fingerprint ? 'sha256:' + response.fingerprint : undefined,
            });
            outcomes.set(item.path, { key: '节省 {size}', params: { size: formatBytes(item.size - response.size) } });
          } else {
            outcomes.set(item.path, '已是较小版本，保留原图');
          }
          if (response.refreshRequired) {
            setProblem('已发送，本机内容待刷新');
            break;
          }
        } catch (error) {
          failed++;
          if (error instanceof ApiError && error.status === 409) outdated.add(item.path);
          outcomes.set(item.path, errorMessage(error));
        }
      }
    } finally {
      if (current()) {
        if (optimized) {
          invalidateMediaListing();
          invalidateMediaImages();
          setResult({ ...result, items: items.map(item => replacements.get(item.path) ?? item) });
        }
        setNotice({ key: '已优化 {count} 张，节省 {size}，未变小 {same} 张，失败 {failed} 张', params: {
          count: optimized, size: formatBytes(saved), same: processed - optimized - failed, failed,
        } });
        const skipped = selected.size - processed;
        if (failed > 0 && failed === processed) setSeverity('error');
        else if (failed || skipped) setSeverity('info');
        else setSeverity('success');
        fingerprints.current.clear();
        setStale(outdated);
        if (skipped) setProblem({ key: '本机内容待刷新，剩余 {count} 张未处理。', params: { count: skipped } });
        setOutcomes(outcomes);
        setSelected(new Set());
        setProgress(0);
        setWorking(false);
      }
    }
  }

  async function reviewSelection() {
    if (!result || !selected.size || busy) return;
    setProblem('');
    setNotice('');
    setWorking(true);
    try {
      const { privateReferences } = await import('../media-references');
      const reviews: MediaReview[] = [];
      const scanned = new Map(items.map(item => [item.path, item]));
      for (const path of selected) {
        if (!current()) return;
        const review = await api<MediaReview>('/media/references', 'POST', { path });
        if (!current()) return;
        const item = scanned.get(path);
        if (!item || mediaChanged(item, review)) {
          setStale(previous => new Set([...previous, path]));
          setSelected(previous => {
            const next = new Set(previous);
            next.delete(path);
            return next;
          });
          return;
        }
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
      setWorking(false);
    }
  }

  async function remove(reviews: MediaReview[]) {
    setWorking(true);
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
      setWorking(false);
    }
  }

  const items = result?.items ?? [];
  const currentPage = Math.min(page, Math.max(1, Math.ceil(items.length / pageSize)));
  const pageItems = items.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  function supported(item: MediaItem) {
    return !item.unavailable && ['image/png', 'image/jpeg'].includes(item.mime);
  }
  function selectable(item: MediaItem) {
    return !stale.has(item.path) && (!optimize || supported(item));
  }
  const available = pageItems.filter(selectable);
  const pageSelected = available.length > 0 && available.every(item => selected.has(item.path));
  const selectedSize = items.reduce((size, item) => selected.has(item.path) ? size + item.size : size, 0);

  async function selectPhotos(photos: MediaItem[], checked: boolean) {
    if (busy) return;
    const next = new Set(selected);
    if (!checked || !optimize) {
      for (const item of photos) {
        if (checked) next.add(item.path);
        else {
          next.delete(item.path);
          fingerprints.current.delete(item.path);
        }
      }
      setSelected(next);
      return;
    }
    // Pin the selected version before opening the prompt, without reading the whole library.
    setReviewing(true);
    setProblem('');
    try {
      for (const item of photos) {
        if (next.has(item.path)) continue;
        try {
          const review = await api<{ fingerprint: string; sourceVersion?: string }>('/media/optimize/review', 'POST', { path: item.path });
          if (!current()) return;
          if (mediaChanged(item, review)) {
            setStale(previous => new Set([...previous, item.path]));
            continue;
          }
          fingerprints.current.set(item.path, review.fingerprint);
          next.add(item.path);
        } catch (error) {
          if (!current()) return;
          setProblem(errorMessage(error));
        }
      }
      setSelected(next);
    } finally {
      if (current()) setReviewing(false);
    }
  }

  return (
    <section className="media-library media-cleanup" data-optimize={optimize || undefined}>
      <TaskHeader title={t(optimize ? '照片优化' : '清理未引用图片')} scope={t('工具与帮助')}>
        <Action tone={optimize && result ? 'secondary' : 'primary'} busy={busy} disabled={busy} onClick={analyze}>{t(optimize ? '扫描照片' : '分析图片引用')}</Action>
      </TaskHeader>
      {optimize ? (
        <div className="photo-compression">
          <SelectionField name="compression-mode" label={t('压缩方式')} value={mode} disabled={busy}
            options={[
              { value: 'lossless', label: t('无损') },
              { value: 'preset', label: t('有损预设') },
              { value: 'custom', label: t('自定义') },
            ]}
            onChange={value => setMode(String(value))} />
          {mode === 'preset' && (
            <SelectionField name="photo-quality" label={t('画质预设')} value={String(preset)} disabled={busy}
              options={[
                { value: '90', label: t('高清 90') },
                { value: '75', label: t('均衡 75') },
                { value: '55', label: t('省空间 55') },
              ]}
              onChange={value => setPreset(Number(value))} />
          )}
          {mode === 'custom' && (
            <Slider label="有损画质" value={customQuality} min={1} max={100} unit="/100" disabled={busy}
              onChange={setCustomQuality} />
          )}
          <div className="photo-help muted small">
            <p>{t(quality
              ? '有损会丢失细节，数值越高保留越多。'
              : '像素不变，仅在文件变小时替换。')}</p>
            <p>{t(quality
              ? '基线 JPEG、非交错 8 位 RGB/RGBA 静态 PNG。'
              : '静态 PNG、基线 JPEG。')}{' '}
              <span>{t('路径和分辨率不变。')}</span>
            </p>
          </div>
        </div>
      ) : <p>{t('检查站点内容、配置、友链和本机草稿。请确认外部链接、自定义代码和其他设备的草稿未使用所选图片。')}</p>}
      {problem && <ErrorNotice source="MediaCleanup" message={problem} />}
      {progress > 0 && <p role="status">{t('正在压缩 {current}/{total}', { current: progress, total: selected.size })}</p>}
      {notice && <Toast inline severity={severity} persistent={severity !== 'success'}>{t(notice)}</Toast>}
      {stale.size > 0 && <Action ref={rescan} disabled={busy} onClick={analyze}>{t('照片已变化，重新扫描照片')}</Action>}
      {result && <>
        {result.truncated && <Toast inline severity="info">{t('媒体库过大，仅显示部分扫描结果。')}</Toast>}
        <div className={optimize ? 'photo-toolbar' : undefined}>
          <p role="status">
            {t(optimize ? '共 {count} 张图片' : '可预览图片中有 {count} 张未发现引用', { count: items.length })}
            {optimize && selected.size > 0 && (
              <span className="muted">{t('已选图片共 {size}', { size: formatBytes(selectedSize) })}</span>
            )}
          </p>
          {items.length > 0 && (result.canEdit ? (
            <div className="row">
              <Action disabled={working || !available.length} aria-disabled={reviewing || undefined} onClick={() => void selectPhotos(available, !pageSelected)}>
                {t(pageSelected ? '取消本页全选' : '全选本页')}
              </Action>
              <Action tone={optimize ? 'primary' : 'danger'} disabled={busy || !selected.size}
                onClick={optimize ? confirmOptimization : reviewSelection}>
                {optimize
                  ? t(quality ? '有损压缩（{count} 张）' : '无损压缩（{count} 张）', { count: selected.size })
                  : t('清理选中图片（{count} 张，{size}）', { count: selected.size, size: formatBytes(selectedSize) })}
              </Action>
            </div>
          ) : <p>{t('当前工作区不支持删除图片')}</p>)}
        </div>
        <div className="media-grid" aria-busy={reviewing}>
          {pageItems.map(item => (
            <label key={item.path} className={selected.has(item.path) ? 'media-card selected' : 'media-card'}>
              {item.unavailable ? <span className="media-thumbnail">{t('暂时无法预览')}</span> : <Thumbnail item={item} />}
              <span className="photo-select">
                <input type="checkbox" aria-label={item.path} aria-disabled={reviewing || undefined}
                  disabled={working || !result.canEdit || !selectable(item)} checked={selected.has(item.path)}
                  onChange={event => void selectPhotos([item], event.target.checked)} />
                <span>{item.name}</span>
              </span>
              <small className="muted">{item.directory}</small>
              {!stale.has(item.path) && <small className="media-size">{formatBytes(item.size)}</small>}
              {optimize && !stale.has(item.path) && !selectable(item) && <small>{t(item.unavailable || '暂不支持此格式')}</small>}
              {stale.has(item.path) && <small>{t('照片已变化，请重新检查')}</small>}
              {!stale.has(item.path) && outcomes.has(item.path) && <small>{t(outcomes.get(item.path))}</small>}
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
