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
 * Horizontal pure-symbol tab bar with large legible icons, count badges, and tooltips.
 */
export function IconTabs({ items, activeId, onChange, className }: IconTabsProps) {
  const visible = items.filter((i) => !i.hidden);
  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex items-center gap-1.5 p-1.5 rounded-xl bg-[#0f1217] border border-[#232a36] overflow-x-auto hide-scrollbar max-w-full',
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
              'relative inline-flex items-center justify-center gap-2 h-11 min-w-12 px-3.5 rounded-lg border transition-colors cursor-pointer shrink-0 select-none',
              '[&>svg]:w-[22px] [&>svg]:h-[22px]',
              active
                ? 'bg-[#14b8a6]/18 border-[#14b8a6]/50 text-[#5eead4]'
                : 'bg-transparent border-transparent text-[#aeb8c9] hover:bg-[#1b212b] hover:text-white'
            )}
          >
            {item.icon}
            {item.badge !== undefined && item.badge !== null && item.badge !== '' && (
              <span
                className={cn(
                  'min-w-[22px] h-[22px] px-1.5 rounded-md text-xs font-semibold tabular-nums inline-flex items-center justify-center',
                  active ? 'bg-[#14b8a6] text-[#071312]' : 'bg-[#232b38] text-[#dce3ee]'
                )}
              >
                {item.badge}
              </span>
            )}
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
        'rounded-2xl bg-[#13171e] border border-[#232a36]',
        pad,
        className
      )}
    >
      {children}
    </div>
  );
}

export type BadgeTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'info';

const TONE_CLS: Record<BadgeTone, string> = {
  neutral: 'bg-[#1b212b] border-[#2b3444] text-[#cbd4e1]',
  accent: 'bg-[#14b8a6]/15 border-[#14b8a6]/40 text-[#5eead4]',
  ok: 'bg-[#22c55e]/15 border-[#22c55e]/40 text-[#86efac]',
  warn: 'bg-[#f59e0b]/15 border-[#f59e0b]/40 text-[#fcd34d]',
  danger: 'bg-[#ef4444]/15 border-[#ef4444]/40 text-[#fca5a5]',
  info: 'bg-[#38bdf8]/15 border-[#38bdf8]/40 text-[#7dd3fc]',
};

export function Badge({
  children,
  tone = 'neutral',
  title,
  className,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  title?: string;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-sm font-semibold tabular-nums leading-none whitespace-nowrap',
        TONE_CLS[tone],
        className
      )}
    >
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
    ok: 'bg-[#22c55e]',
    warn: 'bg-[#f59e0b]',
    danger: 'bg-[#ef4444]',
    info: 'bg-[#38bdf8]',
  }[tone];
  const h = height === 'sm' ? 'h-1.5' : height === 'lg' ? 'h-3.5' : 'h-2.5';
  return (
    <div className={cn('w-full rounded-full bg-[#1b212b] overflow-hidden', h, className)}>
      <div className={cn('h-full rounded-full transition-all duration-300', fill)} style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function PageHeader({
  title,
  tabs,
  actions,
  className,
}: {
  title: string;
  tabs?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#232a36]',
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#f4f6f9]">
          {title}
        </h1>
        {tabs}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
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
        'flex flex-col items-center justify-center gap-4 py-14 px-6 rounded-2xl bg-[#13171e] border border-[#232a36] text-center',
        className
      )}
    >
      <div className="w-16 h-16 rounded-2xl bg-[#1b212b] border border-[#2b3444] flex items-center justify-center text-[#aeb8c9] [&>svg]:w-8 [&>svg]:h-8">
        {icon}
      </div>
      <div className="text-lg font-semibold text-[#cbd4e1]">{title}</div>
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
          'flex items-center justify-center bg-[#1b212b] text-[#7f8ba0] [&>svg]:w-8 [&>svg]:h-8',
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
      className={cn('object-cover bg-[#1b212b]', className)}
    />
  );
}
