import { useContext, useRef, useState } from 'react';
import {
  campaignUrl, genericChannel, promotionSettings,
  shortLinkTarget, utmFields, validatePromotion,
  type Campaign, type Promotion, type ShortLink, type UtmValues,
} from '../../../../packages/theme/src/lib/promotion';
import { fieldValidation } from '../form-context';
import { useTranslation } from '../i18n';
import { saveContext } from '../save-preferences';
import { promotionQR } from '../promotion-qr';
import { isPublicRoot } from '../../shared/site-address.mjs';
import { publicContentUrl } from '../thread-detail';
import { Action } from './design/Controls';
import { ContentGroupSummary } from './ContentGroup';
import FormField from './FormField';
import Modal from './Modal';
import SelectionField from './SelectionField';
import ValueEditor from './ValueEditor';

const fieldNames = {
  utm_source: '流量来源',
  utm_medium: '媒介',
  utm_campaign: '活动名称',
  utm_content: '广告内容',
  utm_term: '关键词',
  utm_id: '活动 ID',
  utm_source_platform: '来源平台',
  utm_creative_format: '创意格式',
  utm_marketing_tactic: '推广策略',
};

export function UtmFields({ values, aliases, onChange }: {
  values: UtmValues;
  aliases?: boolean;
  onChange(values: UtmValues): void;
}) {
  const t = useTranslation();
  return (
    <div className="promotion-fields">
      {utmFields.map(field => (
        <FormField key={field} name={(aliases ? 'shortlinks.aliases.' : 'campaign.') + field}
          label={t(fieldNames[field]) + ' (' + field + ')'} value={values[field] || ''}
          onChange={value => onChange({ ...values, [field]: String(value) })} />
      ))}
    </div>
  );
}

export function CampaignFields({ campaign, onChange, path = 'shortlinks.parameters' }: {
  campaign: Campaign;
  path?: string;
  onChange(next: Campaign): void;
}) {
  const t = useTranslation();
  const validation = useContext(fieldValidation);
  const invalid = validation && Object.keys(validation.errors).find(name => name.startsWith(path + '.'));
  return (
    <details className="promotion-options">
      <ContentGroupSummary>
        {t('UTM 与自定义参数')}
        {invalid && <small className="danger" role="status">{t(validation.errors[invalid])}</small>}
      </ContentGroupSummary>
      <p className="muted small">{t('留空时使用渠道和目标的默认值。广告内容可填写 {channel} 和 {entry}，分别代表渠道码和入口形式。')}</p>
      <UtmFields values={campaign.utm} onChange={utm => onChange({ ...campaign, utm })} />
      <ValueEditor label={t('自定义参数')} name={path} value={campaign.parameters} allowExtraFields={false}
        onChange={parameters => onChange({ ...campaign, parameters: parameters as Campaign['parameters'] })} />
      <p className="muted small">{t('同名参数会替换目标网址中的原值。请勿放入个人信息或密钥。')}</p>
    </details>
  );
}

type Props = {
  settings: Promotion;
  address: string;
  initialChannel?: string;
} & ({ link: ShortLink; campaign?: never } | { campaign: Campaign; link?: never });

