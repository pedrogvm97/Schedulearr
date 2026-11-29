'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Download,
  Smartphone,
  Sliders,
  Pause,
  Play,
  Trash2,
  Info,
  Film,
  Tv,
  Disc,
  Sparkles,
  Settings,
  X,
  ArrowUpDown,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  PageHeader,
  IconButton,
  TextButton,
  Modal,
  ConfirmDialog,
  Switch,
  Badge,
  ProgressBar,
  EmptyState,
  MediaThumb,
  Popover,
  MenuSection,
} from '@/ui/primitives';
import { MediaDetailsModal } from '@/ui/shared';
import { LocalDownloadsTab } from './LocalDownloadsTab';
import { ConnectedDevicesTab } from './ConnectedDevicesTab';
import { ProfilesTab } from './ProfilesTab';
import { IndexersTab } from './IndexersTab';
import { PlexUsersTab } from './PlexUsersTab';
import { formatBytes, formatSpeed, proxyImageUrl } from '@/ui/utils/format';
import { twColorToHex } from '@/lib/instanceColor';

type DownloadsTab = 'downloads' | 'local' | 'devices' | 'profiles' | 'indexers' | 'users';
type MediaFilter = 'all' | 'torrents' | 'music' | 'devices';
type SortField = 'name' | 'size' | 'progress' | 'dlspeed';

