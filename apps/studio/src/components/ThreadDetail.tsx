import { referenceArticles } from '../library-query';
import { PageActions } from '../navigation-refresh';
import { Action } from './design/Controls';
import { Glass } from './glass/glass';
import { ContentStatus, StatusBadge } from './design/StatusBadge';
import { publicationDateLabel } from '../../shared/form-fields';
import { ErrorNotice } from './ErrorNotice';
import { markdownPreview, useMarkdownPreview } from '../markdown-preview';
import { stringValues, taxonomyChoices } from '../../shared/choices';
import { translationLocation } from '../../shared/translation';
import type { Article, ArticleSummary, ContentLanguages, Settings } from '../../shared/types';
import { api, authenticationEpoch, errorMessage } from '../api';
import { topicOptions } from '../content-model';
import { choiceLabels } from '../library-query';
import { matchingTopics, topicIdentifier } from '../topic-selection';
import { languageName, locale, useTranslation, type Message } from '../i18n';
import {
  commentNotice,
  isPublishedContent,
  metadataValue,
  threadReferences,
  publicContentUrl,
} from '../thread-detail';
import '../thread-detail.css';
import { classes } from '../ui';
import { useState, useRef, useEffect, useImperativeHandle, Fragment } from 'react';
import LocalizedContentContext from './LocalizedContentContext';
import Modal from './Modal';
import DeleteContentDialog from './DeleteContentDialog';
import Icon from './Icon';
import LoadingState from './LoadingState';
type Props = {
  path: string;
  siteUrl?: string;
  hasBrowserBackup?: boolean;
  onEdit?(path: string): void;
  onOpen?(path: string): void;
  onDeleted?(paths: string[]): void;
  ref?: React.Ref<unknown>;
};
export default function ThreadDetail(props: Props) {
  const t = useTranslation();
  const alive = useRef(true);
  const [document, setDocument] = useState<Article>(),
    [items, setItems] = useState<ArticleSummary[]>([]),
    [languages, setLanguages] = useState<ContentLanguages>();
  const [loading, setLoading] = useState(true),
    [error, setError] = useState<Message>(''),
    [managingLanguages, setManagingLanguages] = useState(false),
    [deleting, setDeleting] = useState(false),
    [busy, setBusy] = useState(false);
  // Navigation can run in the same callback as onWorking(false), before React commits.
  const busyRef = useRef(false);
  function reportWorking(working: boolean) {
    busyRef.current = working;
    setBusy(working);
  }
  const [tagLabels, setTagLabels] = useState(new Map<string, string>());
  const [staleLinks, setStaleLinks] = useState(false);
  const summary = items.find((item) => item.path === props.path);
  const language =
    summary?.lang ||
    (languages ? translationLocation(props.path, languages.defaultLanguage, languages).sourceLanguage : '');
  const versions = items.filter(
    (item) => item.kind === 'thread' && item.translationKey === summary?.translationKey && !item.error,
  );
  const meta = (path: string) => (document ? metadataValue(document.metadata, path) : undefined);
  const topics = topicOptions(items, language).filter((item) =>
    stringValues(meta('extra.topics')).includes(item.id || ''),
  );
  const tags = stringValues(meta('taxonomies.tags')).map((tag) => tagLabels.get(tag) || tag);
  const articles = referenceArticles(items, language, languages?.defaultLanguage);
  const references = threadReferences(
    meta('extra.references'),
    items,
    language,
    languages?.defaultLanguage || language,
    languages?.timezone,
    languages?.languages,
  );
  // A translator can remove or publish a version while this read-only tab is hidden.
  // Only refresh the linked records so the reader keeps their position.
  const hasLinks = references.some(reference => reference.kind === 'internal') || stringValues(meta('extra.topics')).length > 0;
  useEffect(() => {
    if (!hasLinks || loading || error || busy || deleting || managingLanguages) return;
    let sequence = 0;
    async function refreshLinks() {
      const request = ++sequence;
      if (window.document.hidden) return;
      try {
        const content = await api<ArticleSummary[]>('/content?refresh=1');
        if (request !== sequence) return;
        setItems(content);
        setStaleLinks(false);
      } catch {
        if (request === sequence) setStaleLinks(true);
      }
    }
    window.document.addEventListener('visibilitychange', refreshLinks);
    return () => {
      sequence++;
      window.document.removeEventListener('visibilitychange', refreshLinks);
    };
  }, [hasLinks, loading, error, busy, deleting, managingLanguages]);
  function referenceStatus(path?: string) {
    if (!path) return null;
    const item = items.find(candidate => candidate.path === path);
    if (!item || isPublishedContent(item, Date.now(), languages?.timezone)) return null;
    return <ContentStatus item={item} timeZone={languages?.timezone} />;
  }
  const publicUrl = isPublishedContent(summary, Date.now(), languages?.timezone)
    ? publicContentUrl(summary?.publicPath, props.siteUrl)
    : undefined;
  const hasShortcode = /\{%|\{\{/.test(document?.body || '');
  const preview = markdownPreview(document?.body || '', props.path, {
    items,
    publicPath: summary?.publicPath,
    siteUrl: props.siteUrl,
    timeZone: languages?.timezone,
  });
  const previewRef = useMarkdownPreview(preview);
  function date(value: string | undefined) {
    return publicationDateLabel(value, locale.value, languages?.timezone);
  }
  async function load(refresh = false) {
    setLoading(true);
    setError('');
    try {
      const [doc, content, config] = await Promise.all([
        api<Article>(`/document?path=${encodeURIComponent(props.path)}`),
        api<ArticleSummary[]>('/content' + (refresh ? '?refresh=1' : '')),
        api<ContentLanguages>('/content-languages'),
      ]);
      if (!alive.current) return;
      setDocument(doc);
      setItems(content);
      setStaleLinks(false);
      setLanguages(config);
      try {
        const settings = await api<Settings>(
          `/settings/taxonomies?language=${encodeURIComponent(content.find((item) => item.path === props.path)?.lang || translationLocation(props.path, config.defaultLanguage, config).sourceLanguage)}`,
        );
        if (alive.current) setTagLabels(choiceLabels(taxonomyChoices(settings.values['post.tags'], [])));
      } catch {
        /* Stored IDs remain useful when the label dictionary is unavailable. */
      }
    } catch (e) {
      if (alive.current) setError(errorMessage(e));
    } finally {
      if (alive.current) setLoading(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, []);
  useImperativeHandle(props.ref, () => ({
    flush: () => {},
    isBusy: () => busyRef.current,
    refreshing: () => loading,
    refresh: () => {
      if (!loading && !busyRef.current) void load(true);
    },
  }), [busy, loading]);
  return (
    <section className="thread-detail-page">
      <div className="page-heading">
        <div>
          <h1>{String(meta('title') || '').trim() || t('动态')}</h1>
        </div>
        {document && !loading && !error ? (
          <PageActions>
            <div className="row detail-actions">
              {publicUrl ? (
                <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="secondary" aria-label={t('查看网站')}>
                  <Icon name="external" size={16} />
                  <span>{t('查看网站')}</span>
                </a>
              ) : null}
              <Action tone="primary"
                disabled={busy}
                aria-label={t('编辑动态')}
                className="primary"
                onClick={() => {
                  props.onEdit?.(props.path);
                }}
              >
                <Icon name="pen" size={16} />
                <span>{t('编辑动态')}</span>
              </Action>
            </div>
          </PageActions>
        ) : null}
      </div>
      {loading ? (
        <LoadingState label="正在载入文稿…" layout="detail" />
      ) : error ? (
        <ErrorNotice source="ThreadDetail" message={error}>
          {' '}
          <Action tone="quiet"
            className="text-button"
            onClick={() => {
              load(true);
            }}
          >
            {t('重试')}
          </Action>
        </ErrorNotice>
      ) : document ? (
        <Fragment>
          <nav aria-label={t('语言版本')} className="detail-language-tabs">
            <span className="muted small">{t('语言版本')}</span>
            {versions.map((version) => (
              <button
                key={version.path}
                aria-current={version.path === props.path ? 'page' : undefined}
                disabled={busy}
                className={classes({
                  active: version.path === props.path,
                })}
                onClick={() => {
                  version.path !== props.path && props.onOpen?.(version.path);
                }}
              >
                {languageName(version.lang)}
                {!isPublishedContent(version, Date.now(), languages?.timezone) &&
                  <ContentStatus item={version} timeZone={languages?.timezone} />}
              </button>
            ))}
            {languages ? (
              <Action tone="quiet"
                disabled={busy}
                className="text-button"
                aria-haspopup="dialog"
                onClick={() => {
                  setManagingLanguages(true);
                }}
              >
                {t('管理语言版本')}
                <Icon name="plus" size={14} />
              </Action>
            ) : null}
          </nav>
          <div className="thread-detail-layout">
            <Glass asChild intensity="strong">
              <article className="card thread-reading-card">
                <header className="thread-reading-header">
                  <span className="detail-thread-icon">
                    <Icon name="pen" />
                  </span>
                  <div>
                    <time>{date(summary?.date)}</time>
                    {props.hasBrowserBackup && <strong className="small">{t('有浏览器备份')}</strong>}
                  </div>
                  {summary && <ContentStatus item={summary} timeZone={languages?.timezone} />}
                </header>
                {hasShortcode ? (
                  <p className="notice small">
                    {t('这里只预览 Markdown；shortcode 和主题页面请在 Astro 网站预览中查看。')}
                  </p>
                ) : null}
                {document.body.trim() ? (
                  <div
                    ref={previewRef}
                    dangerouslySetInnerHTML={{
                      __html: preview,
                    }}
                    className="markdown-preview thread-reading-body"
                  />
                ) : (
                  <p className="muted thread-reading-body">{t('这条动态没有正文。')}</p>
                )}
                {staleLinks && <p role="status" className="notice">
                  {t('未能更新引用和话题。下方显示的是上次读取的内容，请刷新后核对。')}
                </p>}
                {references.length ? (
                  <section aria-label={t('引用文章')} className="thread-detail-references">
                    <h3>
                      {t('引用文章')} <span>{references.length}</span>
                    </h3>
                    {references.map((reference, index) => (
                      <div key={index} className="detail-reference">
                        <span className="detail-reference-icon">
                          <Icon name={reference.kind === 'internal' ? 'file' : 'link'} size={18} />
                        </span>
                        <div>
                          <small>
                            {t(reference.kind === 'internal' ? '本站文章' : '外部文章')}
                            {reference.language ? (
                              <Fragment> {languageName(reference.language)}</Fragment>
                            ) : null}
                            {referenceStatus(reference.path)}
                          </small>
                          {reference.path ? (
                            <Action tone="quiet"
                              data-return-path={reference.path}
                              disabled={busy}
                              className="text-button"
                              onClick={() => {
                                reference.path && props.onEdit?.(reference.path);
                              }}
                            >
                              {articles.find(item => item.path === reference.path)?.label || reference.title}
                              <Icon name="external" size={14} />
                            </Action>
                          ) : reference.href ? (
                            <a href={reference.href} target="_blank" rel="noopener noreferrer">
                              {reference.title}
                              <Icon name="external" size={14} />
                            </a>
                          ) : (
                            <strong>{reference.title}</strong>
                          )}
                          {reference.missing ? (
                            <small>{t('引用内容暂不可用，请在编辑器中检查。')}</small>
                          ) : null}
                          {reference.publicationNote && <small>{t(reference.publicationNote)}</small>}
                        </div>
                      </div>
                    ))}
                  </section>
                ) : null}
                {tags.length || topics.length ? (
                  <footer className="thread-reading-footer">
                    {tags.length ? (
                      <div aria-label={t('标签')} className="detail-tags">
                        {tags.map((tag) => (
                          <span key={tag}>
                            {'# '}
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {topics.length ? (
                      <div className="detail-topics">
                        <span className="muted small">{t('关联话题')}</span>
                        {topics.map((topic) => (
                          <Action tone="quiet"
                            key={topic.path}
                            data-return-path={topic.path}
                            disabled={busy}
                            className="text-button"
                            onClick={() => {
                              props.onEdit?.(topic.path);
                            }}
                          >
                            {topic.title}
                            {topic.id && matchingTopics(items, topic.title, topic.lang).length > 1
                              ? ' (' + topicIdentifier(topic.id, items) + ')' : null}
                            {topic.lang !== language ? <span> {languageName(topic.lang)}</span> : null}
                          </Action>
                        ))}
                      </div>
                    ) : null}
                  </footer>
                ) : null}
              </article>
            </Glass>
            <Glass asChild intensity="strong">
              <aside className="thread-detail-aside">
                <section className="detail-properties">
                  <h2>{t('发布信息')}</h2>
                  <dl>
                    <div>
                      <dt>{t('内容语言')}</dt>
                      <dd>{languageName(language)}</dd>
                    </div>
                    <div>
                      <dt>{t(summary?.draft ? '草稿日期' : '发布时间')}</dt>
                      <dd>{date(summary?.date)}</dd>
                    </div>
                    {summary?.updated ? (
                      <div>
                        <dt>{t('更新时间')}</dt>
                        <dd>{date(summary.updated)}</dd>
                      </div>
                    ) : null}
                    <div>
                      <dt>{t('评论')}</dt>
                      <dd>{t(meta('extra.disable_comment') ? '已关闭'
                        : commentNotice(languages, language) ?? '已开启')}</dd>
                    </div>
                    {meta('extra.ai_translation') ? (
                      <div>
                        <dt>{t('AI 翻译')}</dt>
                        <dd>
                          <StatusBadge
                            status={meta('extra.translation_reviewed') ? '已校对' : '未校对'}
                          />
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </section>
                <div className="detail-delete">
                  <Action
                    tone="quiet"
                    icon="trash"
                    disabled={busy}
                    className="text-button danger"
                    onClick={() => setDeleting(true)}
                  >
                    {t('删除')}
                  </Action>
                </div>
              </aside>
            </Glass>
          </div>
        </Fragment>
      ) : null}
      {managingLanguages && document && (
        <Modal
          className="creation-modal thread-languages"
          label={t('管理语言版本')}
          preventCancel={busy}
          onCancel={() => {
            setManagingLanguages(false);
          }}
        >
          <header className="row">
            <h2>{t('管理语言版本')}</h2>
            <button
              type="button"
              aria-label={t('关闭')}
              disabled={busy}
              onClick={() => {
                setManagingLanguages(false);
              }}
            >
              <Icon name="close" size={20} />
            </button>
          </header>
          <LocalizedContentContext
            key={authenticationEpoch.value}
            kind="thread"
            path={props.path}
            revision={document.revision}
            dirty={false}
            busy={busy}
            manageVersions
            onWorking={reportWorking}
            onOpen={(path) => {
              setManagingLanguages(false);
              if (versions.some((version) => version.path === path)) props.onOpen?.(path);
              else props.onEdit?.(path);
            }}
          />
        </Modal>
      )}
      {deleting && document ? (
        <DeleteContentDialog
          path={props.path}
          title={summary?.title || t('无标题动态')}
          revision={document.revision}
          onClose={() => {
            setDeleting(false);
          }}
          onWorking={reportWorking}
          onDeleted={($event) => {
            props.onDeleted?.($event);
          }}
        />
      ) : null}
    </section>
  );
}
