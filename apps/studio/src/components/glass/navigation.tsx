// Studio adaptations of glasscn's inline NavigationBar, GlassGroup and Dock.
// The existing navigation owner handles route changes, history and swipe gestures.
import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from '../../i18n';
import Icon from '../Icon';
import { Glass } from './glass';

type NavigationBarProps = {
  title: ReactNode;
  leading: ReactNode;
  trailing: ReactNode;
};

function GlassGroup({ side, children }: { side: 'leading' | 'trailing'; children: ReactNode }) {
  const className = side === 'leading' ? 'topbar-back' : 'topbar-actions';
  return (
    <Glass variant="liquid" data-slot="glass-group" role="group" className={`glass-illuminate ${className}`}>
      {children}
    </Glass>
  );
}

function subscribeScroll(onChange: () => void) {
  window.addEventListener('scroll', onChange, { passive: true });
  return () => window.removeEventListener('scroll', onChange);
}

export function NavigationBar({ title, leading, trailing }: NavigationBarProps) {
  const overContent = useSyncExternalStore(subscribeScroll, () => window.scrollY > 0);
  return (
    <header
      className="topbar"
      data-slot="navigation-bar"
      data-bar-edge="top"
      data-over-content={overContent || undefined}
    >
      <GlassGroup side="leading">{leading}</GlassGroup>
      <span className="topbar-title" data-slot="navigation-bar-title">
        {title}
      </span>
      <GlassGroup side="trailing">{trailing}</GlassGroup>
    </header>
  );
}

type DockProps = {
  hidden: boolean;
  items: { id: string; label: string; icon: string }[];
  current: string;
  onNavigate(destination: string): void;
};

export function Dock({ hidden, items, current, onNavigate }: DockProps) {
  const t = useTranslation();
  const activeIndex = items.findIndex((item) => item.id === current);
  // Secondary destinations belong to More, without claiming it is the current page.
  const selectedIndex = activeIndex < 0 ? items.length - 1 : activeIndex;
  const indicator = {
    '--dock-count': items.length,
    '--dock-index': selectedIndex,
  } as CSSProperties;

  return (
    <nav className="mobile-tabbar" data-slot="dock" hidden={hidden} aria-label={t('主导航')}>
      <Glass variant="liquid" className="glass-illuminate" data-slot="dock-bar" style={indicator}>
        <span data-slot="dock-indicator" aria-hidden="true" />
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className={item.id === 'more' ? 'mobile-menu' : undefined}
            hidden={hidden}
            data-slot="dock-item"
            data-destination={item.id}
            aria-current={index === selectedIndex ? (index === activeIndex ? 'page' : 'true') : undefined}
            onClick={() => onNavigate(item.id)}
          >
            <Icon name={item.icon} size={22} />
            {t(item.id === 'media' ? '媒体' : item.label)}
          </button>
        ))}
      </Glass>
    </nav>
  );
}
