import type { SaveMode } from '../../shared/save';
import type { ContentLanguages } from '../../shared/types';
import { api, errorMessage } from '../api';
import { t, type Message } from '../i18n';
import { component } from '../react-component';
import { onBeforeUnmount, onMounted, ref } from '../reactivity';
import { saveContext } from '../save-preferences';
import { ErrorNotice } from './ErrorNotice';
import LoadingState from './LoadingState';
import SettingsView from './SettingsView';

type Props = { group: string; initialLanguages?: ContentLanguages };
type Events = { dirty: [value: boolean]; saved: []; exit: [] };

export default component<Props, Events>('LocalizedSettings', (props, emit) => {
  const preference = 'studio-settings-language:' + saveContext.value.scope;
  const languages = ref<ContentLanguages>();
  const selected = ref('');
  const mode = ref<SaveMode>(saveContext.value.defaultMode);
  const error = ref<Message>('');
  let alive = true;

  async function loadLanguages(initial?: ContentLanguages) {
    error.value = '';
    try {
      const result = initial ?? await api<ContentLanguages>('/content-languages');
      if (!alive) return;
      let preferred = selected.value;
      try {
        preferred = sessionStorage.getItem(preference) || preferred;
      } catch {
        // The default language is also usable without session storage.
      }
      selected.value = result.languages.includes(preferred) ? preferred : result.defaultLanguage;
      languages.value = result;
    } catch (cause) {
      if (alive) error.value = errorMessage(cause);
    }
  }

  function switchLanguage(language: string, saveMode: SaveMode) {
    if (!alive || !languages.value?.languages.includes(language)) return;
    mode.value = saveMode;
    selected.value = language;
    try {
      sessionStorage.setItem(preference, language);
    } catch {
      // Retain the current selection in memory.
    }
  }

  onMounted(() => { void loadLanguages(props.initialLanguages); });
  onBeforeUnmount(() => { alive = false; });

  return () => {
    if (error.value) return <>
      <ErrorNotice message={error.value} source="LocalizedSettings" />
      <button type="button" className="secondary" onClick={() => loadLanguages()}>{t('重试')}</button>
    </>;
    if (!languages.value) return <LoadingState label="正在加载站点…" compact />;

    const multilingual = languages.value.languages.length > 1;
    return <SettingsView key={selected.value} group={props.group} languages={languages.value}
      language={multilingual || props.group === 'activity' ? selected.value : undefined}
      initialMode={mode.value} onChangeLanguage={switchLanguage} onDefaultLanguageChanged={loadLanguages}
      onExit={() => emit('exit')} onDirty={value => emit('dirty', value)} onSaved={() => emit('saved')} />;
  };
});
