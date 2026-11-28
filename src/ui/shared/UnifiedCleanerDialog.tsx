'use client';

import React, { useEffect, useState } from 'react';
import { Trash2, X, Check } from 'lucide-react';
import { toast } from 'sonner';
import { Modal, IconButton, TextButton, Switch } from '@/ui/primitives';

export type CleanerTargetScope = 'all' | 'images' | 'scenes' | 'transcripts' | 'voices' | 'api_history';

const SCOPES: Array<{ id: CleanerTargetScope; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'images', label: 'Artwork' },
  { id: 'scenes', label: 'Scenes' },
  { id: 'transcripts', label: 'Transcripts' },
  { id: 'voices', label: 'Voices' },
  { id: 'api_history', label: 'Logs' },
];

export function UnifiedCleanerDialog({
  open,
  bookKey,
  bookTitle,
  onClose,
  onSuccess,
}: {
  open: boolean;
  bookKey?: string | null;
  bookTitle?: string | null;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const [scope, setScope] = useState<CleanerTargetScope>('all');
  const [wholeLibrary, setWholeLibrary] = useState(!bookKey);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setWholeLibrary(!bookKey);
      setConfirmed(false);
    }
  }, [open, bookKey]);

  const handleClean = async () => {
    if (!confirmed || busy) return;
    setBusy(true);
    try {
      const payload: Record<string, any> = {
        action: 'clean_generated_data',
        target: scope,
        pauseAiFirst: scope === 'all',
      };
      if (bookKey && !wholeLibrary && scope !== 'api_history') {
        payload.bookKey = bookKey;
      }
      const res = await fetch('/api/theater/audiobooks/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Cleanup failed');
      const files = data.deletedFiles ?? data.deletedFilesCount ?? data.result?.deletedFiles ?? 0;
      const books = data.booksUpdated ?? data.booksAffected ?? data.result?.booksUpdated ?? 0;
      toast.success(`Cleaned ${files} files (${books} books)`);
      onSuccess?.();
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Cleanup failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Clean"
      size="md"
      zIndexClass="z-[360]"
      preventClose={busy}
      footer={
        <>
          <IconButton icon={<X />} title="Cancel" onClick={onClose} disabled={busy} />
          <IconButton
            icon={<Trash2 />}
            title="Delete selected generated assets"
            variant="danger"
            loading={busy}
            disabled={!confirmed}
            onClick={() => void handleClean()}
          />
        </>
      }
    >
      <div className="space-y-4">
        <div className="text-base font-semibold text-white truncate">
          {bookKey && !wholeLibrary && scope !== 'api_history' ? bookTitle || bookKey : 'Library'}
        </div>

        {bookKey && scope !== 'api_history' && (
          <div className="grid grid-cols-2 gap-2">
            <TextButton active={!wholeLibrary} onClick={() => setWholeLibrary(false)}>Book</TextButton>
            <TextButton active={wholeLibrary} onClick={() => setWholeLibrary(true)}>Library</TextButton>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {SCOPES.map((s) => (
            <TextButton key={s.id} active={scope === s.id} onClick={() => setScope(s.id)}>
              {s.label}
            </TextButton>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/35">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#fca5a5]">
            <Check className="w-5 h-5 shrink-0" />
            <span>Confirm</span>
          </div>
          <Switch checked={confirmed} onChange={setConfirmed} title="Confirm permanent deletion of selected generated files" />
        </div>
      </div>
    </Modal>
  );
}
