import { useRef, useState } from 'react';
import {
  orderedSocialLinks, socialPositions, socialProfileUrl, socialWebUrl,
  type SocialDirectory, type SocialLink, type SocialPosition,
} from '../../../../packages/theme/src/lib/social';
import type { Json, Settings } from '../../shared/types';
import { languageName, useTranslation } from '../i18n';
import { fieldValidation } from '../form-context';
import { Action, OrderButtons, SwitchField } from './design/Controls';
import { useStudioPrompt } from './design/Prompt';
import Modal from './Modal';
import SelectionField from './SelectionField';
import FormField from './FormField';

const positionLabels = {
  sidebar: '侧栏资料卡',
  footer_left: '页脚 Logo 左侧',
  footer_right: '页脚 Logo 右侧',
  geo: 'GEO',
};

type Props = {
  settings: Settings;
  values: Record<string, Json>;
  onChange(changes: Record<string, Json>): void;
};

type LinkDraft = {
  link: SocialLink;
  confirmedProfile?: string;
  positions: SocialPosition[];
  translations: Record<string, string>;
};

export default function SocialLinksField({ settings, values, onChange }: Props) {
  const t = useTranslation();
  const { prompt, showPrompt } = useStudioPrompt();
  const [filter, setFilter] = useState<SocialPosition | 'all'>('all');
  const [draft, setDraft] = useState<LinkDraft>();
  const list = useRef<HTMLDivElement>(null);
  const directory = values['extra.social'] as SocialDirectory;
  const info = settings.social;
  const [reveal, setReveal] = useState<{ name: string }>();
  const showGeo = values['extra.geo.show_social_links'] === true;
  const translations = settings.fields.filter(field => field.path.endsWith('.social.labels'));
  const visible = filter === 'all' ? directory.links : orderedSocialLinks(directory, filter);
  const positions = (id: string) => socialPositions.filter(position => directory[position].includes(id));

  function edit(link?: SocialLink) {
    setReveal(undefined);
    const entry = link ?? { id: 'link-' + Date.now().toString(36), name: '', url: '', icon: 'icon-link' };
    const names: Record<string, string> = {};
    for (const field of translations) {
      const labels = values[field.path] as Record<string, string>;
      names[field.path] = labels?.[entry.id] ?? '';
    }
    setDraft({
      link: entry,
      confirmedProfile: link?.author_profile ? socialWebUrl(link.url) : undefined,
      positions: link ? positions(link.id) : filter === 'all' ? [] : [filter],
      translations: names,
    });
  }

  function move(position: SocialPosition, index: number, destination: number) {
    const order = [...directory[position]];
    const [id] = order.splice(index, 1);
    order.splice(destination, 0, id);
    onChange({ 'extra.social': { ...directory, [position]: order } });
  }

  function apply(change: LinkDraft, remove = false) {
    const { link } = change;
    const id = link.id;
    const publicPage = Boolean(socialProfileUrl(link.url));
    const item = {
      ...link, url: link.url.trim(), name: link.name.trim(),
      author_profile: publicPage && change.confirmedProfile === socialWebUrl(link.url),
    };
    const links = [...directory.links];
    const index = links.findIndex(entry => entry.id === id);
    if (remove) links.splice(index, 1);
    else if (index < 0) links.push(item);
    else links[index] = item;

    const next = { ...directory, links };
    for (const position of socialPositions) {
      const selected = !remove && change.positions.includes(position) && (position !== 'geo' || publicPage);
      if (!selected) next[position] = directory[position].filter(entry => entry !== id);
      else if (!directory[position].includes(id)) next[position] = [...directory[position], id];
    }
    const updates: Record<string, Json> = { 'extra.social': next };
    for (const [path, name] of Object.entries(change.translations)) {
      const labels = { ...values[path] as Record<string, string> };
      if (!remove && name.trim()) labels[id] = name.trim();
      else delete labels[id];
      updates[path] = labels;
    }
    onChange(updates);
    setDraft(undefined);
    requestAnimationFrame(() => {
      const row = list.current?.querySelector<HTMLElement>(`[data-social-id="${CSS.escape(id)}"]`);
      const target = row ?? list.current?.querySelector<HTMLElement>('.social-tools button');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'center' });
    });
  }

  function editor(change: LinkDraft) {
    const { link } = change;
    const original = directory.links.find(entry => entry.id === link.id);
    const title = original ? t('编辑社交链接') : t('添加社交链接');
    const address = socialWebUrl(link.url);
    const publicPage = !!socialProfileUrl(link.url);
    const profile = socialProfileUrl(link.url);
    const project = profile && /^(?:www\.)?github\.com$/i.test(profile.hostname)
      && profile.pathname.split('/').filter(Boolean).length > 1;
    const confirmed = publicPage && change.confirmedProfile === address;
    const duplicated = address && directory.links.some(entry => entry.id !== link.id && socialWebUrl(entry.url) === address);
    const custom = link.option_social_data === 'custom';
    const iconError = !custom && link.icon !== original?.icon && !/^[\w -]*$/.test(link.icon ?? '');
    const errors: Record<string, string> = {};
    if (!link.name.trim()) errors['social.name'] = '请填写链接名称。';
    if (!address) errors['social.address'] = '请填写不含凭据的 HTTP(S) 地址、站内路径或 mailto 邮箱。';
    else if (duplicated) errors['social.address'] = '该网址已经存在，请直接编辑已有链接。';
    if (iconError) errors['social.icon'] = '请填写图标类名。';

    function submit() {
      const name = Object.keys(errors)[0];
      if (!name) return apply(change);
      setReveal({ name });
      requestAnimationFrame(() => {
        const input = document.querySelector<HTMLInputElement>(`.social-fields [name="${name}"]`);
        input?.focus({ preventScroll: true });
        input?.scrollIntoView({ block: 'center' });
      });
    }

    function updateLink(fields: Partial<SocialLink>) {
      setDraft({ ...change, link: { ...link, ...fields } });
    }
    function remove() {
      const targets = positions(link.id).map(position => t(positionLabels[position]));
      if (original?.author_profile) targets.push(t('作者本人主页'));
      showPrompt({
        title: t('删除「{title}」？', { title: original?.name || link.name }),
        message: targets.length ? t('将同时移除以下位置的引用和名称翻译。{positions}', { positions: targets.join(' / ') }) : undefined,
        action: t('删除'), destructive: true, onConfirm: () => apply(change, true),
      });
    }

    return (
      <Modal className="creation-modal entry-dialog" label={title} initialFocus="input" onCancel={() => setDraft(undefined)}>
        <header>
          <h2>{title}</h2>
          <Action tone="quiet" onClick={() => setDraft(undefined)}>{t('取消')}</Action>
        </header>
        <div className="entry-fields social-fields">
          <fieldValidation.Provider value={{ errors, reveal }}>
            <FormField name="social.name" label={t('默认名称')} value={link.name} onChange={value => updateLink({ name: String(value) })} />
            {translations.map(field => (
              <FormField key={field.path} name={field.path} value={change.translations[field.path]}
                label={t('{language}名称（可选）', { language: languageName(field.label) })}
                onChange={value => setDraft({ ...change, translations: { ...change.translations, [field.path]: String(value) } })} />
            ))}
            <FormField name="social.address" label={t('链接地址')} value={link.url} onChange={value => updateLink({ url: String(value) })} />
            {publicPage && !project && change.confirmedProfile && !confirmed && (
              <small role="status">{t('地址已更改。若新链接仍是本人主页，请重新勾选。')}</small>
            )}
            <SwitchField name="social.author_profile" label={t('作者本人主页')} checked={confirmed}
              disabled={!publicPage || (!!project && !confirmed)}
              hint={project ? t('GitHub 项目不能作为作者本人主页，请填写个人主页地址。')
                : t('写入网页的 Person.sameAs。订阅源、项目仓库和分享短链不代表作者身份。')}
              onChange={enabled => setDraft({ ...change, confirmedProfile: enabled ? address : undefined })} />
            {custom ? <small>{t('保留原有的自定义页脚图标。')}</small> : (
              <FormField name="social.icon" label={t('图标')} value={link.icon ?? ''} onChange={value => updateLink({ icon: String(value) })} />
            )}
          </fieldValidation.Provider>
          {socialPositions.map(position => (
            <SwitchField key={position} name={'social.' + position}
              label={position === 'geo' ? t('选入 GEO 社交媒体区') : t(positionLabels[position])}
              checked={change.positions.includes(position) && (position !== 'geo' || publicPage)}
              hint={position === 'geo' && publicPage && change.positions.includes('geo') && !showGeo
                ? t('已选入，需在社交媒体页开启 GEO 社交区才会显示。') : undefined}
              disabled={position === 'geo' && !publicPage}
              onChange={enabled => setDraft({
                ...change, positions: enabled ? [...change.positions, position] : change.positions.filter(item => item !== position),
              })} />
          ))}
          {address && !publicPage && <small>{t('该地址仅用于网页，应用后将取消 GEO 和本人主页标记。')}</small>}
        </div>
        <footer>
          <small role="status">{t('应用后请在页面保存更改。')}</small>
          {original && <Action tone="quiet" className="danger" icon="trash" onClick={remove}>{t('删除')}</Action>}
          <Action tone="primary" className="apply-entry" onClick={submit}>{t('应用更改')}</Action>
        </footer>
      </Modal>
    );
  }

  return (
    <div className="full-width social-links" ref={list}>
      {info?.oldVersion && <p className="notice small">{t('当前主题 {version} 不支持共享社交链接。请先升级主题，旧版仍读取原字段。', { version: info.oldVersion })}</p>}
      {info?.legacy && <p className="notice small">{t('正在沿用旧配置。修改链接并保存时会统一管理，保留原字段。请先升级主题。')}</p>}
      {!!info?.overrides.length && <p className="notice small">{t('以下语言保留了单独配置的网页链接或作者主页。{languages}', { languages: info.overrides.join(', ') })}</p>}
      {info?.geoEnabled === false && <p className="muted small">{t('GEO 或全站抓取已关闭，恢复后才会生成社交区。')}</p>}
      <div className="social-tools">
        <SelectionField name="social.position" label={t('展示位置')} value={filter}
          options={[{ value: 'all', label: t('全部链接') }, ...socialPositions.map(position => ({ value: position, label: t(positionLabels[position]) }))]}
          onChange={value => setFilter(value as typeof filter)} />
        <Action icon="plus" aria-haspopup="dialog" onClick={() => edit()}>{t('添加社交链接')}</Action>
      </div>
      <small className="muted">{t('按展示位置筛选后可以单独排序。点击名称可编辑链接和作者身份。')}</small>
      {!showGeo && visible.some(link => directory.geo.includes(link.id)) && (
        <div className="row small" role="status">
          {t('已选入 {count} 个链接，GEO 社交区尚未开启。', { count: directory.geo.length })}
          <Action tone="quiet" onClick={() => {
            const toggle = document.querySelector<HTMLElement>('[data-field="extra.geo.show_social_links"]');
            toggle?.focus({ preventScroll: true });
            toggle?.scrollIntoView({ block: 'center' });
          }}>{t('定位开关')}</Action>
        </div>
      )}
      {visible.map((record, index) => {
        const link = directory.links.find(entry => entry.id === record.id)!;
        const targets = positions(link.id).map(position => t(positionLabels[position]));
        if (link.author_profile) targets.push(t('作者本人主页'));
        return (
          <div className="social-row" key={link.id}>
            <Action tone="quiet" className="social-name" data-social-id={link.id}
              data-edit-entry={'extra.social.links.' + link.id} aria-haspopup="dialog" onClick={() => edit(link)}>
              <span><strong>{link.name}</strong><small className="social-address" title={link.url}>{link.url}</small><small>{targets.join(' / ') || t('未选择展示位置')}</small></span>
            </Action>
            {filter !== 'all' && visible.length > 1 && (
              <OrderButtons title={link.name} index={index} count={visible.length}
                onMove={destination => move(filter, index, destination)} />
            )}
          </div>
        );
      })}
      {!visible.length && <p className="muted small">{t('这个位置还没有链接。')}</p>}
      {showGeo && !directory.geo.length && (
        <p className="notice small">{t('没有选入 GEO 的链接，主题将省略社交区。')}</p>
      )}
      {draft && editor(draft)}
      {prompt}
    </div>
  );
}
