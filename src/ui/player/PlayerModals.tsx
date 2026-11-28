'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Play,
  Shuffle,
  Download,
  Plus,
  Search,
  Disc,
  User,
  Check,
  X,
  Cast,
  Speaker,
  RefreshCw,
  Trash2,
  Copy,
  Sliders,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Modal, IconButton, TextButton, SearchBar, TextField, Select, Badge, MediaThumb } from '@/ui/primitives';
import { LIVE_VOICE_PRESETS } from './audioDsp';
import { copyToClipboard, formatClock } from '@/ui/utils/format';
import type { MediaItem, NerdLogEntry } from './types';

/* ── 1. Artist Details Modal ── */
export function PlayerArtistModal({
  artistName,
  onClose,
  onPlayTrack,
  onPlayAlbum,
  onAddToQueue,
  onDownloadTrack,
  onDownloadAlbum,
  onOpenAlbum,
}: {
  artistName: string | null;
  onClose: () => void;
  onPlayTrack: (t: MediaItem, q?: MediaItem[], idx?: number) => void;
  onPlayAlbum: (tracks: MediaItem[], idx?: number) => void;
  onAddToQueue: (t: MediaItem) => void;
  onDownloadTrack: (t: MediaItem) => void;
  onDownloadAlbum: (tracks: MediaItem[], albumName?: string, artistName?: string) => void;
  onOpenAlbum: (albumName: string, artistName: string, albumId?: string | number) => void;
}) {
  const [tab, setTab] = useState<'albums' | 'songs'>('albums');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'popularity' | 'newest' | 'oldest' | 'alphabetical'>('popularity');
  const [loading, setLoading] = useState(false);
  const [bio, setBio] = useState('');
  const [photo, setPhoto] = useState('');
  const [albums, setAlbums] = useState<any[]>([]);
  const [songs, setSongs] = useState<MediaItem[]>([]);

  useEffect(() => {
    if (!artistName) return;
    setLoading(true);
    setSearch('');
    Promise.all([
      fetch(`/api/lidarr/lookup?term=${encodeURIComponent(artistName)}`).then((r) => (r.ok ? r.json() : ([] as any))),
      fetch(`/api/theater/music/online?q=${encodeURIComponent(artistName)}`).then((r) => (r.ok ? r.json() : ({} as any))),
      fetch(`/api/search/global?q=${encodeURIComponent(artistName)}`).then((r) => (r.ok ? r.json() : ({} as any))),
    ])
      .then(([lidarrData, onlineData, globalData]) => {
        const lidarrArr = Array.isArray(lidarrData) ? lidarrData : lidarrData.results || [];
        const topArtist = lidarrArr[0];
        setBio(topArtist?.overview || '');
        setPhoto(topArtist?.remotePoster || topArtist?.images?.[0]?.remoteUrl || '');

        const onlineTracks: MediaItem[] = (onlineData?.results || []).map((r: any, i: number) => ({
          id: r.id || r.ytId || `online-${i}`,
          title: r.title || r.trackName || 'Track',
          artist: r.artist || artistName,
          album: r.album || '',
          posterUrl: r.posterUrl || r.artworkUrl100 || '',
          ytId: r.ytId || r.videoId,
          streamUrl: r.streamUrl,
          durationMs: r.durationMs,
          isOnline: true,
        }));
        const localTracks: MediaItem[] = (globalData?.music || globalData?.tracks || []).map((t: any, i: number) => ({
          ...t,
          id: t.id || t.path || `local-${i}`,
        }));
        setSongs([...localTracks, ...onlineTracks]);

        const albMap = new Map<string, any>();
        for (const t of [...localTracks, ...onlineTracks]) {
          const albName = t.album || 'Singles';
          if (!albMap.has(albName)) {
            albMap.set(albName, {
              name: albName,
              year: t.year || '',
              posterUrl: t.posterUrl || photo,
              tracks: [],
              onDisk: Boolean(t.path || t.isPlex),
            });
          }
          albMap.get(albName).tracks.push(t);
        }
        setAlbums(Array.from(albMap.values()));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [artistName]);

  const filteredAlbums = useMemo(() => {
    const q = search.trim().toLowerCase();
    return albums
      .filter((a) => !q || a.name.toLowerCase().includes(q))
      .sort((a, b) => {
        if (sortBy === 'newest') return Number(b.year || 0) - Number(a.year || 0);
        if (sortBy === 'oldest') return Number(a.year || 0) - Number(b.year || 0);
        if (sortBy === 'alphabetical') return a.name.localeCompare(b.name);
        return b.tracks.length - a.tracks.length;
      });
  }, [albums, search, sortBy]);

  const filteredSongs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return songs.filter((s) => !q || s.title.toLowerCase().includes(q) || (s.album || '').toLowerCase().includes(q));
  }, [songs, search]);

  return (
    <Modal open={Boolean(artistName)} onClose={onClose} title={artistName || 'Artist'} size="xl" zIndexClass="z-[360]">
      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
            <MediaThumb src={photo} alt={artistName || ''} fallback={<User />} className="w-24 h-24 rounded-full shrink-0" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="text-2xl font-semibold text-white">{artistName}</div>
              {bio && <p className="text-sm text-[#aeb8c9] line-clamp-3">{bio}</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                <IconButton
                  icon={<Play />}
                  title="Play all songs"
                  variant="primary"
                  size="sm"
                  disabled={songs.length === 0}
                  onClick={() => onPlayAlbum(songs, 0)}
                />
                <IconButton
                  icon={<Shuffle />}
                  title="Shuffle songs"
                  size="sm"
                  disabled={songs.length === 0}
                  onClick={() => {
                    const sh = [...songs].sort(() => Math.random() - 0.5);
                    onPlayAlbum(sh, 0);
                  }}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <TextButton size="sm" active={tab === 'albums'} onClick={() => setTab('albums')}>
              Albums ({albums.length})
            </TextButton>
            <TextButton size="sm" active={tab === 'songs'} onClick={() => setTab('songs')}>
              Songs ({songs.length})
            </TextButton>
            <SearchBar value={search} onChange={setSearch} placeholder="Filter" className="flex-1 min-w-[180px]" />
            {tab === 'albums' && (
              <Select
                value={sortBy}
                onChange={(v) => setSortBy(v as any)}
                options={[
                  { value: 'popularity', label: 'Popular' },
                  { value: 'newest', label: 'Newest' },
                  { value: 'oldest', label: 'Oldest' },
                  { value: 'alphabetical', label: 'A–Z' },
                ]}
                className="w-32"
              />
            )}
          </div>

          {tab === 'albums' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {filteredAlbums.map((alb) => (
                <div
                  key={alb.name}
                  className="rounded-xl bg-[#0d1016] border border-white/[0.07] overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => onOpenAlbum(alb.name, artistName || '', alb.id)}
                    className="text-left cursor-pointer"
                  >
                    <MediaThumb src={alb.posterUrl} alt={alb.name} fallback={<Disc />} className="w-full aspect-square" />
                  </button>
                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                    <div className="text-sm font-semibold text-white line-clamp-2">{alb.name}</div>
                    <div className="flex items-center justify-between gap-1">
                      <Badge tone={alb.onDisk ? 'ok' : 'neutral'}>{alb.tracks.length}</Badge>
                      <div className="flex gap-1">
                        <IconButton icon={<Play />} title="Play album" size="sm" variant="primary" onClick={() => onPlayAlbum(alb.tracks, 0)} />
                        <IconButton icon={<Download />} title="Download album" size="sm" onClick={() => onDownloadAlbum(alb.tracks, alb.name, artistName || '')} />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredSongs.map((s, idx) => (
                <div key={s.id || idx} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => onPlayTrack(s, filteredSongs, idx)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <MediaThumb src={s.posterUrl} alt={s.title} fallback={<Disc />} className="w-11 h-11 rounded-lg shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-base font-medium text-white truncate">{s.title}</div>
                      {s.album && <div className="text-sm text-[#7f8ba0] truncate">{s.album}</div>}
                    </div>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <IconButton icon={<Plus />} title="Add to queue" size="sm" onClick={() => onAddToQueue(s)} />
                    <IconButton icon={<Download />} title="Download song" size="sm" onClick={() => onDownloadTrack(s)} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/* ── 2. Album Details Modal ── */
export function PlayerAlbumModal({
  albumInfo,
  onClose,
  onPlayTrack,
  onPlayAlbum,
  onAddToQueue,
  onDownloadTrack,
  onDownloadAlbum,
  onOpenArtist,
}: {
  albumInfo: { albumName: string; artistName?: string; albumId?: string | number } | null;
  onClose: () => void;
  onPlayTrack: (t: MediaItem, q?: MediaItem[], idx?: number) => void;
  onPlayAlbum: (tracks: MediaItem[], idx?: number) => void;
  onAddToQueue: (t: MediaItem) => void;
  onDownloadTrack: (t: MediaItem) => void;
  onDownloadAlbum: (tracks: MediaItem[], albumName?: string, artistName?: string) => void;
  onOpenArtist: (artistName: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<any>(null);
  const [tracks, setTracks] = useState<MediaItem[]>([]);

  useEffect(() => {
    if (!albumInfo) return;
    setLoading(true);
    const params = new URLSearchParams();
    if (albumInfo.artistName) params.set('artist', albumInfo.artistName);
    if (albumInfo.albumName) params.set('album', albumInfo.albumName);
    if (albumInfo.albumId) params.set('id', String(albumInfo.albumId));

    fetch(`/api/theater/music/album?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => {
        setMeta(d.album || null);
        const list: MediaItem[] = (d.tracks || []).map((t: any, i: number) => ({
          ...t,
          id: t.id || `alb-tr-${i}`,
          title: t.title || t.trackName || `Track ${i + 1}`,
          artist: t.artist || albumInfo.artistName || '',
          album: albumInfo.albumName,
          posterUrl: t.posterUrl || d.album?.coverUrl || '',
        }));
        setTracks(list);
      })
      .catch(() => setTracks([]))
      .finally(() => setLoading(false));
  }, [albumInfo]);

  return (
    <Modal open={Boolean(albumInfo)} onClose={onClose} title={albumInfo?.albumName || 'Album'} size="lg" zIndexClass="z-[365]">
      {loading ? (
        <div className="flex justify-center py-14">
          <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
            <MediaThumb
              src={meta?.coverUrl || tracks[0]?.posterUrl}
              alt={albumInfo?.albumName || ''}
              fallback={<Disc />}
              className="w-32 h-32 rounded-2xl shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="text-2xl font-semibold text-white">{albumInfo?.albumName}</div>
              {albumInfo?.artistName && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenArtist(albumInfo.artistName!);
                    onClose();
                  }}
                  className="text-base text-[#14b8a6] hover:underline font-medium cursor-pointer"
                >
                  {albumInfo.artistName}
                </button>
              )}
              <div className="flex gap-2 pt-1">
                <IconButton
                  icon={<Play />}
                  title="Play album"
                  variant="primary"
                  disabled={tracks.length === 0}
                  onClick={() => onPlayAlbum(tracks, 0)}
                />
                <IconButton
                  icon={<Download />}
                  title="Download album"
                  disabled={tracks.length === 0}
                  onClick={() => onDownloadAlbum(tracks, albumInfo?.albumName, albumInfo?.artistName)}
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            {tracks.map((t, i) => (
              <div key={t.id || i} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => onPlayTrack(t, tracks, i)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <span className="w-7 text-center text-sm font-mono text-[#7f8ba0]">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-base font-medium text-white truncate">{t.title}</div>
                    {t.durationMs && <div className="text-sm text-[#7f8ba0] tabular-nums">{formatClock(t.durationMs / 1000)}</div>}
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <IconButton icon={<Plus />} title="Add to queue" size="sm" onClick={() => onAddToQueue(t)} />
                  <IconButton icon={<Download />} title="Download" size="sm" onClick={() => onDownloadTrack(t)} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ── 3. Fix Match Modal ── */
export function PlayerFixMatchModal({
  open,
  track,
  onClose,
  onApply,
}: {
  open: boolean;
  track: MediaItem | null;
  onClose: () => void;
  onApply: (patch: Partial<MediaItem>) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');

  useEffect(() => {
    if (open && track) {
      const q = `${track.artist || ''} ${track.title || ''}`.trim();
      setQuery(q);
      setTitle(track.title || '');
      setArtist(track.artist || '');
      setAlbum(track.album || '');
      setResults([]);
    }
  }, [open, track]);

  const handleSearch = async () => {
    if (!query.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/theater/music/match?q=${encodeURIComponent(query.trim())}`);
      const d = res.ok ? await res.json() : {};
      setResults(Array.isArray(d) ? d : d.matches || d.results || (d.match ? [d.match] : []));
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Match"
      size="md"
      zIndexClass="z-[370]"
      footer={
        <>
          <IconButton icon={<X />} title="Cancel" onClick={onClose} />
          <IconButton
            icon={<Check />}
            title="Apply metadata"
            variant="primary"
            onClick={() => {
              onApply({ title: title.trim() || track?.title, artist: artist.trim(), album: album.trim() });
              onClose();
            }}
          />
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-2">
          <SearchBar value={query} onChange={setQuery} onSubmit={() => void handleSearch()} className="flex-1" />
          <IconButton icon={<Search />} title="Search verified metadata" loading={searching} onClick={() => void handleSearch()} />
        </div>

        {results.length > 0 && (
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {results.map((m, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  onApply({
                    title: m.title || title,
                    artist: m.artist || artist,
                    album: m.album || album,
                    posterUrl: m.posterUrl || m.coverUrl || track?.posterUrl,
                    year: m.releaseYear || m.year,
                  });
                  onClose();
                }}
                className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6] text-left cursor-pointer"
              >
                <MediaThumb src={m.posterUrl || m.coverUrl} alt={m.title || ''} fallback={<Disc />} className="w-11 h-11 rounded-lg shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-base font-semibold text-white truncate">{m.title}</div>
                  <div className="text-sm text-[#7f8ba0] truncate">{[m.artist, m.album].filter(Boolean).join(' · ')}</div>
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="space-y-3 pt-2 border-t border-white/[0.07]">
          <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <TextField label="Artist" value={artist} onChange={(e) => setArtist(e.target.value)} />
          <TextField label="Album" value={album} onChange={(e) => setAlbum(e.target.value)} />
        </div>
      </div>
    </Modal>
  );
}

/* ── 4. Lyrics Match & Custom LRC Editor Modal ── */
export function PlayerLyricsEditorModal({
  open,
  track,
  initialLrc,
  onClose,
  onSave,
}: {
  open: boolean;
  track: MediaItem | null;
  initialLrc: string;
  onClose: () => void;
  onSave: (lrc: string) => Promise<boolean>;
}) {
  const [tab, setTab] = useState<'search' | 'lrc'>('search');
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && track) {
      setQuery(`${track.artist || ''} ${track.title || ''}`.trim());
      setDraft(initialLrc || '');
      setMatches([]);
    }
  }, [open, track, initialLrc]);

  const handleSearch = async () => {
    if (!query.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/theater/music/lyrics?q=${encodeURIComponent(query.trim())}`);
      const d = res.ok ? await res.json() : {};
      setMatches(Array.isArray(d) ? d : d.results || d.matches || []);
    } catch {
      setMatches([]);
    } finally {
      setSearching(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Lyrics"
      size="lg"
      zIndexClass="z-[370]"
      footer={
        tab === 'lrc' ? (
          <>
            <IconButton icon={<X />} title="Cancel" onClick={onClose} />
            <IconButton
              icon={<Check />}
              title="Save LRC"
              variant="primary"
              loading={saving}
              onClick={async () => {
                setSaving(true);
                const ok = await onSave(draft);
                setSaving(false);
                if (ok) onClose();
              }}
            />
          </>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <TextButton size="sm" active={tab === 'search'} onClick={() => setTab('search')}>LRCLib</TextButton>
          <TextButton size="sm" active={tab === 'lrc'} onClick={() => setTab('lrc')}>LRC</TextButton>
        </div>

        {tab === 'search' ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <SearchBar value={query} onChange={setQuery} onSubmit={() => void handleSearch()} className="flex-1" />
              <IconButton icon={<Search />} title="Search LRCLib" loading={searching} onClick={() => void handleSearch()} />
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {matches.map((m, i) => (
                <div key={i} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-white truncate">{m.trackName || m.title}</div>
                    <div className="text-sm text-[#7f8ba0] truncate">{m.artistName || m.artist}</div>
                  </div>
                  <IconButton
                    icon={<Check />}
                    title="Use these lyrics"
                    size="sm"
                    variant="primary"
                    onClick={async () => {
                      const lrc = m.syncedLyrics || m.plainLyrics || '';
                      if (await onSave(lrc)) onClose();
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <textarea
            rows={12}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="[00:12.00] ..."
            className="w-full p-3.5 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-sm font-mono text-white focus:border-[#14b8a6] focus:outline-none"
          />
        )}
      </div>
    </Modal>
  );
}

/* ── 5. Cast & Audio Output Modal ── */
export function PlayerCastModal({
  open,
  onClose,
  audioRef,
  playingAudio,
  isCasting,
  castDeviceName,
  onTriggerCast,
}: {
  open: boolean;
  onClose: () => void;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  playingAudio: MediaItem | null;
  isCasting: boolean;
  castDeviceName: string | null;
  onTriggerCast: () => Promise<void>;
}) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeSink, setActiveSink] = useState('');

  useEffect(() => {
    if (!open || typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) => setDevices(list.filter((d) => d.kind === 'audiooutput')))
      .catch(() => setDevices([]));
  }, [open]);

  const selectSink = async (deviceId: string) => {
    const el = audioRef.current as any;
    if (el && typeof el.setSinkId === 'function') {
      try {
        await el.setSinkId(deviceId);
        setActiveSink(deviceId);
        toast.success('Audio output switched');
      } catch {
        toast.error('Output switch blocked by browser');
      }
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Output" size="md" zIndexClass="z-[370]">
      <div className="space-y-4">
        <div className="flex items-center justify-between p-4 rounded-xl bg-[#0d1016] border border-white/[0.07]">
          <div className="flex items-center gap-3 min-w-0">
            <Cast className="w-6 h-6 text-[#14b8a6] shrink-0" />
            <div className="min-w-0">
              <div className="text-base font-semibold text-white truncate">
                {isCasting ? castDeviceName || 'Chromecast' : 'Cast / AirPlay'}
              </div>
              {playingAudio && <div className="text-sm text-[#7f8ba0] truncate">{playingAudio.title}</div>}
            </div>
          </div>
          <IconButton icon={<Cast />} title="Connect Cast or AirPlay" variant="primary" onClick={() => void onTriggerCast()} />
        </div>

        {devices.length > 0 && (
          <div className="space-y-2">
            <div className="text-sm font-semibold text-[#aeb8c9]">Speakers</div>
            {devices.map((d) => (
              <button
                key={d.deviceId}
                type="button"
                onClick={() => void selectSink(d.deviceId)}
                className={`w-full flex items-center justify-between p-3 rounded-xl border text-left cursor-pointer ${
                  activeSink === d.deviceId
                    ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-white'
                    : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Speaker className="w-5 h-5 text-[#aeb8c9] shrink-0" />
                  <span className="text-base truncate">{d.label || d.deviceId}</span>
                </div>
                {activeSink === d.deviceId && <Check className="w-5 h-5 text-[#14b8a6]" />}
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ── 6. Voice DSP Popover Modal ── */
export function PlayerVoiceModal({
  open,
  onClose,
  activePreset,
  processedVoices,
  onSelectPreset,
  onSwitchProcessed,
}: {
  open: boolean;
  onClose: () => void;
  activePreset: string;
  processedVoices?: Record<string, string>;
  onSelectPreset: (id: string) => void;
  onSwitchProcessed?: (presetKey: string, path?: string) => void;
}) {
  const prebakedKeys = Object.keys(processedVoices || {});

  return (
    <Modal open={open} onClose={onClose} title="Voice" size="md" zIndexClass="z-[370]" headerLeft={<Sliders className="w-6 h-6 text-[#14b8a6]" />}>
      <div className="space-y-5">
        <div className="space-y-2">
          <div className="text-sm font-semibold text-[#aeb8c9]">Live DSP</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {LIVE_VOICE_PRESETS.map((p) => (
              <TextButton key={p.id} active={activePreset === p.id} onClick={() => onSelectPreset(p.id)}>
                {p.label}
              </TextButton>
            ))}
          </div>
        </div>

        {prebakedKeys.length > 0 && onSwitchProcessed && (
          <div className="space-y-2">
            <div className="text-sm font-semibold text-[#aeb8c9]">Rendered</div>
            <div className="grid grid-cols-2 gap-2">
              <TextButton active={activePreset === 'original'} onClick={() => onSwitchProcessed('original')}>
                Original
              </TextButton>
              {prebakedKeys.map((k) => (
                <TextButton key={k} active={activePreset === k} onClick={() => onSwitchProcessed(k, processedVoices?.[k])}>
                  {k}
                </TextButton>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ── 7. Nerd Logs & Telemetry Modal ── */
export function PlayerNerdLogsModal({
  open,
  onClose,
  playingAudio,
  audioRef,
  logs,
  audioError,
  onForceTranscode,
  onRetry,
  onClear,
}: {
  open: boolean;
  onClose: () => void;
  playingAudio: MediaItem | null;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  logs: NerdLogEntry[];
  audioError: string | null;
  onForceTranscode: () => void;
  onRetry: () => void;
  onClear: () => void;
}) {
  const [levelFilter, setLevelFilter] = useState<'all' | 'info' | 'warn' | 'error' | 'success'>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (levelFilter !== 'all' && l.level !== levelFilter) return false;
      if (q && !l.message.toLowerCase().includes(q) && !(l.detail || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [logs, levelFilter, search]);

  const el = audioRef.current;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Telemetry"
      size="xl"
      zIndexClass="z-[370]"
      headerRight={
        <div className="flex items-center gap-1.5">
          <IconButton icon={<RefreshCw />} title="Retry stream" size="sm" onClick={onRetry} />
          <IconButton icon={<Sliders />} title="Force server audio transcode" size="sm" variant="warning" onClick={onForceTranscode} />
          <IconButton
            icon={<Copy />}
            title="Copy diagnostic report"
            size="sm"
            onClick={async () => {
              const txt = JSON.stringify({ track: playingAudio?.title, src: el?.currentSrc, error: audioError, logs }, null, 2);
              if (await copyToClipboard(txt)) toast.success('Copied');
            }}
          />
          <IconButton icon={<Trash2 />} title="Clear logs" size="sm" variant="danger" onClick={onClear} />
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
            <div className="text-sm text-[#7f8ba0]">ReadyState</div>
            <div className="text-lg font-mono font-semibold text-white">{el?.readyState ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
            <div className="text-sm text-[#7f8ba0]">Network</div>
            <div className="text-lg font-mono font-semibold text-white">{el?.networkState ?? 0}</div>
          </div>
          <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
            <div className="text-sm text-[#7f8ba0]">Rate</div>
            <div className="text-lg font-mono font-semibold text-white">{el?.playbackRate?.toFixed(2) ?? '1.00'}x</div>
          </div>
          <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
            <div className="text-sm text-[#7f8ba0]">Format</div>
            <div className="text-lg font-mono font-semibold text-white truncate">{playingAudio?.extension || 'stream'}</div>
          </div>
        </div>

        {el?.currentSrc && (
          <div className="p-3 rounded-xl bg-[#0b0d10] border border-white/[0.07] text-sm font-mono text-[#aeb8c9] break-all">
            {el.currentSrc}
          </div>
        )}
        {audioError && (
          <div className="p-3 rounded-xl bg-[#ef4444]/15 border border-[#ef4444]/40 text-sm text-[#fca5a5]">
            {audioError}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <SearchBar value={search} onChange={setSearch} placeholder="Filter logs" className="flex-1 min-w-[180px]" />
          {(['all', 'info', 'warn', 'error', 'success'] as const).map((lvl) => (
            <TextButton key={lvl} size="sm" active={levelFilter === lvl} onClick={() => setLevelFilter(lvl)}>
              {lvl}
            </TextButton>
          ))}
        </div>

        <div className="space-y-1.5 max-h-80 overflow-y-auto font-mono text-sm">
          {filtered.map((l) => (
            <div key={l.id} className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#0d1016] border border-white/[0.07]">
              <span className="text-[#7f8ba0] shrink-0">{l.time}</span>
              <Badge tone={l.level === 'error' ? 'danger' : l.level === 'warn' ? 'warn' : l.level === 'success' ? 'ok' : 'neutral'}>
                {l.level}
              </Badge>
              <span className="text-[#e5ebf3] break-all">{l.message}{l.detail ? ` — ${l.detail}` : ''}</span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
