import { useState, type FormEvent } from 'react';
import type { SiteSetup } from '../../shared/site-setup';
import { locale, useTranslation } from '../i18n';
import { Action, SwitchField } from './design/Controls';
import { ContentGroupSummary } from './ContentGroup';
import { newSiteAddress, validateSiteTimezone } from '../../core/site-settings';

type Props = {
  directory: string;
  busy: boolean;
  onChooseDirectory?(): void;
  onCreate(site: SiteSetup): void;
};

export default function NewSiteForm({ directory, busy, onChooseDirectory, onCreate }: Props) {
  const t = useTranslation();
  const [language, setLanguage] = useState(locale.value);
  const [bilingual, setBilingual] = useState(false);
  const [navigation, setNavigation] = useState<SiteSetup['navigation']>('activity');
  const menuItems = {
    basic: t('文章、关于'),
    activity: t('文章、动态、时间线、关于'),
    all: t('文章、动态、时间线、系列、话题、关于'),
  };
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !directory) return;
    const fields = new FormData(event.currentTarget);
    const address = String(fields.get('address')).trim();
    const timezone = String(fields.get('timezone')).trim();
    for (const name of ['address', 'timezone']) {
      const input = event.currentTarget.elements.namedItem(name) as HTMLInputElement;
      input.setCustomValidity('');
      try {
        if (name === 'address') newSiteAddress(address);
        if (name === 'timezone') validateSiteTimezone(timezone);
      } catch (error) {
        input.closest('details')!.open = true;
        input.setCustomValidity(t((error as Error).message));
        input.reportValidity();
        return;
      }
    }
    onCreate({
      title: String(fields.get('title')).trim(),
      author: String(fields.get('author')).trim(),
      description: String(fields.get('description')).trim(),
      address,
      timezone,
      language,
      ...(bilingual && { bilingual }),
      navigation,
    });
  }

  return (
    <form onSubmit={submit} className="new-site-form"
      onInvalid={event => {
        const details = (event.target as HTMLElement).closest('details');
        if (details) details.open = true;
      }}
      onInput={event => {
        if (event.target instanceof HTMLInputElement) event.target.setCustomValidity('');
      }}>
      <fieldset disabled={busy} className="connection-form-fields">
        <div className="new-site-destination">
          {onChooseDirectory && (
            <Action icon="folder" onClick={onChooseDirectory}>
              {directory ? t('更换文件夹') : t('选择空文件夹')}
            </Action>
          )}
          {directory && <strong dir="auto">{directory}</strong>}
          <p className="muted small">
            {onChooseDirectory
              ? t('在空文件夹中创建本地 Git 仓库和首次提交。无需注册，内容只保存在这台电脑上。')
              : t('将在服务器配置的目录中创建 Git 仓库和首次提交。保存不会自动推送或部署。')}
          </p>
        </div>
        <div className="connection-fields">
          <label className="field">
            <span>{t('站点名称')}</span>
            <input name="title" required maxLength={100} pattern=".*\S.*" placeholder={t('我的博客')} />
          </label>
          <label className="field">
            <span>{t('作者')}</span>
            <input name="author" required maxLength={100} pattern=".*\S.*" placeholder={t('公开显示的名字')} />
          </label>
        </div>
        <label className="field">
          <span>{t('站点简介（选填）')}</span>
          <input name="description" maxLength={500} />
        </label>
        <label className="field">
          <span>{t('博客主语言')}</span>
          <select value={language} onChange={event => setLanguage(event.target.value as SiteSetup['language'])}>
            <option value="zh-CN" lang="zh-CN">简体中文</option>
            <option value="en" lang="en">English</option>
          </select>
          <small className="muted">{t('主语言决定文章文件名和网址。以后切换 Studio 界面语言不会改变博客语言。')}</small>
        </label>
        <SwitchField
          label={t('同时开通简体中文和英语')}
          hint={t('为两种语言分别创建导航和基础页面。文章和动态的译文由你添加。')}
          checked={bilingual}
          disabled={busy}
          onChange={setBilingual}
        />
        <label className="field">
          <span>{t('初始导航')}</span>
          <select value={navigation} onChange={event => setNavigation(event.target.value as SiteSetup['navigation'])}>
            <option value="basic">{t('精简导航')}</option>
            <option value="activity">{t('含动态和时间线')}</option>
            <option value="all">{t('完整导航')}</option>
          </select>
          <small>{menuItems[navigation]}</small>
          <small className="muted">{navigation === 'basic'
            ? t('动态默认关闭，之后可在「动态页面」开启。')
            : t('主题会自动插入动态和时间线。其他链接可在「导航菜单」调整。')}</small>
        </label>
        <details className="connection-options">
          <ContentGroupSummary chevron>{t('正式网址和时区')}</ContentGroupSummary>
          <div className="connection-option-fields">
            <label className="field">
              <span>{t('站点地址')}</span>
              <input name="address" inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={2048} placeholder="https://blog.example.com" />
              <small className="muted">{t('还没有域名可以留空。示例域名仅用于预览，上线前请在「站点信息」填入正式网址。')}</small>
            </label>
            <label className="field">
              <span>{t('站点时区')}</span>
              <input name="timezone" required maxLength={100} defaultValue={Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'} />
              <small className="muted">{t('所有语言使用同一时区，例如 Asia/Shanghai 或 America/New_York。')}</small>
            </label>
          </div>
        </details>
        <Action tone="primary" type="submit" className="wide" disabled={busy || !directory}>
          {busy ? t('正在创建博客…') : t('创建并打开博客')}
        </Action>
      </fieldset>
    </form>
  );
}
