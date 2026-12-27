import { useEffect, useRef, useState } from 'react';
import { targetSite, type Promotion, type ShortLink } from '../../../../packages/theme/src/lib/promotion';
import { useTranslation } from '../i18n';
import { Action, SearchField, SwitchField, TaskRow } from './design/Controls';
import { ContentGroupSummary } from './ContentGroup';
import { CampaignFields, CampaignLinks, UtmFields } from './CampaignTools';
import FormField from './FormField';
import SelectionField from './SelectionField';
import ValueEditor from './ValueEditor';

type Props = {
  settings: Promotion;
  savedLinks: number;
  saving: boolean;
  address: string;
  changed: boolean;
  onChange(next: Promotion): void;
};

export default function PromotionSettings({ settings, savedLinks, saving, address, changed, onChange }: Props) {
  const t = useTranslation();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [selected, select] = useState(-1);
  const newLinkFields = useRef<HTMLDivElement>(null);
  const query = search.trim().toLowerCase();
  const visible = settings.links.map((link, index) => ({ link, index })).filter(({ link, index }) => {
    // Edits should not close a row when its name no longer matches the search.
    if (index === selected) return true;
    if (status !== 'all' && link.enabled !== (status === 'active')) return false;
    return !query || [link.name, link.code, link.url].some(value => value.toLowerCase().includes(query));
  });

  useEffect(() => {
    newLinkFields.current?.querySelector('input')?.focus();
  }, [selected]);

  function addLink() {
    let code: string;
    do {
      code = crypto.randomUUID().slice(0, 6);
    } while (settings.links.some(link => link.code === code));
    const link = { name: '', code, url: '', enabled: true, utm: {}, parameters: [] };
    onChange({ ...settings, links: [...settings.links, link] });
    select(settings.links.length);
    setStatus('all');
    setSearch('');
  }

  function editLink(changes: Partial<ShortLink>) {
    const links = settings.links.map((link, index) => index === selected ? { ...link, ...changes } : link);
    onChange({ ...settings, links });
  }

  return (
    <div className="full-width promotion-stack">
      <div className="row">
        <h3>{t('外站短链')} ({settings.links.length})</h3>
        <Action tone="primary" icon="link" onClick={addLink}>{t('新建短链')}</Action>
      </div>
      {changed && <p role="status" className="muted small">{t('当前为预览。保存并发布博客后，新增和修改的短链才会生效。')}</p>}
      {!settings.sites.length && <p className="muted">{t('请先在目标网站中登记域名，例如 app.example.com。每个域名可以配置多个短链。')}</p>}
      {settings.links.length > 0 && (
        <>
          <SearchField label={t('搜索名称、短码或目标网址')} value={search}
            onChange={value => { select(-1); setSearch(value); }} />
          {(status !== 'all' || settings.links.some(link => !link.enabled)) && (
            <SelectionField name="promotion-status" label={t('短链状态')} value={status}
              options={[
                { value: 'all', label: t('全部短链') },
                { value: 'active', label: t('已启用') },
                { value: 'disabled', label: t('已停用') },
              ]}
              onChange={value => { select(-1); setStatus(String(value)); }} />
          )}
          {!visible.length && <p className="muted" role="status">{t('没有匹配的短链')}</p>}
        </>
      )}
      {visible.map(({ link, index }) => {
        return (
          <div key={index} className="promotion-item">
            <TaskRow title={link.name || t('新建短链')}
              detail={(link.enabled ? '' : t('已停用') + '  ') + '/s/' + link.code + '/  →  ' + link.url}
              onClick={() => select(selected === index ? -1 : index)} />
            {index === selected && (
              <div className="promotion-stack">
                <div className="promotion-fields" ref={index >= savedLinks ? newLinkFields : undefined}>
                  <FormField name="promotion.name" label={t('名称')} value={link.name}
                    onChange={value => editLink({ name: String(value) })} />
                  <FormField name="promotion.code" label={t('短码')} value={link.code}
                    disabled={saving || index < savedLinks} hint={t('首次保存后短码固定，可修改目标或停用短链。')}
                    onChange={value => editLink({ code: String(value) })} />
                </div>
                <FormField name="promotion.destination" label={t('目标网址')} value={link.url}
                  hint={t('请填写已登记域名下的 HTTPS 完整网址。')} onChange={value => editLink({ url: String(value) })} />
                <SwitchField label={t('启用短链')} checked={link.enabled}
                  onChange={enabled => editLink({ enabled })} />
                {targetSite(settings, link.url)?.mode === 'none' ? (
                  <p className="muted small">{t('此网站保留原网址。UTM、自定义参数和入口参数均不会附加到目标网址。')}</p>
                ) : (
                  <CampaignFields campaign={{ utm: link.utm ?? {}, parameters: link.parameters ?? [] }}
                    onChange={editLink} />
                )}
                {link.enabled && (
                  <CampaignLinks key={index} settings={settings} address={address} link={link} />
                )}
                <div className="row">
                  <Action onClick={() => select(-1)}>{t('收起')}</Action>
                  {index >= savedLinks && (
                    <Action tone="quiet" disabled={saving} onClick={() => {
                      onChange({ ...settings, links: settings.links.filter((_, entry) => entry !== index) });
                      select(-1);
                    }}>{t('移除')}</Action>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
      <details className="promotion-options">
        <ContentGroupSummary>{t('目标网站')}</ContentGroupSummary>
        <p className="muted small">{t('外站默认使用标准 UTM。仅在外站也能识别别名时选择参数映射。')}</p>
        <ValueEditor allowExtraFields={false} name="shortlinks.sites" label={t('网站')} value={settings.sites}
          onChange={sites => onChange({ ...settings, sites: sites as Promotion['sites'] })} />
      </details>
      <details className="promotion-options">
        <ContentGroupSummary>{t('渠道管理')}</ContentGroupSummary>
        <p className="muted small">{t('删除渠道或更改渠道码会使对应短链失效。渠道码使用小写字母、数字、短横线和下划线。')}</p>
        <ValueEditor allowExtraFields={false} name="shortlinks.channels" label={t('投放渠道')} value={settings.channels}
          onChange={channels => onChange({ ...settings, channels: channels as Promotion['channels'] })} />
      </details>
      <details className="promotion-options">
        <ContentGroupSummary>{t('UTM 参数映射')}</ContentGroupSummary>
        <p className="muted small">{t('填写替代参数名，例如用 src 表示 utm_source。留空保留标准名。博客会为 Umami 还原参数。')}</p>
        <UtmFields aliases values={settings.aliases} onChange={aliases => onChange({ ...settings, aliases })} />
        <SwitchField label={t('在地址栏还原标准参数')} checked={settings.restore_url}
          hint={t('适用于从当前网址读取 UTM 的第三方脚本。默认只还原统计数据。')}
          onChange={restore_url => onChange({ ...settings, restore_url })} />
      </details>
      <details className="promotion-options">
        <ContentGroupSummary>{t('跳转与统计')}</ContentGroupSummary>
        <SwitchField label={t('启用短链打开事件')} checked={settings.track_opens}
          hint={t('默认优先 302 临时跳转。仅在启用此选项并配置可用的短链统计脚本时使用跳转页。')}
          onChange={track_opens => onChange({ ...settings, track_opens })} />
        <FormField name="shortlinks.forward" label={t('允许转发的入口参数')} value={settings.forward}
          hint={t('用逗号分隔，例如 id, ref。目标已有的值优先。静态站开启转发后使用跳转页。')}
          onChange={value => onChange({ ...settings, forward: String(value) })} />
      </details>
    </div>
  );
}
