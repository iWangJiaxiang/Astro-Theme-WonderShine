import { useEffect, useState } from 'react';
import { Skeleton, Spinner } from '@radix-ui/themes';
import { useTranslation } from '../i18n';
import './LoadingState.css';

export default function LoadingState({ label, compact = false }: { label: string; compact?: boolean }) {
  const t = useTranslation();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className={compact ? 'loading-panel compact' : 'loading-panel'}>
      <div role="status" aria-live="polite" className="loading-caption">
        <Spinner className="loading-spinner" size="3" />
        <div>
          <strong>{t(label)}</strong>
          <p>{t(slow ? '加载比平时久一些，仍在等待服务器响应。' : '首次打开可能需要稍等片刻。')}</p>
        </div>
      </div>
      {!compact && <div aria-hidden="true" className="loading-skeleton">
        {[1, 2, 3].map(row => <div className="skeleton-row" key={row}>
          <Skeleton width="38px" height="38px" />
          <div>
            <Skeleton width="66%" height="12px" />
            <Skeleton width="38%" height="9px" />
          </div>
        </div>)}
      </div>}
    </div>
  );
}
