// Studio adaptations of glasscn's inline NavigationBar, GlassGroup and Dock.
// The existing navigation owner handles route changes, history and swipe gestures.
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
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

function scrollPosition() {
  const bottom = document.documentElement.scrollHeight - window.innerHeight;
  return Math.max(0, Math.min(window.scrollY, bottom));
}

export function Dock({ hidden, items, current, onNavigate }: DockProps) {
  const t = useTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const dock = useRef<HTMLElement>(null);

  useEffect(() => {
    setCollapsed(false);
  }, [hidden, current]);

  useEffect(() => {
    if (hidden) return;
    // Measure from the latest turning point. Ignore small reversals and iOS overscroll.
    let anchor = scrollPosition();
    return subscribeScroll(() => {
      const position = scrollPosition();
      if (collapsed) {
        anchor = Math.max(anchor, position);
        if (position === 0 || anchor - position >= 12) setCollapsed(false);
        return;
      }
      anchor = Math.min(anchor, position);
      if (position - anchor >= 32 && !dock.current?.querySelector(':focus-visible')) {
        setCollapsed(true);
      }
    });
  }, [hidden, current, collapsed]);

  const activeIndex = items.findIndex((item) => item.id === current);
  // Secondary destinations belong to More, without claiming it is the current page.
  const selectedIndex = activeIndex < 0 ? items.length - 1 : activeIndex;
  const indicator = {
    '--dock-count': items.length,
    '--dock-index': selectedIndex,
  } as CSSProperties;

  return (
    <nav
      ref={dock}
      className="mobile-tabbar"
      data-slot="dock"
      data-collapsed={collapsed || undefined}
      hidden={hidden}
      aria-label={t('主导航')}
    >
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
            inert={collapsed && item.id !== 'more'}
            aria-label={collapsed && item.id === 'more' ? t('菜单，展开主导航') : undefined}
            aria-current={index === selectedIndex ? (index === activeIndex ? 'page' : 'true') : undefined}
            onClick={() => {
              if (collapsed) setCollapsed(false);
              else onNavigate(item.id);
            }}
          >
            {collapsed && item.id === 'more' ? (
              <><Icon name="menu" size={22} />{t('菜单')}</>
            ) : (
              <><Icon name={item.icon} size={22} />{t(item.id === 'media' ? '媒体' : item.label)}</>
            )}
          </button>
        ))}
      </Glass>
    </nav>
  );
}
