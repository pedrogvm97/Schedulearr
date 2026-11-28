'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Download, Disc, Check, Server, Laptop, X } from 'lucide-react';
import { toast } from 'sonner';
import { Modal, IconButton, TextButton, ProgressBar, MediaThumb, Badge } from '@/ui/primitives';
import { ConnectedDevicesToggle } from './ConnectedDevicesToggle';
import { formatBytes } from '@/ui/utils/format';

interface PlexMusicLib {
  id: string;
  sectionId?: string;
  name: string;
  path: string;
  instanceId?: string;
  instanceName?: string;
}

const FORMATS = [
  { id: 'original', label: 'Original' },
  { id: 'mp3', label: 'MP3 320k' },
  { id: 'flac', label: 'FLAC' },
  { id: 'wav', label: 'WAV' },
  { id: 'm4a', label: 'M4A' },
  { id: 'opus', label: 'OPUS' },
] as const;

const DEST_STORAGE_KEY = 'schedulearr_music_destinations';

export function MusicDownloadDialog({
  open,
  track,
  albumTracks,
  albumName,
  artistName,
  onClose,
}: {
  open: boolean;
  track?: any;
  albumTracks?: any[];
  albumName?: string;
  artistName?: string;
  onClose: () => void;
}) {
  const hasAlbum = Array.isArray(albumTracks) && albumTracks.length > 0;
  const hasTrack = Boolean(track);
  const [scope, setScope] = useState<'track' | 'album'>(hasAlbum && !hasTrack ? 'album' : hasAlbum ? 'album' : 'track');
  const [format, setFormat] = useState<string>('mp3');
  const [plexLibs, setPlexLibs] = useState<PlexMusicLib[]>([]);
  const [selectedDests, setSelectedDests] = useState<string[]>(['device']);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [readyFile, setReadyFile] = useState<{ url: string; filename: string; size?: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setScope(hasAlbum ? 'album' : 'track');
    setReadyFile(null);
    setProgress(0);
    setStatusLabel('');

    try {
      const saved = window.localStorage.getItem(DEST_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) setSelectedDests(parsed);
      }
    } catch {}

    fetch('/api/theater/libraries')
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((data) => {
        const raw: PlexMusicLib[] = data.plexMusicLibraries || [];
        const seen = new Set<string>();
        const deduped = raw.filter((l) => {
          const k = l.path || l.id;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        setPlexLibs(deduped);
      })
      .catch(() => {});
  }, [open, hasAlbum]);

  const tracksToProcess = useMemo(() => {
    if (scope === 'album' && hasAlbum) return albumTracks!;
    if (track) return [track];
    return albumTracks || [];
  }, [scope, hasAlbum, albumTracks, track]);

  const isAlreadyOnServer = useMemo(() => {
    if (tracksToProcess.length === 0) return false;
    return tracksToProcess.every((t) => Boolean(t?.path || t?.isPlex || t?.ratingKey));
  }, [tracksToProcess]);

  const toggleDest = (id: string) => {
    if (id.startsWith('plex-') && isAlreadyOnServer) return;
    setSelectedDests((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        window.localStorage.setItem(DEST_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const buildFallbackUrl = (t: any) => {
    const filename = encodeURIComponent(`${t.artist || artistName || 'Track'} - ${t.title || t.name || 'audio'}.${format === 'original' ? (t.extension || 'mp3') : format}`);
    if (t.path) {
      if (format === 'original') {
        return `/api/theater/music/download?path=${encodeURIComponent(t.path)}&title=${encodeURIComponent(t.title || '')}&artist=${encodeURIComponent(t.artist || '')}`;
      }
      return `/api/theater/transcode?path=${encodeURIComponent(t.path)}&format=${encodeURIComponent(format)}&download=true&filename=${filename}`;
    }
    if (t.ytId) {
      return `/api/theater/music/stream?ytId=${encodeURIComponent(t.ytId)}&saveFormat=${encodeURIComponent(format)}&download=true&filename=${filename}`;
    }
    if (t.streamUrl) {
      const sep = t.streamUrl.includes('?') ? '&' : '?';
      return `${t.streamUrl}${sep}saveFormat=${encodeURIComponent(format)}&download=true&filename=${filename}`;
    }
    const q = encodeURIComponent(`${t.artist || artistName || ''} ${t.title || t.name || ''}`.trim());
    return `/api/theater/music/stream?q=${q}&saveFormat=${encodeURIComponent(format)}&download=true&filename=${filename}`;
  };

  const handleDownload = async () => {
    if (tracksToProcess.length === 0) {
      toast.error('No tracks selected');
      return;
    }

    const wantDevice = selectedDests.includes('device');
    const serverLibs = isAlreadyOnServer
      ? []
      : plexLibs.filter((l) => selectedDests.includes(`plex-${l.sectionId || l.id}`));

    if (!wantDevice && serverLibs.length === 0) {
      toast.warning('Select at least one destination');
      return;
    }

    setBusy(true);
    setReadyFile(null);
    const totalSteps = tracksToProcess.length * ((wantDevice ? 1 : 0) + serverLibs.length);
    let doneSteps = 0;

    try {
      for (const lib of serverLibs) {
        for (const t of tracksToProcess) {
          setStatusLabel(`${lib.name}: ${t.title || t.name}`);
          await fetch('/api/theater/music/grab', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              path: t.path,
              plexPart: t.plexPart,
              youtubeId: t.ytId,
              streamUrl: t.streamUrl,
              title: t.title || t.name,
              artist: t.artist || artistName || '',
              album: t.album || albumName || '',
              targetFolder: lib.path,
              saveFormat: format,
              coverUrl: t.posterUrl,
              plexSectionId: lib.sectionId,
              instanceId: lib.instanceId,
              instanceName: lib.instanceName,
            }),
          });
          doneSteps++;
          setProgress(Math.round((doneSteps / Math.max(1, totalSteps)) * 100));
        }
      }

      if (wantDevice) {
        for (let i = 0; i < tracksToProcess.length; i++) {
          const t = tracksToProcess[i];
          setStatusLabel(`${i + 1}/${tracksToProcess.length}: ${t.title || t.name}`);
          let url = '';
          let filename = `${t.artist || artistName || 'Track'} - ${t.title || t.name || 'audio'}.${format === 'original' ? 'mp3' : format}`;
          let size: number | undefined;
          try {
            const res = await fetch('/api/theater/music/download', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                track: t,
                youtubeId: t.ytId,
                title: t.title || t.name,
                artist: t.artist || artistName || '',
                album: t.album || albumName || '',
                saveFormat: format,
                path: t.path,
                streamUrl: t.streamUrl,
                plexPart: t.plexPart,
                instanceId: t.instanceId,
              }),
            });
            const data = res.ok ? await res.json() : null;
            if (data?.downloadUrl) {
              url = data.downloadUrl;
              if (data.filename) filename = data.filename;
              if (data.size) size = data.size;
            }
          } catch {}

          if (!url) url = buildFallbackUrl(t);
          setReadyFile({ url, filename, size });

          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);

          doneSteps++;
          setProgress(Math.round((doneSteps / Math.max(1, totalSteps)) * 100));
          if (i < tracksToProcess.length - 1) {
            await new Promise((r) => setTimeout(r, 500));
          }
        }
      }

      toast.success(serverLibs.length > 0 && !wantDevice ? 'Saved to server' : 'Download started');
      if (serverLibs.length > 0 && !wantDevice) {
        setTimeout(onClose, 800);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Download failed');
    } finally {
      setBusy(false);
    }
  };

  const primary = track || tracksToProcess[0];
  const displayTitle = scope === 'album' && albumName ? albumName : primary?.title || primary?.name || 'Audio';
  const displayArtist = artistName || primary?.artist || '';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Download"
      size="md"
      zIndexClass="z-[350]"
      footer={
        <>
          <IconButton icon={<X />} title="Close" onClick={onClose} />
          <IconButton
            icon={<Download />}
            title="Start download"
            variant="primary"
            loading={busy}
            onClick={() => void handleDownload()}
          />
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-4 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
          <MediaThumb
            src={primary?.posterUrl}
            alt={displayTitle}
            fallback={<Disc />}
            className="w-16 h-16 rounded-xl shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-lg font-semibold text-white truncate">{displayTitle}</div>
            {displayArtist && <div className="text-sm text-[#aeb8c9] truncate">{displayArtist}</div>}
            <div className="mt-1">
              <Badge tone="neutral">{tracksToProcess.length}</Badge>
            </div>
          </div>
        </div>

        {hasAlbum && hasTrack && (
          <div className="space-y-2">
            <div className="text-sm font-semibold text-[#aeb8c9]">Scope</div>
            <div className="grid grid-cols-2 gap-2">
              <TextButton active={scope === 'track'} onClick={() => setScope('track')}>
                Song
              </TextButton>
              <TextButton active={scope === 'album'} onClick={() => setScope('album')}>
                Album ({albumTracks!.length})
              </TextButton>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="text-sm font-semibold text-[#aeb8c9]">Format</div>
          <div className="grid grid-cols-3 gap-2">
            {FORMATS.map((f) => (
              <TextButton key={f.id} active={format === f.id} onClick={() => setFormat(f.id)}>
                {f.label}
              </TextButton>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-sm font-semibold text-[#aeb8c9]">Destinations</div>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => toggleDest('device')}
              className={`w-full flex items-center justify-between p-3.5 rounded-xl border cursor-pointer transition-colors ${
                selectedDests.includes('device')
                  ? 'bg-[#14b8a6]/15 border-[#14b8a6]/50 text-white'
                  : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Laptop className="w-5 h-5 text-[#14b8a6]" />
                <span className="text-base font-medium">Device</span>
              </div>
              {selectedDests.includes('device') && <Check className="w-5 h-5 text-[#14b8a6]" />}
            </button>

            {plexLibs.map((lib) => {
              const id = `plex-${lib.sectionId || lib.id}`;
              const checked = isAlreadyOnServer || selectedDests.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  disabled={isAlreadyOnServer}
                  onClick={() => toggleDest(id)}
                  className={`w-full flex items-center justify-between p-3.5 rounded-xl border transition-colors ${
                    checked
                      ? 'bg-[#14b8a6]/15 border-[#14b8a6]/50 text-white'
                      : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1]'
                  } ${isAlreadyOnServer ? 'opacity-70 cursor-default' : 'cursor-pointer'}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Server className="w-5 h-5 text-[#38bdf8] shrink-0" />
                    <span className="text-base font-medium truncate">{lib.name}</span>
                  </div>
                  {isAlreadyOnServer ? (
                    <Badge tone="ok">Server</Badge>
                  ) : (
                    checked && <Check className="w-5 h-5 text-[#14b8a6] shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {primary && (
          <ConnectedDevicesToggle
            media={{
              id: primary.id || primary.path || displayTitle,
              title: displayTitle,
              category: 'music',
              path: primary.path,
              streamUrl: primary.streamUrl,
            }}
          />
        )}

        {busy && (
          <div className="space-y-2 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
            <div className="flex items-center justify-between text-sm text-[#aeb8c9]">
              <span className="truncate">{statusLabel}</span>
              <span className="tabular-nums font-semibold text-white">{progress}%</span>
            </div>
            <ProgressBar percent={progress} />
          </div>
        )}

        {readyFile && !busy && (
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#22c55e]/10 border border-[#22c55e]/35">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#86efac] truncate">{readyFile.filename}</div>
              {readyFile.size && <div className="text-sm text-[#aeb8c9]">{formatBytes(readyFile.size)}</div>}
            </div>
            <a
              href={readyFile.url}
              download={readyFile.filename}
              title="Save file"
              className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-[#14b8a6] text-[#071312] shrink-0"
            >
              <Download className="w-5 h-5" />
            </a>
          </div>
        )}
      </div>
    </Modal>
  );
}
