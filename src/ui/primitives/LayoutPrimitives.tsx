'use client';

import React, { useState } from 'react';
import { cn } from '@/ui/utils/format';

export interface IconTabItem {
  id: string;
  icon: React.ReactNode;
  title: string;
  badge?: number | string;
  hidden?: boolean;
}

export interface IconTabsProps {
  items: IconTabItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}

/**
 * Ultra-minimal borderless underline icon tabs (zero heavy box chrome).
 */
export function IconTabs({ items, activeId, onChange, className }: IconTabsProps) {
  const visible = items.filter((i) => !i.hidden);
  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex items-center gap-1 overflow-x-auto hide-scrollbar max-w-full',
        className
      )}
    >
      {visible.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={active}
            aria-label={item.title}
            title={item.title}
            onClick={() => onChange(item.id)}
            className={cn(
              'relative inline-flex items-center justify-center gap-1.5 h-10 min-w-11 px-3 rounded-lg transition-colors cursor-pointer shrink-0 select-none',
              '[&>svg]:w-[21px] [&>svg]:h-[21px]',
              active
                ? 'bg-white/[0.08] text-[#f2f4f8]'
                : 'text-[#8794a8] hover:bg-white/[0.04] hover:text-[#e5ebf3]'
            )}
          >
            {item.icon}
            {item.badge !== undefined && item.badge !== null && item.badge !== '' && (
              <span
                className={cn(
                  'min-w-[20px] h-5 px-1.5 rounded-full text-xs font-semibold tabular-nums inline-flex items-center justify-center',
                  active ? 'bg-[#14b8a6] text-[#061211]' : 'bg-white/[0.08] text-[#aeb8c9]'
                )}
              >
                {item.badge}
              </span>
            )}
            {active && <span className="absolute bottom-0 left-2.5 right-2.5 h-[2px] rounded-full bg-[#14b8a6]" />}
          </button>
        );
      })}
    </div>
  );
}

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export function Card({ children, className, padding = 'md' }: CardProps) {
  const pad =
    padding === 'none' ? '' : padding === 'sm' ? 'p-3.5' : padding === 'lg' ? 'p-5 sm:p-6' : 'p-4 sm:p-5';
  return (
    <div
      className={cn(
        'rounded-xl bg-[#11141a] border border-white/[0.07]',
        pad,
        className
      )}
    >
      {children}
    </div>
  );
}

export type BadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'info';

const DOT_COLOR: Record<BadgeTone, string> = {
  neutral: 'bg-[#7f8ba0]',
  accent: 'bg-[#14b8a6]',
  ok: 'bg-[#22c55e]',
  warn: 'bg-[#f59e0b]',
  danger: 'bg-[#ef4444]',
  info: 'bg-[#38bdf8]',
};

const TEXT_COLOR: Record<BadgeTone, string> = {
  neutral: 'text-[#aeb8c9]',
  accent: 'text-[#5eead4]',
  ok: 'text-[#86efac]',
  warn: 'text-[#fcd34d]',
  danger: 'text-[#fca5a5]',
  info: 'text-[#7dd3fc]',
};

/**
 * Minimal quiet tag (no heavy colored border boxes).
 */
export function Badge({
  children,
  tone = 'neutral',
  title,
  dot = false,
  className,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  title?: string;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white/[0.05] text-sm font-medium tabular-nums leading-snug whitespace-nowrap',
        TEXT_COLOR[tone],
        className
      )}
    >
      {dot && <span className={cn('w-2 h-2 rounded-full shrink-0', DOT_COLOR[tone])} />}
      {children}
    </span>
  );
}

export function ProgressBar({
  percent,
  tone = 'accent',
  height = 'md',
  className,
}: {
  percent: number;
  tone?: 'accent' | 'ok' | 'warn' | 'danger' | 'info';
  height?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const fill = {
    accent: 'bg-[#14b8a6]',
    ok: 'bg-[#14b8a6]',
    warn: 'bg-[#f59e0b]',
    danger: 'bg-[#ef4444]',
    info: 'bg-[#14b8a6]',
  }[tone];
  const h = height === 'sm' ? 'h-1' : height === 'lg' ? 'h-2.5' : 'h-1.5';
  return (
    <div className={cn('w-full rounded-full bg-white/[0.08] overflow-hidden', h, className)}>
      <div className={cn('h-full rounded-full transition-all duration-300', fill)} style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  tabs,
  actions,
  className,
}: {
  title: string;
  subtitle?: string;
  tabs?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  const hasControls = Boolean(tabs || actions);
  return (
    <div
      className={cn(
        hasControls ? 'flex' : 'hidden sm:flex',
        'flex-wrap items-center justify-between gap-2.5 sm:gap-3 pb-3.5 sm:pb-4 border-b border-white/[0.07] min-w-0 max-w-full',
        className
      )}
    >
      <div className={cn(tabs ? 'flex' : 'hidden sm:flex', 'flex-wrap items-center gap-3 min-w-0')}>
        <div className="hidden sm:flex items-baseline gap-2.5 min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-[#f2f4f8] truncate">
            {title}
          </h1>
          {subtitle && (
            <span className="text-base font-medium text-[#657185] truncate">
              / {subtitle}
            </span>
          )}
        </div>
        {tabs}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full w-full sm:w-auto justify-end">
          {actions}
        </div>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  action,
  className,
}: {
  icon: React.ReactNode;
  title: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3.5 py-16 px-6 text-center',
        className
      )}
    >
      <div className="w-14 h-14 rounded-2xl bg-white/[0.04] flex items-center justify-center text-[#7b879c] [&>svg]:w-7 [&>svg]:h-7">
        {icon}
      </div>
      <div className="text-base font-medium text-[#95a1b5]">{title}</div>
      {action}
    </div>
  );
}

export function MediaThumb({
  src,
  alt,
  fallback,
  className,
}: {
  src?: string | null;
  alt: string;
  fallback: React.ReactNode;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={cn(
          'flex items-center justify-center bg-[#171b23] text-[#657185] [&>svg]:w-7 [&>svg]:h-7',
          className
        )}
      >
        {fallback}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn('object-cover bg-[#171b23]', className)}
    />
  );
}
