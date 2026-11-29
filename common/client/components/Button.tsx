import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'text';
type Size = 'normal' | 'compact' | 'narrow' | 'tight' | 'pill' | 'text';

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  variant?: Variant;
  size?: Size;
};

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-accent text-accent-ink border-transparent font-semibold hover:brightness-110',
  secondary: 'bg-panel text-ink border-line font-semibold hover:brightness-95',
  text: 'bg-transparent text-muted border-transparent font-medium underline underline-offset-2 hover:text-ink',
};

const SIZES: Record<Size, string> = {
  normal: 'min-h-11 min-w-11 rounded-lg px-4 py-2 text-base',
  compact: 'min-h-11 min-w-11 rounded-lg px-3 py-2 text-sm',
  // Like compact with less side padding, so two buttons side by side fit a 320 px view.
  narrow: 'min-h-11 min-w-11 rounded-lg px-1 py-2 text-sm',
  tight: 'min-h-11 min-w-11 rounded-lg px-1 py-1 text-xs leading-tight',
  pill: 'min-h-11 min-w-40 rounded-full px-8 py-2 text-lg',
  // The quietest actions: at least 36 px tall, so three rows of buttons fit a 320 px view.
  text: 'min-h-9 min-w-9 rounded-lg px-2 py-1 text-xs',
};

/** A button at least 44 px tall (36 px for the quiet "text" size). */
export const Button = ({
  variant = 'secondary',
  size = 'normal',
  className = '',
  ...rest
}: ButtonProps) => (
  <button
    type="button"
    className={`cursor-pointer border disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-70 ${SIZES[size]} ${VARIANTS[variant]} ${className}`}
    {...rest}
  />
);
