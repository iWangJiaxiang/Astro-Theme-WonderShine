// Adapted from TimMikeladze/glasscn's glass and button registry items.
// The Studio stylesheet provides the variants without a second CSS framework.
import type { ComponentProps } from 'react';
import { Slot } from 'radix-ui';

type GlassProps = ComponentProps<'div'> & {
  asChild?: boolean;
  variant?: 'material' | 'liquid';
  intensity?: 'default' | 'strong' | 'subtle';
};

export function Glass({
  asChild = false,
  variant = 'material',
  intensity = 'default',
  className = '',
  ...props
}: GlassProps) {
  const Component = asChild ? Slot.Root : 'div';
  return (
    <Component
      data-slot="glass"
      data-variant={variant}
      data-intensity={intensity}
      className={`glass ${variant === 'liquid' ? 'glass-liquid' : ''} ${className}`.trim()}
      {...props}
    />
  );
}

type ButtonProps = ComponentProps<'button'> & {
  variant?: 'prominent' | 'glass' | 'ghost' | 'destructive';
  loading?: boolean;
};

const buttonMaterials = {
  prominent: 'glass-prominent',
  glass: 'glass-liquid glass-illuminate',
  ghost: '',
  destructive: '',
};

export function Button({
  variant = 'glass',
  className = '',
  type = 'button',
  disabled,
  loading,
  ...props
}: ButtonProps) {
  const material = buttonMaterials[variant];
  return (
    <button
      data-slot="button"
      data-variant={variant}
      type={type}
      className={`glass-button ${material} ${className}`.trim()}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      {...props}
    />
  );
}
