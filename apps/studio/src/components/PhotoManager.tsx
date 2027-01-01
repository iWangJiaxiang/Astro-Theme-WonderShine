import { useContext, useEffect, useId, useState } from 'react';
import { equipmentImageDirectory, mediaChanged, type MediaItem, type MediaMode } from '../../shared/media';
import type { MediaReview } from '../../shared/publication';
import { api, apiTransportGeneration, errorMessage, identityEpoch } from '../api';
import { useTranslation, type Message } from '../i18n';
import { fieldValidation, formContext } from '../form-context';
import { invalidateMediaListing, loadMedia, useNewArticleTarget } from '../media-store';
import { Action } from './design/Controls';
import { ErrorNotice } from './ErrorNotice';
import { mediaFolderError, uploadDestinations } from './MediaUpload';
import Modal from './Modal';
import SelectionField from './SelectionField';

type Props = {
  item: MediaItem;
  mode: MediaMode;
  documentPath: string;
  current: boolean;
  copyDirectory?: string;
  organizeOnly?: boolean;
  onClose(): void;
  onComplete(item?: MediaItem): void;
};

export default function PhotoManager(props: Props) {
  const t = useTranslation();
  const title = useId();
  const { path, directory } = props.item;
  const form = useContext(formContext);
  const editingEntry = useContext(fieldValidation)?.editingEntry;
  const [action, setAction] = useState(props.copyDirectory ? 'copy' : 'move');
  const [folder, setFolder] = useState(props.copyDirectory || directory);
  const [custom, setCustom] = useState(props.mode === 'equipment' ? equipmentImageDirectory + '/' : 'public/');
  const [review, setReview] = useState<MediaReview>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Message>('');
  const owner = identityEpoch.value;
  const transport = apiTransportGeneration.value;
  const folders = uploadDestinations(props.mode === 'colocated' ? 'document' : props.mode, props.documentPath, t);
  const equipment = props.mode === 'equipment';
  if (!folders.some(option => option.value === directory)) folders.push({ value: directory, label: directory });
  folders.push({ value: 'custom', label: t('指定目录…') });
  const target = folder === 'custom' ? custom.trim().replace(/\/+$/, '') : folder;
  const deleting = action === 'delete';
  const article = useNewArticleTarget(deleting ? '' : target);
  const inUse = props.current || !!review?.references.length;
  const blocked = action !== 'copy' && inUse;
  const customRoot = equipment ? equipmentImageDirectory : 'public';
  const folderError = folder === 'custom' ? mediaFolderError(target, customRoot, t) : '';
  const invalid = !deleting && (!!article?.conflict || Boolean(folderError) || (action === 'move' && target === directory));
  function current() {
    return owner === identityEpoch.value && transport === apiTransportGeneration.value;
  }

  useEffect(() => {
    let active = true;
    setReview(undefined);
    async function inspect() {
      try {
        const { privateReferences } = await import('../media-references');
        if (!active || !current()) return;
        const result = await api<MediaReview>('/media/references', 'POST', { path, manage: true });
        if (!active || !current()) return;
        if (mediaChanged(props.item, result)) {
          setProblem('照片已变化，请刷新媒体库后重试。');
          return;
        }
        // A nested entry isn't in the form until Apply, and tab storage can be full.
        const drafts = privateReferences(path, [form?.values, editingEntry]);
        const references = [...new Set([...result.references, ...drafts])];
        setReview({ ...result, references });
        if (props.current || references.length) setAction('copy');
      } catch (error) {
        if (active) setProblem(errorMessage(error));
      }
    }
    void inspect();
    return () => { active = false; };
  }, [path, props.item.sourceVersion, owner, transport]);

  async function apply() {
    if (!review || blocked || invalid || busy) return;
    setBusy(true);
    setProblem('');
    try {
      const { privateReferences } = await import('../media-references');
      if (!current()) return;
      if (action !== 'copy' && privateReferences(path, [form?.values, editingEntry]).length) {
        setProblem('这张照片仍在使用，请先移除引用');
        return;
      }
      const result = await api<{ item?: MediaItem; refreshRequired?: boolean }>('/media/manage', 'POST', {
        action, directory: target, review, newArticlePath: article?.path,
      });
      if (!current()) return;
      invalidateMediaListing(action === 'copy' ? undefined : new Set([path]));
      await loadMedia(true);
      if (!current()) return;
      if (result.refreshRequired) {
        setProblem('已发送，本机内容待刷新');
        setReview(undefined);
        return;
      }
      props.onComplete(result.item);
    } catch (error) {
      if (current()) setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal className="creation-modal studio-prompt" labelledBy={title} busy={busy}
      onCancel={() => { if (!busy) props.onClose(); }}>
      <div className="modal photo-manager">
        <h2 id={title}>{t(props.copyDirectory ? '复制到当前文稿' : '管理图片')}</h2>
        <p>{path}</p>
        {!review && !problem && <p role="status">{t('正在检查引用…')}</p>}
        {review && <>
          {!props.copyDirectory && <SelectionField name="photo-action" label={t('操作')} value={action} disabled={busy}
            options={[
              { value: 'move', label: t('移动') },
              { value: 'copy', label: t('复制') },
              ...(props.organizeOnly ? [] : [{ value: 'delete', label: t('删除') }]),
            ]}
            onChange={value => { setAction(String(value)); setProblem(''); }} />}
          {inUse && <p>{t('图片正在使用，可以复制到其他位置。')}</p>}
          {blocked ? null : deleting ? (
            <p>{t('未发现站内引用。外部链接、其他标签页或设备的草稿可能仍在使用这张照片。')}</p>
          ) : <>
            {props.copyDirectory ? (
              <p>{t('副本将写入 {path}。取消插入不会删除副本。', { path: target })}</p>
            ) : <div className="upload-directory-control">
              <span aria-hidden="true">{t('目标目录')}</span>
              <SelectionField compact name="photo-directory" label={t('目标目录')} value={folder}
                options={folders} disabled={busy} onChange={value => setFolder(String(value))} />
            </div>}
            {folder === 'custom' && <label className="field">
              {t('目录路径')}
              <input aria-invalid={Boolean(folderError)} value={custom} disabled={busy} spellCheck={false} autoCapitalize="none"
                placeholder={customRoot + '/photos'}
                onChange={event => setCustom(event.currentTarget.value)} />
              <small className="muted" role="status">{folderError || t('保存图片时会自动创建目录。')}</small>
            </label>}
            <p className="muted">{t(action === 'move'
              ? '请选择其他目录。移动后旧链接将失效，同名文件会自动编号。'
              : '保留原图，同名文件会自动编号。')}</p>
          </>}
          {blocked ? null : props.organizeOnly ? (
            <p className="muted">
              {t(review.localOnly ? '确认后立即写入工作区。' : '确认后直接提交到远端。')}
            </p>
          ) : <p className="muted">{t(review.localOnly && deleting
            ? '只删除工作区中的文件。原图会单独备份，找回方法见「使用指南」的备份页。'
            : review.localOnly
            ? '更改会立即写入工作区，取消选图不会撤销。'
            : '更改会直接提交到远端，取消选图不会撤销。')}</p>}
        </>}
        {article?.conflict && <small className="danger" role="alert">{t(article.conflict)}</small>}
        {problem && <ErrorNotice source="PhotoManager" message={problem} />}
        <div className="row prompt-actions">
          <Action disabled={busy} onClick={props.onClose}>{t('取消')}</Action>
          <Action tone={deleting ? 'danger' : 'primary'} busy={busy}
            disabled={!review || busy || blocked || invalid} onClick={apply}>
            {t(deleting ? '确认删除' : action === 'move' ? '确认移动' : '确认复制')}
          </Action>
        </div>
      </div>
    </Modal>
  );
}
