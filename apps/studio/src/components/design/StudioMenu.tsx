import { useState } from 'react';
import Icon from '../Icon';
import { navigation, destinations, type Destination } from './navigation';
import './design.css';

type MenuProps = {
  current: Destination;
  onNavigate(id: Destination): void;
};

export function StudioMenu({ current, onNavigate }: MenuProps) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(() => destinations.find(item => item.id === current)?.group);
  const search = query.trim().toLowerCase();
  const matches = destinations.filter(item => (item.group + item.label).toLowerCase().includes(search));

  return <nav className="ws-menu" aria-label="Studio 主导航">
    <label className="ws-search">
      <Icon name="search" size={17} />
      <input aria-label="查找菜单" type="search" placeholder="查找菜单" value={query}
        onChange={event => setQuery(event.target.value)} />
    </label>
    {!matches.length && <p role="status">未找到菜单，请尝试其他名称。</p>}
    {navigation.map(group => {
      const items = matches.filter(item => item.group === group.title);
      if (!items.length) return null;
      const open = !!search || expanded === group.title;
      return <section key={group.title}>
        {search ? <h2>{group.title}</h2> :
          <button type="button" aria-expanded={open}
            onClick={() => setExpanded(open ? undefined : group.title)}>
            <Icon name={group.icon} size={18} />{group.title}
            <Icon name={open ? "minus" : "plus"} size={16} />
          </button>}
        {open && items.map(item =>
          <button key={item.id} type="button" className="ws-child"
            aria-current={current === item.id ? 'page' : undefined}
            onClick={() => { setQuery(''); setExpanded(group.title); onNavigate(item.id); }}>
            {item.label}
          </button>)}
      </section>;
    })}
  </nav>;
}
