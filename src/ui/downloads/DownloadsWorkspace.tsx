'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Download,
  HardDrive,
  Smartphone,
  Sliders,
  Globe,
  Users,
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
  IconTabs,
  IconButton,
  TextButton,
  Modal,
  ConfirmDialog,
  Switch,
  Card,
  Badge,
  ProgressBar,
  EmptyState,
  MediaThumb,
} from '@/ui/primitives';
import { MediaDetailsModal } from '@/ui/shared';
import { LocalDownloadsTab } from './LocalDownloadsTab';
import { ConnectedDevicesTab } from './ConnectedDevicesTab';
import { ProfilesTab } from './ProfilesTab';
import { IndexersTab } from './IndexersTab';
import { PlexUsersTab } from './PlexUsersTab';
import { formatBytes, formatSpeed, proxyImageUrl } from '@/ui/utils/format';

type DownloadsTab = 'downloads' | 'local' | 'devices' | 'profiles' | 'indexers' | 'users';
type MediaFilter = 'all' | 'torrents' | 'music' | 'devices';
type SortField = 'name' | 'size' | 'progress' | 'dlspeed';

export function DownloadsWorkspace() {
  const searchParams = useSearchParams();
  const router = useRouter();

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
    }
  }, [searchParams]);

  const switchTab = (next: DownloadsTab) => {
    setActiveTab(next);
    router.replace(next === 'downloads' ? '/downloads' : `/downloads?tab=${next}`, { scroll: false });
  };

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

  return (
    <div className="space-y-5">
      <PageHeader
        title="Transfers"
        tabs={
          <IconTabs
            activeId={activeTab}
            onChange={(id) => switchTab(id as DownloadsTab)}
            items={[
              { id: 'downloads', icon: <Download />, title: 'Active transfers & queues', badge: totalCount || undefined },
              { id: 'local', icon: <HardDrive />, title: 'Local downloads' },
              { id: 'devices', icon: <Smartphone />, title: 'Connected devices', badge: deviceQueue.length || undefined },
              { id: 'profiles', icon: <Sliders />, title: 'Quality profiles' },
              { id: 'indexers', icon: <Globe />, title: 'Prowlarr indexers & quotas' },
              { id: 'users', icon: <Users />, title: 'Plex users & library access' },
            ]}
          />
        }
      />

      {activeTab === 'downloads' && (
        <div className="space-y-4">
          {/* Sub-filters & Cleaner Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <TextButton size="sm" active={mediaFilter === 'all'} onClick={() => setMediaFilter('all')}>
                All ({totalCount})
              </TextButton>
              <TextButton size="sm" active={mediaFilter === 'torrents'} onClick={() => setMediaFilter('torrents')}>
                Torrents ({torrents.length})
              </TextButton>
              <TextButton size="sm" active={mediaFilter === 'music'} onClick={() => setMediaFilter('music')}>
                Music ({musicJobs.length})
              </TextButton>
              <TextButton size="sm" active={mediaFilter === 'devices'} onClick={() => setMediaFilter('devices')}>
                Devices ({deviceQueue.length})
              </TextButton>
            </div>

            <div className="flex items-center gap-2.5 p-2 rounded-xl bg-[#13171e] border border-[#232a36]">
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
              <IconButton
                icon={<Sparkles />}
                title="Run stalled torrent cleanup now"
                size="sm"
                variant="warning"
                onClick={() => setConfirmCleanStalled(true)}
              />
              <Link
                href="/settings?tab=cleaners&subTab=torrents"
                title="Configure downloads cleaner"
                className="inline-flex items-center justify-center h-10 w-10 rounded-lg bg-[#1b212b] border border-[#2b3444] text-[#dce3ee] hover:text-white"
              >
                <Settings className="w-5 h-5" />
              </Link>
            </div>
          </div>

          {/* Sort Header (Desktop) */}
          <div className="hidden md:grid grid-cols-12 gap-3 px-4 py-2.5 rounded-xl bg-[#0f1217] border border-[#232a36] text-sm font-semibold text-[#aeb8c9]">
            <button type="button" onClick={() => toggleSort('name')} className="col-span-4 flex items-center gap-1.5 text-left cursor-pointer hover:text-white">
              <span>Title</span>
              <ArrowUpDown className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => toggleSort('size')} className="col-span-2 flex items-center gap-1.5 text-left cursor-pointer hover:text-white">
              <span>Size</span>
              <ArrowUpDown className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => toggleSort('progress')} className="col-span-2 flex items-center gap-1.5 text-left cursor-pointer hover:text-white">
              <span>Progress</span>
              <ArrowUpDown className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => toggleSort('dlspeed')} className="col-span-2 flex items-center gap-1.5 text-left cursor-pointer hover:text-white">
              <span>Speed</span>
              <ArrowUpDown className="w-4 h-4" />
            </button>
            <div className="col-span-2 text-right">Actions</div>
          </div>

          {/* Rows */}
          {totalCount === 0 ? (
            <EmptyState icon={<Download />} title="Idle" />
          ) : (
            <div className="space-y-2">
              {(mediaFilter === 'all' || mediaFilter === 'devices') &&
                deviceQueue.map((d) => (
                  <Card key={d.id} padding="sm" className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                    <div className="md:col-span-4 flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-[#1b212b] flex items-center justify-center text-[#14b8a6] shrink-0">
                        <Smartphone className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-base font-semibold text-white truncate">{d.mediaTitle}</div>
                        <div className="text-sm text-[#7f8ba0] truncate">{d.deviceName}</div>
                      </div>
                    </div>
                    <div className="md:col-span-2 text-sm tabular-nums text-[#aeb8c9]">{formatBytes(d.sizeBytes)}</div>
                    <div className="md:col-span-2 space-y-1">
                      <ProgressBar percent={d.progress || 0} tone="info" height="sm" />
                      <Badge tone={d.status === 'failed' ? 'danger' : d.status === 'completed' ? 'ok' : 'info'}>{d.status}</Badge>
                    </div>
                    <div className="md:col-span-2 text-sm font-mono tabular-nums text-[#38bdf8]">
                      {d.speedBps ? formatSpeed(d.speedBps) : '—'}
                    </div>
                    <div className="md:col-span-2 flex justify-end">
                      <IconButton
                        icon={<Trash2 />}
                        title="Remove device sync item"
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await fetch(`/api/devices/sync?id=${encodeURIComponent(d.id)}`, { method: 'DELETE' });
                          void pollTransfers();
                        }}
                      />
                    </div>
                  </Card>
                ))}

              {(mediaFilter === 'all' || mediaFilter === 'music') &&
                musicJobs.map((m) => (
                  <Card key={m.id} padding="sm" className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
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
                        className="w-11 h-11 rounded-xl shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-base font-semibold text-white truncate">{m.title}</div>
                        <div className="text-sm text-[#7f8ba0] truncate">{[m.artist, m.album].filter(Boolean).join(' · ')}</div>
                      </div>
                    </button>
                    <div className="md:col-span-2 text-sm tabular-nums text-[#aeb8c9]">
                      {m.sizeBytes ? formatBytes(m.sizeBytes) : '—'}
                    </div>
                    <div className="md:col-span-2 space-y-1">
                      <ProgressBar percent={m.progress || 0} tone={m.status === 'failed' ? 'danger' : 'accent'} height="sm" />
                      <Badge tone={m.status === 'failed' ? 'danger' : m.status === 'completed' ? 'ok' : 'accent'}>{m.status}</Badge>
                    </div>
                    <div className="md:col-span-2 text-sm font-mono tabular-nums text-[#14b8a6]">
                      {m.speedBps ? formatSpeed(m.speedBps) : '—'}
                    </div>
                    <div className="md:col-span-2 flex justify-end">
                      <IconButton
                        icon={<Trash2 />}
                        title="Remove music job"
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await fetch(`/api/theater/music/queue?id=${encodeURIComponent(m.id)}`, { method: 'DELETE' });
                          void pollTransfers();
                        }}
                      />
                    </div>
                  </Card>
                ))}

              {(mediaFilter === 'all' || mediaFilter === 'torrents') &&
                sortedTorrents.map((t) => {
                  const pct = Math.round((t.progress || 0) * 100);
                  const isPaused = String(t.state || '').toLowerCase().includes('paused') || String(t.state || '').toLowerCase().includes('stopped');
                  return (
                    <Card key={`${t.instanceId}-${t.hash}`} padding="sm" className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                      <button
                        type="button"
                        onClick={() => void handleOpenTorrentInfo(t)}
                        className="md:col-span-4 flex items-center gap-3 min-w-0 text-left cursor-pointer"
                      >
                        <MediaThumb
                          src={proxyImageUrl(t.poster)}
                          alt={t.canonicalTitle || t.name}
                          fallback={t.mediaType === 'series' ? <Tv /> : <Film />}
                          className="w-11 h-14 rounded-lg shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-base font-semibold text-white truncate">{t.canonicalTitle || t.name}</div>
                          <div className="flex flex-wrap items-center gap-1.5 text-sm text-[#7f8ba0] mt-0.5">
                            {t.instanceName && <Badge tone="neutral">{t.instanceName}</Badge>}
                            {t.indexer && <span className="truncate">{t.indexer}</span>}
                          </div>
                        </div>
                      </button>
                      <div className="md:col-span-2 text-sm tabular-nums text-[#aeb8c9]">{formatBytes(t.size)}</div>
                      <div className="md:col-span-2 space-y-1">
                        <div className="flex items-center justify-between text-sm tabular-nums">
                          <span className="text-white font-semibold">{pct}%</span>
                          <span className="text-[#7f8ba0] truncate max-w-[100px]">{t.state}</span>
                        </div>
                        <ProgressBar percent={pct} tone={pct >= 100 ? 'ok' : 'info'} height="sm" />
                      </div>
                      <div className="md:col-span-2 text-sm font-mono tabular-nums text-[#38bdf8]">
                        {formatSpeed(t.dlspeed)}
                      </div>
                      <div className="md:col-span-2 flex items-center justify-end gap-1.5">
                        <IconButton icon={<Info />} title="Media details" size="sm" onClick={() => void handleOpenTorrentInfo(t)} />
                        <IconButton
                          icon={isPaused ? <Play /> : <Pause />}
                          title={isPaused ? 'Resume torrent' : 'Pause torrent'}
                          size="sm"
                          onClick={() => void handleTogglePauseTorrent(t)}
                        />
                        <IconButton
                          icon={<Trash2 />}
                          title="Delete torrent"
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            setDeleteFiles(true);
                            setBlacklistRelease(true);
                            setDeleteTorrent(t);
                          }}
                        />
                      </div>
                    </Card>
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
          <div className="flex items-center justify-between p-3 rounded-xl bg-[#0f1217] border border-[#232a36]">
            <span className="text-base text-white">Files</span>
            <Switch checked={deleteFiles} onChange={setDeleteFiles} title="Delete downloaded data from disk" />
          </div>
          <div className="flex items-center justify-between p-3 rounded-xl bg-[#0f1217] border border-[#232a36]">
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
