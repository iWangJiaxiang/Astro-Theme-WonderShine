import { useEffect, useId, useRef, useState } from 'react';
import { Action } from './design/Controls';
import type { SaveMode } from '../../shared/save';
import type { ContentLanguages } from '../../shared/types';
import { api, errorMessage } from '../api';
import { languageName, useTranslation, type Message } from '../i18n';
import { saveContext } from '../save-preferences';
import { ErrorNotice } from './ErrorNotice';
import LoadingState from './LoadingState';
import SettingsView from './SettingsView';
import type { PageBackAction } from './PageBackButton';
import { pageProfile } from '../../shared/page-settings';
import { SectionNav } from './SectionNav';
import { Toast } from './Toast';
import { usePageSection } from '../page-sections';

type Props = {
  group: string;
  onNavigate?(group: string, field?: string): void;
  focusField?: React.RefObject<string>;
  initialLanguages?: ContentLanguages;
  onDirty?(value: boolean): void;
  onSaved?(): void;
  onExit?(): void;
  onBackAction?(action: PageBackAction | null): void;
};

export default function LocalizedSettings(props: Props) {
  const t = useTranslation();
  const [preference] = useState(() => 'studio-settings-language:' + saveContext.value.scope);
  const [initial] = useState(props.initialLanguages);
  const [languages, setLanguages] = useState<ContentLanguages>();
  const [selected, setSelected] = useState('');
  const [requestedLanguage, setRequestedLanguage] = usePageSection('settings-language');
  const [requestedGroup, setGroup] = usePageSection('template:' + props.group);
  // The keyed settings form is replaced on either switch, including its controls.
  const focusAfterSwitch = useRef<'language' | 'group' | null>(null);
  const [dirty, setDirty] = useState(false);
  const [switchReceipt, setSwitchReceipt] = useState<{ language: string; message: Message }>();
  const switchHintId = useId();
  const profile = props.group === 'about' || props.group === 'friends' ? pageProfile(props.group) : null;
  const [mode, setMode] = useState<SaveMode>(() => saveContext.value.defaultMode);
  const [error, setError] = useState<Message>('');
  const generation = useRef(0);

  async function loadLanguages(seed?: ContentLanguages) {
    const request = ++generation.current;
    setError('');
    try {
      const result = seed ?? (await api<ContentLanguages>('/content-languages'));
      if (generation.current !== request) return;
      let preferred = selected;
      try {
        preferred = sessionStorage.getItem(preference) || preferred;
      } catch {
        /* Optional preference. */
      }
      setSelected(result.languages.includes(preferred) ? preferred : result.defaultLanguage);
      setLanguages(result);
    } catch (cause) {
      if (generation.current === request) setError(errorMessage(cause));
    }
  }

  useEffect(() => {
    void loadLanguages(initial);
    return () => {
      generation.current++;
    };
  }, [initial]);

  function switchLanguage(target: string, saveMode: SaveMode, receipt?: Message) {
    if (!languages?.languages.includes(target)) return;
    setSwitchReceipt(receipt ? { language, message: receipt } : undefined);
    focusAfterSwitch.current = 'language';
    setRequestedLanguage('');
    setMode(saveMode);
    setSelected(target);
    try {
      sessionStorage.setItem(preference, target);
    } catch {
      /* Session only. */
    }
  }

  if (error)
    return (
      <>
        <ErrorNotice message={error} source="LocalizedSettings" />
        <Action type="button" onClick={() => loadLanguages()}>
          {t('重试')}
        </Action>
      </>
    );
  if (!languages) return <LoadingState label="正在加载站点…" layout="settings" />;
  const language = requestedLanguage === 'default' ? languages.defaultLanguage : selected;
  const useStaticList = props.group === 'friends' && languages.staticFriendLanguages?.includes(language);
  const group = requestedGroup || (useStaticList ? 'page-friends-static' : props.group);

  const settings = (
    <SettingsView
      key={language + ':' + group}
      group={group}
      groupLabel={profile ? (props.group === 'about' ? '关于页设置' : '友链管理') : undefined}
      headingControl={profile && (
        <SectionNav
          label="页面配置分组"
          describedBy={dirty ? switchHintId : undefined}
          items={profile.groups.map(item => ({ ...item, disabled: dirty && group !== item.id }))}
          current={group}
          onSelect={nextGroup => {
            if (nextGroup !== group) {
              focusAfterSwitch.current = 'group';
              setSwitchReceipt(undefined);
            }
            setGroup(nextGroup);
          }}
        />
      )}
      discardHint={profile && dirty && (
        <p id={switchHintId} className="muted small" role="status">
          {t('请先保存当前设置，或通过「放弃更改并重新加载」丢弃修改，再切换配置分组。')}
        </p>
      )}
      onNavigate={props.onNavigate}
      focusField={props.focusField}
      focusAfterSwitch={focusAfterSwitch}
      languages={languages}
      language={languages.languages.length > 1 || props.group === 'activity' ? language : undefined}
      initialMode={mode}
      onChangeLanguage={switchLanguage}
      onDefaultLanguageChanged={() => loadLanguages()}
      onExit={props.onExit}
      onBackAction={props.onBackAction}
      onDirty={value => {
        if (value) setSwitchReceipt(undefined);
        setDirty(value);
        props.onDirty?.(value);
      }}
      onSaved={() => {
        setSwitchReceipt(undefined);
        if (group === 'page-friends-layout') void loadLanguages();
        props.onSaved?.();
      }}
    />
  );
  return (
    <>
      {settings}
      {switchReceipt && (
        <Toast>
          <strong>{languageName(switchReceipt.language)}</strong>{' '}
          <div>{t(switchReceipt.message)}</div>
        </Toast>
      )}
    </>
  );
}
