import { useEffect, useState } from 'react';
import { Skeleton, Spinner } from '@radix-ui/themes';
import { useTranslation, type Message } from '../i18n';
import { Action } from './design/Controls';
import DraftRecovery from './DraftRecovery';
import './LoadingState.css';

type Layout =
  | 'launch'
  | 'recent'
  | 'list'
  | 'media'
  | 'composer'
  | 'composer-recovery'
  | 'editor'
  | 'detail'
  | 'text'
  | 'settings'
  | 'fields'
  | 'workspace'
  | 'login'
  | 'menu'
  | 'language';

interface PlaceholderProps {
  label: Message;
  layout?: Layout;
  compact?: boolean;
}

interface OperationProps {
  label: Message;
  layout: 'operation';
  started?: number;
  onStop?(): void;
}

function OperationProgress({ label, started, onStop }: OperationProps) {
  const t = useTranslation();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const startTime = started ?? Date.now();
    setSeconds(0);
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - startTime) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [started]);

  return (
    <div className="notice operation-progress" data-layout="operation">
      <span role="status">
        <Spinner className="loading-spinner" aria-hidden="true" size="2" />
        <span>{t(label)}</span>
      </span>
      <div className="operation-timing">
        <span role="timer">{t('已等待 {seconds} 秒', { seconds })}</span>
        {onStop && <Action onClick={onStop}>{t('停止等待')}</Action>}
      </div>
    </div>
  );
}

function Fields({ count }: { count: number }) {
  return (
    <div className="skeleton-fields">
      {Array.from({ length: count }, (_, index) => (
        <div key={index}>
          <Skeleton width="32%" height="12px" />
          <Skeleton height="42px" />
        </div>
      ))}
    </div>
  );
}

function Placeholder({ layout }: { layout: Exclude<Layout, 'launch'> }) {
  switch (layout) {
    case 'language':
      return <Skeleton className="skeleton-language" height="36px" />;
    case 'composer':
    case 'composer-recovery':
      return (
        <>
          <div className="thread-attachments">
            <small><Skeleton width="10em" height="0.8em" /></small>
          </div>
          {layout === 'composer-recovery' && <DraftRecovery loading />}
          <div className="writing-card">
            <div className="skeleton-writing">
              <Skeleton width="52%" height="14px" />
            </div>
          </div>
          <div className="composer-tools">
            <Skeleton width="40px" height="16px" />
            <Skeleton width="40px" height="16px" />
            <Skeleton width="40px" height="16px" />
            <Skeleton width="20px" height="8px" />
          </div>
        </>
      );
    case 'menu':
      return [68, 52, 76].map((width) => <Skeleton key={width} width={width + '%'} height="14px" />);
    case 'login':
      return (
        <>
          <Fields count={2} />
          <Skeleton height="48px" />
        </>
      );
    case 'workspace':
      return (
        <div className="card skeleton-card">
          <Skeleton width="24%" height="20px" />
          <div className="skeleton-stats">
            {[1, 2, 3].map((index) => (
              <div key={index}>
                <Skeleton width="64%" height="12px" />
                <Skeleton width="36%" height="28px" />
              </div>
            ))}
          </div>
          <Fields count={1} />
        </div>
      );
    case 'settings':
    case 'fields':
      return (
        <>
          {layout === 'settings' && (
            <div className="card skeleton-heading">
              <Skeleton width="26%" height="21px" />
              <Skeleton width="22%" height="36px" />
            </div>
          )}
          <div className="card skeleton-card">
            <Skeleton width="18%" height="18px" />
            <Fields count={6} />
            <Skeleton height="88px" />
          </div>
        </>
      );
    case 'media':
      return (
        <div className="media-grid">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index}>
              <Skeleton className="skeleton-thumbnail" />
              <Skeleton width="72%" height="12px" />
              <Skeleton width="38%" height="10px" mt="2" />
            </div>
          ))}
        </div>
      );
    case 'editor':
    case 'detail':
      return (
        <>
          {layout === 'editor' && (
            <div className="skeleton-heading">
              <Skeleton width="46%" height="22px" />
              <Skeleton width="18%" height="36px" />
            </div>
          )}
          <Skeleton className="skeleton-language" height="36px" />
          <div className="skeleton-columns">
            <div className="card skeleton-card">
              <Skeleton className="skeleton-intro" width="54%" height="24px" />
              {layout === 'editor' && (
                <>
                  <Skeleton className="skeleton-intro" height="88px" />
                  <Skeleton height="38px" />
                </>
              )}
              <Placeholder layout="text" />
            </div>
            <div className="card skeleton-card">
              <Skeleton width="45%" height="18px" />
              <Fields count={3} />
            </div>
          </div>
        </>
      );
    case 'text':
      return (
        <div className="skeleton-text">
          {[84, 96, 73, 91, 46].map((width) => (
            <Skeleton key={width} width={width + '%'} height="12px" />
          ))}
        </div>
      );
    case 'recent':
    case 'list': {
      const widths = layout === 'recent' ? [54, 78, 46] : [50, 71, 41, 62];
      return widths.map((width) => (
        <div className="skeleton-row" key={width}>
          <Skeleton className="skeleton-icon" width="38px" height="40px" />
          <div>
            <Skeleton width={width + '%'} height="15px" />
            <Skeleton width="34%" height="10px" />
          </div>
          <Skeleton width="48px" height="22px" />
        </div>
      ));
    }
  }
}

export default function LoadingState(props: PlaceholderProps | OperationProps) {
  if (props.layout === 'operation') return <OperationProgress {...props} />;
  return <PlaceholderPanel {...props} />;
}

function PlaceholderPanel({ label, layout = 'list', compact = false }: PlaceholderProps) {
  const t = useTranslation();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, []);

  if (layout === 'launch') {
    return (
      <div className="loading-panel" data-layout="launch">
        <div role="status" className={slow ? 'loading-caption' : 'sr-only'}>
          {slow ? t('加载比平时久一些，仍在等待服务器响应。') : t(label)}
        </div>
      </div>
    );
  }

  const showCaption = compact || slow;
  return (
    <div className={compact ? 'loading-panel compact' : 'loading-panel'} data-layout={layout}>
      <div role="status" className={showCaption ? 'loading-caption' : 'sr-only'}>
        {showCaption && <Spinner className="loading-spinner" size="2" />}
        <div>
          <strong>{t(label)}</strong>
          {slow && <p>{t('加载比平时久一些，仍在等待服务器响应。')}</p>}
        </div>
      </div>
      {!compact && (
        <div aria-hidden="true" className="loading-skeleton">
          <Placeholder layout={layout} />
        </div>
      )}
    </div>
  );
}
