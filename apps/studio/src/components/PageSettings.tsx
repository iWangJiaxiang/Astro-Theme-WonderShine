import { pageProfile } from '../../shared/page-settings';
import { useTranslation } from '../i18n';
import { useState } from 'react';
import SettingsView from './SettingsView';
import { SectionNav } from './SectionNav';
import { usePageSection } from '../page-sections';
type Props = {
  layout: string;
  body: string;
  contentDirty?: boolean;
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
            <p className="muted small">{t('切换分组前请先保存或放弃更改。保存会影响使用此模板的页面和继承设置的其他语言。')}</p>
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
          {props.language ? (
            <SettingsView
              key={`${active}:${props.language}`}
              group={active}
              language={props.language}
              legacyShortcode={active === 'page-subscribe' && props.layout !== 'subscribe'}
              embedded
              contentDirty={props.contentDirty}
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
