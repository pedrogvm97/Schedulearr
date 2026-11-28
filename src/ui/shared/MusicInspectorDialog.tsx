'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Disc, Play, Pause, Search, Plus, Check, ExternalLink, Loader2, ListMusic } from 'lucide-react';
import { toast } from 'sonner';
import { Modal, IconButton, Select, Switch, Badge, MediaThumb } from '@/ui/primitives';
import { formatClock } from '@/ui/utils/format';

export function MusicInspectorDialog({
  album,
  onClose,
  onSelectArtist,
  onSelectLabel,
  onInteractiveSearch,
}: {
  album: any;
  onClose: () => void;
  onSelectArtist?: (artistName: string) => void;
  onSelectLabel?: (labelName: string) => void;
  onInteractiveSearch?: (item: any) => void;
}) {
  const router = useRouter();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [lidarrInstances, setLidarrInstances] = useState<any[]>([]);
  const [selectedInstId, setSelectedInstId] = useState('');
  const [profiles, setProfiles] = useState<any[]>([]);
  const [profileId, setProfileId] = useState('');
  const [rootFolders, setRootFolders] = useState<any[]>([]);
  const [rootFolder, setRootFolder] = useState('');
  const [searchMissing, setSearchMissing] = useState(true);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [tracks, setTracks] = useState<any[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const title = album?.title || album?.albumName || album?.artistName || 'Album';
  const artist = album?.artist || album?.artistName || album?.raw?.artistName || '';
  const year = album?.year || '';
  const poster = album?.poster || album?.remotePoster || album?.coverUrl || '';

  useEffect(() => {
    if (!album) return;
    setAdded(false);
    setPreviewUrl(null);

    fetch('/api/instances')
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        const lidarrs = (Array.isArray(list) ? list : []).filter((i: any) => i.type === 'lidarr' && i.enabled);
        setLidarrInstances(lidarrs);
        if (lidarrs[0]) setSelectedInstId(lidarrs[0].id);
      })
      .catch(() => {});

    setLoadingTracks(true);
    const params = new URLSearchParams();
    if (artist) params.set('artist', artist);
    if (title) params.set('album', title);
    if (album.collectionId) params.set('id', String(album.collectionId));

    fetch(`/api/theater/music/album?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then(async (d) => {
        if (Array.isArray(d.tracks) && d.tracks.length > 0) {
          setTracks(d.tracks);
        } else {
          const fallback = await fetch(`/api/theater/music/online?q=${encodeURIComponent(`${artist} ${title}`.trim())}`).then((r) =>
            r.ok ? r.json() : ({} as any)
          );
          setTracks(fallback.results || []);
        }
      })
      .catch(() => setTracks([]))
      .finally(() => setLoadingTracks(false));
  }, [album, artist, title]);

  useEffect(() => {
    if (!selectedInstId) return;
    Promise.all([
      fetch(`/api/lidarr/profiles?instanceId=${encodeURIComponent(selectedInstId)}`).then((r) => (r.ok ? r.json() : ({} as any))),
      fetch(`/api/lidarr/rootfolder?instanceId=${encodeURIComponent(selectedInstId)}`).then((r) => (r.ok ? r.json() : ([] as any))),
    ])
      .then(([pData, rData]) => {
        const pList = pData.qualityProfiles || (Array.isArray(pData) ? pData : []);
        const rList = Array.isArray(rData) ? rData : rData.folders || [];
        setProfiles(pList);
        setRootFolders(rList);
        if (pList[0]) setProfileId(String(pList[0].id));
        if (rList[0]) setRootFolder(rList[0].path);
      })
      .catch(() => {});
  }, [selectedInstId]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  if (!album) return null;

  const togglePreview = (url: string) => {
    const el = audioRef.current;
    if (!el) return;
    if (previewUrl === url && !el.paused) {
      el.pause();
      setPreviewUrl(null);
    } else {
      el.src = url;
      el.play().catch(() => {});
      setPreviewUrl(url);
    }
  };

  const handleAddToLidarr = async () => {
    if (!selectedInstId || adding) return;
    setAdding(true);
    try {
      const res = await fetch('/api/lidarr/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceId: selectedInstId,
          artist: album.raw?.artistName ? album.raw : undefined,
          artistName: artist || title,
          foreignArtistId: album.foreignArtistId || album.raw?.foreignArtistId,
          qualityProfileId: Number(profileId) || 1,
          rootFolderPath: rootFolder,
          searchForMissingAlbums: searchMissing,
          monitored: true,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to add to Lidarr');
      setAdded(true);
      toast.success(d.message || 'Added to Lidarr');
    } catch (e: any) {
      toast.error(e?.message || 'Failed to add');
    } finally {
      setAdding(false);
    }
  };

  const handleAutoSearch = async () => {
    if (!selectedInstId) return;
    try {
      const res = await fetch('/api/lidarr/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceId: selectedInstId,
          name: 'AlbumSearch',
          albumIds: album.id ? [Number(album.id)] : [],
        }),
      });
      if (!res.ok) throw new Error();
      toast.success('Search queued');
    } catch {
      toast.error('Search failed');
    }
  };

  return (
    <Modal open={Boolean(album)} onClose={onClose} title="Music" size="xl" zIndexClass="z-[350]">
      <audio ref={audioRef} onEnded={() => setPreviewUrl(null)} className="hidden" />
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row gap-5 items-start">
          <MediaThumb src={poster} alt={title} fallback={<Disc />} className="w-36 h-36 rounded-2xl shrink-0" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap gap-2">
              {year && <Badge tone="neutral">{year}</Badge>}
              {tracks.length > 0 && <Badge tone="accent">{tracks.length} Tracks</Badge>}
            </div>
            <div className="text-2xl font-semibold text-white">{title}</div>
            <div className="flex flex-wrap items-center gap-3 text-base">
              {artist && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectArtist?.(artist);
                    onClose();
                  }}
                  className="text-[#14b8a6] hover:underline font-medium cursor-pointer"
                >
                  {artist}
                </button>
              )}
              {album.label && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectLabel?.(album.label);
                    onClose();
                  }}
                  className="text-[#aeb8c9] hover:underline cursor-pointer"
                >
                  {album.label}
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <IconButton
                icon={<Play />}
                title="Play in Theater"
                variant="primary"
                onClick={() => {
                  router.push(`/theater?tab=music&search=${encodeURIComponent(`${artist} - ${title}`.trim())}&autoplay=true`);
                  onClose();
                }}
              />
              {selectedInstId && (
                <IconButton icon={<Search />} title="Auto search album in Lidarr" onClick={() => void handleAutoSearch()} />
              )}
              {onInteractiveSearch && (
                <IconButton
                  icon={<ListMusic />}
                  title="Manual release search"
                  onClick={() => {
                    onInteractiveSearch({ type: 'album', id: album.id, title, poster });
                    onClose();
                  }}
                />
              )}
              <a
                href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${artist} ${title}`)}`}
                target="_blank"
                rel="noreferrer"
                title="Open on YouTube"
                className="inline-flex items-center justify-center h-11 w-11 rounded-xl bg-[#1b212b] border border-white/[0.1] text-[#dce3ee] hover:text-white"
              >
                <ExternalLink className="w-5 h-5" />
              </a>
            </div>
          </div>
        </div>

        {lidarrInstances.length > 0 && (
          <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-base font-semibold text-white">Lidarr</span>
              <Badge tone="neutral">{lidarrInstances.length}</Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Select
                label="Instance"
                value={selectedInstId}
                onChange={setSelectedInstId}
                options={lidarrInstances.map((i) => ({ value: i.id, label: i.name }))}
              />
              <Select
                label="Profile"
                value={profileId}
                onChange={setProfileId}
                options={profiles.map((p) => ({ value: String(p.id), label: p.name }))}
              />
              <Select
                label="Folder"
                value={rootFolder}
                onChange={setRootFolder}
                options={rootFolders.map((r) => ({ value: r.path, label: r.path }))}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Switch checked={searchMissing} onChange={setSearchMissing} title="Search for missing albums immediately" />
                <span className="text-sm font-medium text-[#aeb8c9]">Search</span>
              </div>
              <IconButton
                icon={added ? <Check /> : <Plus />}
                title={added ? 'Added to Lidarr' : 'Add to Lidarr'}
                variant={added ? 'active' : 'primary'}
                loading={adding}
                disabled={added}
                onClick={() => void handleAddToLidarr()}
              />
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="text-lg font-semibold text-white">Tracks</div>
          {loadingTracks ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-[#14b8a6]" />
            </div>
          ) : (
            <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
              {tracks.map((t, idx) => {
                const isPreviewing = Boolean(t.previewUrl && previewUrl === t.previewUrl);
                return (
                  <div
                    key={t.id || idx}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {t.previewUrl ? (
                        <IconButton
                          icon={isPreviewing ? <Pause /> : <Play />}
                          title={isPreviewing ? 'Pause preview' : 'Play 30s preview'}
                          size="sm"
                          active={isPreviewing}
                          onClick={() => togglePreview(t.previewUrl)}
                        />
                      ) : (
                        <span className="w-10 text-center text-sm font-mono text-[#7f8ba0]">{idx + 1}</span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-base font-medium text-white truncate">{t.title || t.trackName}</div>
                        {t.durationMs && (
                          <div className="text-sm text-[#7f8ba0] tabular-nums">{formatClock(t.durationMs / 1000)}</div>
                        )}
                      </div>
                    </div>
                    <IconButton
                      icon={<Play />}
                      title="Play track in Theater"
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        router.push(
                          `/theater?play=${encodeURIComponent(t.title || t.trackName || '')}&artist=${encodeURIComponent(artist)}`
                        );
                        onClose();
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
