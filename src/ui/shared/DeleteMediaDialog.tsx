'use client';

import React, { useEffect, useState } from 'react';
import { Trash2, X, FolderX, DatabaseZap, HardDrive } from 'lucide-react';
import { Modal, IconButton } from '@/ui/primitives';

export interface DeleteMediaOptions {
  deleteFiles: boolean;
  removeFromApp: boolean;
  deleteFilesOnly?: boolean;
}

export function DeleteMediaDialog({
  open,
  onClose,
  item,
  onConfirm,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  item: { id: number; instanceId: string; title: string; type: 'movie' | 'series'; path?: string } | null;
  onConfirm: (opts: DeleteMediaOptions) => void | Promise<void>;
  loading?: boolean;
}) {
  const [mode, setMode] = useState<'remove' | 'wipe' | 'files_only'>('remove');

  useEffect(() => {
    if (open) setMode('remove');
  }, [open, item?.id]);

  if (!item) return null;

  const submit = () => {
    if (mode === 'remove') void onConfirm({ deleteFiles: false, removeFromApp: true });
    else if (mode === 'wipe') void onConfirm({ deleteFiles: true, removeFromApp: true });
    else void onConfirm({ deleteFiles: true, removeFromApp: false, deleteFilesOnly: true });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Delete"
      size="md"
      zIndexClass="z-[350]"
      preventClose={loading}
      footer={
        <>
          <IconButton icon={<X />} title="Cancel" onClick={onClose} disabled={loading} />
          <IconButton
            icon={<Trash2 />}
            title="Confirm deletion"
            variant={mode === 'wipe' ? 'danger' : 'warning'}
            loading={loading}
            onClick={submit}
          />
        </>
      }
    >
      <div className="space-y-4">
        <div className="text-lg font-semibold text-white">{item.title}</div>
        {item.path && (
          <div className="px-3 py-2 rounded-lg bg-[#0b0d10] border border-white/[0.07] text-sm font-mono text-[#aeb8c9] break-all">
            {item.path}
          </div>
        )}
        <div className="space-y-2.5">
          {[
            { id: 'remove' as const, label: 'Unlist', icon: <DatabaseZap className="w-5 h-5" />, title: 'Remove entry from Arr library, keep files on disk' },
            { id: 'files_only' as const, label: 'Files', icon: <HardDrive className="w-5 h-5" />, title: 'Delete media files on disk, keep monitored entry' },
            { id: 'wipe' as const, label: 'Wipe', icon: <FolderX className="w-5 h-5" />, title: 'Remove entry AND permanently delete all files on disk' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              title={opt.title}
              disabled={loading}
              onClick={() => setMode(opt.id)}
              className={`w-full flex items-center gap-3 p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                mode === opt.id
                  ? opt.id === 'wipe'
                    ? 'bg-[#ef4444]/16 border-[#ef4444]/60 text-white'
                    : 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-white'
                  : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1] hover:border-white/[0.15]'
              }`}
            >
              <span className="shrink-0">{opt.icon}</span>
              <span className="text-base font-semibold">{opt.label}</span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
