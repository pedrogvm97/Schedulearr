'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Play,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Calendar,
  List,
  SlidersHorizontal,
  Radio,
  Circle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  FolderPlus,
  Wrench,
  Check,
  X,
  Tv,
  Plus,
  ChevronUp,
  ChevronDown,
  PanelRightClose,
  PanelRightOpen,
  Download,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  IconButton,
  TextButton,
  Modal,
  Switch,
  SearchBar,
  TextField,
  Badge,
  ProgressBar,
  EmptyState,
} from '@/ui/primitives';
import { safeDate } from '@/ui/utils/format';
import { logClientEvent } from '@/lib/clientLogger';

export interface LiveChannelStream {
  url: string;
  quality?: string;
  label?: string;
}

export interface LiveChannel {
  id: string;
  name: string;
  cleanName?: string;
  logo?: string;
  group?: string;
  url?: string;
  tvgId?: string;
  libraryId?: string;
  libraryName?: string;
  streams?: LiveChannelStream[];
}

export interface LiveShortlist {
  id: string;
  name: string;
  channelIds: string[];
}

interface EpgProgram {
  id?: string;
  title: string;
  description?: string;
  start_time: string;
  end_time: string;
  channel_tvg_id?: string;
}

const QUALITY_RANK = (q?: string): number => {
  const s = String(q || '').toUpperCase();
  if (s.includes('8K')) return 6;
  if (s.includes('4K') || s.includes('UHD')) return 5;
  if (s.includes('1080') || s.includes('FHD') || s.includes('RAW') || s.includes('HEVC')) return 4;
  if (s.includes('720') || s.includes('HD')) return 3;
  if (s.includes('SD')) return 2;
  return 1;
};

const normalizeName = (s: string) =>
  String(s || '')
    .toLowerCase()
    .replace(/\b(8k|4k|uhd|fhd|hd|sd|hevc|raw|1080p|720p|50fps|60fps)\b/g, '')
    .replace(/[^a-z0-9]/g, '');

const LS_DISABLED_LIBS = 'theater_disabled_live_libraries';
const LS_PROVIDER = 'theater_selected_live_provider';
const LS_HIDE_FULL = 'theater_hide_full_channel_list';
const LS_DISABLED_SHORTLISTS = 'theater_disabled_shortlists';

