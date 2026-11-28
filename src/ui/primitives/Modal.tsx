'use client';

import React, { useEffect, useState } from 'react';
import { X, AlertTriangle, Trash2, Check, KeyRound, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/ui/utils/format';
import { IconButton } from './IconButton';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  preventClose?: boolean;
  zIndexClass?: string;
}

const MODAL_SIZES = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-xl',
  lg: 'sm:max-w-3xl',
  xl: 'sm:max-w-5xl',
  full: 'sm:max-w-[96vw] sm:h-[92dvh]',
};

export function Modal({
  open,
  onClose,
  title,
  headerLeft,
  headerRight,
  footer,
  size = 'lg',
  children,
  className,
  bodyClassName,
  preventClose = false,
  zIndexClass = 'z-[200]',
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !preventClose) {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, preventClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Dialog'}
      className={cn(
        'fixed inset-0 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4',
        zIndexClass
      )}
      onClick={(e) => {
        if (e.target === e.currentTarget && !preventClose) onClose();
      }}
    >
      <div
        className={cn(
          'w-full bg-[#11141a] border border-[#2a3342] shadow-2xl flex flex-col overflow-hidden',
          'rounded-t-2xl sm:rounded-2xl max-h-[92dvh]',
          MODAL_SIZES[size],
          className
        )}
      >
        {(title || headerLeft || headerRight) && (
          <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-white/[0.07] bg-[#0d1016] shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {headerLeft}
              {title && (
                <h2 className="text-lg sm:text-xl font-semibold text-[#f4f6f9] truncate">
                  {title}
                </h2>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {headerRight}
              {!preventClose && (
                <IconButton
                  icon={<X />}
                  title="Close"
                  variant="ghost"
                  size="sm"
                  onClick={onClose}
                />
              )}
            </div>
          </div>
        )}

        <div className={cn('flex-1 overflow-y-auto p-4 sm:p-6', bodyClassName)}>
          {children}
        </div>

        {footer && (
          <div className="flex items-center justify-end gap-3 px-4 sm:px-6 py-3.5 border-t border-white/[0.07] bg-[#0d1016] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message?: React.ReactNode;
  variant?: 'danger' | 'warning' | 'primary';
  confirmTitle?: string;
  loading?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  variant = 'danger',
  confirmTitle = 'Confirm',
  loading = false,
}: ConfirmDialogProps) {
  const icon =
    variant === 'danger' ? (
      <Trash2 className="w-6 h-6 text-[#ef4444]" />
    ) : variant === 'warning' ? (
      <AlertTriangle className="w-6 h-6 text-[#f59e0b]" />
    ) : (
      <Check className="w-6 h-6 text-[#14b8a6]" />
    );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      zIndexClass="z-[320]"
      preventClose={loading}
      headerLeft={icon}
      footer={
        <>
          <IconButton
            icon={<X />}
            title="Cancel"
            variant="default"
            onClick={onClose}
            disabled={loading}
          />
          <IconButton
            icon={variant === 'danger' ? <Trash2 /> : <Check />}
            title={confirmTitle}
            variant={variant}
            loading={loading}
            onClick={() => void onConfirm()}
          />
        </>
      }
    >
      {message && <div className="text-base text-[#cbd4e1] leading-relaxed">{message}</div>}
    </Modal>
  );
}

export interface PasswordDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (password: string) => void | Promise<void>;
  title: string;
  confirmTitle?: string;
  loading?: boolean;
}

export function PasswordDialog({
  open,
  onClose,
  onSubmit,
  title,
  confirmTitle = 'Confirm',
  loading = false,
}: PasswordDialogProps) {
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!open) {
      setPassword('');
      setVisible(false);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || loading) return;
    await onSubmit(password);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      zIndexClass="z-[320]"
      preventClose={loading}
      headerLeft={<KeyRound className="w-6 h-6 text-[#14b8a6]" />}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="relative flex items-center gap-2">
          <input
            type={visible ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoFocus
            className="w-full h-12 px-4 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base text-white placeholder:text-[#7f8ba0] focus:border-[#14b8a6] focus:outline-none"
          />
          <IconButton
            icon={visible ? <EyeOff /> : <Eye />}
            title={visible ? 'Hide password' : 'Show password'}
            variant="default"
            onClick={() => setVisible((v) => !v)}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <IconButton icon={<X />} title="Cancel" onClick={onClose} disabled={loading} />
          <IconButton
            type="submit"
            icon={<Check />}
            title={confirmTitle}
            variant="primary"
            loading={loading}
            disabled={!password}
          />
        </div>
      </form>
    </Modal>
  );
}
