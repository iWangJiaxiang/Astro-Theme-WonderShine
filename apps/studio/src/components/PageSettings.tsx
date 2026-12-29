import { pageProfile } from '../../shared/page-settings';
import { useTranslation } from '../i18n';
import { useState } from 'react';
import SettingsView from './SettingsView';
import { SectionNav } from './SectionNav';
import { usePageSection } from '../page-sections';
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
  const [selected, setSelected] = usePageSection('template:' + props.layout);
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
          {!profile.groups.length && <h2>{t('{name}设置', { name: t(profile.label) })}</h2>}
          {!profile.groups.length ? <p>{t(profile.description)}</p> : null}
          {profile.groups.length ? (
            <p className="muted small">{t('模板设置需单独保存，使用该模板及继承这些设置的其他语言页面也会受影响。只改本页请编辑正文。')}</p>
          ) : null}
        </div>
      )}
      {profile.groups.length ? (
        <div className="template-settings-layout">
          {!singleGroup && (
            <SectionNav
              label="页面配置分组"
              className="settings-group-tabs"
              items={profile.groups.map(group => ({ ...group, disabled: dirty && active !== group.id }))}
              current={active}
              onSelect={setSelected}
            />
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
