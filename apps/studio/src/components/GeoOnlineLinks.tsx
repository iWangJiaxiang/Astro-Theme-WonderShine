import { useState } from 'react';
import type { ArticleSummary, ContentLanguages } from '../../shared/types';
import { isPublishedContent, publicContentUrl } from '../thread-detail';
import { useTranslation } from '../i18n';
import { Action, SettingsSection } from './design/Controls';
import SelectionField from './SelectionField';
import Icon from './Icon';

type Props = {
  siteUrl?: string;
  languages?: ContentLanguages;
  language?: string;
  items: ArticleSummary[];
};

export default function GeoOnlineLinks({ siteUrl, languages, language, items }: Props) {
  const t = useTranslation();
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');
  const current = language || languages?.defaultLanguage;
  const home = current && current !== languages?.defaultLanguage ? '/' + current + '/' : '/';
  const published = items.filter(item =>
    item.publicPath && !item.linkWarning && (item.lang ?? languages?.defaultLanguage) === current
      && isPublishedContent(item, Date.now(), languages?.timezone));
  const about = published.find(item => item.layout?.replace(/^page\//, '').replace(/\.html$/, '') === 'about');
  const documents = published.filter(item => item.publicPath?.endsWith('/') && !item.excludeMarkdown
    && ['article', 'collection', 'thread', 'topic'].includes(item.kind) && !/\/_index(?:\.[^.]+)?\.md$/.test(item.path));
  const selectedItem = documents.find(item => item.path === selected);

  async function copy(address: string) {
    try {
      await navigator.clipboard.writeText(address);
      setMessage(t('已复制链接'));
    } catch {
      setMessage(t('无法自动复制，请手动复制链接。') + ' ' + address);
    }
  }

  function onlineLink(path: string, title: string) {
    const address = publicContentUrl(path, siteUrl);
    if (!address) return null;
    return (
      <div className="geo-link">
        <a href={address} target="_blank" rel="noopener noreferrer" onClick={event => {
          if (!('__TAURI_INTERNALS__' in window)) return;
          event.preventDefault();
          void import('@tauri-apps/plugin-opener').then(opener => opener.openUrl(address))
            .catch(() => setMessage(t('无法打开主站，请检查系统浏览器。')));
        }}>
          <strong>{title} <Icon name="external" size={14} /></strong>
          <small>{path}</small>
        </a>
        <Action tone="quiet" icon="copy" aria-label={t('复制链接') + ' ' + path} onClick={() => void copy(address)} />
      </div>
    );
  }

  return (
    <SettingsSection title={t('线上链接')}>
      {!publicContentUrl('/', siteUrl) ? (
        <p className="muted full-width">{t('请先在站点信息中填写正式站点地址。')}</p>
      ) : (
        <>
          <p className="muted small full-width">{t('打开的是已部署网站。保存设置后需重新部署，部分文件可能尚不存在。')}</p>
          {onlineLink(home + 'llms.txt', t('AI 目录'))}
          {onlineLink(home + 'llms-full.txt', t('全文合集'))}
          {about?.publicPath && onlineLink(about.publicPath, t('关于页'))}
          {onlineLink('/sitemap.xml', t('站点地图'))}
          {onlineLink('/robots.txt', t('抓取规则'))}
          {onlineLink('/robot.txt', t('兼容路径'))}
          {documents.length > 0 && (
            <div className="full-width geo-document">
              <SelectionField name="geo.document" label={t('单篇 Markdown')} value={selected}
                options={documents.map(item => ({ value: item.path, label: item.title || item.path }))}
                onChange={path => { setSelected(String(path)); setMessage(''); }} />
              {selectedItem?.publicPath && onlineLink(selectedItem.publicPath + 'index.md', 'Markdown')}
            </div>
          )}
          {message && <small className="full-width" role="status">{message}</small>}
        </>
      )}
    </SettingsSection>
  );
}
