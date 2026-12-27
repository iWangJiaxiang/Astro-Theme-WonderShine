import { useRef, useState } from 'react';
import {
  campaignUrl, checkParameters, genericChannel, ParameterNameError, promotionSettings,
  shortLinkTarget, utmFields, validatePromotion,
  type Campaign, type Promotion, type ShortLink, type UtmValues,
} from '../../../../packages/theme/src/lib/promotion';
import { useTranslation } from '../i18n';
import { promotionQR } from '../promotion-qr';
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
  let invalidAlias: ParameterNameError | undefined;
  if (aliases) {
    try {
      checkParameters(values);
    } catch (error) {
      if (error instanceof ParameterNameError) invalidAlias = error;
    }
  }
  return (
    <div className="promotion-fields">
      {utmFields.map(field => (
        <div key={field}>
          <FormField name={(aliases ? 'aliases.' : 'campaign.') + field}
            label={t(fieldNames[field]) + ' (' + field + ')'} value={values[field] || ''}
            onChange={value => onChange({ ...values, [field]: String(value) })} />
          {invalidAlias && invalidAlias.key.toLowerCase() === values[field]?.toLowerCase() && (
            <p role="alert" className="danger small">{t(invalidAlias.message)}</p>
          )}
        </div>
      ))}
    </div>
  );
}

export function CampaignFields({ campaign, onChange }: {
  campaign: Campaign;
  onChange(next: Campaign): void;
}) {
  const t = useTranslation();
  return (
    <details className="promotion-options">
      <ContentGroupSummary>{t('UTM 与自定义参数')}</ContentGroupSummary>
      <p className="muted small">{t('留空时使用渠道和目标的默认值。广告内容可填写 {channel} 和 {entry}，分别代表渠道码和入口形式。')}</p>
      <UtmFields values={campaign.utm} onChange={utm => onChange({ ...campaign, utm })} />
      <ValueEditor label={t('自定义参数')} name="shortlinks.parameters" value={campaign.parameters} allowExtraFields={false}
        onChange={parameters => onChange({ ...campaign, parameters: parameters as Campaign['parameters'] })} />
      <p className="muted small">{t('同名参数会替换目标网址中的原值。请勿放入个人信息或密钥。')}</p>
    </details>
  );
}

type Props = {
  settings: Promotion;
  address: string;
} & ({ link: ShortLink; campaign?: never } | { campaign: Campaign; link?: never });

export function CampaignLinks({ settings, address, link, campaign }: Props) {
  const t = useTranslation();
  const [selected, setSelected] = useState('');
  const [copied, setCopied] = useState('');
  const [feedback, setFeedback] = useState('');
  const [qr, setQR] = useState<{ image: string; url: string }>();
  const [loading, setLoading] = useState(false);
  const qrTrigger = useRef<HTMLButtonElement>(null);
  const channels = [genericChannel, ...settings.channels];
  const channel = channels.find(item => item.code === selected) ?? genericChannel;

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
    if (link) {
      // Include every owner of this path, but don't let a different unfinished draft block a saved link.
      const owners = settings.links.filter(item => item.code === link.code);
      validatePromotion({ ...settings, links: owners }, address);
    } else {
      validatePromotion(promotionSettings({ channels: settings.channels, aliases: settings.aliases }));
    }
    textLink = preview('link');
    qrLink = preview('qr');
  } catch (error) {
    return <p className="danger small" role="status">{t(error instanceof Error ? error.message : '推广设置无效')}</p>;
  }

  async function copy(url: string) {
    setFeedback('');
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
    } catch {
      setFeedback('复制失败，请手动复制下方网址');
    }
  }

  async function showQR(url: string) {
    setFeedback('');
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
  const qrAddress = qrLink.url;
  return (
    <div className="promotion-stack">
      <SelectionField name="promotion-channel" label={t('投放渠道')} value={channel.code || 'generic'}
        options={channels.map(item => ({ value: item.code || 'generic', label: item.code ? item.name : t(item.name) }))}
        onChange={next => { setSelected(String(next)); setCopied(''); setFeedback(''); }} />
      <div className="row">
        <Action tone="primary" icon="link" onClick={() => void copy(display.url)}>
          {t(copied === display.url ? '已复制' : link ? '复制短链' : '复制推广链接')}
        </Action>
        <Action ref={qrTrigger} busy={loading} onClick={() => void showQR(qrAddress)}>{t('生成二维码')}</Action>
        {!link && <Action onClick={() => void copy(address)}>{t(copied === address ? '已复制' : '复制原文链接')}</Action>}
      </div>
      {feedback && <p role="alert">{t(feedback)}</p>}
      <output className="promotion-preview">{display.url}</output>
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
