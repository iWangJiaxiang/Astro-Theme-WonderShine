import { Action } from './design/Controls';
import { ErrorNotice } from './ErrorNotice';
import { translationLocation } from '../../shared/translation';
import { isSection } from '../../shared/library';
import { isDeepStrictEqual } from '../../core/portable';
import { recommendationUsage, type RecommendationUsage } from '../recommendations';
import type { Article, ArticleSummary, ContentLanguages, DocumentVersion } from '../../shared/types';
import { api, ApiError, errorMessage, session } from '../api';
import { contentLabel } from '../content-model';
import { documentOwner, saveContext } from '../save-preferences';
import { forgetPublication } from '../publication';
import { forgetDeletedContent } from '../deleted-content';
import { languageName, useTranslation, type Message } from '../i18n';
import Modal from './Modal';
import { useState, useRef, useEffect, useId, Fragment } from 'react';
import './delete-content.css';
type Props = {
  path: string;
  title?: string;
  revision?: string | null;
  unsaved?: boolean;
  onDeleted?(paths: string[]): void;
  onClose?(): void;
  onWorking?(value: boolean): void;
};
export default function DeleteContentDialog(props: Props) {
  const t = useTranslation();
  const alive = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const [loading, setLoading] = useState(true),
    [deleting, setDeleting] = useState(false),
    [error, setError] = useState<Message>(''),
    [blocked, setBlocked] = useState(false);
  const [language, setLanguage] = useState(''),
    [loadedTitle, setLoadedTitle] = useState(''),
    [revision, setRevision] = useState<string | null>(null);
  const [allLanguages, setAllLanguages] = useState(false),
    [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [sources, setSources] = useState<ArticleSummary[]>([]);
  const [review, setReview] = useState<{
    translations: ArticleSummary[];
    languages: ContentLanguages;
    recommendations: RecommendationUsage[];
  } | null>(null);
  const [hasAnotherLanguage, setHasAnotherLanguage] = useState(false);
  const path = props.path,
    expectedRevision = props.revision;
  const [threadOwner] = useState(() => saveContext.value.threadOwner);
  const [deletionIdentity] = useState(() => session.value?.identity);
  const [draftOwner] = useState(() => deletionIdentity && documentOwner(deletionIdentity));
  const title = props.title?.trim() || loadedTitle || t('未命名内容');
  const busy = loading || deleting;
  const scopeLocked = busy || blocked;
  const removesReferencedContent = sources.length > 0 && (allLanguages || !hasAnotherLanguage);
  const inScope = (pick: RecommendationUsage) => allLanguages || pick.source === path || pick.translation === path;
  const affectedPicks = review?.recommendations.filter(inScope) ?? [];
  const removesSource = allLanguages || affectedPicks.some(pick => pick.source === path);
  const removesTranslation = !allLanguages && affectedPicks.some(pick => pick.source !== path);
  const cannotDelete = scopeLocked || !revision || removesReferencedContent || (allLanguages && !versions.length);
  async function load() {
    setLoading(true);
    setError('');
    setBlocked(false);
    props.onWorking?.(true);
    try {
      const canHaveReferences = /^content\/(articles|collections|topics|threads)\//.test(path);
      const [document, languages, items] = await Promise.all([
        api<Article>(`/document?path=${encodeURIComponent(path)}`),
        api<ContentLanguages>('/content-languages'),
        canHaveReferences ? api<ArticleSummary[]>('/content?refresh=1') : [],
      ]);
      if (!alive.current) return;
      const location = translationLocation(path, languages.defaultLanguage, languages);
      setLanguage(location.sourceLanguage);
      const translations = items.filter(item => item.path === path || item.translationKey === location.translationKey);
      if (translations.length && !isSection({ path })) {
        const recommendations = await recommendationUsage(translations, languages);
        if (!alive.current) return;
        setReview({ translations, languages, recommendations });
      }
      // The repository rechecks these associations under the write lock on deletion.
      const target = items.find(item => item.path === path);
      setHasAnotherLanguage(translations.some(item => item.path !== path));
      setSources(items.filter(item => {
        if (item.translationKey === location.translationKey) return false;
        if (target?.kind === 'topic' && target.id) return item.topics?.includes(target.id);
        return item.references?.some(reference =>
          reference.kind === 'internal' && `content/${reference.path}` === location.translationKey);
      }));
      setLoadedTitle(contentLabel(document.body, document.metadata.title));
      // A caller's revision represents what the user edited. Never silently advance it.
      const initialRevision = expectedRevision === undefined ? document.revision : expectedRevision;
      setRevision(initialRevision);
      if (!initialRevision || initialRevision !== document.revision) {
        setBlocked(true);
        setError('内容版本已变化，请关闭此窗口，重新打开内容检查后再删除。');
      }
    } catch (cause) {
      if (alive.current) {
        setError(errorMessage(cause));
        setBlocked(true);
      }
    } finally {
      if (alive.current) {
        setLoading(false);
        props.onWorking?.(false);
      }
    }
  }
  async function selectScope(all: boolean) {
    if (scopeLocked || all === allLanguages) return;
    setAllLanguages(all);
    setError('');
    if (!all) return;
    setVersions([]);
    setLoading(true);
    props.onWorking?.(true);
    try {
      const result = await api<DocumentVersion[]>(`/document/versions?path=${encodeURIComponent(path)}`);
      if (!alive.current) return;
      if (result.find((version) => version.path === path)?.revision !== revision) {
        setBlocked(true);
        setError('语言版本已变化，请重新打开删除窗口。');
      } else {
        setVersions(result);
      }
    } catch (cause) {
      if (alive.current) setError(errorMessage(cause));
    } finally {
      if (alive.current) {
        setLoading(false);
        props.onWorking?.(false);
      }
    }
  }
  function close() {
    if (deleting) return;
    props.onClose?.();
  }
  async function remove() {
    if (cannotDelete || !revision) return;
    // During deletion every action is disabled, including the focused submit button.
    heading.current?.focus({ preventScroll: true });
    setDeleting(true);
    setError('');
    props.onWorking?.(true);
    try {
      if (review) {
        const latest = await recommendationUsage(review.translations, review.languages);
        if (!alive.current) return;
        if (!isDeepStrictEqual(latest.filter(inScope), affectedPicks)) {
          setBlocked(true);
          setError('推荐设置已变化，请重新打开删除窗口核对。');
          return;
        }
      }
      const paths = allLanguages ? versions.map((version) => version.path) : [path];
      if (allLanguages) {
        const revisions = Object.fromEntries(versions.map((version) => [version.path, version.revision]));
        await api('/document/versions', 'DELETE', {
          path,
          revisions,
        });
      } else {
        await api('/document', 'DELETE', {
          path,
          revision: revision,
        });
      }
      forgetPublication(threadOwner, paths);
      try {
        if (deletionIdentity) {
          for (const removed of paths) forgetDeletedContent(localStorage, deletionIdentity, removed, threadOwner, draftOwner);
        }
      } catch {
        /* localStorage itself can be inaccessible. */
      }
      if (alive.current) props.onDeleted?.(paths);
    } catch (cause) {
      if (!alive.current) return;
      setError(errorMessage(cause));
      // Retrying a conflict must not fetch a new revision and delete unseen changes.
      if (cause instanceof ApiError && (cause.status === 409 || cause.status === 404)) setBlocked(true);
    } finally {
      if (alive.current) {
        setDeleting(false);
        props.onWorking?.(false);
      }
    }
  }
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
      props.onWorking?.(false);
    };
  }, []);
  return (
    <Modal
      labelledBy={`${id}-title`}
      describedBy={`${id}-target ${id}-scope` + (affectedPicks.length ? ` ${id}-recommendations` : '')}
      busy={busy}
      initialFocus="h2"
      className="delete-content-dialog"
      onCancel={close}
      dismissOnBackdrop
    >
      <form
        className="delete-content-panel"
        onSubmit={($event) => {
          $event.preventDefault();
          remove();
        }}
      >
        <div className="delete-content-body">
          <h2 ref={heading} id={`${id}-title`} tabIndex={-1}>
            {t('删除内容')}
          </h2>
          <p id={`${id}-target`} className="delete-content-target">
            {title}
          </p>
          <label className="field delete-content-scope">
            <span>{t('删除范围')}</span>
            {/* Lock the options while checking versions so the native select keeps keyboard focus. */}
            <select
              value={allLanguages ? 'all' : 'current'}
              disabled={!revision || deleting}
              aria-disabled={scopeLocked}
              onChange={(event) => void selectScope(event.currentTarget.value === 'all')}
            >
              <option value="current" disabled={scopeLocked}>{t('当前语言版本')}</option>
              <option value="all" disabled={scopeLocked}>{t('全部语言版本')}</option>
            </select>
          </label>
          {affectedPicks.length > 0 && (
            <div className="delete-content-recommendations" id={`${id}-recommendations`} role="status">
              <strong>{t(removesSource && removesTranslation
                ? '删除后，以下推荐将缺少原文件或译文'
                : removesSource ? '删除后，以下推荐将找不到原文件' : '删除后，以下推荐将缺少译文')}</strong>
              <ul>
                {affectedPicks.map(pick => (
                  <li key={`${pick.section}-${pick.language}-${pick.position}`}>
                    {t(pick.section)} {pick.position && t('第 {count} 篇', { count: pick.position })} / {languageName(pick.language)}
                    {pick.inheritedFrom && <> ({t('继承自 {language}', { language: languageName(pick.inheritedFrom) })})</>}
                  </li>
                ))}
              </ul>
              <p>{t('推荐设置会保留。可先取消，到对应设置移除或更换推荐。')}</p>
            </div>
          )}
          {sources.length > 0 && (
            <div className="delete-content-usage" role="status">
              <strong>{t('有 {count} 条内容引用或关联了它', { count: sources.length })}</strong>
              <p>{t(removesReferencedContent
                ? '删除最后一个语言版本前，请先解除以下关联。'
                : '只删除当前语言后，读者可能看到其他语言版本，或看不到对应的引用或话题。')}</p>
              <ul>
                {sources.map(source => (
                  <li key={source.path}>
                    {source.title} {source.lang && languageName(source.lang)}
                    <div className="delete-content-path">{source.path}</div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p id={`${id}-scope`}>
            {t(
              allLanguages
                ? '删除以下所有语言的内容文件，图片等资源会保留。网站将在下次构建与部署后更新。'
                : '只删除当前语言的内容文件，其他语言版本和图片等资源会保留。网站将在下次构建与部署后更新。',
            )}
            {' '}{t('删除后无法在这里撤销。如需副本，请先取消并在「使用指南 → 预览与备份」导出文稿。恢复时可在那里试读备份，复制正文并按原属性重建草稿。')}
          </p>
          <dl className="delete-content-details">
            {(allLanguages
              ? versions
              : [
                  {
                    language: language,
                    path,
                  },
                ]
            ).map((version) => (
              <Fragment key={version.path}>
                <dt>{languageName(version.language) || t('正在读取…')}</dt>
                <dd className="delete-content-path">{version.path}</dd>
              </Fragment>
            ))}
          </dl>
          {props.unsaved ? (
            <p className="notice">{t('当前编辑器有未保存的更改，删除后这些更改和本地草稿备份也会丢弃。')}</p>
          ) : null}
          {loading ? (
            <p role="status" className="muted">
              {t('正在检查内容版本…')}
            </p>
          ) : null}
          {error ? <ErrorNotice source="DeleteContentDialog" message={error} /> : null}
          {blocked && revision ? (
            <p className="muted small">{t('请关闭此窗口，检查内容或解除引用后再试。')}</p>
          ) : null}
        </div>
        <div className="delete-content-actions">
          <Action
            type="button"
            disabled={deleting}
            className="secondary"
            onClick={() => {
              close();
            }}
          >
            {t('取消')}
          </Action>
          <Action tone="danger"
            type="submit"
            disabled={cannotDelete}
            className="delete-content-confirm"
          >
            {t(deleting ? '正在删除…' : allLanguages ? '确认删除全部语言' : '确认删除当前语言')}
          </Action>
        </div>
      </form>
    </Modal>
  );
}
