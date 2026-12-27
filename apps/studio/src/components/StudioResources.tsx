import { useState } from 'react';
import { useTranslation } from '../i18n';
import Icon from './Icon';

const project = 'https://github.com/iWangJiaxiang/WonderShine';
const guides = 'https://wondershine.jiaxiang.wang/docs/';
function communityLink() {
  const configured = import.meta.env?.VITE_STUDIO_COMMUNITY_URL;
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
    } catch {
      // Keep the public project support channel available on misconfigured builds.
    }
  }
  return null;
}

type Resource = { label: string; url: string };

export default function StudioResources({ deployment = false, links }: { deployment?: boolean; links?: Resource[] }) {
  const t = useTranslation();
  const [failed, setFailed] = useState('');
  const community = communityLink();
  const resources = links ?? [
    {
      label: deployment ? t('AI 部署文档') : t('建站指南'),
      url: guides + (deployment ? 'ai-deployment/' : 'getting-started/'),
    },
    community
      ? { label: t('社群与反馈'), url: community }
      : { label: t('问题反馈'), url: project + '/issues' },
  ];
  return (
    <div className="studio-resources">
      {resources.map(({ label, url }) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer" onClick={event => {
          if (!('__TAURI_INTERNALS__' in window)) return;
          event.preventDefault();
          setFailed('');
          void import('@tauri-apps/plugin-opener')
            .then(opener => opener.openUrl(url))
            .catch(() => setFailed(url));
        }}>
          {label}
          <Icon name="external" size={14} />
        </a>
      ))}
      {failed && <p role="alert">{t('无法打开浏览器，请复制链接。')} {failed}</p>}
    </div>
  );
}
