// glasscn's adaptive toaster layout with Studio's Radix UI primitives.
// Keep the viewport outside filtered surfaces, which trap fixed descendants.
import { createContext, type ReactNode } from 'react';
import { Toast as ToastPrimitive } from 'radix-ui';
import { useTranslation } from '../../i18n';

export const FloatingNotifications = createContext(false);

export function Toaster({ children }: { children: ReactNode }) {
  const t = useTranslation();
  return (
    <ToastPrimitive.Provider label={t('操作提示')} duration={6000}>
      <FloatingNotifications.Provider value={true}>{children}</FloatingNotifications.Provider>
      <ToastPrimitive.Viewport
        data-slot="toaster"
        className="studio-toaster"
        label={t('操作提示') + ' ({hotkey})'}
      />
    </ToastPrimitive.Provider>
  );
}
