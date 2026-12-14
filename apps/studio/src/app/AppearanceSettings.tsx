import { Button } from '@radix-ui/themes';
import { blogStyleFields } from '../../shared/settings';
import { FormField, Icon, SettingsSection, Toast } from '../components';
import { useTranslation } from '../i18n';
import { schemePath } from './appearance';
import { useAppearance } from './StudioTheme';

export function ThemeSwitch() {
  const t = useTranslation();
  const { dark, change } = useAppearance();
  return <button type="button" className="theme-switch" aria-pressed={dark}
    onClick={() => change(schemePath, dark ? 'light' : 'dark')}>
    <Icon name={dark ? 'sun' : 'moon'} size={18} />{t('切换明暗模式')}
  </button>;
}

export function AppearanceSettings() {
  const t = useTranslation();
  const { values, failed, customized, reset, change } = useAppearance();
  return <section className="settings-page" data-settings-group="appearance">
    <div className="page-heading">
      <div><h1>{t('外观样式')}</h1><p className="muted">{t('仅应用于此设备上的 Studio。')}</p></div>
      <Button variant="surface" color="gray" type="button" disabled={!customized} onClick={reset}>
        {t('恢复 Studio 默认外观')}
      </Button>
    </div>
    {failed && <Toast severity="error">{t('无法保存设备外观设置。当前会话仍可使用。')}</Toast>}
    <SettingsSection>
      {blogStyleFields.map(field => <FormField key={field.path} name={field.path} label={field.label}
        modelValue={values[field.path]} onUpdateModelValue={value => change(field.path, String(value))} />)}
    </SettingsSection>
  </section>;
}
