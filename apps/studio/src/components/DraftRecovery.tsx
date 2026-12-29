import { Skeleton } from '@radix-ui/themes';
import { useTranslation } from '../i18n';
import { Action } from './design/Controls';

type Props = {
  embedded?: boolean;
  busy?: boolean;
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
          {t('发现本地草稿备份。')} {t('恢复或丢弃备份前，新的修改不会自动备份。')}
        </span>
        <Action tone="quiet" className="text-button" disabled={loading || props.busy}
          onClick={loading ? undefined : props.onRestore}>
          {t('恢复草稿')}
        </Action>
        <Action tone="quiet" className="text-button" disabled={loading || props.busy}
          onClick={loading ? undefined : props.onDiscard}>
          {t('丢弃备份')}
        </Action>
      </div>
    </Skeleton>
  );
}
