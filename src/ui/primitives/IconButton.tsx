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
  default: 'bg-white/[0.04] border-transparent text-[#c8d2e2] hover:bg-white/[0.09] hover:text-white',
  primary: 'bg-[#14b8a6] border-transparent text-[#061211] hover:bg-[#2dd4bf]',
  active: 'bg-white/[0.09] border-transparent text-[#5eead4] hover:bg-white/[0.13]',
  danger: 'bg-[#ef4444]/12 border-transparent text-[#f87171] hover:bg-[#ef4444]/22 hover:text-white',
  warning: 'bg-[#f59e0b]/12 border-transparent text-[#fbbf24] hover:bg-[#f59e0b]/22 hover:text-white',
  ghost: 'bg-transparent border-transparent text-[#95a1b5] hover:bg-white/[0.07] hover:text-white',
};

const SIZE_CLS: Record<ButtonSize, string> = {
  sm: 'h-10 min-w-10 px-2.5 rounded-lg [&>svg]:w-5 [&>svg]:h-5',
  md: 'h-11 min-w-11 px-3 rounded-lg [&>svg]:w-[22px] [&>svg]:h-[22px]',
  lg: 'h-12 min-w-12 px-3.5 rounded-xl [&>svg]:w-6 [&>svg]:h-6',
};

const BADGE_CLS = {
  accent: 'bg-[#14b8a6] text-[#061211]',
  warn: 'bg-[#f59e0b] text-[#140e02]',
  danger: 'bg-[#ef4444] text-white',
  info: 'bg-[#38bdf8] text-[#06141d]',
  neutral: 'bg-white/[0.12] text-[#e5ebf3]',
};

/**
 * Pure symbol action button (strictly no text labels beside icons).
 */
export function IconButton({
  icon,
  title,
  variant = 'ghost',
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
        'disabled:opacity-35 disabled:pointer-events-none',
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
            'min-w-[20px] h-5 px-1.5 rounded-full text-xs font-semibold tabular-nums inline-flex items-center justify-center leading-none',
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
 * Minimal plain-word / numeric button (used ONLY when no icon is present).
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
  const pad =
    size === 'sm'
      ? 'h-9 px-3 text-sm rounded-lg'
      : size === 'lg'
        ? 'h-12 px-5 text-base rounded-xl'
        : 'h-10 px-3.5 text-sm sm:text-base rounded-lg';
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center border font-medium transition-colors cursor-pointer select-none shrink-0 whitespace-nowrap',
        'disabled:opacity-35 disabled:pointer-events-none',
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