export function DownloadsWorkspace() {
  const searchParams = useSearchParams();

  const [activeTab, setActiveTab] = useState<DownloadsTab>('downloads');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [sortField, setSortField] = useState<SortField>('progress');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [torrents, setTorrents] = useState<any[]>([]);
  const [musicJobs, setMusicJobs] = useState<any[]>([]);
  const [deviceQueue, setDeviceQueue] = useState<any[]>([]);
  const [qbitCleanupEnabled, setQbitCleanupEnabled] = useState(false);
  const [tmdbApiKey, setTmdbApiKey] = useState('');

  // Modals
  const [selectedMedia, setSelectedMedia] = useState<any>(null);
  const [selectedLibStatus, setSelectedLibStatus] = useState<any>(null);
  const [deleteTorrent, setDeleteTorrent] = useState<any>(null);
  const [deleteFiles, setDeleteFiles] = useState(true);
  const [blacklistRelease, setBlacklistRelease] = useState(true);
  const [deletingTorrent, setDeletingTorrent] = useState(false);
  const [confirmCleanStalled, setConfirmCleanStalled] = useState(false);
  const [cleaningStalled, setCleaningStalled] = useState(false);

  // Sync URL query params
  useEffect(() => {
    const t = (searchParams.get('tab') || '').toLowerCase();
    if (t === 'music') {
      setActiveTab('downloads');
      setMediaFilter('music');
    } else if (t === 'device_sync') {
      setActiveTab('downloads');
      setMediaFilter('devices');
    } else if (['downloads', 'local', 'devices', 'profiles', 'indexers', 'users'].includes(t)) {
      setActiveTab(t as DownloadsTab);
    } else {
      setActiveTab('downloads');
    }
  }, [searchParams]);

  useEffect(() => {
    fetch('/api/settings')
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => {
        setQbitCleanupEnabled(d.qbit_cleanup_enabled === 'true');
        setTmdbApiKey(d.tmdb_api_key || d.tmdbApiKey || '');
      })
      .catch(() => {});
  }, []);

  const pollTransfers = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    try {
      const [tRes, mRes, dRes] = await Promise.all([
        fetch('/api/qbittorrent/torrents').then((r) => (r.ok ? r.json() : ({} as any))),
        fetch('/api/theater/music/queue').then((r) => (r.ok ? r.json() : ({} as any))),
        fetch('/api/devices/sync').then((r) => (r.ok ? r.json() : ({} as any))),
      ]);
      setTorrents(tRes.torrents || []);
      setMusicJobs(mRes.jobs || []);
      setDeviceQueue(dRes.items || []);
    } catch {}
  }, []);

  // Poll ONLY when on downloads tab
  useEffect(() => {
    if (activeTab !== 'downloads') return;
    void pollTransfers();
    const id = setInterval(pollTransfers, 3000);
    return () => clearInterval(id);
  }, [activeTab, pollTransfers]);

  const sortedTorrents = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...torrents].sort((a, b) => {
      if (sortField === 'name') return dir * String(a.canonicalTitle || a.name || '').localeCompare(String(b.canonicalTitle || b.name || ''));
      if (sortField === 'size') return dir * ((a.size || 0) - (b.size || 0));
      if (sortField === 'dlspeed') return dir * ((a.dlspeed || 0) - (b.dlspeed || 0));
      return dir * ((a.progress || 0) - (b.progress || 0));
    });
  }, [torrents, sortField, sortDir]);

  const toggleSort = (f: SortField) => {
    if (sortField === f) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(f);
      setSortDir(f === 'name' ? 'asc' : 'desc');
    }
  };

  const handleTogglePauseTorrent = async (t: any) => {
    const isPaused = String(t.state || '').toLowerCase().includes('paused') || String(t.state || '').toLowerCase().includes('stopped');
    try {
      const res = await fetch('/api/qbittorrent/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: isPaused ? 'resume' : 'pause', hash: t.hash, instanceId: t.instanceId }),
      });
      if (!res.ok) throw new Error();
      toast.success(isPaused ? 'Resumed' : 'Paused');
      void pollTransfers();
    } catch {
      toast.error('Action failed');
    }
  };

  const handleConfirmDeleteTorrent = async () => {
    if (!deleteTorrent) return;
    setDeletingTorrent(true);
    try {
      const res = await fetch('/api/qbittorrent/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hashes: [deleteTorrent.hash],
          deleteFiles,
          blacklist: blacklistRelease,
          instanceId: deleteTorrent.instanceId,
        }),
      });
      if (!res.ok) throw new Error('Delete failed');
      toast.success('Torrent removed');
      setDeleteTorrent(null);
      void pollTransfers();
    } catch (e: any) {
      toast.error(e?.message || 'Delete failed');
    } finally {
      setDeletingTorrent(false);
    }
  };

  const handleOpenTorrentInfo = async (t: any) => {
    const displayTitle = t.canonicalTitle || t.name;
    setSelectedLibStatus(null);
    setSelectedMedia({
      ...t,
      title: displayTitle,
      type: t.mediaType === 'series' ? 'series' : 'movie',
      poster: t.poster,
    });
    const params = new URLSearchParams({
      title: displayTitle,
      type: t.mediaType === 'series' ? 'series' : 'movie',
    });
    if (t.tmdbId) params.set('tmdbId', String(t.tmdbId));
    if (t.tvdbId) params.set('tvdbId', String(t.tvdbId));
    try {
      const r = await fetch(`/api/media/status?${params.toString()}`);
      if (r.ok) setSelectedLibStatus(await r.json());
    } catch {}
  };

  const handleRunSafeAutoCleanup = async () => {
    setCleaningStalled(true);
    try {
      const res = await fetch('/api/qbittorrent/auto-cleanup', { method: 'POST' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Cleanup failed');
      toast.success(d.message || 'Stalled torrents cleaned');
      setConfirmCleanStalled(false);
      void pollTransfers();
    } catch (e: any) {
      toast.error(e?.message || 'Cleanup failed');
    } finally {
      setCleaningStalled(false);
    }
  };

  const totalCount = torrents.length + musicJobs.length + deviceQueue.length;
  const SUB_LABELS: Record<DownloadsTab, string> = {
    downloads: 'Queue',
    local: 'Local',
    devices: 'Devices',
    profiles: 'Profiles',
    indexers: 'Indexers',
    users: 'Users',
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transfers"
        subtitle={SUB_LABELS[activeTab]}
        actions={
          activeTab === 'downloads' ? (
            <div className="flex items-center gap-1.5">
              {/* Filter & Sort Popover */}
              <Popover
                align="right"
                widthClass="w-72"
                trigger={({ open, toggle }) => (
                  <IconButton
                    icon={<Sliders />}
                    title="Filter media type & sort"
                    size="sm"
                    active={open || mediaFilter !== 'all'}
                    badge={mediaFilter !== 'all' ? 1 : undefined}
                    badgeTone="accent"
                    onClick={toggle}
                  />
                )}
              >
                <MenuSection label="Type">
                  <div className="grid grid-cols-2 gap-1.5">
                    <TextButton size="sm" active={mediaFilter === 'all'} onClick={() => setMediaFilter('all')}>All ({totalCount})</TextButton>
                    <TextButton size="sm" active={mediaFilter === 'torrents'} onClick={() => setMediaFilter('torrents')}>Torrents ({torrents.length})</TextButton>
                    <TextButton size="sm" active={mediaFilter === 'music'} onClick={() => setMediaFilter('music')}>Music ({musicJobs.length})</TextButton>
                    <TextButton size="sm" active={mediaFilter === 'devices'} onClick={() => setMediaFilter('devices')}>Devices ({deviceQueue.length})</TextButton>
                  </div>
                </MenuSection>
                <MenuSection label="Sort">
                  <div className="grid grid-cols-2 gap-1.5">
                    {([['progress', 'Progress'], ['name', 'Title'], ['size', 'Size'], ['dlspeed', 'Speed']] as Array<[SortField, string]>).map(([f, lbl]) => (
                      <TextButton key={f} size="sm" active={sortField === f} onClick={() => toggleSort(f)}>
                        {lbl}
                      </TextButton>
                    ))}
                  </div>
                </MenuSection>
              </Popover>

              {/* Cleaner Popover */}
              <Popover
                align="right"
                widthClass="w-64"
                trigger={({ open, toggle }) => (
                  <IconButton icon={<Sparkles />} title="Downloads cleaner options" size="sm" active={open || qbitCleanupEnabled} onClick={toggle} />
                )}
              >
                <MenuSection label="Cleaner">
                  <div className="flex items-center justify-between py-1">
                    <span className="text-sm text-[#cbd4e1]">Auto</span>
                    <Switch
                      checked={qbitCleanupEnabled}
                      onChange={async (v) => {
                        setQbitCleanupEnabled(v);
                        await fetch('/api/settings', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ key: 'qbit_cleanup_enabled', value: String(v) }),
                        });
                      }}
                      title="Toggle automated stalled torrent cleaner"
                    />
                  </div>
                  <div className="flex items-center justify-between pt-2">
                    <TextButton size="sm" variant="warning" onClick={() => setConfirmCleanStalled(true)}>
                      Clean
                    </TextButton>
                    <Link
                      href="/settings?tab=cleaners&subTab=torrents"
                      title="Configure cleaner rules"
                      className="inline-flex items-center justify-center h-9 w-9 rounded-lg text-[#95a1b5] hover:bg-white/[0.07] hover:text-white"
                    >
                      <Settings className="w-5 h-5" />
                    </Link>
                  </div>
                </MenuSection>
              </Popover>
            </div>
          ) : undefined
        }
      />

      {activeTab === 'downloads' && (
        <div className="space-y-3">
          {/* Source Breakdown Pills when any transfers exist */}
          {totalCount > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <TextButton size="sm" active={mediaFilter === 'all'} onClick={() => setMediaFilter('all')}>
                All ({totalCount})
              </TextButton>
              {torrents.length > 0 && (
                <TextButton size="sm" active={mediaFilter === 'torrents'} onClick={() => setMediaFilter('torrents')}>
                  Torrents ({torrents.length})
                </TextButton>
              )}
              {musicJobs.length > 0 && (
                <TextButton size="sm" active={mediaFilter === 'music'} onClick={() => setMediaFilter('music')}>
                  Music ({musicJobs.length})
                </TextButton>
              )}
              {deviceQueue.length > 0 && (
                <TextButton size="sm" active={mediaFilter === 'devices'} onClick={() => setMediaFilter('devices')}>
                  Devices ({deviceQueue.length})
                </TextButton>
              )}
            </div>
          )}

          {/* Clean Hairline Table Header (Desktop — only when items exist) */}
          {totalCount > 0 && (
          <div className="hidden md:grid grid-cols-12 gap-3 px-3 py-2 border-b border-white/[0.07] text-sm font-medium text-[#657185]">
            <button type="button" onClick={() => toggleSort('name')} className="col-span-4 flex items-center gap-1.5 text-left cursor-pointer hover:text-white">
              <span>Title</span>
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => toggleSort('size')} className="col-span-2 flex items-center gap-1.5 text-left cursor-pointer hover:text-white">
              <span>Size</span>
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => toggleSort('progress')} className="col-span-2 flex items-center gap-1.5 text-left cursor-pointer hover:text-white">
              <span>Progress</span>
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => toggleSort('dlspeed')} className="col-span-2 flex items-center gap-1.5 text-left cursor-pointer hover:text-white">
              <span>Speed</span>
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
            <div className="col-span-2 text-right">Actions</div>
          </div>
          )}

          {/* Rows */}
          {totalCount === 0 ? (
            <EmptyState icon={<Download />} title="Idle" />
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {(mediaFilter === 'all' || mediaFilter === 'devices') &&
                deviceQueue.map((d) => (
                  <div key={d.id} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center py-3.5 px-2 hover:bg-white/[0.02] transition-colors">
                    <div className="md:col-span-4 flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-lg bg-white/[0.04] flex items-center justify-center text-[#14b8a6] shrink-0">
                        <Smartphone className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-base font-medium text-white truncate">{d.mediaTitle}</div>
                        <div className="text-sm text-[#7b879c] truncate">{d.deviceName}</div>
                      </div>
                    </div>
                    <div className="md:col-span-2 text-sm tabular-nums text-[#95a1b5]">{formatBytes(d.sizeBytes)}</div>
                    <div className="md:col-span-2 space-y-1.5">
                      <ProgressBar percent={d.progress || 0} height="sm" />
                      <Badge dot tone={d.status === 'failed' ? 'danger' : d.status === 'completed' ? 'ok' : 'accent'}>{d.status}</Badge>
                    </div>
                    <div className="md:col-span-2 text-sm font-mono tabular-nums text-[#cbd4e1]">
                      {d.speedBps ? formatSpeed(d.speedBps) : '—'}
                    </div>
                    <div className="md:col-span-2 flex justify-end">
                      <IconButton
                        icon={<Trash2 />}
                        title="Remove device sync item"
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await fetch(`/api/devices/sync?id=${encodeURIComponent(d.id)}`, { method: 'DELETE' });
                          void pollTransfers();
                        }}
                      />
                    </div>
                  </div>
                ))}

              {(mediaFilter === 'all' || mediaFilter === 'music') &&
                musicJobs.map((m) => (
                  <div key={m.id} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center py-3.5 px-2 hover:bg-white/[0.02] transition-colors">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedLibStatus(null);
                        setSelectedMedia({
                          title: m.title,
                          artist: m.artist,
                          album: m.album,
                          type: 'music',
                          poster: m.coverUrl,
                        });
                      }}
                      className="md:col-span-4 flex items-center gap-3 min-w-0 text-left cursor-pointer"
                    >
                      <MediaThumb
                        src={m.coverUrl || `/api/theater/music/cover?artist=${encodeURIComponent(m.artist || '')}&album=${encodeURIComponent(m.album || '')}`}
                        alt={m.title}
                        fallback={<Disc />}
                        className="w-11 h-11 rounded-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-base font-medium text-white truncate">{m.title}</div>
                        <div className="text-sm text-[#7b879c] truncate">{[m.artist, m.album].filter(Boolean).join(' · ')}</div>
                      </div>
                    </button>
                    <div className="md:col-span-2 text-sm tabular-nums text-[#95a1b5]">
                      {m.sizeBytes ? formatBytes(m.sizeBytes) : '—'}
                    </div>
                    <div className="md:col-span-2 space-y-1.5">
                      <ProgressBar percent={m.progress || 0} tone={m.status === 'failed' ? 'danger' : 'accent'} height="sm" />
                      <Badge dot tone={m.status === 'failed' ? 'danger' : m.status === 'completed' ? 'ok' : 'accent'}>{m.status}</Badge>
                    </div>
                    <div className="md:col-span-2 text-sm font-mono tabular-nums text-[#cbd4e1]">
                      {m.speedBps ? formatSpeed(m.speedBps) : '—'}
                    </div>
                    <div className="md:col-span-2 flex justify-end">
                      <IconButton
                        icon={<Trash2 />}
                        title="Remove music job"
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await fetch(`/api/theater/music/queue?id=${encodeURIComponent(m.id)}`, { method: 'DELETE' });
                          void pollTransfers();
                        }}
                      />
                    </div>
                  </div>
                ))}

              {(mediaFilter === 'all' || mediaFilter === 'torrents') &&
                sortedTorrents.map((t) => {
                  const pct = Math.round((t.progress || 0) * 100);
                  const isPaused = String(t.state || '').toLowerCase().includes('paused') || String(t.state || '').toLowerCase().includes('stopped');
                  const hex = t.instanceColor ? twColorToHex(t.instanceColor) : null;
                  return (
                    <div
                      key={`${t.instanceId}-${t.hash}`}
                      style={
                        hex
                          ? {
                              borderLeftWidth: 3,
                              borderLeftColor: `${hex}cc`,
                              backgroundImage: `linear-gradient(90deg, ${hex}0c 0%, transparent 32%)`,
                            }
                          : undefined
                      }
                      className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center py-3.5 px-3 hover:bg-white/[0.02] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => void handleOpenTorrentInfo(t)}
                        className="md:col-span-4 flex items-center gap-3 min-w-0 text-left cursor-pointer"
                      >
                        <MediaThumb
                          src={proxyImageUrl(t.poster)}
                          alt={t.canonicalTitle || t.name}
                          fallback={t.mediaType === 'series' ? <Tv /> : <Film />}
                          className="w-10 h-14 rounded-lg shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-base font-medium text-white truncate">{t.canonicalTitle || t.name}</div>
                          <div className="flex items-center gap-1.5 text-sm text-[#7b879c] truncate">
                            {hex && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: hex }} />}
                            <span className="truncate">{[t.instanceName, t.indexer].filter(Boolean).join(' · ')}</span>
                          </div>
                        </div>
                      </button>
                      <div className="md:col-span-2 text-sm tabular-nums text-[#95a1b5]">{formatBytes(t.size)}</div>
                      <div className="md:col-span-2 space-y-1.5">
                        <div className="flex items-center justify-between text-sm tabular-nums">
                          <span className="text-white font-medium">{pct}%</span>
                          <span className="text-[#7b879c] truncate max-w-[100px]">{t.state}</span>
                        </div>
                        <ProgressBar percent={pct} height="sm" />
                      </div>
                      <div className="md:col-span-2 text-sm font-mono tabular-nums text-[#cbd4e1]">
                        {formatSpeed(t.dlspeed)}
                      </div>
                      <div className="md:col-span-2 flex items-center justify-end gap-1">
                        <IconButton icon={<Info />} title="Media details" size="sm" variant="ghost" onClick={() => void handleOpenTorrentInfo(t)} />
                        <IconButton
                          icon={isPaused ? <Play /> : <Pause />}
                          title={isPaused ? 'Resume torrent' : 'Pause torrent'}
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleTogglePauseTorrent(t)}
                        />
                        <IconButton
                          icon={<Trash2 />}
                          title="Delete torrent"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setDeleteFiles(true);
                            setBlacklistRelease(true);
                            setDeleteTorrent(t);
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'local' && <LocalDownloadsTab />}
      {activeTab === 'devices' && <ConnectedDevicesTab />}
      {activeTab === 'profiles' && <ProfilesTab />}
      {activeTab === 'indexers' && <IndexersTab />}
      {activeTab === 'users' && <PlexUsersTab />}

      {/* Delete Torrent Modal */}
      <Modal
        open={Boolean(deleteTorrent)}
        onClose={() => setDeleteTorrent(null)}
        title="Delete"
        size="sm"
        zIndexClass="z-[350]"
        footer={
          <>
            <IconButton icon={<X />} title="Cancel" onClick={() => setDeleteTorrent(null)} disabled={deletingTorrent} />
            <IconButton icon={<Trash2 />} title="Confirm delete torrent" variant="danger" loading={deletingTorrent} onClick={() => void handleConfirmDeleteTorrent()} />
          </>
        }
      >
        <div className="space-y-4">
          <div className="text-base font-semibold text-white break-words">{deleteTorrent?.name}</div>
          <div className="flex items-center justify-between p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
            <span className="text-base text-white">Files</span>
            <Switch checked={deleteFiles} onChange={setDeleteFiles} title="Delete downloaded data from disk" />
          </div>
          <div className="flex items-center justify-between p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
            <span className="text-base text-white">Blacklist</span>
            <Switch checked={blacklistRelease} onChange={setBlacklistRelease} title="Blacklist release in Arr" />
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmCleanStalled}
        onClose={() => setConfirmCleanStalled(false)}
        onConfirm={handleRunSafeAutoCleanup}
        title="Clean"
        message="Clean stalled torrents using Downloads Cleaner rules?"
        variant="warning"
        loading={cleaningStalled}
      />

      {selectedMedia && (
        <MediaDetailsModal
          item={selectedMedia}
          tmdbApiKey={tmdbApiKey}
          libStatus={selectedLibStatus}
          onClose={() => {
            setSelectedMedia(null);
            setSelectedLibStatus(null);
          }}
        />
      )}
    </div>
  );
}
