import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import {
  promotionErrors, shortLinkAddress, siteHostname, targetSite, type Promotion, type ShortLink,
} from '../../../../packages/theme/src/lib/promotion';
import { fieldValidation } from '../form-context';
import { useTranslation } from '../i18n';
import { Action, SearchField, SwitchField, TaskRow } from './design/Controls';
import { ContentGroupSummary } from './ContentGroup';
import { CampaignFields, CampaignLinks, UtmFields } from './CampaignTools';
import FormField from './FormField';
import SelectionField from './SelectionField';
import ValueEditor from './ValueEditor';

type Props = {
  ref?: Ref<{ reportValidity(): boolean }>;
  settings: Promotion;
  savedLinks: number;
  saving: boolean;
  address: string;
  changed: boolean;
  onChange(next: Promotion): void;
};

export default function PromotionSettings({ ref, settings, savedLinks, saving, address, changed, onChange }: Props) {
  const t = useTranslation();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [selected, select] = useState(-1);
  const newLinkFields = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const [reveal, setReveal] = useState<{ name: string }>();
  const errors = promotionErrors(settings, address);
  const invalidFields = Object.keys(errors);
  const registered = settings.sites.flatMap((site, index) => {
    const path = 'shortlinks.sites.' + index;
    const { domain } = siteHostname(site.domain);
    if (!domain || errors[path + '.domain']) return [];
    const label = site.name && site.name !== domain ? site.name + ' (' + domain + ')' : domain;
    return [{ value: domain, label }];
  });

  const activeLink = settings.links[selected];
  const site = activeLink && targetSite(settings, activeLink.url);
  const domain = activeLink && !site
    ? shortLinkAddress(activeLink.url, activeLink.enabled ? address : undefined).url?.hostname
    : undefined;

  // Other unfinished drafts do not block preview unless they claim this same code.
  const blockingField = invalidFields.find(name => {
    const owner = /^shortlinks\.links\.(\d+)\./.exec(name);
    if (!owner || Number(owner[1]) === selected) return true;
    return name.endsWith('.code') && settings.links[Number(owner[1])].code === activeLink?.code;
  });

  function revealField(name: string) {
    const link = /^shortlinks\.links\.(\d+)\./.exec(name);
    if (link) select(Number(link[1]));
    setReveal({ name });
  }

  useImperativeHandle(ref, () => ({
    reportValidity() {
      if (!invalidFields.length) return true;
      revealField(invalidFields[0]);
      return false;
    },
  }));

  // Wait until the selected link and any nested list item have been expanded.
  useLayoutEffect(() => {
    if (!reveal) return;
    const frame = requestAnimationFrame(() => {
      const name = CSS.escape(reveal.name);
      const field = form.current?.querySelector<HTMLElement>(`[name="${name}"], [data-field="${name}"] [aria-invalid="true"]`);
      if (!field) return;
      for (let parent = field.parentElement; parent; parent = parent.parentElement) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      }
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [reveal]);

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

  function registerWebsite(domain: string) {
    onChange({
      ...settings,
      sites: [...settings.sites, { domain, name: domain, mode: 'standard' }],
    });
  }

  function editLink(changes: Partial<ShortLink>) {
    const links = settings.links.map((link, index) => index === selected ? { ...link, ...changes } : link);
    onChange({ ...settings, links });
  }

  return (
    <div className="full-width promotion-stack" ref={form}>
      <fieldValidation.Provider value={{ errors, reveal }}>
        <div className="row">
          <h3>{t('外站短链')} ({settings.links.length})</h3>
          <Action tone="primary" icon="link" onClick={addLink}>{t('新建短链')}</Action>
        </div>
        {changed && <p role="status" className="muted small">{t('当前为预览。保存并发布博客后，新增和修改的短链才会生效。')}</p>}
        {!settings.links.length && <p className="muted small">{t('新建短链时粘贴目标网址，首次使用的域名可直接在下方确认。')}</p>}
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
          const path = 'shortlinks.links.' + index;
          const editing = index === selected;
          return (
            <div key={index} className="promotion-item">
              <TaskRow title={link.name || t('新建短链')}
                detail={(link.enabled ? '' : t('已停用') + '  ') + '/s/' + link.code + '/  →  ' + link.url}
                onClick={() => select(selected === index ? -1 : index)} />
              {editing && (
                <div className="promotion-stack">
                  <div className="promotion-fields" ref={index >= savedLinks ? newLinkFields : undefined}>
                    <FormField name={path + '.name'} label={t('名称')} value={link.name}
                      onChange={value => editLink({ name: String(value) })} />
                    <FormField name={path + '.code'} label={t('短码')} value={link.code}
                      disabled={saving || index < savedLinks} hint={t('首次保存后短码固定，可修改目标或停用短链。')}
                      onChange={value => editLink({ code: String(value) })} />
                  </div>
                  <FormField name={path + '.url'} label={t('目标网址')} value={link.url}
                    placeholder="https://app.example.com/download"
                    onChange={value => editLink({ url: String(value) })} />
                  {!link.url && registered.length > 0 && (
                    <SelectionField name="promotion-website" compact label={t('从已登记网站填入')}
                      options={registered} value="" onChange={domain => {
                        editLink({ url: 'https://' + domain + '/' });
                        requestAnimationFrame(() => document.getElementById('field-' + path + '.url')?.focus());
                      }} />
                  )}
                  {domain && (
                    <div className="promotion-domain">
                      <strong>{domain}</strong>
                      <Action onClick={() => registerWebsite(domain)}>{t('允许此域名')}</Action>
                      <small className="muted">{t('默认使用标准 UTM，可在「目标网站」中调整。')}</small>
                    </div>
                  )}
                  <SwitchField label={t('启用短链')} checked={link.enabled}
                    onChange={enabled => editLink({ enabled })} />
                  {site?.mode === 'none' && !invalidFields.some(name => name.startsWith(path + '.parameters.')) ? (
                    <p className="muted small">{t('此网站保留原网址。UTM、自定义参数和入口参数均不会附加到目标网址。')}</p>
                  ) : (
                    <CampaignFields path={path + '.parameters'} campaign={{ utm: link.utm ?? {}, parameters: link.parameters ?? [] }}
                      onChange={editLink} />
                  )}
                  {link.enabled && !blockingField && (
                    <CampaignLinks key={index} settings={settings} address={address} link={link} />
                  )}
                  {blockingField && !blockingField.startsWith(path + '.') && (
                    <Action tone="quiet" onClick={() => revealField(blockingField)}>{t('查看影响此短链的配置错误')}</Action>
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
          <p className="muted small">{t('可粘贴完整网址，自动提取域名。每个域名只需登记一次，同一域名的短链共用参数模式。')}</p>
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
      </fieldValidation.Provider>
    </div>
  );
}
