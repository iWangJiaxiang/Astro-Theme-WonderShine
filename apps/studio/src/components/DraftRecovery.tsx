import { Skeleton } from '@radix-ui/themes';
import { useState, type ReactNode } from 'react';
import type { Json } from '../../shared/types';
import { useTranslation } from '../i18n';
import { Action } from './design/Controls';
import Modal from './Modal';
import { SectionNav } from './SectionNav';

type Props = {
  embedded?: boolean;
  busy?: boolean;
  identity?: ReactNode;
  preview: { body: string; values: Record<string, Json>; outdated: boolean } | null;
  properties: { path: string; label: string; backup: string; original?: string }[];
  onDownloadBackup?(): void;
  onDownloadCurrent?(): void;
  onRestore(): void;
  onDiscard(): void;
};

export default function DraftRecovery(props: Props | { loading: true }) {
  const t = useTranslation();
  const [section, setSection] = useState('');
  const loading = 'loading' in props;
  const embedded = loading || props.embedded;
  const preview = loading ? null : props.preview;
  const previewLabel = t(preview?.outdated ? '对照旧备份' : '查看备份');
  const close = () => setSection('');

  return (
    <>
      <Skeleton loading={loading}>
        <div className={embedded ? 'notice composer-recovery draft-recovery' : 'notice draft-recovery'}>
          <div role="status">
            <div className="draft-identity">
              {t('发现本地草稿备份。')} {!loading && props.identity}
            </div>
            {preview?.outdated
              ? t('编辑器中是新版。请对照旧备份，复制需要的内容。合并后丢弃旧备份即可恢复自动备份。')
              : t('恢复或丢弃备份前，新的修改不会自动备份。')}
          </div>
          <div className="draft-actions">
            {!preview?.outdated && (
              <Action tone="primary" disabled={loading || props.busy} onClick={loading ? undefined : props.onRestore}>
                {t('恢复草稿')}
              </Action>
            )}
            {(loading || preview) && (
              <Action aria-haspopup="dialog" disabled={loading || props.busy} onClick={() => setSection('body')}>
                {previewLabel}
              </Action>
            )}
            {!loading && props.onDownloadBackup && (
              <Action tone="quiet" className="draft-download" disabled={props.busy} onClick={props.onDownloadBackup}>
                {t(preview?.outdated ? '下载旧备份' : '下载浏览器备份')}
              </Action>
            )}
            {!loading && props.onDownloadCurrent && (
              <Action tone="quiet" disabled={props.busy} onClick={props.onDownloadCurrent}>
                {t('下载当前编辑稿')}
              </Action>
            )}
            <Action tone="quiet" disabled={loading || props.busy} onClick={loading ? undefined : props.onDiscard}>
              {t('丢弃备份')}
            </Action>
          </div>
        </div>
      </Skeleton>
      {!loading && preview && section && (
        <Modal className="publish-dialog draft-comparison" label={previewLabel}
          initialFocus=".draft-close" onCancel={close}>
          <div className="card-heading">
            <h2>{previewLabel}</h2>
            <Action tone="quiet" className="draft-close" icon="close" aria-label={t('关闭')} onClick={close} />
          </div>
          <p className="draft-identity">{props.identity}</p>
          <SectionNav label="查看备份正文和属性" current={section} onSelect={setSection} items={[
            { id: 'body', label: '正文' },
            { id: 'properties', label: '属性' },
            { id: 'json', label: 'JSON' },
          ]} />
          {section === 'properties' ? (
            <div className="draft-properties" tabIndex={0} role="region" aria-label={t('备份中的内容属性')}>
              {!props.properties.length && t('属性与打开时一致。')}
              {props.properties.map(field => (
                <div className="draft-field-difference" key={field.path}>
                  <strong>{field.label}</strong>
                  {field.original === undefined ? (
                    <div dir="auto">{field.backup}</div>
                  ) : (
                    <dl>
                      <div>
                        <dt>{t(preview.outdated ? '旧备份中的值' : '备份中的值')}</dt>
                        <dd dir="auto">{field.backup}</dd>
                      </div>
                      <div>
                        <dt>{t('打开时的版本')}</dt>
                        <dd dir="auto">{field.original}</dd>
                      </div>
                    </dl>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <textarea
              key={section}
              readOnly
              aria-label={t(section === 'body' ? '备份正文' : '备份中的内容属性')}
              value={section === 'body' ? preview.body : JSON.stringify(preview.values, null, 2)}
            />
          )}
        </Modal>
      )}
    </>
  );
}
