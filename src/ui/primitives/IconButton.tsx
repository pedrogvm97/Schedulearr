'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/ui/utils/format';

export type ButtonVariant = 'default' | 'primary' | 'danger' | 'warning' | 'ghost' | 'active';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface IconButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: React.ReactNode;
  title: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  badge?: number | string;
  badgeTone?: 'accent' | 'warn' | 'danger' | 'info' | 'neutral';
  active?: boolean;
}

const VARIANT_CLS: Record<ButtonVariant, string> = {
  default: 'bg-[#1b212b] border-[#2b3444] text-[#dce3ee] hover:bg-[#232b38] hover:text-white hover:border-[#3c4960]',
  primary: 'bg-[#14b8a6] border-[#14b8a6] text-[#071312] hover:bg-[#2dd4bf]',
  active: 'bg-[#14b8a6]/18 border-[#14b8a6]/55 text-[#5eead4] hover:bg-[#14b8a6]/25',
  danger: 'bg-[#ef4444]/14 border-[#ef4444]/40 text-[#fca5a5] hover:bg-[#ef4444]/24 hover:text-white',
  warning: 'bg-[#f59e0b]/14 border-[#f59e0b]/40 text-[#fcd34d] hover:bg-[#f59e0b]/24 hover:text-white',
  ghost: 'bg-transparent border-transparent text-[#aeb8c9] hover:bg-[#1b212b] hover:text-white',
};

const SIZE_CLS: Record<ButtonSize, string> = {
  sm: 'h-10 min-w-10 px-2.5 rounded-lg [&>svg]:w-5 [&>svg]:h-5',
  md: 'h-11 min-w-11 px-3 rounded-xl [&>svg]:w-[22px] [&>svg]:h-[22px]',
  lg: 'h-12 min-w-12 px-3.5 rounded-xl [&>svg]:w-6 [&>svg]:h-6',
};

const BADGE_CLS = {
  accent: 'bg-[#14b8a6] text-[#071312]',
  warn: 'bg-[#f59e0b] text-[#140e02]',
  danger: 'bg-[#ef4444] text-white',
  info: 'bg-[#38bdf8] text-[#06141d]',
  neutral: 'bg-[#2a3342] text-[#e5ebf3]',
};

/**
 * Pure symbol action button (strictly no text labels beside icons).
 * Always requires a descriptive tooltip via `title`.
 */
export function IconButton({
  icon,
  title,
  variant = 'default',
  size = 'md',
  loading = false,
  badge,
  badgeTone = 'neutral',
  active = false,
  className,
  disabled,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const resolvedVariant: ButtonVariant = active ? 'active' : variant;
  return (
    <button
      type={type}
      title={title}
      aria-label={title}
      disabled={disabled || loading}
      className={cn(
        'relative inline-flex items-center justify-center gap-1.5 border font-medium transition-colors cursor-pointer select-none shrink-0',
        'disabled:opacity-40 disabled:pointer-events-none',
        VARIANT_CLS[resolvedVariant],
        SIZE_CLS[size],
        className
      )}
      {...rest}
    >
      {loading ? <Loader2 className="animate-spin" /> : icon}
      {badge !== undefined && badge !== null && badge !== '' && (
        <span
          className={cn(
            'min-w-[22px] h-[22px] px-1.5 rounded-md text-xs font-semibold tabular-nums inline-flex items-center justify-center leading-none',
            BADGE_CLS[badgeTone]
          )}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

export interface TextButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  active?: boolean;
}

/**
 * Plain-word / numeric button (used ONLY when no icon is present, e.g. 1-word filters or numeric presets).
 */
export function TextButton({
  variant = 'default',
  size = 'md',
  active = false,
  className,
  type = 'button',
  children,
  ...rest
}: TextButtonProps) {
  const resolvedVariant: ButtonVariant = active ? 'active' : variant;
  const pad = size === 'sm' ? 'h-10 px-3.5 text-sm rounded-lg' : size === 'lg' ? 'h-12 px-5 text-base rounded-xl' : 'h-11 px-4 text-sm sm:text-base rounded-xl';
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center border font-semibold transition-colors cursor-pointer select-none shrink-0 whitespace-nowrap',
        'disabled:opacity-40 disabled:pointer-events-none',
        VARIANT_CLS[resolvedVariant],
        pad,
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
