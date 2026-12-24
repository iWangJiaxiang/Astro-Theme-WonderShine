import { setLocale, useLocalePreference, useTranslation } from '../i18n';

export default function LanguageSwitcher() {
  const t = useTranslation();
  const preference = useLocalePreference();
  return (
    <label className="language-switcher">
      <span className="sr-only">{t('界面语言')}</span>
      <select
        value={preference}
        aria-label={t('界面语言')}
        onChange={(event) => setLocale(event.currentTarget.value)}
      >
        <option value="system">{t('跟随系统')}</option>
        <option value="en" lang="en">English</option>
        <option value="zh-CN" lang="zh-CN">简体中文</option>
      </select>
    </label>
  );
}
