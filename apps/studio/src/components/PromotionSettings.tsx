import { useId, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { genericChannel, promotionErrors, shortLinkTarget, type Promotion, type ShortLink } from '../../../../packages/theme/src/lib/promotion';
import { fieldValidation } from '../form-context';
import { useTranslation } from '../i18n';
import { Action, SearchField, SwitchField, TaskRow } from './design/Controls';
import { SectionNav } from './SectionNav';
import type { PageBackAction } from './PageBackButton';
import { usePageSection } from '../page-sections';
import { CampaignFields, CampaignLinks, UtmFields } from './CampaignTools';
import FormField from './FormField';
import SelectionField from './SelectionField';
import ValueEditor from './ValueEditor';

type Props = {
  ref?: Ref<{ reportValidity(): boolean }>;
  settings: Promotion;
  baseline: Promotion;
  onBackAction?(action: PageBackAction | null): void;
  savedLinks: number;
  savedChannels?: Promotion['channels'];
  trackingReady?: boolean;
  onAnalytics?(): void;
  saving: boolean;
  address: string;
  onChange(next: Promotion): void;
};

function distributedLink(query: string, address: string, settings: Promotion) {
  if (!/^https?:\/\//i.test(query)) return;
  try {
    const url = new URL(query);
    if (url.origin !== new URL(address).origin || url.username || url.password) return;
    const parts = url.pathname.replace(/\/$/, '').split('/');
    if (parts[1] !== 's' || !parts[2]) return;
    if (parts.length > 3 && parts.at(-1) === 'qr') parts.pop();
    const [, , code, channel] = parts;
    if (parts.length === 3 || (parts.length === 4 && settings.channels.some(item => item.code === channel))) {
      return { code, channel: channel ?? '' };
    }
  } catch {
    // Invalid URLs remain ordinary text queries.
  }
}

// Resolve only complete, exact preview destinations. A channel can be ambiguous
// when parameters are overridden, so never guess one from the hostname alone.
function destinationChannels(query: string, settings: Promotion) {
  const matches = new Map<ShortLink, string | undefined>();
  if (!/^https?:\/\//i.test(query) || !URL.canParse(query)) return matches;
  const url = new URL(query);
  for (const link of settings.links) {
    if (link.mode === 'none' || !URL.canParse(link.url)) continue;
    const target = new URL(link.url);
    if (url.origin !== target.origin || url.pathname !== target.pathname || target.href === url.href) continue;
    try {
      const channels = [genericChannel, ...settings.channels].filter(channel =>
        shortLinkTarget(settings, link, channel, 'link').destination === url.href
        || shortLinkTarget(settings, link, channel, 'qr').destination === url.href);
      if (channels.length) matches.set(link, channels.length === 1 ? channels[0].code : undefined);
    } catch {
      // An unfinished campaign can still be found by its original URL or name.
    }
  }
  return matches;
}

export default function PromotionSettings({ ref, settings, baseline, onBackAction, savedLinks, savedChannels, trackingReady, onAnalytics, saving, address, onChange }: Props) {
  const t = useTranslation();
  const id = useId();
  const channelsPanel = useRef<HTMLElement>(null);
  const [section, selectSection] = usePageSection('promotion', 'links');
  const listScroll = useRef(0);
  function changed(...keys: (keyof Promotion)[]) {
    return keys.some(key => JSON.stringify(settings[key]) !== JSON.stringify(baseline[key]));
  }
  const [search, setSearch] = usePageSection('promotion:search');
  const [status, setStatus] = usePageSection('promotion:status', 'all');
  const [linkCode, rememberLink] = usePageSection('promotion:link');
  const [selected, select] = useState(() => linkCode ? settings.links.findIndex(link => link.code === linkCode) : -1);
  const previousSavedCount = useRef(savedLinks);
  const newLinkFields = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const [reveal, setReveal] = useState<{ name: string }>();
  const errors = promotionErrors(settings, address);
  const invalidFields = Object.keys(errors);
  const activeLink = settings.links[selected];
  useLayoutEffect(() => {
    rememberLink(activeLink?.code ?? '');
  }, [activeLink?.code, rememberLink]);

  // Other unfinished drafts do not block preview unless they claim this same code.
  const blockingField = invalidFields.find(name => {
    const owner = /^shortlinks\.links\.(\d+)\./.exec(name);
    if (!owner || Number(owner[1]) === selected) return true;
    return name.endsWith('.code') && settings.links[Number(owner[1])].code === activeLink?.code;
  });

  function revealField(name: string) {
    const link = /^shortlinks\.links\.(\d+)\./.exec(name);
    if (link) {
      selectSection('links');
      select(Number(link[1]));
    } else if (name.startsWith('shortlinks.channels.')) {
      selectSection('channels');
    } else {
      selectSection(name === 'shortlinks.forward' ? 'redirect' : 'utm');
    }
    setReveal({ name });
  }

  useImperativeHandle(ref, () => ({
    reportValidity() {
      if (!invalidFields.length) return true;
      revealField(invalidFields[0]);
      return false;
    },
  }));

  // Wait for the destination section and its fields to be visible.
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
  const distributed = distributedLink(search.trim(), address, settings);
  const destinations = destinationChannels(search.trim(), settings);
  const visible = settings.links.map((link, index) => ({ link, index })).filter(({ link, index }) => {
    // Edits should not close a row when its name no longer matches the search.
    if (index === selected) return true;
    if (status !== 'all' && link.enabled !== (status === 'active')) return false;
    if (distributed) return link.code === distributed.code;
    return !query || destinations.has(link) || [link.name, link.code, link.url].some(value => value.toLowerCase().includes(query));
  });

  useEffect(() => {
    newLinkFields.current?.querySelector('input')?.focus();
  }, [selected]);

  useLayoutEffect(() => {
    const newlySaved = selected >= previousSavedCount.current && selected < savedLinks;
    previousSavedCount.current = savedLinks;
    if (!newlySaved) return;
    const frame = requestAnimationFrame(() => {
      const preview = document.getElementById(id + '-' + selected)?.querySelector('output');
      preview?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [id, savedLinks, selected]);

  function addLink() {
    listScroll.current = window.scrollY;
    let code: string;
    do {
      code = crypto.randomUUID().slice(0, 6);
    } while (settings.links.some(link => link.code === code));
    const link: ShortLink = { name: '', code, url: '', mode: 'standard', enabled: true, utm: {}, parameters: [] };
    onChange({ ...settings, links: [...settings.links, link] });
    select(settings.links.length);
    setStatus('all');
    setSearch('');
  }

  function openChannels() {
    const panel = channelsPanel.current;
    if (!panel) return;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'start' });
  }

  function toggleLink(index: number) {
    const opening = selected !== index;
    if (opening) listScroll.current = window.scrollY;
    select(opening ? index : -1);
    requestAnimationFrame(() => {
      // An edited name or status may remove this record from the filtered list.
      const trigger = document.getElementById(id + '-' + index)?.previousElementSibling ??
        form.current?.querySelector('[data-section-panel="links"] input[type=search]') ??
        form.current?.querySelector('[data-section="links"]');
      if (!(trigger instanceof HTMLElement)) return;
      trigger.focus({ preventScroll: true });
      if (!opening) window.scrollTo(0, listScroll.current);
      const bounds = trigger.getBoundingClientRect();
      const navigation = form.current?.querySelector('.section-nav');
      if (opening) {
        navigation?.scrollIntoView({ block: 'start' });
      } else if (bounds.top < (navigation?.getBoundingClientRect().bottom ?? 0) || bounds.bottom > window.innerHeight - 90) {
        trigger.scrollIntoView({ block: 'center' });
      }
    });
  }

  const viewingLink = section === 'links' && !!activeLink;
  const backLabel = t('短链列表');
  useLayoutEffect(() => {
    if (!onBackAction || !viewingLink) return;
    onBackAction({ label: backLabel, onClick: () => toggleLink(selected) });
    return () => onBackAction(null);
  }, [onBackAction, viewingLink, selected, backLabel]);

  function editLink(changes: Partial<ShortLink>) {
    const links = settings.links.map((link, index) => index === selected ? { ...link, ...changes } : link);
    onChange({ ...settings, links });
  }

  return (
    <div className="full-width promotion-stack" ref={form}>
      <fieldValidation.Provider value={{ errors, reveal }}>
        <SectionNav
          label="推广与短链"
          items={[
            { id: 'links', label: '短链列表', changed: changed('links') },
            { id: 'channels', label: '投放渠道', changed: changed('channels') },
            { id: 'utm', label: 'UTM 参数映射', changed: changed('aliases', 'restore_url') },
            { id: 'redirect', label: '跳转与统计', changed: changed('track_opens', 'forward') },
          ]}
          current={section}
          onSelect={next => {
            selectSection(next);
            if (next === 'links' && section === 'links' && activeLink) toggleLink(selected);
          }}
        />
        <div className="promotion-stack" data-section-panel="links" hidden={section !== 'links'}>
          {!activeLink && (
            <>
              <div className="row">
                <h3>{t('短链列表')} ({query || status !== 'all' ? visible.length + '/' : ''}{settings.links.length})</h3>
                <Action tone="primary" icon="link" onClick={addLink}>{t('新建短链')}</Action>
              </div>
              <p className="muted small">{t('保存并发布博客后，新增和修改的短链才会生效。')}</p>
              {!settings.links.length && (
                <p className="muted small">
                  {t('为本站文章或外站生成短链和二维码，请点「新建短链」。如需直接分享原文网址，请在文章的「发布设置」中点「分享与推广」。手机上先点「属性」。')}
                </p>
              )}
              {settings.links.length > 0 && (
                <>
                  <SearchField label={t('搜索名称、短码、短链或目标网址')} placeholder={t('名称、短码或网址')} value={search}
                    onEnter={() => {
                      if (query && visible.length === 1) toggleLink(visible[0].index);
                    }}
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
            </>
          )}
          {visible.map(({ link, index }) => {
            if (activeLink && index !== selected) return null;
            const path = 'shortlinks.links.' + index;
            const editing = index === selected;
            const saved = index < savedLinks;
            const domain = URL.canParse(link.url) ? new URL(link.url).hostname : '';
            const preview = link.enabled && !blockingField && (
              <CampaignLinks settings={settings} baseline={baseline} address={address} link={link}
                initialChannel={distributed?.channel ?? destinations.get(link)} />
            );
            return (
              <div key={index} className="promotion-item">
                {editing ? (
                  <Action tone="quiet" className="ws-row shortlink-back" icon="chevron-left"
                    onClick={() => toggleLink(index)}>{t('返回短链列表')}</Action>
                ) : (
                  <TaskRow title={link.name || t('新建短链')}
                    detail={[!link.enabled && t('已停用'), '/s/' + link.code + '/', domain].filter(Boolean).join('  ')}
                    onClick={() => toggleLink(index)} />
                )}
                <div id={id + '-' + index} hidden={!editing}>
                  {editing && <div className="promotion-stack">
                    {saved && <h3 className="shortlink-title">{baseline.links[index]?.name || link.code}</h3>}
                    {saved && preview}
                    {saved && <h4>{t('编辑短链')}</h4>}
                    <div className="promotion-fields" ref={index >= savedLinks ? newLinkFields : undefined}>
                      <FormField name={path + '.name'} label={t('名称')} value={link.name}
                        onChange={value => editLink({ name: String(value) })} />
                      <FormField name={path + '.code'} label={t('短码')} value={link.code}
                        disabled={saving || index < savedLinks} hint={t('首次保存后短码固定，可修改目标或停用短链。')}
                        onChange={value => editLink({ code: String(value) })} />
                    </div>
                    <FormField name={path + '.url'} label={t('目标网址')} value={link.url}
                      placeholder="https://app.example.com/download"
                      hint={t('请填写完整的 HTTPS 网址，可指向本站文章或外站。不能指向本站的另一条短链。')}
                      onChange={value => editLink({ url: String(value).trim() })} />
                    <FormField name={path + '.mode'} label={t('参数模式')} value={link.mode}
                      onChange={value => editLink({ mode: value as ShortLink['mode'] })} />
                    {link.mode === 'mapped' && (
                      <p className="muted small">{t('使用「UTM 参数映射」中的别名，未映射的字段保留标准名称。')}</p>
                    )}
                    <SwitchField label={t('启用短链')} checked={link.enabled}
                      onChange={enabled => editLink({ enabled })} />
                    {link.mode === 'none' ? (
                      <p className="muted small">{t('此短链保留原网址，不添加 UTM、自定义参数或入口参数。')}</p>
                    ) : (
                      <CampaignFields path={path + '.parameters'} campaign={{ utm: link.utm, parameters: link.parameters }}
                        onChange={editLink} />
                    )}
                    {!saved && preview}
                    {blockingField && !blockingField.startsWith(path + '.') && (
                      <Action tone="quiet" onClick={() => revealField(blockingField)}>{t('查看影响此短链的配置错误')}</Action>
                    )}
                    <div className="row">
                      <Action onClick={() => toggleLink(index)}>{t('返回短链列表')}</Action>
                      {index >= savedLinks && (
                        <Action tone="quiet" disabled={saving} onClick={() => {
                          onChange({ ...settings, links: settings.links.filter((_, entry) => entry !== index) });
                          toggleLink(index);
                        }}>{t('移除')}</Action>
                      )}
                    </div>
                  </div>}
                </div>
              </div>
            );
          })}
        </div>
        <section className="promotion-options promotion-stack" data-section-panel="channels"
          hidden={section !== 'channels'} ref={channelsPanel} tabIndex={-1} aria-label={t('渠道管理')}>
          <ValueEditor allowExtraFields={false} name="shortlinks.channels" label={t('投放渠道')} value={settings.channels}
            listHint={t('删除渠道或更改渠道码会使对应短链失效。渠道码使用小写字母、数字、短横线和下划线。')}
            onChange={channels => onChange({ ...settings, channels: channels as Promotion['channels'] })} />
          {savedChannels?.some(old => !settings.channels.some(channel => channel.code === old.code)) && (
            <Action
              tone="quiet"
              disabled={saving}
              onClick={() => {
                onChange({ ...settings, channels: structuredClone(savedChannels) });
                openChannels();
              }}
            >
              {t('撤销渠道修改')}
            </Action>
          )}
        </section>
        <section className="promotion-options promotion-stack" data-section-panel="utm" hidden={section !== 'utm'}>
          <p className="muted small">{t('填写替代参数名，例如用 src 表示 utm_source。留空保留标准名。自定义脚本可从 window.wondershineCampaign 读取标准参数。')}</p>
          <UtmFields aliases values={settings.aliases} onChange={aliases => onChange({ ...settings, aliases })} />
          <SwitchField label={t('在地址栏还原标准参数')} checked={settings.restore_url}
            hint={t('适用于从当前网址读取 UTM 的第三方脚本。默认只还原统计数据。')}
            onChange={restore_url => onChange({ ...settings, restore_url })} />
        </section>
        <section className="promotion-options promotion-stack" data-section-panel="redirect" hidden={section !== 'redirect'}>
          <SwitchField label={t('启用短链打开事件')} checked={settings.track_opens}
            hint={t('默认优先 302 临时跳转。开启后，有可用脚本时会通过跳转页发送短链打开事件。')}
            onChange={track_opens => onChange({ ...settings, track_opens })} />
          {(trackingReady === false || onAnalytics) && (
            <div className="row">
              {trackingReady === false && (
                <span className="small" role="status">
                  {settings.track_opens && <strong>{t('短链打开事件尚未生效。')} </strong>}
                  {t('请在「访问统计」中启用自定义统计脚本，填写脚本并允许在短链跳转页加载。')}
                </span>
              )}
              {onAnalytics && <Action tone="quiet" className="text-button" icon="arrow" onClick={onAnalytics}>{t('访问统计')}</Action>}
            </div>
          )}
          <FormField name="shortlinks.forward" label={t('允许转发的入口参数')} value={settings.forward}
            hint={t('用逗号分隔，例如 id, ref。目标已有的值优先。静态站开启转发后使用跳转页。')}
            onChange={value => onChange({ ...settings, forward: String(value) })} />
        </section>
      </fieldValidation.Provider>
    </div>
  );
}
