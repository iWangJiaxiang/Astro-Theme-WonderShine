import { pageProfile } from '../../shared/page-settings';
import { useTranslation } from '../i18n';
import { useState } from 'react';
import SettingsView from './SettingsView';
type Props = {
  layout: string;
  body: string;
  language: string;
  onDirty?(value: boolean): void;
  onExit?(): void;
};

export default function PageSettings(props: Props) {
  const t = useTranslation();
  const profile = pageProfile(props.layout, props.body);
  const singleGroup = profile.groups.length === 1;
  const [selected, setSelected] = useState('');
  const [dirty, setDirty] = useState(false);
  const active = profile.groups.find((group) => group.id === selected)?.id ?? profile.groups[0]?.id ?? '';
  function updateDirty(value: boolean) {
    setDirty(value);
    props.onDirty?.(value);
  }
  return (
    <section aria-label={t('页面专属设置')} className="page-template-settings">
      {!singleGroup && (
        <div className="template-intro">
          <h2>
            {t('{name}设置', {
              name: t(profile.label),
            })}
          </h2>
          {!profile.groups.length ? <p>{t(profile.description)}</p> : null}
          {profile.groups.length ? (
            <p className="muted small">{t('同语言、同模板的页面共享设置，需单独保存。')}</p>
          ) : null}
        </div>
      )}
      {profile.groups.length ? (
        <div className="template-settings-layout">
          {!singleGroup && (
            <nav aria-label={t('页面配置分组')} className="settings-group-tabs">
              {profile.groups.map((group) => (
                <button
                  key={group.id}
                  aria-current={active === group.id ? 'true' : undefined}
                  disabled={dirty && active !== group.id}
                  className={active === group.id ? 'active' : undefined}
                  onClick={() => {
                    setSelected(group.id);
                  }}
                >
                  {t(group.label)}
                </button>
              ))}
            </nav>
          )}
          {dirty && !singleGroup ? (
            <p className="muted small">
              {t('请先保存当前设置，或通过「放弃更改并重新加载」丢弃修改，再切换配置分组。')}
            </p>
          ) : null}
          {props.language ? (
            <SettingsView
              key={`${active}:${props.language}`}
              group={active}
              language={props.language}
              legacyShortcode={active === 'page-subscribe' && props.layout !== 'subscribe'}
              embedded
              singleGroup={singleGroup}
              groupLabel={
                !singleGroup ? profile.groups.find((group) => group.id === active)?.label : undefined
              }
              onExit={props.onExit}
              onDirty={updateDirty}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
