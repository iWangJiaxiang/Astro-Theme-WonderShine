import { lazy, Suspense, useState } from 'react';
import type { CoverPanelProps } from '../features/cover/CoverPanel';
import { useTranslation } from '../i18n';
import { ErrorNotice } from './ErrorNotice';
import { Action, TaskHeader } from './design/Controls';
import { Glass } from './glass/glass';
import Modal from './Modal';
import LoadingState from './LoadingState';

const CoverPanel = lazy(async () => {
  try {
    return await import('../features/cover/CoverPanel');
  } catch {
    // A missing chunk must not unmount the article with its unsaved changes.
    return {
      default: () => (
        <ErrorNotice source="CoverGenerator" message="无法加载封面编辑器，请保存稿件后刷新页面。" />
      ),
    };
  }
});

type Props = Omit<CoverPanelProps, 'busy' | 'onWorking'> & {
  onWorking?(busy: boolean): void;
};

export default function CoverGenerator(props: Props) {
  const t = useTranslation();
  const [busy, setBusy] = useState(false);
  const panel = (
    <Suspense fallback={<LoadingState compact label="封面生成" />}>
      <CoverPanel
        {...props}
        busy={busy}
        onWorking={(working) => {
          setBusy(working);
          props.onWorking?.(working);
        }}
      />
    </Suspense>
  );

  if (props.onClose) {
    return (
      <Modal
        label={t('模板生成封面')}
        className="cover-dialog"
        preventCancel={busy}
        onCancel={props.onClose}
      >
        <header className="card-heading">
          <h2>{t('模板生成封面')}</h2>
          <Action
            tone="quiet"
            icon="close"
            aria-label={t('关闭')}
            onClick={props.onClose}
            disabled={busy}
          />
        </header>
        {panel}
      </Modal>
    );
  }

  return (
    <section className="cover-tool">
      <TaskHeader title={t('封面生成')} scope={t('工具与帮助')} />
      <Glass intensity="strong" className="cover-workspace">
        {panel}
      </Glass>
    </section>
  );
}
