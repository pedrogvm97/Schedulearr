'use client';

import React, { useEffect, useState } from 'react';
import { Search, X, ChevronDown } from 'lucide-react';
import { cn } from '@/ui/utils/format';
import { IconButton } from './IconButton';

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  disabled?: boolean;
  className?: string;
}

export function Switch({ checked, onChange, title, disabled = false, className }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={title}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors cursor-pointer',
        'disabled:opacity-40 disabled:pointer-events-none',
        checked
          ? 'bg-[#14b8a6] border-[#14b8a6]'
          : 'bg-[#1b212b] border-[#343f52]',
        className
      )}
    >
      <span
        className={cn(
          'inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-7' : 'translate-x-1'
        )}
      />
    </button>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  title?: string;
  label?: string;
  disabled?: boolean;
  className?: string;
}

export function Select({
  value,
  onChange,
  options,
  title,
  label,
  disabled = false,
  className,
}: SelectProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && <span className="text-sm font-medium text-[#aeb8c9]">{label}</span>}
      <div className="relative">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          title={title || label}
          aria-label={title || label}
          className={cn(
            'w-full h-11 pl-3.5 pr-10 rounded-xl bg-[#1b212b] border border-[#2b3444] text-base text-[#f4f6f9] font-medium',
            'appearance-none cursor-pointer transition-colors hover:border-[#3c4960] focus:border-[#14b8a6] focus:outline-none',
            'disabled:opacity-40 disabled:pointer-events-none'
          )}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled} className="bg-[#13171e] text-[#f4f6f9]">
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="w-5 h-5 text-[#aeb8c9] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
      </div>
    </div>
  );
}

export interface NumberFieldProps {
  value: number;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  title?: string;
  suffix?: string;
  disabled?: boolean;
  className?: string;
}

export function NumberField({
  value,
  onCommit,
  min,
  max,
  step = 1,
  label,
  title,
  suffix,
  disabled = false,
  className,
}: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commit = () => {
    const parsed = Number(draft);
    if (!Number.isFinite(parsed) || draft.trim() === '') {
      setDraft(String(value));
      return;
    }
    let clamped = parsed;
    if (min !== undefined) clamped = Math.max(min, clamped);
    if (max !== undefined) clamped = Math.min(max, clamped);
    setDraft(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && <span className="text-sm font-medium text-[#aeb8c9]">{label}</span>}
      <div className="relative flex items-center">
        <input
          type="number"
          inputMode="decimal"
          value={draft}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          title={title || label}
          aria-label={title || label}
          onFocus={() => setFocused(true)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            setFocused(false);
            commit();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              (e.target as HTMLInputElement).blur();
            }
          }}
          className={cn(
            'w-full h-11 px-3.5 rounded-xl bg-[#0b0d10] border border-[#2b3444] text-base font-semibold tabular-nums text-[#f4f6f9]',
            'focus:border-[#14b8a6] focus:outline-none disabled:opacity-40',
            suffix ? 'pr-12' : ''
          )}
        />
        {suffix && (
          <span className="absolute right-3.5 text-sm font-medium text-[#7f8ba0] pointer-events-none">
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}

export interface TextFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export function TextField({ label, className, ...rest }: TextFieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && <span className="text-sm font-medium text-[#aeb8c9]">{label}</span>}
      <input
        className="w-full h-11 px-3.5 rounded-xl bg-[#0b0d10] border border-[#2b3444] text-base text-[#f4f6f9] placeholder:text-[#7f8ba0] focus:border-[#14b8a6] focus:outline-none disabled:opacity-40"
        {...rest}
      />
    </div>
  );
}

export interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  title?: string;
  className?: string;
  onSubmit?: () => void;
}

export function SearchBar({
  value,
  onChange,
  placeholder = 'Search',
  title = 'Search',
  className,
  onSubmit,
}: SearchBarProps) {
  return (
    <div className={cn('relative flex items-center', className)}>
      <Search className="w-5 h-5 text-[#7f8ba0] absolute left-3.5 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onSubmit) onSubmit();
        }}
        placeholder={placeholder}
        title={title}
        aria-label={title}
        className="w-full h-11 pl-11 pr-11 rounded-xl bg-[#13171e] border border-[#2b3444] text-base text-[#f4f6f9] placeholder:text-[#7f8ba0] focus:border-[#14b8a6] focus:outline-none"
      />
      {value && (
        <div className="absolute right-1">
          <IconButton
            icon={<X />}
            title="Clear"
            variant="ghost"
            size="sm"
            onClick={() => onChange('')}
            className="h-9 min-w-9 px-2"
          />
        </div>
      )}
    </div>
  );
}
