import {useTranslation} from '../../i18n';
import {useSaving} from '../../save-preferences';
import { Badge } from '@radix-ui/themes';
import { t } from '../../i18n';
import { nonDraftStatusLabel } from '../../save-preferences';
import Icon from '../Icon';
import './status.css';

const colors = { success: 'green', draft: 'amber', ready: 'blue', review: 'purple', alert: 'red', neutral: 'gray' } as const;

const statuses = {
  已上线: { tone: 'success', icon: 'check' },
  已检查: { tone: 'success', icon: 'check' },
  已发布: { tone: 'success', icon: 'check' },
  待处理: { tone: 'draft', icon: 'alert' },
  草稿: { tone: 'draft', icon: 'pen' },
  可发布: { tone: 'ready', icon: 'upload' },
  仅作分组: { tone: 'neutral', icon: 'folder' },
  缓存摘要: { tone: 'neutral', icon: 'clock' },
  需要检查: { tone: 'alert', icon: 'alert' },
  未校对: { tone: 'review', icon: 'clock' },
  已校对: { tone: 'success', icon: 'check' },
  已保存: { tone: 'neutral', icon: 'check' },
  尚未保存: { tone: 'draft', icon: 'clock' },
  未保存: { tone: 'draft', icon: 'clock' },
  有未保存的更改: { tone: 'draft', icon: 'clock' },
  '保存后转为草稿': { tone: 'draft', icon: 'clock' },
  '保存后设为已发布': { tone: 'ready', icon: 'clock' },
  '保存后设为可发布': { tone: 'ready', icon: 'clock' },
  '已在此浏览器备份': { tone: 'neutral', icon: 'file' },
  '正在保存…': { tone: 'ready', icon: 'sync' },
} as const;

export type StatusLabel = keyof typeof statuses;

export function StatusBadge({ status, className = '' }: { status: StatusLabel; className?: string }) {
  useTranslation();
  useSaving();
  const { tone, icon } = statuses[status];
  // Keep the selectors used by the library layout and translation review flow.
  const state =
    status === '需要检查' ? 'invalid' : status === '草稿' || status === '未校对' ? 'draft' : '';
  return (
    <Badge color={colors[tone]} variant="soft" className={['badge', 'status-badge', state, className].filter(Boolean).join(' ')} data-tone={tone}>
      <Icon name={icon} size={14} />
      <span>{t(status)}</span>
    </Badge>
  );
}

type ContentStatusProps = {
  item: { draft: boolean; translationReady?: boolean; kind?: string; error?: string; render?: boolean };
  cached?: boolean;
  className?: string;
};

export function ContentStatus({ item, cached, className }: ContentStatusProps) {
  useTranslation();
  useSaving();
  let status: StatusLabel;
  if (cached) status = '缓存摘要';
  else if (item.error) status = '需要检查';
  else if (item.render === false) status = '仅作分组';
  else if (item.draft) status = item.translationReady ? '可发布' : '草稿';
  else status = nonDraftStatusLabel(item.kind === 'thread');
  return <StatusBadge status={status} className={className} />;
}
