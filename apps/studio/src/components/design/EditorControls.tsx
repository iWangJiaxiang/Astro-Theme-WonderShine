import { useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { DropdownMenu } from 'radix-ui';
import { IconButton } from '@radix-ui/themes';
import { Glass } from '../glass/glass';
import { useTranslation } from '../../i18n';
import { menuItemFocus } from '../../ui';
import { useContentHeight } from '../../features/editor/useContentHeight';
import Icon from '../Icon';
import PublicationDateField from '../PublicationDateField';
import { Action, SwitchField } from './Controls';
import type { Json } from '../../../shared/types';

export type WritingMode = 'source' | 'rich' | 'preview';
export type EditorPanel = 'body' | 'properties';

type ImageProps = {
  busy: boolean;
  attachPhotos?: boolean;
  onImage(files?: File[]): void;
};

type ToolbarProps = ImageProps & {
  siteLink?: ReactNode;
  mode: WritingMode;
  onModeChange(mode: WritingMode): void;
  count: number;
  shortcode: boolean;
  compact: boolean;
  hidden: boolean;
};

type ImageActionProps = ImageProps & {
  mode: WritingMode;
  compact?: boolean;
  keyboard?: boolean;
};

export function ImageAction({ mode, compact, keyboard, busy, attachPhotos, onImage }: ImageActionProps) {
  const t = useTranslation();
  const trigger = useRef<HTMLButtonElement>(null);
  const deviceInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const canCapture = navigator.maxTouchPoints > 0 || window.matchMedia('(any-pointer: coarse)').matches;
  // Thread attachments are independent of the Markdown insertion cursor.
  const canInsert = mode !== 'preview';
  const disabled = busy || (!canInsert && !attachPhotos);

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    if (files.length && !disabled) onImage(files);
  }

  function changeOpen(nextOpen: boolean) {
    if (nextOpen) setDialog(trigger.current?.closest('dialog') ?? null);
    setOpen(nextOpen);
  }

  return (
    <DropdownMenu.Root modal={false} open={open} onOpenChange={changeOpen}>
      <DropdownMenu.Trigger
        asChild
        disabled={disabled}
        ref={trigger}
        // Radix opens on pointer down, before a swipe can cancel the click.
        onPointerDown={event => event.preventDefault()}
        onClick={event => {
          if (event.ctrlKey) return;
          // Keep the focus-dependent toolbar visible as the menu unmounts.
          if (open) event.currentTarget.focus({ preventScroll: true });
          changeOpen(!open);
        }}
        title={t(canInsert || attachPhotos ? '图片来源' : '切换到 Markdown 源码后插入图片')}
      >
        {keyboard ? (
          <IconButton type="button" color="gray" variant="ghost" aria-label={t('图片')}>
            <Icon name="image" size={19} />
          </IconButton>
        ) : (
          <button type="button" className={compact ? 'composer-tool' : 'editor-image'}>
            <Icon name="image" size={17} />
            <span className="tool-label">{t('图片')}</span>
          </button>
        )}
      </DropdownMenu.Trigger>
      <input
        type="file"
        ref={deviceInput}
        hidden
        multiple={attachPhotos}
        accept={attachPhotos ? 'image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp' : 'image/*'}
        onChange={selectFiles}
      />
      {canCapture && (
        <input type="file" ref={cameraInput} hidden capture="environment" accept="image/*" onChange={selectFiles} />
      )}
      <DropdownMenu.Portal container={dialog}>
        <Glass asChild variant="liquid" className="image-source-menu">
          <DropdownMenu.Content
            aria-label={t('图片来源')}
            align={keyboard ? 'end' : 'start'}
            sideOffset={compact ? 14 : 8}
            collisionPadding={14}
            onInteractOutside={event => {
              // Let a second click on the trigger close the menu only once.
              if (event.target instanceof Node && trigger.current?.contains(event.target)) event.preventDefault();
            }}
            onEscapeKeyDown={() => trigger.current?.focus({ preventScroll: true })}
            loop
          >
            <DropdownMenu.Item
              {...menuItemFocus}
              disabled={!canInsert}
              title={canInsert ? undefined : t('切换到 Markdown 源码后插入图片')}
              onSelect={() => {
                trigger.current?.focus({ preventScroll: true });
                onImage();
              }}
            >
              <Icon name="image" size={18} />
              {t('从媒体库选择')}
            </DropdownMenu.Item>
            <DropdownMenu.Item {...menuItemFocus} onSelect={() => deviceInput.current?.click()}>
              <Icon name="folder" size={18} />
              {t('从设备选择')}
            </DropdownMenu.Item>
            {canCapture && (
              <DropdownMenu.Item {...menuItemFocus} onSelect={() => cameraInput.current?.click()}>
                <Icon name="camera" size={18} />
                {t('拍照')}
              </DropdownMenu.Item>
            )}
          </DropdownMenu.Content>
        </Glass>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function WritingToolbar(props: ToolbarProps) {
  const t = useTranslation();
  const { compact, onModeChange, mode, shortcode } = props;
  const modes = [
    { key: 'source', label: 'Markdown', icon: 'code' },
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
      {!compact && (
        <ImageAction mode={mode} busy={props.busy} attachPhotos={props.attachPhotos} onImage={props.onImage} />
      )}
      {props.siteLink}
      <span className="muted small" title={t('按 Markdown 源文统计，不含空白字符。')}>
        {t('{count} 字符', { count: props.count })}
      </span>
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
        {t(thread ? '属性' : '属性与发布')}
      </button>
    </div>
  );
}

type IntroProps = {
  title: string;
  description: string;
  required: boolean;
  invalid?: boolean;
  canSummarize: boolean;
  onTitle(value: string): void;
  onDescription(value: string): void;
  onSummarize(): void;
};

export function DocumentIntro(props: IntroProps) {
  const errorId = useId();
  const titleInput = useRef<HTMLTextAreaElement>(null);
  useContentHeight(titleInput, props.title);
  const t = useTranslation();
  return (
    <>
      <label className="field field-inline title-field">
        <span>{t('标题')}</span>
        <textarea
          ref={titleInput}
          rows={1}
          aria-multiline={false}
          value={props.title}
          required={props.required}
          aria-invalid={props.invalid || undefined}
          aria-describedby={props.invalid ? errorId : undefined}
          placeholder={t('为这篇内容写一个标题…')}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229)
              event.preventDefault();
          }}
          onInput={(event) => props.onTitle(event.currentTarget.value.replace(/[\r\n]/g, ''))}
        />
        {props.invalid && <small id={errorId} role="alert" className="danger">{t('请填写标题')}</small>}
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
  canDelete: boolean;
  blocked: boolean;
  hidden: boolean;
  onDownload(): void;
  onDelete(): void;
};

export function EditorFiles(props: FileProps) {
  const t = useTranslation();
  if (props.hidden) return null;
  return (
    <div className="row editor-file-actions">
      <Action tone="quiet" className="text-button" onClick={props.onDownload}>
        {t('下载备份')}
      </Action>
      {props.canDelete && (
        <Action
          tone="quiet"
          icon="trash"
          className="text-button danger"
          disabled={props.blocked}
          onClick={props.onDelete}
        >
          {t('删除内容')}
        </Action>
      )}
    </div>
  );
}

type PublishFieldsProps = {
  title: string;
  date: Json | undefined;
  disabled: boolean;
  comments: boolean;
  commentHint?: string;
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
          hint={props.commentHint}
          onChange={props.onComments}
        />
        <SwitchField
          className="thread-property-toggle"
          label={t('显示 AI 翻译标注')}
          checked={props.translated}
          onChange={props.onTranslated}
        />
      </div>
    </>
  );
}
