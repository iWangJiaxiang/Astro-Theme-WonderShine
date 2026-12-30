import { Skeleton } from '@radix-ui/themes';
import type { ReactNode } from 'react';
import { useTranslation } from '../i18n';
import { Action } from './design/Controls';

type Props = {
  embedded?: boolean;
  busy?: boolean;
  identity?: ReactNode;
  children?: ReactNode;
  outdated?: boolean;
  onDownloadCurrent?(): void;
  onRestore(): void;
  onDiscard(): void;
};

export default function DraftRecovery(props: Props | { loading: true }) {
  const t = useTranslation();
  const loading = 'loading' in props;
  const embedded = loading || props.embedded;
  return (
    <Skeleton loading={loading}>
      <div role="status" className={embedded ? 'notice row composer-recovery' : 'notice row'}>
        <span>
          {t('发现本地草稿备份。')} {!loading && props.identity}
          {!loading && props.outdated
            ? t('文件已有新版本。下方编辑器保留了新版。请先下载旧备份，再对照复制需要的内容，确认合并后丢弃旧备份以恢复自动备份。')
            : t('恢复或丢弃备份前，新的修改不会自动备份。')}
        </span>
        {!loading && props.children}
        {(loading || !props.outdated) && (
          <Action tone="quiet" className="text-button" disabled={loading || props.busy}
            onClick={loading ? undefined : props.onRestore}>
            {t('恢复草稿')}
          </Action>
        )}
        {!loading && props.onDownloadCurrent && (
          <Action tone="quiet" className="text-button" disabled={props.busy} onClick={props.onDownloadCurrent}>
            {t('下载当前编辑稿')}
          </Action>
        )}
        <Action tone="quiet" className="text-button" disabled={loading || props.busy}
          onClick={loading ? undefined : props.onDiscard}>
          {t('丢弃备份')}
        </Action>
      </div>
    </Skeleton>
  );
}
