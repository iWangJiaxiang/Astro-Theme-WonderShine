import { useEffect, useRef, useState } from 'react';
import type { ArticleSummary, ContentLanguages, Settings } from '../../shared/types';
import { isSection } from '../../shared/library';
import { normalizeLayout } from '../../../../packages/theme/src/lib/site-config';
import { supportsMarkdown } from '../../../../packages/theme/src/lib/robots';
import { isPublicRoot } from '../../shared/site-address.mjs';
import { isPublishedContent, publicContentUrl } from '../thread-detail';
import { useTranslation } from '../i18n';
import { Action, SettingsSection } from './design/Controls';
import { useStudioPrompt } from './design/Prompt';
import SelectionField from './SelectionField';
import Icon from './Icon';

type Props = {
  config: Settings['geo'];
  languages?: ContentLanguages;
  language?: string;
  items: ArticleSummary[];
};

export default function GeoOnlineLinks({ config, languages, language, items }: Props) {
  const t = useTranslation();
  const { prompt, showPrompt } = useStudioPrompt();
  const siteUrl = config?.siteUrl;
  const [selected, setSelected] = useState('');
  const [feedback, setFeedback] = useState<{ address: string; status: 'copied' | 'manual' | 'openError' }>();
  const attempt = useRef(0);
  useEffect(() => {
    if (feedback?.status !== 'copied') return;
    const timer = setTimeout(() => setFeedback(undefined), 2400);
    return () => clearTimeout(timer);
  }, [feedback]);
  const current = language || languages?.defaultLanguage;
  const home = current && current !== languages?.defaultLanguage ? '/' + current + '/' : '/';
  const published = items.filter(item =>
    item.publicPath && !item.linkWarning && (item.lang ?? languages?.defaultLanguage) === current
      && isPublishedContent(item, Date.now(), languages?.timezone));
  const about = published.find(item => item.layout?.replace(/^page\//, '').replace(/\.html$/, '') === 'about');
  const enabled = config?.enabled !== false && config?.allow !== false;
  const documents = published.filter(item => item.publicPath?.endsWith('/') && !item.excludeMarkdown
    && (!isSection(item) || supportsMarkdown(normalizeLayout(item.layout) || '')));
  const selectedItem = documents.find(item => item.path === selected);

  function checkSettings() {
    if (!config) return;
    const notes = [
      t('检查的是工作区设置，不代表已经部署。'),
      !config.allow ? t('全站禁止抓取。') : config.enabled ? t('已允许抓取并开启 GEO。') : t('GEO 已关闭。'),
      config.blockTraining ? t('已选择禁止 AI 训练爬虫。') : t('训练爬虫沿用通用抓取规则。'),
      !config.hasAuthor ? t('未填写作者姓名。') : config.hasBio ? t('已填写作者和个人简介。') : t('当前语言没有个人简介。'),
      config.showSocial ? t('社交区已开启，符合格式的链接有 {count} 个。', { count: config.validLinks }) : t('社交媒体区已关闭。'),
    ];
    if (config.selectedLinks !== config.validLinks) notes.push(t('存在重复、无效或已删除的社交链接。'));
    if (!isPublicRoot(siteUrl)) notes.push(t('请先在站点信息中填写正式站点地址。'));
    showPrompt({ title: t('检查配置'), message: notes.join(' ') });
  }

  async function copy(address: string) {
    const request = ++attempt.current;
    setFeedback(undefined);
    try {
      await navigator.clipboard.writeText(address);
      if (request === attempt.current) setFeedback({ address, status: 'copied' });
    } catch {
      if (request === attempt.current) setFeedback({ address, status: 'manual' });
    }
  }

  function onlineLink(path: string, title: string) {
    const address = publicContentUrl(path, siteUrl);
    if (!address) return null;
    const status = feedback?.address === address ? feedback.status : undefined;
    return (
      <div className="geo-link">
        <a href={address} target="_blank" rel="noopener noreferrer" onClick={event => {
          if (!('__TAURI_INTERNALS__' in window)) return;
          event.preventDefault();
          void import('@tauri-apps/plugin-opener').then(opener => opener.openUrl(address))
            .catch(() => setFeedback({ address, status: 'openError' }));
        }}>
          <strong>{title} <Icon name="external" size={14} /></strong>
          <small role="status">{status === 'copied' ? t('已复制链接') + ' ' + path : path}</small>
        </a>
        <Action tone="quiet" icon={status === 'copied' ? 'check' : 'copy'}
          aria-label={t('复制链接') + ' ' + path} onClick={() => void copy(address)} />
        <small role="status" className="geo-feedback">
          {status === 'openError' && t('无法打开主站，请检查系统浏览器。')}
          {status === 'manual' && (
            <label className="field">{t('无法自动复制，请手动复制链接。')}
              <textarea rows={2} value={address} readOnly onFocus={event => event.currentTarget.select()} />
            </label>
          )}
        </small>
      </div>
    );
  }

  return (
    <SettingsSection title={t('线上链接')}>
      {prompt}
      {config && <div className="full-width"><Action icon="check" onClick={checkSettings}>{t('检查配置')}</Action></div>}
      {!publicContentUrl('/', siteUrl) ? (
        <p className="muted full-width">{t('请先在站点信息中填写正式站点地址。')}</p>
      ) : (
        <>
          <p className="muted small full-width">{isPublicRoot(siteUrl)
            ? t('打开的是已部署网站。保存设置后需重新部署，部分文件可能尚不存在。')
            : t('当前为预览地址，请在对外分发前设置正式域名。')}</p>
          {enabled && onlineLink(home + 'llms.txt', t('AI 目录'))}
          {enabled && onlineLink(home + 'llms-full.txt', t('全文合集'))}
          {about?.publicPath && onlineLink(about.publicPath, t('关于页'))}
          {onlineLink('/sitemap.xml', t('站点地图'))}
          {onlineLink('/robots.txt', t('抓取规则'))}
          {onlineLink('/robot.txt', t('兼容路径'))}
          {enabled && (
            <div className="full-width geo-document">
              {documents.length > 0 ? (
                <SelectionField name="geo.document" label={t('单篇 Markdown')} value={selected}
                  options={documents.map(item => ({ value: item.path, label: item.title ? item.title + ' (' + item.publicPath + ')' : item.path }))}
                  onChange={path => { attempt.current++; setSelected(String(path)); setFeedback(undefined); }} />
              ) : (
                <p>{t('当前语言暂无可选的单篇 Markdown。')}</p>
              )}
              <p className="muted small">{t('只列出当前语言中可公开、允许抓取且支持 Markdown 的内容。除动态外还需填写正文，话题下的文章不能代替话题正文。')}</p>
              {selectedItem?.publicPath && onlineLink(selectedItem.publicPath + 'index.md', 'Markdown')}
            </div>
          )}
        </>
      )}
    </SettingsSection>
  );
}
