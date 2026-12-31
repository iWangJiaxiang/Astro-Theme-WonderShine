import { Badge, IconButton, Popover } from '@radix-ui/themes';
import { useEffect, useState, type ReactNode } from 'react';
import { t, useTranslation } from '../../i18n';
import { isScheduledContent } from '../../thread-detail';
import { nonDraftStatusLabel, useSaving } from '../../save-preferences';
import Icon from '../Icon';
import './status.css';

const colors = { success: 'green', draft: 'amber', ready: 'blue', review: 'purple', alert: 'red', neutral: 'gray' } as const;

const statuses = {
  未到发布时间: { tone: 'neutral', icon: 'clock' },
  保存后排期: { tone: 'ready', icon: 'clock' },
  已上线: { tone: 'success', icon: 'check' },
  已检查: { tone: 'success', icon: 'check' },
  已发布: { tone: 'success', icon: 'check' },
  待处理: { tone: 'draft', icon: 'alert' },
  话题待确认: { tone: 'draft', icon: 'alert' },
  动态已关闭: { tone: 'neutral', icon: 'alert' },
  上级为草稿: { tone: 'draft', icon: 'folder' },
  草稿: { tone: 'draft', icon: 'pen' },
  可发布: { tone: 'ready', icon: 'upload' },
  仅作分组: { tone: 'neutral', icon: 'folder' },
  缓存摘要: { tone: 'neutral', icon: 'clock' },
  需要检查: { tone: 'alert', icon: 'alert' },
  未校对: { tone: 'review', icon: 'clock' },
  已校对: { tone: 'success', icon: 'check' },
  校对待保存: { tone: 'draft', icon: 'clock' },
  已保存: { tone: 'neutral', icon: 'check' },
  设置已保存: { tone: 'neutral', icon: 'check' },
  正文与属性未保存: { tone: 'draft', icon: 'clock' },
  页面设置未保存: { tone: 'draft', icon: 'clock' },
  已保存到本地: { tone: 'success', icon: 'check' },
  尚未保存: { tone: 'draft', icon: 'clock' },
  未保存: { tone: 'draft', icon: 'clock' },
  日期或时间未填完: { tone: 'alert', icon: 'clock' },
  有未保存的更改: { tone: 'draft', icon: 'clock' },
  '保存后转为草稿': { tone: 'draft', icon: 'clock' },
  '保存后设为已发布': { tone: 'ready', icon: 'clock' },
  '保存后设为可发布': { tone: 'ready', icon: 'clock' },
  '未保存，已在浏览器备份': { tone: 'draft', icon: 'file' },
  '正在保存…': { tone: 'ready', icon: 'sync' },
} as const;

export type StatusLabel = keyof typeof statuses;

type StatusBadgeProps = {
  status: StatusLabel;
  className?: string;
  compact?: boolean | 'static';
  detail?: string;
};

export function StatusBadge({ status, className = '', compact, detail }: StatusBadgeProps) {
  useTranslation();
  useSaving();
  const { tone, icon } = statuses[status];
  const label = detail ? t(status) + '\n' + detail : t(status);
  // Keep the selectors used by the library layout and translation review flow.
  const state =
    status === '需要检查' ? 'invalid' : status === '草稿' || status === '未校对' ? 'draft' : '';
  const badge = (
    <Badge
      color={colors[tone]}
      variant="soft"
      className={['badge', 'status-badge', state, className].filter(Boolean).join(' ')}
      data-tone={tone}
      data-compact={compact ? true : undefined}
      title={compact === 'static' ? label : undefined}
    >
      <Icon name={icon} size={compact ? 16 : 14} />
      <span className={compact ? 'sr-only' : undefined}>{label}</span>
    </Badge>
  );
  return compact === true ? <StatusHint label={label}>{badge}</StatusHint> : badge;
}

function StatusHint({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // A tap keeps the caret in the editor. Resume writing without a changing popup.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    document.addEventListener('input', close);
    return () => document.removeEventListener('input', close);
  }, [open]);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger>
        <IconButton type="button" variant="ghost" className="status-trigger" title={open ? undefined : label}
          onPointerDown={event => event.preventDefault()}>
          {children}
        </IconButton>
      </Popover.Trigger>
      <Popover.Content size="1" side="top" align="center" aria-label={label}
        style={{ whiteSpace: 'pre-line' }}
        maxWidth="min(480px, var(--radix-popover-content-available-width, calc(100vw - 20px)))"
        onOpenAutoFocus={event => event.preventDefault()}
        onCloseAutoFocus={event => event.preventDefault()}>
        {label}
      </Popover.Content>
    </Popover.Root>
  );
}

type ContentStatusProps = {
  item: { draft: boolean; parentDraft?: boolean; activityDisabled?: boolean; date?: string; translationReady?: boolean; kind?: string; error?: string; render?: boolean };
  timeZone?: string;
  cached?: boolean;
  className?: string;
};

export function contentStatusLabel({ item, cached, timeZone }: ContentStatusProps) {
  let status: StatusLabel;
  if (cached) status = '缓存摘要';
  else if (item.error) status = '需要检查';
  else if (item.render === false) status = '仅作分组';
  else if (item.parentDraft && (!item.draft || item.translationReady)) status = '上级为草稿';
  else if (item.activityDisabled && (!item.draft || item.translationReady)) status = '动态已关闭';
  else if (item.draft) status = item.translationReady ? '可发布' : '草稿';
  else if (isScheduledContent(item, timeZone)) status = '未到发布时间';
  else status = nonDraftStatusLabel();
  return status;
}

export function ContentStatus(props: ContentStatusProps) {
  useTranslation();
  useSaving();
  return <StatusBadge status={contentStatusLabel(props)} className={props.className} />;
}
