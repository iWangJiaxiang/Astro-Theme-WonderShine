import { useTranslation } from '../../i18n';
import { ContentGroupSummary } from '../ContentGroup';
import Icon from '../Icon';
import PublicationDateField from '../PublicationDateField';
import { Action, SwitchField } from './Controls';
import type { Json } from '../../../shared/types';

export type WritingMode = 'source' | 'rich' | 'preview';
export type EditorPanel = 'body' | 'properties';

type ToolbarProps = {
  mode: WritingMode;
  onModeChange(mode: WritingMode): void;
  count: number;
  shortcode: boolean;
  busy: boolean;
  compact: boolean;
  hidden: boolean;
  onImage(): void;
};

export function ImageAction({
  mode,
  busy,
  onImage,
  compact,
}: Pick<ToolbarProps, 'mode' | 'busy' | 'onImage' | 'compact'>) {
  const t = useTranslation();
  return (
    <button
      type="button"
      className={compact ? 'composer-tool' : 'editor-image'}
      disabled={busy || mode !== 'source'}
      onClick={onImage}
      title={t(mode === 'source' ? '从仓库选择图片插入正文' : '切换到 Markdown 源码后插入图片')}
    >
      <Icon name="image" size={17} />
      <span className="tool-label">{t('图片')}</span>
    </button>
  );
}

export function WritingToolbar(props: ToolbarProps) {
  const t = useTranslation();
  const { compact, onModeChange, mode, shortcode } = props;
  const modes = [
    { key: 'source', label: 'markdown', icon: 'code' },
    { key: 'rich', label: t('可视化编辑'), icon: 'pen' },
    { key: 'preview', label: t('预览'), icon: 'eye' },
  ] as const;

  return (
    <div
      className={compact ? 'editor-tabs composer-mode-tabs' : 'editor-tabs'}
      role="group"
      aria-label={t('编辑内容')}
      hidden={props.hidden}
    >
      {modes.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-pressed={mode === item.key}
          title={item.label}
          className={mode === item.key ? 'active' : ''}
          disabled={item.key === 'rich' && shortcode}
          onClick={() => {
            if (mode !== item.key) onModeChange(item.key);
          }}
        >
          <Icon name={item.icon} size={16} />
          <span className="tool-label">{item.label}</span>
        </button>
      ))}
      {!compact && <ImageAction mode={mode} busy={props.busy} compact={false} onImage={props.onImage} />}
      <span className="muted small">{t('{count} 字符', { count: props.count })}</span>
    </div>
  );
}

type PanelProps = {
  thread?: boolean;
  value: EditorPanel;
  onChange(panel: EditorPanel): void;
};

export function EditorPanels({ thread, value, onChange }: PanelProps) {
  const t = useTranslation();
  return (
    <div
      className={thread ? 'thread-tabs' : 'article-editor-tabs'}
      role="group"
      aria-label={t(thread ? '编辑动态' : '编辑内容')}
    >
      <button type="button" aria-pressed={value === 'body'} onClick={() => onChange('body')}>
        <Icon name="pen" size={16} />
        {t(thread ? '正文' : '正文编辑')}
      </button>
      <button type="button" aria-pressed={value === 'properties'} onClick={() => onChange('properties')}>
        <Icon name="sliders" size={16} />
        {t('属性')}
      </button>
    </div>
  );
}

type IntroProps = {
  title: string;
  description: string;
  required: boolean;
  canSummarize: boolean;
  onTitle(value: string): void;
  onDescription(value: string): void;
  onSummarize(): void;
};

export function DocumentIntro(props: IntroProps) {
  const t = useTranslation();
  return (
    <>
      <label className="field field-inline title-field">
        <span>{t('标题')}</span>
        <input
          value={props.title}
          required={props.required}
          placeholder={t('为这篇内容写一个标题…')}
          onInput={(event) => props.onTitle(event.currentTarget.value)}
        />
      </label>
      <div className="field summary-field">
        <div className="summary-heading">
          <label htmlFor="article-description">{t('摘要')}</label>
          <Action tone="quiet"
            type="button"
            disabled={!props.canSummarize}
            className="text-button ai-action"
            onClick={props.onSummarize}
          >
            ✦ {t('AI 摘要')}
          </Action>
        </div>
        <textarea
          id="article-description"
          rows={3}
          value={props.description}
          placeholder={t('用一两句话介绍这篇内容')}
          onInput={(event) => props.onDescription(event.currentTarget.value)}
        />
      </div>
    </>
  );
}

type FileProps = {
  path: string;
  canDelete: boolean;
  blocked: boolean;
  hidden: boolean;
  onDownload(): void;
  onDelete(): void;
};

export function EditorFiles(props: FileProps) {
  const t = useTranslation();
  return (
    <details className="editor-file-location" hidden={props.hidden}>
      <ContentGroupSummary>{t('文件操作')}</ContentGroupSummary>
      <p className="muted path-label">{props.path}</p>
      <div className="row editor-file-actions">
        <Action tone="quiet" type="button" className="text-button" onClick={props.onDownload}>
          {t('下载备份')}
        </Action>
        {props.canDelete && (
          <Action tone="quiet"
            type="button"
            className="text-button danger"
            disabled={props.blocked}
            onClick={props.onDelete}
          >
            {t('删除内容')}
          </Action>
        )}
      </div>
    </details>
  );
}

type PublishFieldsProps = {
  title: string;
  date: Json | undefined;
  disabled: boolean;
  comments: boolean;
  translated: boolean;
  onTitle(value: string): void;
  onDate(value: Json): void;
  onComments(value: boolean): void;
  onTranslated(value: boolean): void;
};

export function ThreadPublishFields(props: PublishFieldsProps) {
  const t = useTranslation();
  return (
    <>
      <div className="thread-properties-fields">
        <label className="field field-inline thread-title-field">
          <span>{t('标题（可选）')}</span>
          <input
            value={props.title}
            placeholder={t('可选，给这条动态起个标题')}
            onInput={(event) => props.onTitle(event.currentTarget.value)}
          />
        </label>
        <PublicationDateField
          value={props.date}
          disabled={props.disabled}
          onChange={props.onDate}
        />
      </div>
      <div className="thread-properties-switches">
        <SwitchField
          className="thread-property-toggle"
          label={t('允许评论')}
          checked={props.comments}
          onChange={props.onComments}
        />
        <SwitchField
          className="thread-property-toggle"
          label={t('AI 翻译')}
          checked={props.translated}
          onChange={props.onTranslated}
        />
      </div>
    </>
  );
}
