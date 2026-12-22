import { Fragment, useState } from 'react';
import { useTranslation } from '../../i18n';
import Icon from '../Icon';
import { SearchField } from './Controls';
import { primaryNavigation, type MenuGroup } from './navigation';

interface MenuProps<Id extends string> {
  current: Id;
  groups: MenuGroup<Id>[];
  more?: boolean;
  onNavigate(id: Id): void;
}

export function StudioMenu<Id extends string>({ current, groups, more, onNavigate }: MenuProps<Id>) {
  const t = useTranslation();
  const [query, setQuery] = useState('');
  const search = query.trim().toLocaleLowerCase();
  const visible = groups.map(group => ({
    ...group,
    items: group.items.filter(item => {
      // Mobile tabs remain searchable even when they are omitted from More.
      if (!search) return !more || !primaryNavigation.some(tab => tab.id === item.id);
      return (t(group.label) + ' ' + t(item.label)).toLocaleLowerCase().includes(search);
    }),
  })).filter(group => group.items.length > 0);

  return (
    <>
      <SearchField label={t('查找菜单')} value={query} onChange={setQuery} />
      {!visible.length && <p role="status">{t('未找到菜单，请尝试其他名称。')}</p>}
      {visible.map((group, index) => {
        const Heading = more && index === 0 ? 'h1' : 'p';
        return (
          <Fragment key={group.label}>
            <Heading className="nav-label">{t(group.label)}</Heading>
            <nav aria-label={t(group.accessibleName || group.label)}>
              {group.items.map(item => (
                <button
                  key={item.id}
                  data-view={item.id}
                  type="button"
                  aria-current={current === item.id ? 'page' : undefined}
                  className={current === item.id ? 'active' : undefined}
                  onClick={() => {
                    setQuery('');
                    onNavigate(item.id);
                  }}
                >
                  <Icon name={item.icon} size={18} />
                  {t(item.label)}
                </button>
              ))}
            </nav>
          </Fragment>
        );
      })}
    </>
  );
}
