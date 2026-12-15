// glasscn Switch, with Studio's touch target and CSS instead of Tailwind utilities.
import { useRef, type ComponentProps } from 'react';
import { Switch as SwitchPrimitive } from 'radix-ui';

export function Switch({
  onPointerDown,
  onPointerMove,
  onClick,
  ...props
}: ComponentProps<typeof SwitchPrimitive.Root>) {
  const drag = useRef<{ startX: number; target: boolean | null } | null>(null);

  function stretch(track: HTMLElement, checked: boolean) {
    const thumb = track.querySelector<HTMLElement>('[data-slot=switch-thumb]');
    const rtl = getComputedStyle(track).direction === 'rtl';
    if (thumb) thumb.style.transformOrigin = checked !== rtl ? 'left center' : 'right center';
  }

  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      onPointerDown={(event) => {
        onPointerDown?.(event);
        drag.current = { startX: event.clientX, target: null };
        stretch(event.currentTarget, event.currentTarget.dataset.state !== 'checked');
      }}
      onPointerMove={(event) => {
        onPointerMove?.(event);
        const gesture = drag.current;
        if (!gesture || !event.buttons) return;
        const distance = event.clientX - gesture.startX;
        if (Math.abs(distance) < 6) return;
        const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
        const movingRight = distance > 0;
        gesture.target = rtl ? !movingRight : movingRight;
        stretch(event.currentTarget, gesture.target);
      }}
      onClick={(event) => {
        onClick?.(event);
        const gesture = drag.current;
        drag.current = null;
        // A drag back to the starting side cancels the toggle.
        if (event.detail > 0 && gesture?.target === (event.currentTarget.dataset.state === 'checked')) {
          event.preventDefault();
        }
      }}
      {...props}
    >
      <SwitchPrimitive.Thumb data-slot="switch-thumb" className="glass-knob-lens" />
    </SwitchPrimitive.Root>
  );
}
