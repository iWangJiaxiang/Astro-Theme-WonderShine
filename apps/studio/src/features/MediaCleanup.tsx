import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { formatBytes, mediaChanged, mediaSearchTerms, type MediaItem, type MediaListing, type UnusedMedia } from '../../shared/media';
import type { MediaReview } from '../../shared/publication';
import { api, ApiError, apiTransportGeneration, errorMessage, identityEpoch } from '../api';
import { Action, ErrorNotice, LibraryPagination, SearchField, SelectionField, TaskHeader, Toast, useStudioPrompt } from '../components';
import { Slider } from './cover/Inspector';
import MediaPreviewImage from '../components/MediaPreviewImage';
import Modal from '../components/Modal';
import { MediaChangeHistory, type MediaChange } from '../components/MediaLibrary';
import { useTranslation, type Message } from '../i18n';
import { invalidateMediaImages, invalidateMediaListing, media } from '../media-store';

type CleanupProps = {
  optimize?: boolean;
  onBusyChange?(busy: boolean): void;
};

export function MediaCleanup({ optimize = false, onBusyChange }: CleanupProps) {
  const t = useTranslation();
  const { prompt, showPrompt } = useStudioPrompt();
  const [result, setResult] = useState<MediaListing & { localOnly: boolean; canEdit: boolean }>();
  const [outcomes, setOutcomes] = useState(new Map<string, Message>());
  const [rejected, setRejected] = useState(new Map<string, Message>());
  const [stale, setStale] = useState(new Set<string>());
  const scan = useRef<HTMLButtonElement>(null);
  const historySummary = useRef<HTMLElement>(null);
  const returnFocus = useRef<'scan' | 'history' | null>(null);
  const rescan = useRef<HTMLButtonElement>(null);
  const previousStaleCount = useRef(0);
  const [severity, setSeverity] = useState<'success' | 'info' | 'error'>('success');
  const [mode, setMode] = useState('lossless');
  const [preset, setPreset] = useState(75);
  const [customQuality, setCustomQuality] = useState(80);
  const [previewIndex, setPreviewIndex] = useState<number>();
  const quality = mode === 'lossless' ? undefined : mode === 'custom' ? customQuality : preset;
  const [progress, setProgress] = useState(0);
  const fingerprints = useRef(new Map<string, string>());
  const [selected, setSelected] = useState(new Set<string>());
  const [search, setSearch] = useState('');
  const searchId = useId();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [working, setWorking] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const busy = working || reviewing;
  const [problem, setProblem] = useState<Message>('');
  const [notice, setNotice] = useState<Message>('');
  const [changes, setChanges] = useState<MediaChange[]>([]);
  const mounted = useRef(false);
  const owner = identityEpoch.value;
  const transport = apiTransportGeneration.value;

  // A batch must stay protected even between two individual file requests.
  useLayoutEffect(() => {
    onBusyChange?.(busy);
    return () => onBusyChange?.(false);
  }, [busy, onBusyChange]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (busy) return;
    const changed = stale.size > previousStaleCount.current;
    previousStaleCount.current = stale.size;
    if (!changed && !returnFocus.current) return;
    // A scan disables its trigger. A completed batch also clears the selection.
    const frame = requestAnimationFrame(() => {
      const destination = returnFocus.current;
      returnFocus.current = null;
      if (document.activeElement !== document.body && !document.activeElement?.matches(':disabled')) return;
      const target = rescan.current ?? (destination === 'history' ? historySummary.current : scan.current);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [stale, busy]);

  function current() {
    return mounted.current && owner === identityEpoch.value && transport === apiTransportGeneration.value;
  }

  async function analyze() {
    returnFocus.current = 'scan';
    setWorking(true);
    setProblem('');
    setNotice('');
    setResult(undefined);
    fingerprints.current.clear();
    setOutcomes(new Map());
    setRejected(new Map());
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
    const destination = t(result.localOnly ? '仅在文件变小时替换原图。原图会单独备份，找回方法见「使用指南」的备份页。' :
      '只用更小的文件替换原图，逐张提交到远端。');
    showPrompt({
      title: t(quality ? '有损压缩选中的 {count} 张照片？' : '无损压缩选中的 {count} 张照片？', { count: selected.size }),
      message: quality ? t('画质 {quality}/100，压缩会丢失部分细节。JPEG 有损压缩失败时会尝试无损压缩。', { quality }) + ' ' + destination : destination,
      paths: selectedPhotos.map(item => item.path),
      action: t(quality ? '确认有损压缩' : '开始压缩'),
      destructive: !!quality,
      onConfirm: () => void optimizeSelection(),
    });
  }

  async function optimizeSelection() {
    if (!result || !current()) return;
    returnFocus.current = 'history';
    setWorking(true);
    setProblem('');
    setNotice('');
    let saved = 0;
    let optimized = 0;
    let losslessRetries = 0;
    let failed = 0;
    let processed = 0;
    const replacements = new Map<string, MediaItem>();
    const outcomes = new Map<string, Message>();
    const outdated = new Set(stale);
    try {
      for (const item of selectedPhotos) {
        if (!current()) return;
        processed++;
        setProgress(processed);
        try {
          const response = await api<{ size: number; fingerprint?: string; refreshRequired?: boolean; losslessFallback?: boolean }>('/media/optimize', 'POST', {
            path: item.path, size: item.size, quality, fingerprint: fingerprints.current.get(item.path),
          });
          if (response.losslessFallback) losslessRetries++;
          if (response.size < item.size) {
            saved += item.size - response.size;
            optimized++;
            replacements.set(item.path, {
              ...item, size: response.size,
              sourceVersion: response.fingerprint ? 'sha256:' + response.fingerprint : undefined,
            });
            outcomes.set(item.path, {
              key: response.losslessFallback ? '改用无损压缩，节省 {size}' : '节省 {size}',
              params: { size: formatBytes(item.size - response.size) },
            });
          } else {
            outcomes.set(item.path, response.losslessFallback ? '无损压缩未变小，保留原图' : '已是较小版本，保留原图');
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
          setResult({ ...result, items: allItems.map(item => replacements.get(item.path) ?? item) });
        }
        for (const item of selectedPhotos.slice(processed)) outcomes.set(item.path, '尚未尝试压缩');
        setChanges(previous => [
          { paths: [...replacements.keys()], time: new Date(), localOnly: result.localOnly, quality, results: outcomes },
          ...previous,
        ]);
        const summary = losslessRetries
          ? '已优化 {count} 张，节省 {size}，未变小 {same} 张，失败 {failed} 张。处理时有 {fallback} 张改用无损压缩。'
          : '已优化 {count} 张，节省 {size}，未变小 {same} 张，失败 {failed} 张';
        setNotice({
          key: summary,
          params: {
            count: optimized,
            size: formatBytes(saved),
            same: processed - optimized - failed,
            failed,
            fallback: losslessRetries,
          },
        });
        const skipped = selected.size - processed;
        if (failed > 0 && failed === processed) setSeverity('error');
        else if (failed || skipped || losslessRetries) setSeverity('info');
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

  function excludeInUse(path: string, references: string[]) {
    setProblem({
      key: '已保留 {name}。以下文稿或设置仍在使用这张图片：{sources}',
      params: { name: path, sources: [...new Set(references)].join(t('、')) },
    });
    setSelected(previous => {
      const remaining = new Set(previous);
      remaining.delete(path);
      return remaining;
    });
    setResult(previous => previous && {
      ...previous,
      items: previous.items.filter(item => item.path !== path),
    });
  }

  async function reviewSelection() {
    if (!result || !selected.size || busy) return;
    setProblem('');
    setNotice('');
    setRejected(new Map());
    setWorking(true);
    try {
      const { privateReferences } = await import('../media-references');
      const reviews: MediaReview[] = [];
      const scanned = new Map(selectedPhotos.map(item => [item.path, item]));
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
        const references = [...review.references, ...privateReferences(path)];
        if (references.length) {
          excludeInUse(path, references);
          return;
        }
        reviews.push(review);
      }
      if (!current()) return;
      showPrompt({
        title: t('删除选中的 {count} 张图片？', { count: reviews.length }),
        message: t(result.localOnly ? '只删除工作区中的文件。原图会单独备份，找回方法见「使用指南」的备份页。' :
          '将逐张向远端提交删除操作，历史版本及缓存仍可能保留副本。'),
        paths: reviews.map(review => review.path),
        action: t('删除 {count} 张图片', { count: reviews.length }),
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
    returnFocus.current = 'history';
    setWorking(true);
    const removed = new Set<string>();
    let interruptedPath = '';
    let interruption: Message = '未完成，请核对文件状态';
    try {
      const { privateReferences } = await import('../media-references');
      for (const review of reviews) {
        if (!current()) return;
        interruptedPath = review.path;
        const references = privateReferences(review.path);
        if (references.length) {
          excludeInUse(review.path, references);
          break;
        }
        let response: { refreshRequired?: boolean };
        try {
          response = await api('/media/delete', 'POST', review);
        } catch (error) {
          if (error instanceof ApiError && error.status === 409 && current()) {
            await analyze();
            const latest = await api<MediaReview>('/media/references', 'POST', { path: review.path });
            if (latest.references.length && current()) {
              excludeInUse(review.path, latest.references);
              break;
            }
            if (current() && latest.fingerprint !== review.fingerprint) {
              setStale(previous => new Set([...previous, review.path]));
            }
          }
          throw error;
        }
        removed.add(review.path);
        interruptedPath = '';
        if (response.refreshRequired) {
          setProblem('已发送，本机内容待刷新');
          break;
        }
      }
    } catch (error) {
      interruption = errorMessage(error);
      setProblem(interruption);
    } finally {
      if (current()) {
        const failed = interruptedPath ? 1 : 0;
        const skipped = reviews.length - removed.size - failed;
        const incomplete = new Map<string, Message>();
        for (const review of reviews.slice(removed.size)) {
          incomplete.set(review.path, review.path === interruptedPath ? interruption : '尚未尝试删除');
        }
        const results = new Map<string, Message>();
        for (const path of removed) results.set(path, reviews[0].localOnly ? '本地已删除' : '远端已删除');
        for (const [path, reason] of incomplete) results.set(path, reason);
        setChanges(previous => [
          { paths: [...removed], time: new Date(), localOnly: reviews[0].localOnly, results },
          ...previous,
        ]);
        if (failed || skipped) {
          setSeverity(removed.size ? 'info' : 'error');
          setNotice({
            key: '已删除 {count} 张，未完成 {failed} 张，未尝试 {skipped} 张。请重新扫描后核对。',
            params: { count: removed.size, failed, skipped },
          });
          setRejected(incomplete);
        } else {
          setSeverity('success');
          setNotice({ key: '已处理 {count} 张图片', params: { count: removed.size } });
        }
      }
      if (removed.size && owner === identityEpoch.value && transport === apiTransportGeneration.value) {
        invalidateMediaListing(removed);
        invalidateMediaImages();
        setResult(previous => previous && {
          ...previous,
          items: previous.items.filter(item => !removed.has(item.path)),
        });
      }
      setSelected(new Set());
      setWorking(false);
    }
  }

  const allItems = result?.items ?? [];
  // Filtering changes the gallery, never the files the user has selected for review.
  const selectedPhotos = allItems.filter(item => selected.has(item.path));
  const preview = previewIndex === undefined ? undefined : selectedPhotos[previewIndex];
  const terms = mediaSearchTerms(search);
  const filteredItems = terms.length ? allItems.filter(item => {
    const path = item.path.toLocaleLowerCase();
    return terms.some(term => path.includes(term) || item.mime.includes(term));
  }) : allItems;
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filteredItems.length / pageSize)));
  const pageItems = filteredItems.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  function supported(item: MediaItem) {
    return !item.unavailable && ['image/png', 'image/jpeg'].includes(item.mime);
  }
  function selectable(item: MediaItem) {
    return !stale.has(item.path) && (!optimize || supported(item));
  }
  const available = pageItems.filter(selectable);
  const pageSelected = available.some(item => selected.has(item.path)) &&
    available.every(item => selected.has(item.path) || (optimize && rejected.has(item.path)));
  const selectedSize = selectedPhotos.reduce((size, item) => size + item.size, 0);
  const hiddenCount = selected.size - pageItems.filter(item => selected.has(item.path)).length;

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
    const rejectedPhotos = new Map(rejected);
    const previousOutcomes = new Map(outcomes);
    try {
      for (const item of photos) {
        if (next.has(item.path)) continue;
        previousOutcomes.delete(item.path);
        rejectedPhotos.delete(item.path);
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
          rejectedPhotos.set(item.path, errorMessage(error));
        }
      }
      setSelected(next);
      setRejected(rejectedPhotos);
      setOutcomes(previousOutcomes);
    } finally {
      if (current()) setReviewing(false);
    }
  }

  return (
    <section className="media-library media-cleanup" data-optimize={optimize || undefined}>
      <TaskHeader title={t(optimize ? '照片优化' : '清理未引用图片')} scope={t('图片工具')}>
        <Action ref={scan} tone={optimize && result ? 'secondary' : 'primary'} busy={busy} disabled={busy} onClick={analyze}>{t(optimize ? '扫描照片' : '分析图片引用')}</Action>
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
            <p>{t('扫描结果可能包含正在使用的图片。选中后可预览，替换会影响所有引用。')}</p>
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
      ) : <p>{t('检查站点内容、配置、友链和本机草稿。请确认外部链接、自定义代码、其他标签页或设备的草稿未使用所选图片。')}</p>}
      {problem && <ErrorNotice source="MediaCleanup" message={problem} />}
      <MediaChangeHistory summaryRef={historySummary} changes={changes} optimize={optimize} />
      {!!rejected.size && <details className="media-rejected" open={rejected.size === 1}>
        <summary>{t(optimize ? '未选中 {count} 张图片，原图已保留' : '查看未删除的 {count} 张图片', { count: rejected.size })}</summary>
        <ul>{[...rejected].map(([path, reason]) =>
          <li key={path}><strong>{path}</strong> {t(reason)}</li>
        )}</ul>
      </details>}
      {progress > 0 && <p role="status">{t('正在压缩 {current}/{total}', { current: progress, total: selected.size })}</p>}
      {notice && <Toast inline severity={severity} persistent={severity !== 'success'}>{t(notice)}</Toast>}
      {stale.size > 0 && <Action ref={rescan} disabled={busy} onClick={analyze}>{t('照片已变化，重新扫描照片')}</Action>}
      {result && <>
        {result.truncated && <Toast inline severity="info">{t('媒体库过大，仅显示部分扫描结果。')}</Toast>}
        {(allItems.length > 0 || search) && (
          <SearchField
            id={searchId}
            label={t('搜索文件名、目录或图片格式')}
            value={search}
            onChange={value => {
              setSearch(value);
              setPage(1);
            }}
          />
        )}
        {hiddenCount > 0 && (
          <details className="media-rejected">
            <summary>{t('查看全部已选图片（{count}）', { count: selectedPhotos.length })}</summary>
            {optimize && <p>{t('已选图片可能仍在使用。替换原图会影响引用它的所有页面。')}</p>}
            <ul>{selectedPhotos.map(item => <li key={item.path}>{item.path} ({formatBytes(item.size)})</li>)}</ul>
          </details>
        )}
        <div className="photo-toolbar">
          <p role="status">
            {terms.length ? t('找到 {count} 项', { count: filteredItems.length }) :
              t(optimize ? '共 {count} 张图片' : '可预览图片中有 {count} 张未发现引用', { count: allItems.length })}
            {terms.length > 0 && !filteredItems.length && <span> {t('试试其他关键词或文件夹。')}</span>}
            {hiddenCount > 0 && <span> {t('已选图片中有 {hidden} 张不在本页。', { hidden: hiddenCount })}</span>}
            {optimize && selected.size > 0 && (
              <span className="muted">{t('已选图片共 {size}', { size: formatBytes(selectedSize) })}</span>
            )}
          </p>
          {allItems.length > 0 && (result.canEdit ? (
            <div className="row">
              {hiddenCount > 0 && (
                <Action disabled={busy} onClick={() => {
                  void selectPhotos(allItems, false);
                  document.getElementById(searchId)?.focus();
                }}>
                  {t('取消全部选择')}
                </Action>
              )}
              <Action disabled={working || !available.length} aria-disabled={reviewing || undefined} onClick={() => void selectPhotos(available, !pageSelected)}>
                {t(pageSelected ? '取消本页全选' : '全选本页')}
              </Action>
              {optimize && (
                <Action disabled={busy || !selected.size} onClick={() => setPreviewIndex(0)}>{t('压缩预览')}</Action>
              )}
              <Action tone={optimize ? 'primary' : 'danger'} disabled={!selected.size} aria-disabled={busy || undefined}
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
              {stale.has(item.path) && !rejected.has(item.path) && <small>{t('照片已变化，请重新检查')}</small>}
              {rejected.has(item.path) && <small>{t(rejected.get(item.path))}</small>}
              {!stale.has(item.path) && outcomes.has(item.path) && <small>{t(outcomes.get(item.path))}</small>}
            </label>
          ))}
        </div>
        {filteredItems.length > 10 && (
          <LibraryPagination
            page={currentPage}
            pageSize={pageSize}
            total={filteredItems.length}
            onPage={setPage}
            onPageSize={size => {
              setPageSize(size);
              setPage(1);
            }}
          />
        )}
      </>}
      {preview && previewIndex !== undefined && (
        <Modal className="media-details" labelledBy="compression-preview-title" initialFocus=".media-details-close"
          onCancel={() => setPreviewIndex(undefined)} dismissOnBackdrop>
          <div className="media-details-panel">
            <header className="card-heading">
              <h2 id="compression-preview-title">{t('压缩预览')}</h2>
              <Action className="media-details-close" tone="quiet" onClick={() => setPreviewIndex(undefined)}>{t('关闭')}</Action>
            </header>
            {selectedPhotos.length > 1 && (
              <div className="row">
                <Action disabled={!previewIndex} onClick={() => setPreviewIndex(previewIndex - 1)}>{t('上一张')}</Action>
                <span aria-live="polite">{previewIndex + 1} / {selectedPhotos.length}</span>
                <Action disabled={previewIndex + 1 === selectedPhotos.length}
                  onClick={() => setPreviewIndex(previewIndex + 1)}>{t('下一张')}</Action>
              </div>
            )}
            <CompressionPreview key={preview.path} item={preview}
              fingerprint={fingerprints.current.get(preview.path)} quality={quality} />
          </div>
        </Modal>
      )}
      {prompt}
    </section>
  );
}

function CompressionPreview({ item, fingerprint, quality }: {
  item: MediaItem;
  fingerprint?: string;
  quality?: number;
}) {
  const t = useTranslation();
  const [preview, setPreview] = useState<{ size: number; url?: string; losslessFallback: boolean }>();
  const [problem, setProblem] = useState<Message>('');
  const [original, setOriginal] = useState(false);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await api<NonNullable<typeof preview>>('/media/optimize/review', 'POST', {
          path: item.path, size: item.size, fingerprint, quality, preview: true,
        }, controller.signal);
        if (controller.signal.aborted) return;
        if (response.size) setPreview(response);
        else setProblem('暂时无法预览');
      } catch (error) {
        if (!controller.signal.aborted) setProblem(errorMessage(error));
      }
    }
    void load();
    return () => controller.abort();
  }, [item.path, item.size, fingerprint, quality]);

  return (
    <div className="media-details-meta">
      <strong dir="auto">{item.path}</strong>
      <p>{quality ? t('有损压缩，画质 {quality}/100', { quality }) : t('无损压缩')}{' '}{t('仅预览，不会替换原图。')}</p>
      {problem ? <ErrorNotice source="MediaCleanup" message={problem} /> : !preview
        ? <p role="status">{t('正在生成压缩预览…')}</p>
        : (
          <>
            <div className="row">
              <Action tone={original || !preview.url ? 'primary' : 'secondary'}
                aria-pressed={original || !preview.url} onClick={() => setOriginal(true)}>
                {t('原图')} {formatBytes(item.size)}
              </Action>
              {preview.url && (
                <Action tone={!original ? 'primary' : 'secondary'} aria-pressed={!original} onClick={() => setOriginal(false)}>
                  {t('压缩后')} {formatBytes(preview.size)}
                </Action>
              )}
              <Action tone="quiet" onClick={() => setZoom(!zoom)}>{t(zoom ? '适应窗口' : '查看原尺寸')}</Action>
            </div>
            <p role="status">{preview.url
              ? t(preview.losslessFallback ? '改用无损压缩，节省 {size}' : '节省 {size}', { size: formatBytes(item.size - preview.size) })
              : t('已是较小版本，保留原图')}</p>
            <div className={zoom ? 'media-original-size' : undefined} tabIndex={zoom ? 0 : undefined}>
              <div hidden={!original && !!preview.url}>
                <MediaPreviewImage item={item} version={media.version} onError={() => setProblem('暂时无法预览')} />
              </div>
              {preview.url && <div hidden={original}>
                <img src={preview.url} alt={t('压缩后') + ' ' + item.name} onError={() => setProblem('暂时无法预览')} />
              </div>}
            </div>
          </>
        )}
    </div>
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
