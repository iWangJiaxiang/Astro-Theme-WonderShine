import { ContentStatus, StatusBadge } from './design/StatusBadge';
import { publicationDateLabel } from '../../shared/form-fields';
import { ContentGroupSummary } from './ContentGroup';
import { ErrorNotice } from './ErrorNotice';
import { markdownPreview } from '../markdown-preview';
import { stringValues, taxonomyChoices } from '../../shared/choices';
import { translationLocation } from '../../shared/translation';
import type { Article, ArticleSummary, ContentLanguages, Settings } from '../../shared/types';
import { api, errorMessage } from '../api';
import { topicOptions } from '../content-model';
import { languageName, locale, t, type Message } from '../i18n';
import {
  isPublishedContent,
  metadataValue,
  threadReferences,
  previewLink,
  publicContentUrl,
} from '../thread-detail';
import '../thread-detail.css';
import { classes, component, Fragment, type StudioComponent } from '../react-component';
import { computed, onBeforeUnmount, onMounted, ref } from '../reactivity';
import LocalizedContentContext from './LocalizedContentContext';
import Modal from './Modal';
import DeleteContentDialog from './DeleteContentDialog';
import Icon from './Icon';
import LoadingState from './LoadingState';
type Props = {
  path: string;
  siteUrl?: string;
};
type Events = {
  edit: [path: string];
  open: [path: string];
  deleted: [paths: string[]];
};
const ThreadDetail: StudioComponent<Props, Events> = component<Props, Events>(
  'ThreadDetail',
  (props, emit, expose) => {
    const document = ref<Article>(),
      items = ref<ArticleSummary[]>([]),
      languages = ref<ContentLanguages>();
    const loading = ref(true),
      error = ref<Message>(''),
      managingLanguages = ref(false),
      deleting = ref(false),
      busy = ref(false);
    const tagLabels = ref(new Map<string, string>());
    let alive = true;
    onBeforeUnmount(() => {
      alive = false;
    });
    const summary = computed(() => items.value.find((item) => item.path === props.path));
    const language = computed(
      () =>
        summary.value?.lang ||
        (languages.value
          ? translationLocation(props.path, languages.value.defaultLanguage, languages.value).sourceLanguage
          : ''),
    );
    const versions = computed(() =>
      items.value.filter(
        (item) =>
          item.kind === 'thread' && item.translationKey === summary.value?.translationKey && !item.error,
      ),
    );
    const meta = (path: string) =>
      document.value ? metadataValue(document.value.metadata, path) : undefined;
    const topics = computed(() =>
      topicOptions(items.value, language.value).filter((item) =>
        stringValues(meta('extra.topics')).includes(item.id || ''),
      ),
    );
    const tags = computed(() =>
      stringValues(meta('taxonomies.tags')).map((tag) => tagLabels.value.get(tag) || tag),
    );
    const references = computed(() =>
      threadReferences(
        meta('extra.references'),
        items.value,
        language.value,
        languages.value?.defaultLanguage || language.value,
      ),
    );
    const publicUrl = computed(() =>
      isPublishedContent(summary.value, Date.now(), languages.value?.timezone)
        ? publicContentUrl(summary.value?.publicPath, props.siteUrl)
        : undefined,
    );
    const hasShortcode = computed(() => /\{%|\{\{/.test(document.value?.body || ''));
    const preview = computed(() => {
      const parsed = markdownPreview(document.value?.body || '', props.path);
      for (const link of parsed.querySelectorAll('a[href]')) {
        const href = link.getAttribute('href') || '';
        if (href.startsWith('#')) continue;
        const target = previewLink(
          href,
          items.value,
          summary.value?.publicPath,
          props.siteUrl,
          languages.value?.timezone,
        );
        if (!target) {
          link.removeAttribute('href');
          continue;
        }
        link.setAttribute('href', target);
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer');
      }
      return parsed.body.innerHTML;
    });
    function date(value: string | undefined) {
      return publicationDateLabel(value, locale.value, languages.value?.timezone);
    }
    async function load(refresh = false) {
      loading.value = true;
      error.value = '';
      try {
        const [doc, content, config] = await Promise.all([
          api<Article>(`/document?path=${encodeURIComponent(props.path)}`),
          api<ArticleSummary[]>('/content' + (refresh ? '?refresh=1' : '')),
          api<ContentLanguages>('/content-languages'),
        ]);
        if (!alive) return;
        document.value = doc;
        items.value = content;
        languages.value = config;
        try {
          const settings = await api<Settings>(
            `/settings/taxonomies?language=${encodeURIComponent(language.value)}`,
          );
          if (alive)
            tagLabels.value = new Map(
              taxonomyChoices(settings.values['post.tags'], []).map((tag) => [tag.value, tag.label]),
            );
        } catch {
          /* Stored IDs remain useful when the label dictionary is unavailable. */
        }
      } catch (e) {
        if (alive) error.value = errorMessage(e);
      } finally {
        if (alive) loading.value = false;
      }
    }
    onMounted(load);
    expose({
      flush: () => {},
      isBusy: () => busy.value,
      refreshing: () => loading.value,
      refresh: () => {
        if (!loading.value && !busy.value) void load(true);
      },
    });
    return () => (
      <section className="thread-detail-page">
        <div className="page-heading">
          <div>
            <h1>{String(meta('title') || '').trim() || t('动态')}</h1>
          </div>
          {document.value && !loading.value && !error.value ? (
            <div className="row">
              {publicUrl.value ? (
                <a href={publicUrl.value} target="_blank" rel="noopener noreferrer" className="secondary">
                  {t('查看网站 ↗')}
                </a>
              ) : null}
              <button
                disabled={busy.value}
                className="primary"
                onClick={() => {
                  emit('edit', props.path);
                }}
              >
                <Icon name="pen" size={16} />
                {t('编辑动态')}
              </button>
            </div>
          ) : null}
        </div>
        {loading.value ? (
          <LoadingState label="正在载入文稿…" />
        ) : error.value ? (
          <ErrorNotice source="ThreadDetail" message={error.value}>
            {' '}
            <button
              className="text-button"
              onClick={() => {
                load(true);
              }}
            >
              {t('重试')}
            </button>
          </ErrorNotice>
        ) : document.value ? (
          <Fragment>
            <nav aria-label={t('语言版本')} className="detail-language-tabs">
              <span className="muted small">{t('语言版本')}</span>
              {versions.value.map((version) => (
                <button
                  key={version.path}
                  aria-current={version.path === props.path ? 'page' : undefined}
                  disabled={busy.value}
                  className={classes({
                    active: version.path === props.path,
                  })}
                  onClick={() => {
                    version.path !== props.path && emit('open', version.path);
                  }}
                >
                  {languageName(version.lang)}
                  {version.draft && <StatusBadge status="草稿" />}
                </button>
              ))}
              {languages.value ? (
                <button
                  disabled={busy.value}
                  className="text-button"
                  aria-haspopup="dialog"
                  onClick={() => {
                    managingLanguages.value = true;
                  }}
                >
                  {t('管理语言版本')}
                  <Icon name="plus" size={14} />
                </button>
              ) : null}
            </nav>
            <div className="thread-detail-layout">
              <article className="card thread-reading-card">
                <header className="thread-reading-header">
                  <span className="detail-thread-icon">
                    <Icon name="pen" />
                  </span>
                  <div>
                    <time>{date(summary.value?.date)}</time>
                  </div>
                  {summary.value && <ContentStatus item={summary.value} />}
                </header>
                {hasShortcode.value ? (
                  <p className="notice small">
                    {t('这里只预览 Markdown；shortcode 和主题页面请在 Astro 网站预览中查看。')}
                  </p>
                ) : null}
                {document.value.body.trim() ? (
                  <div
                    dangerouslySetInnerHTML={{
                      __html: preview.value,
                    }}
                    className="markdown-preview thread-reading-body"
                  />
                ) : (
                  <p className="muted thread-reading-body">{t('这条动态没有正文。')}</p>
                )}
                {references.value.length ? (
                  <section aria-label={t('引用文章')} className="thread-detail-references">
                    <h3>
                      {t('引用文章')} <span>{references.value.length}</span>
                    </h3>
                    {references.value.map((reference, index) => (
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
                            {reference.draft && <StatusBadge status="草稿" />}
                          </small>
                          {reference.path ? (
                            <button
                              disabled={busy.value}
                              className="text-button"
                              onClick={() => {
                                reference.path && emit('edit', reference.path);
                              }}
                            >
                              {reference.title}
                              {' ↗'}
                            </button>
                          ) : reference.href ? (
                            <a href={reference.href} target="_blank" rel="noopener noreferrer">
                              {reference.title}
                              {' ↗'}
                            </a>
                          ) : (
                            <strong>{reference.title}</strong>
                          )}
                          {reference.missing ? (
                            <small>{t('引用内容暂不可用，请在编辑器中检查。')}</small>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </section>
                ) : null}
                {tags.value.length || topics.value.length ? (
                  <footer className="thread-reading-footer">
                    {tags.value.length ? (
                      <div aria-label={t('标签')} className="detail-tags">
                        {tags.value.map((tag) => (
                          <span key={tag}>
                            {'# '}
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {topics.value.length ? (
                      <div className="detail-topics">
                        <span className="muted small">{t('关联话题')}</span>
                        {topics.value.map((topic) => (
                          <button
                            key={topic.path}
                            disabled={busy.value}
                            className="text-button"
                            onClick={() => {
                              emit('edit', topic.path);
                            }}
                          >
                            {topic.title}
                            {topic.lang !== language.value ? <span> {languageName(topic.lang)}</span> : null}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </footer>
                ) : null}
              </article>
              <aside className="thread-detail-aside">
                <section className="card detail-properties">
                  <h2>{t('发布信息')}</h2>
                  <dl>
                    <div>
                      <dt>{t('内容语言')}</dt>
                      <dd>{languageName(language.value)}</dd>
                    </div>
                    <div>
                      <dt>{t('发布时间')}</dt>
                      <dd>{date(summary.value?.date)}</dd>
                    </div>
                    {summary.value?.updated ? (
                      <div>
                        <dt>{t('更新时间')}</dt>
                        <dd>{date(summary.value.updated)}</dd>
                      </div>
                    ) : null}
                    <div>
                      <dt>{t('评论')}</dt>
                      <dd>{t(meta('extra.disable_comment') ? '已关闭' : '已开启')}</dd>
                    </div>
                    {meta('extra.ai_translation') ? (
                      <div>
                        <dt>{t('AI 翻译')}</dt>
                        <dd>
                          <StatusBadge
                            status={meta('extra.translation_reviewed') ? '译文已审核' : '译文待审核'}
                          />
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </section>
                <details className="detail-file">
                  <ContentGroupSummary>{t('文件操作')}</ContentGroupSummary>
                  <p>{props.path}</p>
                  <button
                    disabled={busy.value}
                    className="text-button danger"
                    onClick={() => {
                      deleting.value = true;
                    }}
                  >
                    {t('删除')}
                  </button>
                </details>
              </aside>
            </div>
          </Fragment>
        ) : null}
        {managingLanguages.value && document.value && (
          <Modal
            className="creation-modal thread-languages"
            label={t('管理语言版本')}
            preventCancel={busy.value}
            onCancel={() => {
              managingLanguages.value = false;
            }}
          >
            <header className="row">
              <h2>{t('管理语言版本')}</h2>
              <button
                type="button"
                aria-label={t('关闭')}
                disabled={busy.value}
                onClick={() => {
                  managingLanguages.value = false;
                }}
              >
                <Icon name="close" size={20} />
              </button>
            </header>
            <LocalizedContentContext
              kind="thread"
              path={props.path}
              revision={document.value.revision}
              dirty={false}
              busy={busy.value}
              manageVersions
              onWorking={(working) => {
                busy.value = working;
              }}
              onOpen={(path) => {
                managingLanguages.value = false;
                if (versions.value.some((version) => version.path === path)) emit('open', path);
                else emit('edit', path);
              }}
            />
          </Modal>
        )}
        {deleting.value && document.value ? (
          <DeleteContentDialog
            path={props.path}
            title={summary.value?.title || t('无标题动态')}
            revision={document.value.revision}
            onClose={() => {
              deleting.value = false;
            }}
            onWorking={($event) => {
              busy.value = $event;
            }}
            onDeleted={($event) => {
              emit('deleted', $event);
            }}
          />
        ) : null}
      </section>
    );
  },
  {},
);
export default ThreadDetail;
