import { languageName, locale, setLocale, useTranslation } from '../i18n';

export default function LanguageSwitcher() {
  const t = useTranslation();
  return <label className="language-switcher">
    <span className="sr-only">{t('界面语言')}</span>
    <span className="language-short" aria-hidden="true">{languageName(locale.value)}</span>
    <select value={locale.value} aria-label={t('界面语言')} onChange={event => setLocale(event.currentTarget.value)}>
      <option value="en">{languageName('en')}</option>
      <option value="zh-CN">简体中文</option>
    </select>
  </label>;
}