export function CampaignLinks({ settings, address, link, campaign, initialChannel }: Props) {
  const t = useTranslation();
  const preference = link && 'studio-shortlink-channel:' + saveContext.value.scope + ':' + link.code;
  const [selected, setSelected] = useState(() => {
    if (initialChannel !== undefined) return initialChannel;
    if (!preference) return '';
    try {
      return sessionStorage.getItem(preference) ?? '';
    } catch {
      return '';
    }
  });
  const [copyResult, setCopyResult] = useState<{ url: string; manual: boolean }>();
  const copyAttempt = useRef(0);
  const [feedback, setFeedback] = useState('');
  const [qr, setQR] = useState<{ image: string; url: string }>();
  const [loading, setLoading] = useState(false);
  const qrTrigger = useRef<HTMLButtonElement>(null);
  const channels = [genericChannel, ...settings.channels];
  const channel = channels.find(item => item.code === selected) ?? genericChannel;

  // Opening a distributed URL previews its channel without changing the user's preference.
  function chooseChannel(value: string) {
    const code = value === 'generic' ? '' : value;
    setSelected(code);
    clearFeedback();
    if (!preference) return;
    try {
      if (code) sessionStorage.setItem(preference, code);
      else sessionStorage.removeItem(preference);
    } catch {
      // The current selection still works when tab storage is unavailable.
    }
  }

  function preview(entry: 'link' | 'qr') {
    if (link) {
      const target = shortLinkTarget(settings, link, channel, entry);
      const url = publicContentUrl(target.path, address);
      if (!url) throw new Error('请先在站点信息中设置正式网址');
      return { url, destination: target.destination };
    }
    const path = new URL(address).pathname.split('/').filter(Boolean);
    const code = decodeURIComponent(path.at(-1) || 'article');
    const result = campaignUrl(address, campaign, channel, entry, code, settings.aliases);
    return { url: result.destination, destination: result.destination };
  }

  let textLink, qrLink;
  try {
    if (!link) {
      validatePromotion(promotionSettings({ channels: settings.channels, aliases: settings.aliases }));
    }
    textLink = preview('link');
    qrLink = preview('qr');
  } catch (error) {
    return <p className="danger small" role="status">{t(error instanceof Error ? error.message : '推广设置无效')}</p>;
  }

  function clearFeedback() {
    copyAttempt.current++;
    setCopyResult(undefined);
    setFeedback('');
  }

  async function copy(url: string) {
    clearFeedback();
    const attempt = copyAttempt.current;
    try {
      await navigator.clipboard.writeText(url);
      if (attempt === copyAttempt.current) setCopyResult({ url, manual: false });
    } catch {
      if (attempt === copyAttempt.current) setCopyResult({ url, manual: true });
    }
  }

  async function showQR(url: string) {
    clearFeedback();
    setLoading(true);
    try {
      const image = await promotionQR(url);
      setQR({ image, url });
    } catch {
      setFeedback('无法生成二维码，请缩短网址后重试');
    } finally {
      setLoading(false);
    }
  }

  const display = textLink;
  const copied = copyResult?.manual ? undefined : copyResult?.url;
  const manual = copyResult?.manual && (copyResult.url === display.url || (!link && copyResult.url === address));
  const qrAddress = qrLink.url;
  const copyLabel = t(link ? '复制短链' : '复制推广链接');
  return (
    <div className="promotion-stack">
      <SelectionField name="promotion-channel" label={t('投放渠道')} value={channel.code || 'generic'}
        hint={link ? t('每个渠道都有独立的短链和二维码。当前标签页会记住你的选择。') : undefined}
        options={channels.map(item => ({ value: item.code || 'generic', label: item.code ? item.name : t(item.name) }))}
        onChange={next => chooseChannel(String(next))} />
      <output className="promotion-preview">{display.url}</output>
      {!isPublicRoot(new URL(display.url).origin) && (
        <small className="muted">{t('当前为预览地址，请在对外分发前设置正式域名。')}</small>
      )}
      <div className="row">
        <Action tone="primary" icon="link" onClick={() => void copy(display.url)}>
          <span className="campaign-copy-label" data-label={copyLabel} aria-live="polite">
            {copied === display.url ? t('已复制') : copyLabel}
          </span>
        </Action>
        <Action ref={qrTrigger} busy={loading} onClick={() => void showQR(qrAddress)}>{t('生成二维码')}</Action>
        {!link && (
          <Action onClick={() => void copy(address)}>
            <span className="campaign-copy-label" data-label={t('复制原文链接')} aria-live="polite">
              {t(copied === address ? '已复制' : '复制原文链接')}
            </span>
          </Action>
        )}
      </div>
      {manual && (
        <label className="field" role="status">
          {t('无法自动复制，请手动复制链接。')}
          <textarea readOnly rows={3} value={copyResult.url} onFocus={event => event.currentTarget.select()} />
        </label>
      )}
      {feedback && <p role="alert">{t(feedback)}</p>}
      {link && <small className="muted">{t('跳转目标')}<br/>{display.destination}</small>}
      {qr && (
        <Modal label={t('推广二维码')} className="creation-modal" returnFocus={qrTrigger.current}
          onCancel={() => setQR(undefined)}>
          <div className="modal promotion-stack">
            <h3>{t('推广二维码')}</h3>
            <img className="promotion-qr" src={qr.image} alt={t('推广二维码')} />
            <output className="promotion-preview">{qr.url}</output>
            <div className="row">
              <a href={qr.image} download={(link?.code || 'article') + '-' + (channel.code || 'generic') + '.png'}>
                {t('下载 PNG')}
              </a>
              <Action onClick={() => setQR(undefined)}>{t('关闭')}</Action>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
