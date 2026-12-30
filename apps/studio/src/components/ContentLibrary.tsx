import RepositoryImage from './RepositoryImage';
import { LibraryHeader, LibraryList, LibraryRow } from './design/LibraryControls';
import { Action } from './design/Controls';
import { contentStatusLabel } from './design/StatusBadge';
import { librarySearchQuery, matchesLibraryItem, orderLibrary } from '../library-query';
import { useLibrary, usePage } from '../library-session';
import { mediaURL, storedMediaPath } from '../../shared/media';
import { media, useMediaState } from '../media-store';
import { ErrorNotice } from './ErrorNotice';
import { newArticlePath } from '../content-model';
import { collectionChoices } from '../../shared/choices';
import {
  collectionIndex,
  collectionRoot,
  displayTitle,
  isLibraryItem,
  isSection,
  sectionDirectory,
} from '../../shared/library';
import { childLayoutChoices, pageProfile } from '../../shared/page-settings';
import { subscriptionPagePath, translationLocation } from '../../shared/translation';
import { pageLink } from '../../shared/content-links';
import type { ArticleSummary, ContentLanguages, Json } from '../../shared/types';
import { publicationDateLabel } from '../../shared/form-fields';
import { isScheduledContent, scheduledDateLabel } from '../thread-detail';
import { languageName, locale, useTranslation, translateOptions, type Message } from '../i18n';
import { classes } from '../ui';
import { useId, useMemo, useState, useImperativeHandle, useRef, Fragment } from 'react';
import DeleteContentDialog from './DeleteContentDialog';
import Icon from './Icon';
import Modal from './Modal';
import SelectionField from './SelectionField';
type Props = {
  kind: 'article' | 'page' | 'collection';
  draftPaths?: ReadonlySet<string>;
  folder?: string;
  ref?: React.Ref<unknown>;
  onOpen?(path: string): void;
  onCreate?(path: string, metadata: Record<string, Json>): void;
  onBrowse?(path: string): void;
  onDeleted?(paths: string[]): void;
  onWorking?(value: boolean): void;
};
export default function ContentLibrary(props: Props) {
  useMediaState();
  const t = useTranslation();
  const {
    view,
    controls,
    edit,
    browse,
    load,
    changeLanguage,
    language,
    languages,
    items: content,
    setItems,
    loading,
    error,
    tagLabels,
    categoryLabels,
  } = useLibrary(props.kind, props.onBrowse);
  const { search, status, sort, folder } = view;
  const [deleteTarget, setDeleteTarget] = useState<ArticleSummary>();
  function deleted(paths: string[]) {
    setItems(items.filter((item) => !paths.includes(item.path)));
    setDeleteTarget(undefined);
    props.onDeleted?.(paths);
    void load(true);
  }
  const items = content;
  const searchId = useId(),
    creationTitleId = useId(),
    slugHintId = useId();
  const creationStarted = useRef(false);
  const [createError, setCreateError] = useState<Message>('');
  const [creating, setCreating] = useState(false),
    [title, setTitle] = useState(''),
    [slug, setSlug] = useState(''),
    [parent, setParent] = useState(''),
    [subtype, setSubtype] = useState('collection'),
    [childLayout, setChildLayout] = useState('empty');
  const [createLanguage, setCreateLanguage] = useState('');
  const languageItems = useMemo(() => items.filter(item =>
    item.kind === props.kind && (!item.lang || item.lang === language),
  ), [items, props.kind, language]);
  const collections = useMemo(() => collectionIndex(languageItems), [languageItems]);
  const visible = useMemo(() => orderLibrary(languageItems.filter(isLibraryItem), props.kind, sort),
    [languageItems, props.kind, sort]);
  const root = languages ? translationLocation(collectionRoot, language, languages).path : collectionRoot;
  const canonical = (path: string) =>
    languages ? translationLocation(path, languages.defaultLanguage, languages).path : path;
  const currentFolder = canonical(folder);
  const atRoot = currentFolder === collectionRoot;
  const parents = useMemo(() => creating && props.kind === 'collection'
    ? collectionChoices(items, subtype === 'chapter', createLanguage) : [],
  [creating, props.kind, items, subtype, createLanguage]);
  const creatingAlbum = parent === 'album' || parent.startsWith('album/');
  const createLabel = props.kind === 'article' ? '新建文章' : props.kind === 'page' ? '新建页面' : '新建内容';
  function creationHeading() {
    if (props.kind !== 'collection') return t(createLabel);
    if (subtype === 'column') return t('新建分组');
    if (subtype === 'chapter') return t(creatingAlbum ? '新建曲目' : '新建章节');
    return t(creatingAlbum ? '新建专辑' : '新建系列');
  }
  function contentLabel(item: ArticleSummary) {
    if (!isSection(item)) return item.path.startsWith('content/collections/album/') ? '曲目' : '章节';
    if (item.render === false || item.layout === 'collection-list') return '分组';
    return item.path.startsWith('content/collections/album/') ? '专辑' : '系列';
  }
  const names = {
    article: '文章',
    page: '页面',
    collection: '合集管理',
  };
  const currentSection = props.kind === 'collection' ? languageItems.find(item => item.path === folder) : undefined;
  const trail = currentSection ? collections.sectionTrail(currentSection) : [];
  const searchable = !!search.trim() || status !== 'all';
  const query = librarySearchQuery(search);
  const filtered = visible.filter((item) => {
    if (props.kind === 'collection' && !searchable)
      return canonical(collections.parentSection(item)) === currentFolder;
    const labels: string[] = [];
    if (query) {
      labels.push(displayTitle(item));
      if (props.kind === 'page') labels.push(t(pageProfile(item.layout || '').label));
      for (const tag of item.tags) labels.push(tagLabels.get(tag) || tag);
      for (const category of item.categories) labels.push(categoryLabels.get(category) || category);
      if (props.kind === 'collection')
        labels.push(...collections.sectionTrail(item).map(displayTitle));
    }
    return matchesLibraryItem(item, query, status, labels, languages?.timezone);
  });
  const rows = usePage(filtered, view, edit);
  useImperativeHandle(
    props.ref,
    () => ({
      folderTitle: () => (!atRoot && currentSection ? displayTitle(currentSection) : undefined),
      parentFolder: () => {
        if (atRoot || !languages) return null;
        const parent = trail.at(-2);
        return {
          label: parent ? displayTitle(parent) : t('合集管理'),
          onClick: () => browse(parent?.path ?? root),
        };
      },
    }),
    [folder, items, languages, language, t('合集管理')],
  );
  function openItem(item: ArticleSummary) {
    if (props.kind === 'collection' && isSection(item)) browse(item.path);
    else props.onOpen?.(item.path);
  }
  function sectionCount(item: ArticleSummary) {
    const directory = sectionDirectory(item.path);
    const children = visible.filter(
      (child) => child.path !== item.path && child.path.startsWith(directory),
    );
    const sections = children.filter(isSection).length;
    return [
      sections
        ? t('{count} 个分组', {
            count: sections,
          })
        : '',
      t(item.path.startsWith('content/collections/album/') ? '{count} 首曲目' : '{count} 个章节', {
        count: children.length - sections,
      }),
    ]
      .filter(Boolean)
      .join(' ');
  }
  function summary(item: ArticleSummary) {
    if (item.error) return t('内容格式异常，请打开检查');
    if (props.kind === 'collection' && isSection(item)) return sectionCount(item);
    if (props.kind === 'page') return t(pageProfile(item.layout || '').label);
    const labels = item.categories.map((category) => categoryLabels.get(category) || category);
    const ancestors =
      props.kind === 'collection' ? collections.sectionTrail(item).map(displayTitle) : [];
    const display = props.kind === 'article' ? 'compact' : 'date';
    const date = item.date && isScheduledContent(item, languages?.timezone)
      ? scheduledDateLabel(item.date, languages?.timezone)
      : item.date ? publicationDateLabel(item.date, locale.value, languages?.timezone, display) : '';
    if (props.kind === 'article' && date) {
      return (
        <>
          <time>{date}</time>
          {!!labels.length && <span>{labels.join(' ')}</span>}
        </>
      );
    }
    return [...ancestors, date, ...labels].filter(Boolean).join(' ') || t('尚未设置日期与分类');
  }
  function startCreate() {
    if (props.kind === 'article') {
      if (languages) props.onCreate?.(translationLocation(newArticlePath, language, languages).path, { draft: true });
      return;
    }
    // Escape/Cancel pauses this form; reopening resumes all unfinished values.
    if (creationStarted.current) {
      setCreating(true);
      return;
    }
    creationStarted.current = true;
    setCreateLanguage(language);
    setTitle('');
    setSlug('');
    setChildLayout('empty');
    setSubtype(atRoot ? 'column' : currentSection?.layout === 'collection-list' ? 'collection' : 'chapter');
    setParent(atRoot ? '' : sectionDirectory(folder).slice('content/collections/'.length, -1));
    setCreating(true);
  }
  const validCreateLanguage = !languages || languages.languages.includes(createLanguage);
  const validLocation = (() => {
    if (props.kind === 'collection' && subtype !== 'column')
      return parents.some((option) => option.value === parent);
    return true;
  })();
  const validSlug = /^[a-z0-9][a-z0-9-]*$/.test(slug);
  const canCreate = !loading && validCreateLanguage && validLocation && !!title.trim() && validSlug;
  const pageFile = `content/pages/${slug}.md`;
  const pagePath = childLayout === 'subscribe'
    ? subscriptionPagePath(slug, createLanguage, languages?.defaultLanguage ?? createLanguage)
    : '';
  const pagePreview = props.kind === 'page' && validSlug && languages && validCreateLanguage
    ? pageLink(translationLocation(pageFile, createLanguage, languages).path, { path: pagePath }, languages)
    : undefined;
  function create() {
    if (!canCreate) return;
    const metadata: Record<string, Json> = {
      title: title.trim(),
      draft: true,
    };
    let path = '';
    if (props.kind === 'page') {
      path = pageFile;
      metadata.layout = childLayout;
      if (pagePath) metadata.path = pagePath;
    }
    if (props.kind === 'collection') {
      if (subtype !== 'chapter') {
        metadata['extra.cover'] = '/img/default-cover.svg';
        metadata['extra.tags'] = [];
      }
      const directory = subtype === 'column' ? slug : `${parent}/${slug}`;
      path = `content/collections/${directory}/${subtype === 'chapter' ? 'index' : '_index'}.md`;
      if (subtype === 'column') metadata.layout = 'collection-list';
      else if (subtype === 'collection') {
        metadata.layout = 'collection-detail';
        metadata.child_layout = 'collection-content';
        metadata.render = true;
        metadata.insert_anchor_links = 'heading';
      } else metadata.layout = 'collection-content';
    }
    if (languages) path = translationLocation(path, createLanguage, languages).path;
    if (items.some((item) => item.path === path)) {
      setCreateError('此语言版本已存在，请从内容库打开');
      return;
    }
    setCreateError('');
    props.onCreate?.(path, metadata);
  }
  function articleCover(item: ArticleSummary) {
    if (!item.cover) return null;
    const path = storedMediaPath(item.cover, 'document', item.path);
    let url: string;
    if (path) {
      try {
        url = mediaURL(path, media.version);
      } catch {
        return null;
      }
    } else if (/^https?:\/\//i.test(item.cover)) {
      url = item.cover;
    } else {
      return null;
    }
    return (
      <RepositoryImage
        key={url}
        className="article-cover"
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={(event) => {
          event.currentTarget.hidden = true;
        }}
      />
    );
  }
  function metadata(item: ArticleSummary) {
    const versions = item.availableLanguages?.filter((code) => code !== item.lang) || [];
    const otherVersions = versions.map(code => {
      const version = item.translationKey && items.find(candidate =>
        candidate.translationKey === item.translationKey && candidate.lang === code);
      if (!version) return languageName(code);
      const status = contentStatusLabel({ item: version, timeZone: languages?.timezone });
      return languageName(code) + ' ' + t(status);
    });
    return (
      <>
        {props.draftPaths?.has(item.path) && <><strong>{t('有浏览器备份')}</strong>{' '}</>}
        {summary(item)}
        {versions.length > 0 && <span> {[languageName(item.lang || language), ...otherVersions].join(' / ')}</span>}
      </>
    );
  }
  return (
    <section
      className={classes('content-library', {
        'article-library': props.kind === 'article',
      })}
    >
      <LibraryHeader
        kind={props.kind}
        searchId={searchId}
        search={search}
        onSearch={controls.onSearch}
        title={
          props.kind === 'collection' && !atRoot && currentSection && !searchable
            ? displayTitle(currentSection)
            : t(names[props.kind])
        }
        description={
          props.kind === 'collection' && atRoot
            ? t('文章按系列整理，音乐按专辑整理，沿用现有分组与地址。')
            : undefined
        }
        loading={loading}
        failed={!!error}
        onRefresh={() => load(true)}
        createLabel={t(createLabel)}
        onCreate={startCreate}
      />
      {error && !creating ? (
        <ErrorNotice source="ContentLibrary" message={error}>
          {' '}
          <Action tone="quiet"
            disabled={loading}
            className="text-button"
            onClick={() => {
              load(true);
            }}
          >
            {t('重试')}
          </Action>
        </ErrorNotice>
      ) : null}
      {props.kind === 'collection' && (!atRoot || currentSection) && (
        <div className="collection-navigation">
          {!atRoot && (
            <nav aria-label={t('合集层级')}>
              <Action tone="quiet" className="text-button" onClick={() => browse(root)}>
                {t('全部合集')}
              </Action>
              {trail.map((section) => (
                <Fragment key={section.path}>
                  <span aria-hidden="true">/</span>
                  <Action tone="quiet" className="text-button" onClick={() => browse(section.path)}>
                    {displayTitle(section)}
                  </Action>
                </Fragment>
              ))}
            </nav>
          )}
          {currentSection && (
            <Action className="secondary" icon="sliders" onClick={() => props.onOpen?.(currentSection!.path)}>
              {atRoot ? t('合集首页设置') : t('当前分组设置')}
            </Action>
          )}
        </div>
      )}
      <LibraryList
        {...controls}
        kind={props.kind}
        searchId={searchId}
        languages={languages?.languages}
        language={language}
        onLanguage={changeLanguage}
        total={filtered.length}
        loading={loading}
        failed={!!error}
      >
        {rows.map((item) => (
          <LibraryRow
            key={item.path}
            item={item}
            timeZone={languages?.timezone}
            title={displayTitle(item)}
            metadata={metadata(item)}
            cover={props.kind === 'article' ? articleCover(item) : null}
            category={props.kind === 'collection' ? t(contentLabel(item)) : undefined}
            tags={item.tags.map((tag) => tagLabels.get(tag) || tag)}
            onOpen={() => openItem(item)}
            onSettings={
              props.kind === 'collection' && isSection(item) ? () => props.onOpen?.(item.path) : undefined
            }
            onDelete={
              props.kind === 'article'
                ? () => {
                    setDeleteTarget(item);
                  }
                : undefined
            }
          />
        ))}
      </LibraryList>
      {creating ? (
        <Modal
          className="creation-modal creation-dialog"
          labelledBy={creationTitleId}
          initialFocus={'input[name="creation-title"]'}
          onCancel={() => {
            setCreating(false);
          }}
        >
          <form
            className="card modal"
            onSubmit={($event) => {
              $event.preventDefault();
              create();
            }}
          >
            <div className="card-heading">
              <h2 id={creationTitleId}>{creationHeading()}</h2>
              <Action tone="quiet"
                type="button"
                className="text-button"
                onClick={() => {
                  setCreating(false);
                }}
              >
                {t('取消')}
              </Action>
            </div>
            {createError ? <ErrorNotice source="ContentLibrary" message={createError} /> : null}
            {props.kind === 'collection' ? (
              <SelectionField
                value={subtype}
                name="content-type"
                label={t('内容类型')}
                options={[
                  {
                    value: 'column',
                    label: t('分组（一级目录）'),
                  },
                  {
                    value: 'collection',
                    label: t(creatingAlbum ? '专辑（曲目集合）' : '系列（文章集合）'),
                  },
                  {
                    value: 'chapter',
                    label: t(creatingAlbum ? '曲目（正文）' : '章节（正文）'),
                  },
                ]}
                onChange={($event) => {
                  if (subtype !== String($event)) setParent('');
                  setSubtype(String($event));
                }}
              />
            ) : null}
            {languages ? (
              <SelectionField
                value={createLanguage}
                allowCustomValues={false}
                name="create-language"
                hint={validCreateLanguage ? undefined : t('目标语言未在站点中配置')}
                label={t('内容语言')}
                options={languages.languages.map((value) => ({
                  value,
                  label: languageName(value),
                }))}
                onChange={($event) => {
                  setCreateLanguage(String($event));
                }}
              />
            ) : null}
            <label className="field field-inline">
              <span>{t('标题')}</span>
              <input
                value={title ?? ''}
                name="creation-title"
                required
                placeholder={t('给它取个名字')}
                onInput={($event) => {
                  setTitle(($event.target as HTMLInputElement).value);
                }}
              />
            </label>
            <label className="field field-inline">
              <span>{t('网址标识')}</span>
              <input
                value={slug ?? ''}
                required
                pattern={'[a-z0-9][a-z0-9\\-]*'}
                aria-invalid={slug && !validSlug ? true : undefined}
                aria-describedby={slugHintId}
                placeholder="my-first-story"
                onInput={($event) => {
                  setSlug(($event.target as HTMLInputElement).value);
                }}
              />
              <small id={slugHintId} className="muted">
                {t('以小写字母或数字开头，可用连字符。创建后无法在 Studio 更改此标识。')}
                {pagePreview?.publicPath && (
                  <span> {t('预计公开路径 {path}，可在页面属性中修改。', { path: pagePreview.publicPath })}</span>
                )}
              </small>
            </label>
            {props.kind === 'page' ? (
              <SelectionField
                value={childLayout}
                name="page-template"
                label={t('页面类型')}
                options={translateOptions(childLayoutChoices)}
                onChange={($event) => {
                  const layout = String($event);
                  if (layout === 'subscribe' && !slug) setSlug('subscribe');
                  setChildLayout(layout);
                }}
              />
            ) : null}
            {props.kind === 'collection' && subtype !== 'column' ? (
              <SelectionField
                value={parent}
                allowCustomValues={false}
                name="collection-parent"
                label={
                  subtype === 'chapter'
                    ? t(creatingAlbum ? '所属专辑' : '所属系列')
                    : t('所属分组 / 系列 / 专辑')
                }
                options={parents}
                disabled={loading || !parents.length}
                hint={t('先创建对应分组、系列或专辑，再添加子内容。')}
                onChange={($event) => {
                  setParent(String($event));
                }}
              />
            ) : null}
            <Action type="submit" tone="primary" disabled={!canCreate} className="primary wide">
              {t('进入编辑器')}
              <Icon name="arrow" />
            </Action>
          </form>
        </Modal>
      ) : null}
      {deleteTarget ? (
        <DeleteContentDialog
          key={deleteTarget.path}
          path={deleteTarget.path}
          title={displayTitle(deleteTarget)}
          onDeleted={deleted}
          onClose={() => {
            setDeleteTarget(undefined);
          }}
          onWorking={($event) => {
            props.onWorking?.($event);
          }}
        />
      ) : null}
    </section>
  );
}
