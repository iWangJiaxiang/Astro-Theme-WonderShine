import { Toaster } from '../components/glass/toaster';
import { BrandMark } from '../components/design/BrandMark';
import { GlassEffects } from '../components/glass/glass-effects';
import { Theme } from '@radix-ui/themes';
import { createContext, useContext, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { accentForeground, appearanceDefaults, backdropPath, readAppearance, schemePath } from './appearance';

type Preferences = Record<string, string>;
type Appearance = {
  values: Preferences;
  dark: boolean;
  customized: boolean;
  failed: boolean;
  change(path: string, value: string): void;
  reset(): void;
};

const AppearanceContext = createContext<Appearance | null>(null);
export function useAppearance() {
  const appearance = useContext(AppearanceContext);
  if (!appearance) throw new Error('StudioTheme is missing');
  return appearance;
}

function subscribe(onChange: () => void) {
  const media = matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function devicePreferences(): Preferences {
  try { return readAppearance(localStorage); } catch { return {}; }
}

export function StudioTheme({ children, preview }: { children: ReactNode; preview?: 'light' | 'dark' }) {
  const parent = useContext(AppearanceContext);
  if (parent) return children;
  return <DeviceTheme preview={preview}>{children}</DeviceTheme>;
}

function DeviceTheme({ children, preview }: { children: ReactNode; preview?: 'light' | 'dark' }) {
  const [preferences, setPreferences] = useState<Preferences>(() => preview ? {} : devicePreferences());
  const [failed, setFailed] = useState(false);
  const systemDark = useSyncExternalStore(subscribe, () => matchMedia('(prefers-color-scheme: dark)').matches);
  const values = { ...appearanceDefaults, ...preferences };
  const scheme = preferences[schemePath] ?? preview ?? 'system';
  const dark = scheme === 'dark' || (scheme === 'system' && systemDark);
  const accentPath = dark ? 'extra.style.theme_dark_skin' : 'extra.style.theme_light_skin';
  const accent = values[accentPath];
  const family = values['extra.style.font_family'];
  const font = family === 'Noto Sans SC' ? '"Noto Sans SC Variable"' : family;
  const backdrop = values[backdropPath];

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = dark ? 'dark' : 'light';
    root.dataset.coastOverlay = backdrop;
    root.classList.toggle('dark-theme', dark);
    root.toggleAttribute('data-custom-accent', accent !== appearanceDefaults[accentPath]);
    root.style.setProperty('--wjx-theme', accent);
    root.style.setProperty('--studio-on-accent', accentForeground(accent));
    root.style.setProperty('--studio-font', font + ', system-ui, sans-serif');
  }, [accent, accentPath, backdrop, dark, font]);

  // Text inputs match :focus-visible even after a tap. Include portaled dialogs.
  useLayoutEffect(() => {
    const root = document.documentElement;
    function pointer() {
      root.dataset.pointerFocus = '';
    }
    function keyboard(event: KeyboardEvent) {
      if (['Tab', 'Home', 'End'].includes(event.key) || event.key.startsWith('Arrow')) {
        delete root.dataset.pointerFocus;
      }
    }
    document.addEventListener('pointerdown', pointer, true);
    document.addEventListener('keydown', keyboard, true);
    return () => {
      document.removeEventListener('pointerdown', pointer, true);
      document.removeEventListener('keydown', keyboard, true);
      delete root.dataset.pointerFocus;
    };
  }, []);

  function save(next: Preferences) {
    setPreferences(next);
    if (preview) return;
    try {
      localStorage.setItem('studio-appearance', JSON.stringify(next));
      setFailed(false);
    } catch { setFailed(true); }
  }

  return (
    <AppearanceContext.Provider value={{
      values, dark, failed, customized: Object.keys(preferences).length > 0,
      change: (key, value) => save({ ...preferences, [key]: value }),
      reset: () => save({}),
    }}>
      <Theme appearance={dark ? 'dark' : 'light'} accentColor="blue" grayColor="slate"
        radius="medium" panelBackground="solid" hasBackground={false}>
        <GlassEffects />
        <Toaster>{children}</Toaster>
        {/* One continuous animation across lazy import, workspace restore and session check. */}
        <div className="studio-launch" aria-hidden="true">
          <div className="launch-brand">
            <BrandMark />
            <span>WonderShine <span>Studio</span></span>
            <div className="launch-track" />
          </div>
        </div>
      </Theme>
    </AppearanceContext.Provider>
  );
}
