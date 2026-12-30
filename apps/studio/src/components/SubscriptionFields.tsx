import {
  absoluteChannelUrl,
  channelIcon,
  feedName,
  feedPrompt,
  isSubscriptionFeed,
  qrSubscriptionTips,
} from '../../../../packages/theme/src/lib/subscription-channels';
import type { Json, Settings } from '../../shared/types';
import { useTranslation } from '../i18n';
import FormField from './FormField';
import SelectionField from './SelectionField';

export type SubscriptionOptions = NonNullable<Settings['subscription']> & {
  generated: boolean;
  prompt: string;
};

type Props = {
  path: string;
  value: Record<string, Json>;
  subscription?: SubscriptionOptions;
  onChange(channel: Record<string, Json>): void;
};

export default function SubscriptionFields({ path, value, subscription, onChange }: Props) {
  const t = useTranslation();
  const type = String(value.type ?? 'link');
  const feed = isSubscriptionFeed(type);
  const qr = type === 'qrcode';
  const language = subscription?.language || 'en';
  const defaultTitle = feedName(type, language);
  const title = String(value.name ?? '').trim() || defaultTitle;
  const template = String(value.description ?? '').trim() || subscription?.prompt || '';
  const prompt = feedPrompt(template, title, type, language);
  const address = absoluteChannelUrl(subscription?.feeds[type] || '', subscription?.baseUrl || '');

  function change(key: string, next: Json) {
    onChange({ ...value, [key]: next });
  }

  return (
    <div className="object-fields">
      {!feed && (
        <SelectionField
          name={path + '.type'}
          label={t('渠道类型')}
          value={type}
          options={[
            { value: 'link', label: t('自定义链接') },
            { value: 'qrcode', label: t('二维码') },
          ]}
          allowCustomValues={false}
          onChange={next => change('type', next)}
        />
      )}
      <FormField
        name={path + '.name'}
        label={feed ? '渠道名称（可选）' : '渠道名称'}
        hint={feed ? '这个名称显示在订阅卡片上。订阅文件中的频道标题由站点名称和内容类型生成。' : undefined}
        placeholder={defaultTitle}
        value={value.name}
        required={!feed}
        onChange={name => change('name', name)}
      />
      {type === 'link' && (
        <FormField
          name={path + '.url'}
          label="订阅链接"
          value={value.url}
          required
          onChange={url => change('url', url)}
        />
      )}
      {qr && (
        <FormField
          name={path + '.image'}
          label="二维码图片"
          value={value.image}
          required
          onChange={image => change('image', image)}
        />
      )}
      <FormField
        name={path + '.description'}
        label={feed ? '提示文字模板' : '卡片说明（可选）'}
        placeholder={feed ? subscription?.prompt : undefined}
        hint={feed ? '留空沿用默认提示。支持 {name}、{format} 和 {url}。省略 {url} 时，地址自动另起一行。' : undefined}
        value={value.description}
        kind={qr ? 'text' : 'textarea'}
        onChange={description => change('description', description)}
      />
      {qr && (
        <FormField
          name={path + '.tips'}
          label="弹窗提示文字"
          placeholder={qrSubscriptionTips(language)}
          value={value.tips}
          kind="textarea"
          onChange={tips => change('tips', tips)}
        />
      )}
      {feed && (
        <div className="channel-preview" aria-label={t('提示预览')} role="group">
          <strong>{title}</strong>
          {address && <div>{prompt.before}<bdi dir="ltr">{address}</bdi>{prompt.after}</div>}
          {(!subscription?.generated || !address) && <small>{t('此语言尚未生成该订阅源，页面会隐藏此渠道。')}</small>}
        </div>
      )}
      <FormField
        name={path + '.icon'}
        label="图标"
        value={channelIcon(value)}
        onChange={icon => change('icon', icon)}
      />
    </div>
  );
}