export function LiveTvPlayer({
  libraryId,
  channels,
  shortlists,
  activeShortlistId,
  onSelectShortlist,
  onOpenShortlistManager,
  onRefreshChannels,
}: {
  libraryId: string;
  channels: LiveChannel[];
  shortlists: LiveShortlist[];
  activeShortlistId: string | null;
  onSelectShortlist: (id: string | null) => void;
  onOpenShortlistManager?: () => void;
  onRefreshChannels?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const osdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [disabledLibIds, setDisabledLibIds] = useState<string[]>([]);
  const [disabledShortlistIds, setDisabledShortlistIds] = useState<string[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<string>('ALL');
  const [hideFullList, setHideFullList] = useState(false);

  const [currentChannel, setCurrentChannel] = useState<LiveChannel | null>(null);
  const [activeStreamIdx, setActiveStreamIdx] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [osdVisible, setOsdVisible] = useState(true);
  const [osdGuideOpen, setOsdGuideOpen] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);

  // Zapping filters
  const [search, setSearch] = useState('');
  const [selectedGroup, setSelectedGroup] = useState('ALL');
  const [visibleLimit, setVisibleLimit] = useState(40);
  const [expandedEpgChanId, setExpandedEpgChanId] = useState<string | null>(null);

  // Live EPG & clock tick (every 30s so progress bars stay live)
  const [epgMap, setEpgMap] = useState<Record<string, EpgProgram[]>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Modals
  const [listsModalOpen, setListsModalOpen] = useState(false);
  const [fullGuideOpen, setFullGuideOpen] = useState(false);
  const [guideSearch, setGuideSearch] = useState('');
  const [guideOffsetHours, setGuideOffsetHours] = useState(0);
  const [guideLimit, setGuideLimit] = useState(25);
  const [syncingGuide, setSyncingGuide] = useState(false);

  // Context menu
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; channel: LiveChannel } | null>(null);

  // Recording modal
  const [recordTarget, setRecordTarget] = useState<{
    channel: LiveChannel;
    program: EpgProgram | null;
    isLive: boolean;
  } | null>(null);
  const [recFormat, setRecFormat] = useState<'mp4' | 'mkv' | 'mp3'>('mp4');
  const [recDestinations, setRecDestinations] = useState<string[]>(['device']);
  const [dvrFolders, setDvrFolders] = useState<Array<{ id: string; name: string; path: string }>>([]);
  const [recDurationMode, setRecDurationMode] = useState<'program' | 'custom'>('program');
  const [recPaddingMin, setRecPaddingMin] = useState(15);
  const [recCustomMin, setRecCustomMin] = useState(60);
  const [recSubmitting, setRecSubmitting] = useState(false);

  // Server Folder browser inside Record modal
  const [folderBrowserOpen, setFolderBrowserOpen] = useState(false);
  const [browserLibraries, setBrowserLibraries] = useState<any[]>([]);
  const [browserPath, setBrowserPath] = useState('');
  const [browserSubfolders, setBrowserSubfolders] = useState<string[]>([]);
  const [newFolderName, setNewFolderName] = useState('');

  // Hydrate persisted filter settings
  useEffect(() => {
    try {
      const dl = window.localStorage.getItem(LS_DISABLED_LIBS);
      if (dl) setDisabledLibIds(JSON.parse(dl));
      const ds = window.localStorage.getItem(LS_DISABLED_SHORTLISTS);
      if (ds) setDisabledShortlistIds(JSON.parse(ds));
      const sp = window.localStorage.getItem(LS_PROVIDER);
      if (sp) setSelectedProvider(sp);
      const hf = window.localStorage.getItem(LS_HIDE_FULL);
      if (hf) setHideFullList(JSON.parse(hf));
    } catch {}
  }, []);

  // Load DVR folders + theater libraries for recording destinations
  useEffect(() => {
    Promise.all([
      fetch('/api/theater/iptv/dvr').then((r) => (r.ok ? r.json() : ({} as any))),
      fetch('/api/theater/libraries').then((r) => (r.ok ? r.json() : ([] as any))),
    ])
      .then(([dvrData, libData]) => {
        const list: Array<{ id: string; name: string; path: string }> = [];
        const seen = new Set<string>();
        for (const f of dvrData?.folders || []) {
          if (f.path && !f.path.startsWith('/app/') && !seen.has(f.path)) {
            seen.add(f.path);
            list.push({ id: `dvr:${f.path}`, name: f.name || f.path, path: f.path });
          }
        }
        const libs = Array.isArray(libData) ? libData : libData?.libraries || [];
        for (const l of libs) {
          if (l.type === 'live') continue;
          for (const p of l.folders || []) {
            if (p && !p.startsWith('/app/') && !seen.has(p)) {
              seen.add(p);
              list.push({ id: `lib:${p}`, name: l.name, path: p });
            }
          }
        }
        setDvrFolders(list);
      })
      .catch(() => {});
  }, []);

  // Live 30s clock tick for active EPG progress bars
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  // Sync fullscreenchange & Escape key
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOsdGuideOpen(false);
        setContextMenu(null);
        setExpandedEpgChanId(null);
      }
    };
    const onClick = () => setContextMenu(null);
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
      if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
      if (syncPollRef.current) clearInterval(syncPollRef.current);
    };
  }, []);

  // Auto-select first enabled shortlist on mount if none selected
  const enabledShortlists = useMemo(
    () => shortlists.filter((s) => !disabledShortlistIds.includes(s.id)),
    [shortlists, disabledShortlistIds]
  );

  useEffect(() => {
    if (!activeShortlistId && hideFullList && enabledShortlists.length > 0) {
      onSelectShortlist(enabledShortlists[0].id);
    }
  }, [activeShortlistId, hideFullList, enabledShortlists, onSelectShortlist]);

  // Distinct providers
  const providers = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of channels) {
      const pid = c.libraryId || libraryId;
      if (pid && !map.has(pid)) map.set(pid, c.libraryName || pid);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [channels, libraryId]);

  // Filtered & multi-resolution aggregated channels
  const aggregatedChannels = useMemo(() => {
    let pool = channels.filter((c) => !disabledLibIds.includes(c.libraryId || libraryId));
    if (selectedProvider !== 'ALL') {
      pool = pool.filter((c) => (c.libraryId || libraryId) === selectedProvider);
    }

    if (activeShortlistId) {
      const sl = shortlists.find((s) => s.id === activeShortlistId);
      if (sl) {
        const set = new Set(sl.channelIds);
        pool = pool.filter((c) => set.has(c.id) || (c.tvgId && set.has(c.tvgId)));
      }
    } else if (hideFullList && enabledShortlists.length > 0) {
      const union = new Set<string>();
      enabledShortlists.forEach((s) => s.channelIds.forEach((id) => union.add(id)));
      pool = pool.filter((c) => union.has(c.id) || (c.tvgId && union.has(c.tvgId)));
    }

    const byKey = new Map<string, LiveChannel>();
    for (const ch of pool) {
      const key = normalizeName(ch.cleanName || ch.name) || ch.id;
      const incomingStreams: LiveChannelStream[] =
        ch.streams && ch.streams.length > 0
          ? ch.streams
          : ch.url
            ? [{ url: ch.url, quality: 'Live', label: ch.name }]
            : [];

      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          ...ch,
          streams: [...incomingStreams].sort((a, b) => QUALITY_RANK(b.quality) - QUALITY_RANK(a.quality)),
        });
      } else {
        const urls = new Set((existing.streams || []).map((s) => s.url));
        const merged = [...(existing.streams || [])];
        for (const st of incomingStreams) {
          if (!urls.has(st.url)) {
            urls.add(st.url);
            merged.push(st);
          }
        }
        merged.sort((a, b) => QUALITY_RANK(b.quality) - QUALITY_RANK(a.quality));
        existing.streams = merged;
        if (!existing.logo && ch.logo) existing.logo = ch.logo;
        if (!existing.tvgId && ch.tvgId) existing.tvgId = ch.tvgId;
      }
    }

    return Array.from(byKey.values());
  }, [channels, disabledLibIds, libraryId, selectedProvider, activeShortlistId, shortlists, hideFullList, enabledShortlists]);

  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of aggregatedChannels) {
      const g = c.group || 'Other';
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 18)
      .map(([name]) => name);
  }, [aggregatedChannels]);

  const visibleChannels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return aggregatedChannels.filter((c) => {
      if (selectedGroup !== 'ALL' && (c.group || 'Other') !== selectedGroup) return false;
      if (q) {
        const hay = `${c.cleanName || ''} ${c.name} ${c.group || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [aggregatedChannels, selectedGroup, search]);

  // Fetch EPG for currently visible channels + current channel
  const epgSignature = useMemo(() => {
    const slice = visibleChannels.slice(0, Math.min(80, visibleLimit));
    const keys = slice.map((c) => c.tvgId || c.id).filter(Boolean);
    if (currentChannel) {
      const ck = currentChannel.tvgId || currentChannel.id;
      if (ck && !keys.includes(ck)) keys.unshift(ck);
    }
    return keys.slice(0, 80).join(',');
  }, [visibleChannels, visibleLimit, currentChannel]);

  const fetchBatchEpg = useCallback(async () => {
    if (!libraryId || !epgSignature) return;
    try {
      const r = await fetch(`/api/theater/iptv/epg?libraryId=${encodeURIComponent(libraryId)}&tvgIds=${encodeURIComponent(epgSignature)}`);
      if (!r.ok) return;
      const d = await r.json();
      if (d?.epg && typeof d.epg === 'object') {
        setEpgMap((prev) => ({ ...prev, ...d.epg }));
      }
    } catch {}
  }, [libraryId, epgSignature]);

  useEffect(() => {
    void fetchBatchEpg();
  }, [fetchBatchEpg]);

  const getChannelPrograms = useCallback(
    (ch: LiveChannel | null): EpgProgram[] => {
      if (!ch) return [];
      return epgMap[ch.tvgId || ''] || epgMap[ch.id] || [];
    },
    [epgMap]
  );

  const getCurrentAndNext = useCallback(
    (ch: LiveChannel | null) => {
      const progs = getChannelPrograms(ch);
      let live: EpgProgram | null = null;
      let next: EpgProgram | null = null;
      for (const p of progs) {
        const s = safeDate(p.start_time)?.getTime() || 0;
        const e = safeDate(p.end_time)?.getTime() || 0;
        if (s <= nowMs && nowMs < e) {
          live = p;
        } else if (s > nowMs && !next) {
          next = p;
        }
      }
      let pct = 0;
      if (live) {
        const s = safeDate(live.start_time)?.getTime() || 0;
        const e = safeDate(live.end_time)?.getTime() || 1;
        pct = Math.max(0, Math.min(100, ((nowMs - s) / Math.max(1, e - s)) * 100));
      }
      return { live, next, pct, progs };
    },
    [getChannelPrograms, nowMs]
  );

  // HLS / Video playback with automatic stream failover
  const activeStream = useMemo(() => {
    if (!currentChannel) return null;
    const list = currentChannel.streams || (currentChannel.url ? [{ url: currentChannel.url, quality: 'Live' }] : []);
    return list[activeStreamIdx] || list[0] || null;
  }, [currentChannel, activeStreamIdx]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !currentChannel || !activeStream?.url) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const rawUrl = activeStream.url;
    const proxied = `/api/theater/iptv/stream?url=${encodeURIComponent(rawUrl)}`;
    logClientEvent('iptv', `Tune: ${currentChannel.name}`, { streamIdx: activeStreamIdx, quality: activeStream.quality });

    const triggerFailover = () => {
      const total = currentChannel.streams?.length || 1;
      if (activeStreamIdx + 1 < total) {
        toast.warning(`Switching to backup stream #${activeStreamIdx + 2}`);
        setActiveStreamIdx((i) => i + 1);
      } else {
        toast.error(`Stream unavailable: ${currentChannel.name}`);
      }
    };

    const isHls = rawUrl.toLowerCase().includes('.m3u8');
    if (isHls && Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true });
      hlsRef.current = hls;
      hls.loadSource(proxied);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {});
      });
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          hls.startLoad();
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        } else {
          triggerFailover();
        }
      });
    } else {
      video.src = proxied;
      video.onerror = () => triggerFailover();
      video.play().catch(() => {});
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [currentChannel, activeStream?.url, activeStreamIdx]);

  const tuneChannel = (ch: LiveChannel) => {
    setCurrentChannel(ch);
    setActiveStreamIdx(0);
    setOsdVisible(true);
  };

  const bumpOsd = () => {
    setOsdVisible(true);
    if (osdTimerRef.current) clearTimeout(osdTimerRef.current);
    osdTimerRef.current = setTimeout(() => setOsdVisible(false), 3500);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else stageRef.current?.requestFullscreen?.().catch(() => {});
  };

  const handleSyncEpg = async () => {
    if (!libraryId || syncingGuide) return;
    setSyncingGuide(true);
    try {
      await fetch('/api/theater/iptv/epg/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ libraryId }),
      });
      if (syncPollRef.current) clearInterval(syncPollRef.current);
      syncPollRef.current = setInterval(async () => {
        const r = await fetch(`/api/theater/iptv/epg/sync?libraryId=${encodeURIComponent(libraryId)}`).then((x) =>
          x.ok ? x.json() : ({} as any)
        );
        if (!r.active || r.status === 'completed' || r.status === 'error') {
          if (syncPollRef.current) clearInterval(syncPollRef.current);
          syncPollRef.current = null;
          setSyncingGuide(false);
          void fetchBatchEpg();
          toast.success('EPG synced');
        }
      }, 2000);
    } catch {
      setSyncingGuide(false);
      toast.error('EPG sync failed');
    }
  };

  const openFolderBrowser = async (pathStr?: string, libId?: string) => {
    setFolderBrowserOpen(true);
    const params = new URLSearchParams();
    if (pathStr) params.set('path', pathStr);
    if (libId) params.set('libraryId', libId);
    try {
      const r = await fetch(`/api/theater/folders?${params.toString()}`);
      if (r.ok) {
        const d = await r.json();
        setBrowserLibraries(d.libraries || []);
        setBrowserPath(d.currentPath || '');
        setBrowserSubfolders(d.subfolders || []);
      }
    } catch {}
  };

  const handleCreateBrowserFolder = async () => {
    if (!browserPath || !newFolderName.trim()) return;
    const res = await fetch('/api/theater/folders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parentPath: browserPath, folderName: newFolderName.trim() }),
    });
    if (res.ok) {
      const d = await res.json();
      const created = d.path || `${browserPath}/${newFolderName.trim()}`;
      setDvrFolders((prev) =>
        prev.some((f) => f.path === created) ? prev : [...prev, { id: `dvr:${created}`, name: newFolderName.trim(), path: created }]
      );
      setRecDestinations((prev) => (prev.includes(`dvr:${created}`) ? prev : [...prev, `dvr:${created}`]));
      setNewFolderName('');
      void openFolderBrowser(browserPath);
      toast.success('Folder created');
    }
  };

  const handleSubmitRecording = async () => {
    if (!recordTarget || recDestinations.length === 0) {
      toast.warning('Select at least one destination');
      return;
    }
    const ch = recordTarget.channel;
    const streamUrl =
      currentChannel?.id === ch.id && activeStream?.url
        ? activeStream.url
        : ch.streams?.[0]?.url || ch.url || '';
    if (!streamUrl) {
      toast.error('No stream URL available');
      return;
    }

    const progTitle = recordTarget.program?.title || `${ch.cleanName || ch.name} Live`;
    const baseStart = recordTarget.isLive
      ? new Date()
      : safeDate(recordTarget.program?.start_time) || new Date();
    const startIso = baseStart.toISOString();
    const endIso =
      recDurationMode === 'custom'
        ? new Date(baseStart.getTime() + recCustomMin * 60000).toISOString()
        : (safeDate(recordTarget.program?.end_time) || new Date(baseStart.getTime() + 60 * 60000)).toISOString();

    setRecSubmitting(true);
    try {
      if (recDestinations.includes('device')) {
        const dlFormat = recFormat === 'mkv' ? 'mp4' : recFormat;
        const url = `/api/theater/iptv/stream?url=${encodeURIComponent(streamUrl)}&download=true&format=${dlFormat}&filename=${encodeURIComponent(`${progTitle}.${dlFormat}`)}`;
        const a = document.createElement('a');
        a.href = url;
        a.download = `${progTitle}.${dlFormat}`;
        a.click();
      }

      const serverDests = recDestinations.filter((d) => d !== 'device');
      for (const destId of serverDests) {
        const folderPath = destId.replace(/^(dvr:|lib:)/, '');
        const res = await fetch('/api/theater/iptv/dvr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: recordTarget.isLive ? 'record_now' : 'schedule_recording',
            channelId: ch.id,
            channelName: ch.cleanName || ch.name,
            channelLogo: ch.logo || '',
            streamUrl,
            programTitle: progTitle,
            programDescription: recordTarget.program?.description || '',
            startTime: startIso,
            endTime: endIso,
            destinationFolder: folderPath,
            paddingMinutes: recDurationMode === 'program' ? recPaddingMin : 0,
            format: recFormat,
          }),
        });
        if (!res.ok) throw new Error('DVR scheduling failed');
      }

      toast.success(recordTarget.isLive ? 'Recording started' : 'Recording scheduled');
      setRecordTarget(null);
    } catch (e: any) {
      toast.error(e?.message || 'Recording failed');
    } finally {
      setRecSubmitting(false);
    }
  };

  const curEpg = getCurrentAndNext(currentChannel);

  const persistLs = (key: string, val: any) => {
    try {
      window.localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
    } catch {}
  };

  return (
    <div className="space-y-4">
      {/* Top Shortlists & Guide Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
          {!hideFullList && (
            <TextButton size="sm" active={activeShortlistId === null} onClick={() => onSelectShortlist(null)}>
              All ({channels.length})
            </TextButton>
          )}
          {enabledShortlists.map((sl) => (
            <TextButton
              key={sl.id}
              size="sm"
              active={activeShortlistId === sl.id}
              onClick={() => onSelectShortlist(sl.id)}
            >
              {sl.name} ({sl.channelIds.length})
            </TextButton>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onRefreshChannels && (
            <IconButton icon={<RefreshCw />} title="Refresh channels" size="sm" onClick={onRefreshChannels} />
          )}
          <IconButton icon={<SlidersHorizontal />} title="Filter lists & providers" size="sm" onClick={() => setListsModalOpen(true)} />
          <IconButton icon={<Calendar />} title="Full TV Guide" size="sm" onClick={() => setFullGuideOpen(true)} />
          {onOpenShortlistManager && (
            <IconButton icon={<List />} title="Manage curated shortlists" size="sm" onClick={onOpenShortlistManager} />
          )}
        </div>
      </div>

      {/* Main Split Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Video Stage */}
        <div
          ref={stageRef}
          onMouseMove={bumpOsd}
          className={`${showSidebar ? 'lg:col-span-8' : 'lg:col-span-12'} relative rounded-2xl bg-black border border-white/[0.07] overflow-hidden min-h-[300px] sm:min-h-[480px] lg:h-[calc(100dvh-220px)] flex flex-col justify-center`}
        >
          {!currentChannel ? (
            <div className="p-6 text-center space-y-5">
              <EmptyState icon={<Tv />} title="Live" className="border-0 bg-transparent py-6" />
              <div className="flex flex-wrap justify-center gap-2">
                {visibleChannels.slice(0, 8).map((ch) => (
                  <TextButton key={ch.id} size="sm" onClick={() => tuneChannel(ch)}>
                    {ch.cleanName || ch.name}
                  </TextButton>
                ))}
              </div>
            </div>
          ) : (
            <>
              <video ref={videoRef} autoPlay playsInline muted={isMuted} className="w-full h-full object-contain bg-black" />

              {/* Top OSD */}
              <div
                className={`absolute top-0 inset-x-0 p-3 sm:p-4 bg-gradient-to-b from-black/85 to-transparent flex flex-wrap items-center justify-between gap-2 transition-opacity duration-200 ${
                  osdVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Badge tone="danger">LIVE</Badge>
                  {activeStream?.quality && <Badge tone="neutral">{activeStream.quality}</Badge>}
                  {(currentChannel.streams?.length || 0) > 1 && (
                    <div className="flex gap-1">
                      {currentChannel.streams!.map((st, idx) => (
                        <TextButton
                          key={idx}
                          size="sm"
                          active={activeStreamIdx === idx}
                          onClick={() => setActiveStreamIdx(idx)}
                          className="h-8 px-2.5"
                        >
                          {st.quality || `#${idx + 1}`}
                        </TextButton>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <IconButton
                    icon={<Calendar />}
                    title="Channel schedule overlay"
                    size="sm"
                    active={osdGuideOpen}
                    onClick={() => setOsdGuideOpen((o) => !o)}
                  />
                  <IconButton
                    icon={showSidebar ? <PanelRightClose /> : <PanelRightOpen />}
                    title={showSidebar ? 'Hide channels list' : 'Show channels list'}
                    size="sm"
                    onClick={() => setShowSidebar((s) => !s)}
                  />
                  <IconButton
                    icon={isMuted || volume === 0 ? <VolumeX /> : <Volume2 />}
                    title={isMuted ? 'Unmute' : 'Mute'}
                    size="sm"
                    onClick={() => setIsMuted((m) => !m)}
                  />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setVolume(v);
                      setIsMuted(v === 0);
                      if (videoRef.current) videoRef.current.volume = v;
                    }}
                    aria-label="Volume"
                    className="hidden sm:block w-20 accent-[#14b8a6]"
                  />
                  <IconButton
                    icon={isFullscreen ? <Minimize2 /> : <Maximize2 />}
                    title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                    size="sm"
                    onClick={toggleFullscreen}
                  />
                </div>
              </div>

              {/* Channel Schedule Side Overlay */}
              {osdGuideOpen && (
                <div className="absolute right-0 top-16 bottom-20 w-80 max-w-[90%] bg-[#0d1016]/95 border-l border-white/[0.07] p-3.5 overflow-y-auto z-20 space-y-2">
                  <div className="flex items-center justify-between pb-2 border-b border-white/[0.07]">
                    <span className="text-base font-semibold text-white">Schedule</span>
                    <IconButton icon={<X />} title="Close" size="sm" variant="ghost" onClick={() => setOsdGuideOpen(false)} />
                  </div>
                  {curEpg.progs.slice(0, 12).map((p, i) => (
                    <button
                      key={p.id || i}
                      type="button"
                      onClick={() => {
                        const s = safeDate(p.start_time)?.getTime() || 0;
                        const e = safeDate(p.end_time)?.getTime() || 0;
                        setRecordTarget({ channel: currentChannel, program: p, isLive: s <= nowMs && nowMs < e });
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6] cursor-pointer"
                    >
                      <div className="text-sm font-semibold text-white truncate">{p.title}</div>
                      <div className="text-sm text-[#7f8ba0] tabular-nums">
                        {safeDate(p.start_time)?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} â€“{' '}
                        {safeDate(p.end_time)?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </button>
                  ))}
                  {curEpg.progs.length === 0 && <div className="text-sm text-[#7f8ba0] py-6 text-center">No guide data</div>}
                </div>
              )}

              {/* Bottom OSD */}
              <div
                className={`absolute bottom-0 inset-x-0 p-3 sm:p-4 bg-gradient-to-t from-black/90 via-black/60 to-transparent space-y-2 transition-opacity duration-200 ${
                  osdVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {currentChannel.logo && (
                      <img src={currentChannel.logo} alt="" className="w-11 h-11 rounded-lg object-contain bg-[#11141a] p-1 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-lg font-semibold text-white truncate">{currentChannel.cleanName || currentChannel.name}</div>
                      <div className="text-sm text-[#cbd4e1] truncate">
                        {curEpg.live ? curEpg.live.title : currentChannel.group || 'Live'}
                      </div>
                    </div>
                  </div>
                  <IconButton
                    icon={<Circle className="fill-[#ef4444] text-[#ef4444]" />}
                    title="Record current broadcast"
                    variant="danger"
                    size="sm"
                    onClick={() => setRecordTarget({ channel: currentChannel, program: curEpg.live, isLive: true })}
                  />
                </div>
                {curEpg.live && <ProgressBar percent={curEpg.pct} height="sm" />}
                {curEpg.next && (
                  <div className="text-sm text-[#aeb8c9] truncate">Next: {curEpg.next.title}</div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Zapping Guide Sidebar */}
        {showSidebar && (
          <div className="lg:col-span-4 rounded-2xl bg-[#11141a] border border-white/[0.07] flex flex-col lg:h-[calc(100dvh-220px)] max-h-[640px] lg:max-h-none overflow-hidden">
            <div className="p-3.5 border-b border-white/[0.07] space-y-2.5 bg-[#0d1016]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold text-white">Channels</span>
                  <Badge tone="accent">{visibleChannels.length}</Badge>
                </div>
                <IconButton icon={<X />} title="Hide sidebar" size="sm" variant="ghost" onClick={() => setShowSidebar(false)} />
              </div>

              <SearchBar value={search} onChange={setSearch} placeholder="Filter channels" />

              {providers.length > 1 && (
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  <TextButton
                    size="sm"
                    active={selectedProvider === 'ALL'}
                    onClick={() => {
                      setSelectedProvider('ALL');
                      persistLs(LS_PROVIDER, 'ALL');
                    }}
                  >
                    All
                  </TextButton>
                  {providers.map((p) => (
                    <TextButton
                      key={p.id}
                      size="sm"
                      active={selectedProvider === p.id}
                      onClick={() => {
                        setSelectedProvider(p.id);
                        persistLs(LS_PROVIDER, p.id);
                      }}
                    >
                      {p.name}
                    </TextButton>
                  ))}
                </div>
              )}

              <div className="flex gap-1.5 overflow-x-auto pb-1">
                <TextButton size="sm" active={selectedGroup === 'ALL'} onClick={() => setSelectedGroup('ALL')}>
                  All
                </TextButton>
                {groups.map((g) => (
                  <TextButton key={g} size="sm" active={selectedGroup === g} onClick={() => setSelectedGroup(g)}>
                    {g}
                  </TextButton>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {visibleChannels.slice(0, visibleLimit).map((ch) => {
                const isActive = currentChannel?.id === ch.id;
                const info = getCurrentAndNext(ch);
                const expanded = expandedEpgChanId === ch.id;
                return (
                  <div
                    key={ch.id}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      const x = Math.min(window.innerWidth - 220, Math.max(8, e.clientX));
                      const y = Math.min(window.innerHeight - 160, Math.max(8, e.clientY));
                      setContextMenu({ x, y, channel: ch });
                    }}
                    className={`rounded-xl border transition-colors ${
                      isActive ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55' : 'bg-[#0d1016] border-white/[0.07] hover:border-white/[0.15]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 p-2.5">
                      <button
                        type="button"
                        onClick={() => tuneChannel(ch)}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                      >
                        {ch.logo ? (
                          <img src={ch.logo} alt="" className="w-10 h-10 rounded-lg object-contain bg-[#11141a] p-1 shrink-0" />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-[#1b212b] flex items-center justify-center text-[#7f8ba0] shrink-0">
                            <Radio className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-base font-semibold text-white truncate">{ch.cleanName || ch.name}</div>
                          <div className="text-sm text-[#7f8ba0] truncate">{info.live ? info.live.title : ch.group || 'Live'}</div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <IconButton
                          icon={<Circle className="fill-[#ef4444] text-[#ef4444]" />}
                          title="Record channel"
                          size="sm"
                          variant="ghost"
                          onClick={() => setRecordTarget({ channel: ch, program: info.live, isLive: true })}
                        />
                        <IconButton
                          icon={expanded ? <ChevronUp /> : <ChevronDown />}
                          title="Upcoming schedule"
                          size="sm"
                          variant="ghost"
                          onClick={() => setExpandedEpgChanId(expanded ? null : ch.id)}
                        />
                      </div>
                    </div>

                    {expanded && (
                      <div className="px-2.5 pb-2.5 pt-1 border-t border-white/[0.07] space-y-1">
                        {info.progs.slice(0, 5).map((p, i) => (
                          <button
                            key={p.id || i}
                            type="button"
                            onClick={() => {
                              const s = safeDate(p.start_time)?.getTime() || 0;
                              const e = safeDate(p.end_time)?.getTime() || 0;
                              setRecordTarget({ channel: ch, program: p, isLive: s <= nowMs && nowMs < e });
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#11141a] hover:bg-[#1b212b] text-left cursor-pointer"
                          >
                            <span className="text-sm text-white truncate">{p.title}</span>
                            <span className="text-sm font-mono text-[#7f8ba0] shrink-0">
                              {safeDate(p.start_time)?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </button>
                        ))}
                        {info.progs.length === 0 && <div className="text-sm text-[#7f8ba0] px-2">No guide data</div>}
                      </div>
                    )}
                  </div>
                );
              })}

              {visibleChannels.length > visibleLimit && (
                <div className="pt-2 flex justify-center">
                  <TextButton size="sm" onClick={() => setVisibleLimit((l) => l + 50)}>
                    +50 ({visibleLimit} / {visibleChannels.length})
                  </TextButton>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Viewport-clamped Context Menu */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-[360] w-52 rounded-xl bg-[#11141a] border border-white/[0.1] shadow-2xl p-1.5 space-y-1"
        >
          <button
            type="button"
            onClick={() => {
              tuneChannel(contextMenu.channel);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-base text-white hover:bg-[#1b212b] cursor-pointer"
          >
            <Play className="w-4 h-4 text-[#14b8a6]" /> Play
          </button>
          <button
            type="button"
            onClick={() => {
              const info = getCurrentAndNext(contextMenu.channel);
              setRecordTarget({ channel: contextMenu.channel, program: info.live, isLive: true });
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-base text-white hover:bg-[#1b212b] cursor-pointer"
          >
            <Circle className="w-4 h-4 fill-[#ef4444] text-[#ef4444]" /> Record
          </button>
          {onOpenShortlistManager && (
            <button
              type="button"
              onClick={() => {
                onOpenShortlistManager();
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-base text-white hover:bg-[#1b212b] cursor-pointer"
            >
              <List className="w-4 h-4 text-[#38bdf8]" /> Shortlists
            </button>
          )}
        </div>
      )}

      {/* Lists & Providers Filter Modal */}
      <Modal open={listsModalOpen} onClose={() => setListsModalOpen(false)} title="Lists" size="md" zIndexClass="z-[350]">
        <div className="space-y-4">
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
            <span className="text-base font-medium text-white">Full List ({channels.length})</span>
            <Switch
              checked={!hideFullList}
              onChange={(show) => {
                setHideFullList(!show);
                persistLs(LS_HIDE_FULL, !show);
              }}
              title="Show full provider channel list"
            />
          </div>

          {shortlists.length > 0 && (
            <div className="space-y-2">
              <div className="text-sm font-semibold text-[#aeb8c9]">Shortlists</div>
              {shortlists.map((sl) => {
                const enabled = !disabledShortlistIds.includes(sl.id);
                return (
                  <div key={sl.id} className="flex items-center justify-between p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <span className="text-base text-white truncate">{sl.name} ({sl.channelIds.length})</span>
                    <Switch
                      checked={enabled}
                      onChange={(en) => {
                        const next = en
                          ? disabledShortlistIds.filter((id) => id !== sl.id)
                          : [...disabledShortlistIds, sl.id];
                        setDisabledShortlistIds(next);
                        persistLs(LS_DISABLED_SHORTLISTS, next);
                      }}
                      title={`Toggle ${sl.name}`}
                    />
                  </div>
                );
              })}
            </div>
          )}

          {providers.length > 1 && (
            <div className="space-y-2">
              <div className="text-sm font-semibold text-[#aeb8c9]">Providers</div>
              {providers.map((p) => {
                const enabled = !disabledLibIds.includes(p.id);
                return (
                  <div key={p.id} className="flex items-center justify-between p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <span className="text-base text-white truncate">{p.name}</span>
                    <Switch
                      checked={enabled}
                      onChange={(en) => {
                        const next = en ? disabledLibIds.filter((id) => id !== p.id) : [...disabledLibIds, p.id];
                        setDisabledLibIds(next);
                        persistLs(LS_DISABLED_LIBS, next);
                      }}
                      title={`Toggle provider ${p.name}`}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      {/* Full Interactive TV Guide Modal */}
      <Modal
        open={fullGuideOpen}
        onClose={() => setFullGuideOpen(false)}
        title="Guide"
        size="full"
        zIndexClass="z-[350]"
        headerRight={
          <div className="flex items-center gap-1.5">
            <IconButton icon={<ChevronLeft />} title="Earlier 2 hours" size="sm" onClick={() => setGuideOffsetHours((h) => h - 2)} />
            <TextButton size="sm" active={guideOffsetHours === 0} onClick={() => setGuideOffsetHours(0)}>Now</TextButton>
            <IconButton icon={<ChevronRight />} title="Later 2 hours" size="sm" onClick={() => setGuideOffsetHours((h) => h + 2)} />
            <IconButton icon={<RefreshCw />} title="Sync EPG" size="sm" loading={syncingGuide} onClick={() => void handleSyncEpg()} />
          </div>
        }
      >
        <div className="space-y-4">
          <SearchBar value={guideSearch} onChange={setGuideSearch} placeholder="Filter channels" />
          <div className="space-y-2">
            {aggregatedChannels
              .filter((c) => !guideSearch.trim() || `${c.cleanName || ''} ${c.name}`.toLowerCase().includes(guideSearch.toLowerCase()))
              .slice(0, guideLimit)
              .map((ch) => {
                const baseStart = nowMs + (guideOffsetHours - 1) * 3600000;
                const baseEnd = nowMs + (guideOffsetHours + 6) * 3600000;
                const progs = getChannelPrograms(ch).filter((p) => {
                  const s = safeDate(p.start_time)?.getTime() || 0;
                  const e = safeDate(p.end_time)?.getTime() || 0;
                  return e > baseStart && s < baseEnd;
                });
                return (
                  <div key={ch.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() => {
                        tuneChannel(ch);
                        setFullGuideOpen(false);
                      }}
                      className="md:col-span-3 flex items-center gap-2.5 text-left cursor-pointer min-w-0"
                    >
                      {ch.logo && <img src={ch.logo} alt="" className="w-9 h-9 rounded-lg object-contain bg-[#11141a] p-1 shrink-0" />}
                      <span className="text-base font-semibold text-white truncate">{ch.cleanName || ch.name}</span>
                    </button>
                    <div className="md:col-span-9 flex gap-2 overflow-x-auto pb-1">
                      {progs.length === 0 ? (
                        <span className="text-sm text-[#7f8ba0] self-center">â€”</span>
                      ) : (
                        progs.map((p, i) => {
                          const s = safeDate(p.start_time)?.getTime() || 0;
                          const e = safeDate(p.end_time)?.getTime() || 0;
                          const isLive = s <= nowMs && nowMs < e;
                          return (
                            <button
                              key={p.id || i}
                              type="button"
                              onClick={() => {
                                if (isLive) {
                                  tuneChannel(ch);
                                  setFullGuideOpen(false);
                                } else {
                                  setRecordTarget({ channel: ch, program: p, isLive: false });
                                }
                              }}
                              className={`min-w-[180px] max-w-[240px] p-2.5 rounded-xl border text-left shrink-0 cursor-pointer ${
                                isLive
                                  ? 'bg-[#14b8a6]/18 border-[#14b8a6]/55 text-white'
                                  : 'bg-[#11141a] border-white/[0.07] text-[#cbd4e1] hover:border-white/[0.15]'
                              }`}
                            >
                              <div className="text-sm font-semibold truncate">{p.title}</div>
                              <div className="text-sm text-[#7f8ba0] tabular-nums">
                                {safeDate(p.start_time)?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            {aggregatedChannels.length > guideLimit && (
              <div className="flex justify-center pt-2">
                <TextButton size="sm" onClick={() => setGuideLimit((l) => l + 25)}>+25</TextButton>
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Multi-Destination DVR Record Modal */}
      <Modal
        open={Boolean(recordTarget)}
        onClose={() => setRecordTarget(null)}
        title="Record"
        size="lg"
        zIndexClass="z-[370]"
        footer={
          <>
            <IconButton icon={<X />} title="Cancel" onClick={() => setRecordTarget(null)} />
            <IconButton
              icon={<Circle className="fill-current" />}
              title="Start or schedule recording"
              variant="danger"
              loading={recSubmitting}
              onClick={() => void handleSubmitRecording()}
            />
          </>
        }
      >
        {recordTarget && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-1">
              <div className="flex items-center gap-2">
                <Badge tone={recordTarget.isLive ? 'danger' : 'warn'}>{recordTarget.isLive ? 'LIVE' : 'Scheduled'}</Badge>
                <span className="text-base font-semibold text-white truncate">
                  {recordTarget.program?.title || recordTarget.channel.cleanName || recordTarget.channel.name}
                </span>
              </div>
              <div className="text-sm text-[#7f8ba0]">{recordTarget.channel.cleanName || recordTarget.channel.name}</div>
            </div>

            <div className="space-y-2">
              <span className="text-sm font-semibold text-[#aeb8c9]">Format</span>
              <div className="grid grid-cols-3 gap-2">
                {(['mp4', 'mkv', 'mp3'] as const).map((f) => (
                  <TextButton key={f} active={recFormat === f} onClick={() => setRecFormat(f)}>
                    .{f.toUpperCase()}
                  </TextButton>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#aeb8c9]">Destinations</span>
                <IconButton
                  icon={<FolderPlus />}
                  title="Browse or create server folder"
                  size="sm"
                  onClick={() => void openFolderBrowser()}
                />
              </div>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setRecDestinations((prev) =>
                      prev.includes('device') ? (prev.length > 1 ? prev.filter((x) => x !== 'device') : prev) : [...prev, 'device']
                    )
                  }
                  className={`w-full flex items-center justify-between p-3 rounded-xl border cursor-pointer ${
                    recDestinations.includes('device')
                      ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-white'
                      : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Download className="w-5 h-5 text-[#14b8a6]" />
                    <span className="text-base">Device</span>
                  </div>
                  {recDestinations.includes('device') && <Check className="w-5 h-5 text-[#14b8a6]" />}
                </button>

                {dvrFolders.map((f) => {
                  const selected = recDestinations.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() =>
                        setRecDestinations((prev) =>
                          prev.includes(f.id) ? (prev.length > 1 ? prev.filter((x) => x !== f.id) : prev) : [...prev, f.id]
                        )
                      }
                      className={`w-full flex items-center justify-between p-3 rounded-xl border cursor-pointer ${
                        selected
                          ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-white'
                          : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1]'
                      }`}
                    >
                      <div className="min-w-0 text-left">
                        <div className="text-base font-medium truncate">{f.name}</div>
                        <div className="text-sm font-mono text-[#7f8ba0] truncate">{f.path}</div>
                      </div>
                      {selected && <Check className="w-5 h-5 text-[#14b8a6] shrink-0" />}
                    </button>
                  );
                })}
              </div>

              {folderBrowserOpen && (
                <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.1] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-mono text-[#aeb8c9] truncate">{browserPath || '/'}</span>
                    <div className="flex gap-1.5">
                      <IconButton
                        icon={<Wrench />}
                        title="Fix Unraid folder permissions"
                        size="sm"
                        onClick={async () => {
                          await fetch('/api/theater/folders', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'fix_permissions', targetPath: browserPath }),
                          });
                          toast.success('Permissions updated');
                        }}
                      />
                      <IconButton
                        icon={<Check />}
                        title="Use current path"
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          if (!browserPath) return;
                          const id = `dvr:${browserPath}`;
                          setDvrFolders((prev) =>
                            prev.some((x) => x.path === browserPath) ? prev : [...prev, { id, name: browserPath.split('/').pop() || browserPath, path: browserPath }]
                          );
                          setRecDestinations((prev) => (prev.includes(id) ? prev : [...prev, id]));
                          setFolderBrowserOpen(false);
                        }}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {browserLibraries.map((lib: any) => (
                      <TextButton key={lib.id} size="sm" onClick={() => void openFolderBrowser(undefined, lib.id)}>
                        {lib.name}
                      </TextButton>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                    {browserSubfolders.map((sf) => (
                      <TextButton key={sf} size="sm" onClick={() => void openFolderBrowser(`${browserPath}/${sf}`)}>
                        {sf}
                      </TextButton>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <TextField value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} placeholder="New folder" className="flex-1" />
                    <IconButton icon={<Plus />} title="Create folder" variant="primary" onClick={() => void handleCreateBrowserFolder()} />
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <TextButton size="sm" active={recDurationMode === 'program'} onClick={() => setRecDurationMode('program')}>
                  Program
                </TextButton>
                <TextButton size="sm" active={recDurationMode === 'custom'} onClick={() => setRecDurationMode('custom')}>
                  Custom
                </TextButton>
              </div>

              {recDurationMode === 'program' ? (
                <div className="flex flex-wrap gap-1.5">
                  {[0, 5, 15, 30, 45, 60].map((m) => (
                    <TextButton key={m} size="sm" active={recPaddingMin === m} onClick={() => setRecPaddingMin(m)}>
                      +{m}m
                    </TextButton>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {[15, 30, 45, 60, 90, 120, 180].map((m) => (
                    <TextButton key={m} size="sm" active={recCustomMin === m} onClick={() => setRecCustomMin(m)}>
                      {m}m
                    </TextButton>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
