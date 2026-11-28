'use client';

import React, { useEffect, useRef, useState } from 'react';
import { cn } from '@/ui/utils/format';

export interface PopoverProps {
  trigger: (args: { open: boolean; toggle: () => void }) => React.ReactNode;
  children: React.ReactNode | ((args: { close: () => void }) => React.ReactNode);
  align?: 'left' | 'right';
  widthClass?: string;
  className?: string;
}

/**
 * Clean anchored popover menu for filters, date pickers, view options, and nested action menus.
 * Closes automatically on Escape or outside click.
 */
export function Popover({
  trigger,
  children,
  align = 'right',
  widthClass = 'w-72 sm:w-80',
  className,
}: PopoverProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div ref={rootRef} className={cn('relative inline-flex', className)}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}

      {open && (
        <div
          className={cn(
            'absolute top-full mt-2 z-[260] rounded-xl bg-[#131720] border border-white/[0.11] shadow-[0_18px_50px_rgba(0,0,0,0.65)] p-3.5 max-h-[75dvh] overflow-y-auto',
            align === 'right' ? 'right-0' : 'left-0',
            widthClass
          )}
        >
          {typeof children === 'function' ? children({ close }) : children}
        </div>
      )}
    </div>
  );
}

export function MenuSection({
  label,
  children,
  className,
}: {
  label?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('py-2.5 first:pt-0 last:pb-0 border-b border-white/[0.07] last:border-b-0 space-y-2', className)}>
      {label && <div className="text-sm font-medium text-[#7b879c]">{label}</div>}
      {children}
    </div>
  );
}
