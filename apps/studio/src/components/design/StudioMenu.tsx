import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from '../../i18n';
import Icon from '../Icon';
import { useSelectionMotion } from '../useSelectionMotion';
import { SearchField } from './Controls';
import { menuKeywords, menuRoot, menuSections, primaryNavigation, type MenuGroup, type MenuPosition, type MenuSection } from './navigation';

interface MenuProps<Id extends string> {
  current: Id;
  localPreview?: boolean;
  groups: MenuGroup<Id>[];
  // More is a page. Its position survives leaving and returning to that page.
  more?: { position: MenuPosition; onChange(position: MenuPosition): void };
  onNavigate(id: Id, section?: MenuSection): void;
}

export function StudioMenu<Id extends string>({ current, groups, more, onNavigate, localPreview }: MenuProps<Id>) {
  const t = useTranslation();
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const isMore = Boolean(more);
  const [sidebar, setSidebar] = useState(menuRoot);
  const position = more?.position ?? sidebar;
  const change = more?.onChange ?? setSidebar;
  const search = position.query.trim().toLocaleLowerCase();
  const selection = useSelectionMotion(current, search || position.group);
  const submenus = groups.filter(group => group.submenuIcon && group.items.length > 1);
  const section = submenus.find(group => group.label === position.group);
  const currentSection = submenus.find(group => group.items.some(item => item.id === current))?.label ?? '';
  const previousSection = useRef(section?.label);
  const changingSection = useRef(false);
  const previousQuery = useRef(position.query);

  // Dashboard shortcuts and history also enter secondary destinations.
  useLayoutEffect(() => {
    if (!isMore) setSidebar(previous => previous.group === currentSection && !previous.query
      ? previous : { group: currentSection, query: '' });
  }, [current, currentSection, isMore]);

  useLayoutEffect(() => {
    const previous = previousSection.current;
    const cleared = previousQuery.current && !position.query;
    previousQuery.current = position.query;
    previousSection.current = section?.label;
    const container = menu.current;
    if (!container) return;
    if (cleared && isMore && !container.contains(document.activeElement)) {
      container.querySelector('h1')?.focus();
    }
    if (previous === section?.label || position.query) return;
    // Route changes own content focus. Only move focus for an explicit menu action.
    if (!changingSection.current && !isMore) return;
    changingSection.current = false;
    const target = section
      ? container.querySelector<HTMLButtonElement>('.menu-panel:not([hidden]) button[data-view]')
      : [...container.querySelectorAll<HTMLButtonElement>('[data-submenu]')].find(button => button.dataset.submenu === previous);
    target?.focus();
    if (!isMore && section) target?.closest('.menu-panel')?.scrollIntoView({ block: 'nearest' });
  }, [section?.label, position.query, isMore]);

  const matches = new Map<string, MenuSection>();
  const matchesTerm = (term: string) => t(term).toLocaleLowerCase().startsWith(search);
  const containsTerm = (term: string) => t(term).toLocaleLowerCase().includes(search);
  const visible = groups.map(group => ({
    ...group,
    items: group.items.filter(item => {
      if (!search) return !more || !primaryNavigation.some(tab => tab.id === item.id);
      const sections = menuSections[item.id];
      const match = sections?.find(section => matchesTerm(section.label) || section.keywords?.some(matchesTerm))
        ?? sections?.find(section => containsTerm(section.label) || section.keywords?.some(containsTerm));
      if (match) {
        const preview = match.key === 'help' && match.id === 'tools' && localPreview;
        matches.set(item.id, preview ? { ...match, label: '预览与备份' } : match);
      }
      return match || menuKeywords[item.id]?.some(containsTerm) || [group.label, item.label].some(containsTerm);
    }),
  })).filter(group => group.items.length);

  function openSection(group = '') {
    changingSection.current = true;
    change({ group, query: '' });
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || event.defaultPrevented) return;
    if (event.key === 'Escape' && (position.query || section)) {
      event.preventDefault();
      event.stopPropagation();
      if (position.query) {
        change({ ...position, query: '' });
        menu.current?.querySelector('input')?.focus();
      } else openSection();
    }
    if (event.key !== 'Enter' || !search || !(event.target instanceof HTMLInputElement)) return;
    if (visible.length !== 1 || visible[0].items.length !== 1) return;
    // This key must not cancel the destination's pending focus restoration.
    event.preventDefault();
    event.stopPropagation();
    menu.current?.querySelector<HTMLButtonElement>('button[data-view]')?.click();
  }

  function destinations(group: MenuGroup<Id>) {
    return (
      <nav aria-label={t(group.accessibleName || group.label)}>
        {group.items.map(item => {
          const target = matches.get(item.id);
          return (
            <button
              key={item.id}
              data-view={item.id}
              type="button"
              aria-current={current === item.id ? 'page' : undefined}
              className={current === item.id ? 'active' : undefined}
              onClick={event => {
                // Touch browsers do not all focus a tapped button before navigation.
                if (isMore) event.currentTarget.focus({ preventScroll: true });
                if (!isMore && current === item.id) setSidebar({ group: currentSection, query: '' });
                onNavigate(item.id, target);
              }}
            >
              {!isMore && <span className="nav-selection" aria-hidden="true"
                ref={!search && current === item.id ? selection : undefined} />}
              <Icon name={item.icon} size={18} />
              {target ? (
                <span className="menu-match">{t(item.label)}<small>{t(target.label)}</small></span>
              ) : t(item.label)}
            </button>
          );
        })}
      </nav>
    );
  }

  return (
    <div className="studio-menu" ref={menu} onKeyDown={handleKey}>
      <SearchField label={t('查找菜单')} value={position.query} onChange={query => change({ ...position, query })} />
      <div className="menu-lists">
        {!visible.length && <p role="status">{t('未找到菜单，请尝试其他名称。')}</p>}
        {visible.map((group, index) => {
          const Heading = more && index === 0 ? 'h1' : 'p';
          if (search || !group.submenuIcon) {
            return (
              <div key={group.label} className="menu-section">
                <Heading className="nav-label" tabIndex={Heading === 'h1' ? -1 : undefined}>
                  {t(isMore && !search && index === 0 ? '常用入口' : group.label)}
                </Heading>
                {destinations(group)}
              </div>
            );
          }
          if (group.items.length === 1) return <div key={group.label}>{destinations(group)}</div>;
          const panelId = `${menuId}-${group.items[0].id}`;
          const selected = group.items.find(item => item.id === current);
          const preview = more
            ? group.items.slice(0, 3).map(item => t(item.label)).join(t('、'))
            : selected && t(selected.label);
          return (
            <div key={group.label} className="menu-branch">
              {!section && (
                <button
                  type="button"
                  data-submenu={group.label}
                  aria-controls={panelId}
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => openSection(group.label)}
                >
                  <Icon name={group.submenuIcon} size={18} />
                  <span>
                    {t(group.label)}
                    {preview && <small>{preview}</small>}
                  </span>
                  <Icon name="chevron-right" size={16} />
                </button>
              )}
              <div id={panelId} className="menu-panel" data-panel={group.label} hidden={section?.label !== group.label}>
                <button
                  type="button"
                  className="menu-back"
                  onClick={() => openSection()}
                  title={t('{group}，返回全部菜单', { group: t(group.label) })}
                  aria-label={t('{group}，返回全部菜单', { group: t(group.label) })}
                >
                  <Icon name="chevron-left" size={18} />
                  {t(group.label)}
                </button>
                {destinations(group)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
