'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Image as ImageIcon,
  Smartphone,
  Wrench,
  RefreshCw,
  ExternalLink,
  Play,
  Download,
  ChevronLeft,
  ChevronRight,
  X,
  Plus,
  UploadCloud,
  Trash2,
  RotateCcw,
  Battery,
  BatteryCharging,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  Film,
  Settings,
  Zap,
  HardDrive,
  Activity,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  IconButton,
  TextButton,
  IconTabs,
  Card,
  Badge,
  ProgressBar,
  EmptyState,
  MediaThumb,
  Switch,
} from '@/ui/primitives';
import { PixelSetupDialog } from '@/ui/shared';
import { formatBytes, formatRelative } from '@/ui/utils/format';

export type PhotosSubTab = 'overview' | 'pixel' | 'heal';

interface ImmichInstance {
  id: string;
  name: string;
  url: string;
  type: string;
  enabled?: boolean;
}

interface PhotoAsset {
  id: string;
  assetId: string;
  name?: string;
  title: string;
  category: 'photo' | 'video';
  extension?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
  duration?: string | number | null;
  posterUrl: string;
  streamUrl: string;
  city?: string | null;
  country?: string | null;
  dateTimeOriginal?: string | null;
  addedAt?: string | null;
}

interface ImmichAlbum {
  id: string;
  name: string;
  assetCount: number;
  coverUrl?: string | null;
}

interface HealLogEntry {
  step: string;
  status: 'ok' | 'warn' | 'error';
  detail: string;
}

function parseStorageToBytes(raw?: string | number | null): number {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : 0;
  const s = String(raw).trim().toUpperCase();
  if (!s) return 0;
  const m = s.match(/^([\d.]+)\s*([KMGTPE]?)(?:I?B)?$/);
  if (!m) return 0;
  const val = parseFloat(m[1]);
  if (!Number.isFinite(val) || val < 0) return 0;
  const unit = m[2];
  const mult: Record<string, number> = {
    '': 1,
    K: 1024,
    M: 1024 ** 2,
    G: 1024 ** 3,
    T: 1024 ** 4,
    P: 1024 ** 5,
    E: 1024 ** 6,
  };
  return val * (mult[unit] || 1);
}

function formatVideoDuration(raw?: string | number | null): string {
  if (!raw) return '';
  if (typeof raw === 'string') {
    const clean = raw.trim();
    if (!clean || clean === '0:00:00.00000' || clean === '00:00:00.000000') return '';
    const m = clean.match(/^(\d+):(\d{2}):(\d{2})/);
    if (m) {
      const h = parseInt(m[1], 10);
      const min = parseInt(m[2], 10);
      const sec = parseInt(m[3], 10);
      return h > 0 ? `${h}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${min}:${String(sec).padStart(2, '0')}`;
    }
    return clean;
  }
  const total = Math.max(0, Math.floor(raw));
  if (total <= 0) return '';
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function PhotosManager({
  controlledSubTab,
  onControlledSubTabChange,
}: {
  controlledSubTab?: PhotosSubTab;
  onControlledSubTabChange?: (tab: PhotosSubTab) => void;
}) {
  const [internalTab, setInternalTab] = useState<PhotosSubTab>('overview');
  const activeTab = controlledSubTab ?? internalTab;

  const setActiveTab = useCallback(
    (next: PhotosSubTab) => {
      if (onControlledSubTabChange) onControlledSubTabChange(next);
      else setInternalTab(next);
    },
    [onControlledSubTabChange]
  );

  // Immich instance discovery
  const [instancesLoading, setInstancesLoading] = useState(true);
  const [immichInstance, setImmichInstance] = useState<ImmichInstance | null>(null);

  // Overview state
  const [albums, setAlbums] = useState<ImmichAlbum[]>([]);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>('all');
  const [photos, setPhotos] = useState<PhotoAsset[]>([]);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Lightbox state
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  // Pixel bridge state
  const [bridge, setBridge] = useState<any>(null);
  const [bridgeLoading, setBridgeLoading] = useState(false);
  const [bridgeBusyAction, setBridgeBusyAction] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);

  // Heal state
  const [healing, setHealing] = useState(false);
  const [solveLogs, setSolveLogs] = useState<HealLogEntry[]>([]);
  const [lastHealError, setLastHealError] = useState<string | null>(null);

  const loadInstances = useCallback(async () => {
    setInstancesLoading(true);
    try {
      const res = await fetch('/api/instances');
      const data = res.ok ? await res.json().catch(() => ([] as any)) : ([] as any);
      const list: ImmichInstance[] = Array.isArray(data) ? data : [];
      const found =
        list.find((i) => i.type === 'immich' && i.enabled !== false) ||
        list.find((i) => i.type === 'immich') ||
        null;
      setImmichInstance(found);
    } catch {
      setImmichInstance(null);
    } finally {
      setInstancesLoading(false);
    }
  }, []);

  const loadOverviewAndPhotos = useCallback(
    async (albumId: string, force = false) => {
      if (!immichInstance) return;
      setPhotosLoading(true);
      try {
        const instParam = `&instanceId=${encodeURIComponent(immichInstance.id)}`;
        const forceParam = force ? '&force=true' : '';
        const [ovRes, itemsRes] = await Promise.all([
          fetch(`/api/theater/photos/immich/studio?action=overview${instParam}${forceParam}`),
          albumId === 'all'
            ? fetch(`/api/theater/photos/immich/studio?action=photos&take=120${instParam}`)
            : fetch(
                `/api/theater/photos/immich/studio?action=album_assets&albumId=${encodeURIComponent(albumId)}${instParam}`
              ),
        ]);

        const ovData = ovRes.ok ? await ovRes.json().catch(() => ({} as any)) : ({} as any);
        if (Array.isArray(ovData.albums)) {
          setAlbums(ovData.albums);
        }

        const itemsData = itemsRes.ok ? await itemsRes.json().catch(() => ({} as any)) : ({} as any);
        setPhotos(Array.isArray(itemsData.items) ? itemsData.items : []);
      } catch {
        toast.error('Failed to load Immich photos');
      } finally {
        setPhotosLoading(false);
      }
    },
    [immichInstance]
  );

  const loadBridge = useCallback(async (silent = false) => {
    if (!silent) setBridgeLoading(true);
    try {
      const res = await fetch('/api/theater/photos/pixel/bridge');
      const data = res.ok ? await res.json().catch(() => ({} as any)) : ({} as any);
      if (data && typeof data === 'object') {
        setBridge(data);
      }
    } catch {
      // Keep prior bridge state on transient poll failure
    } finally {
      if (!silent) setBridgeLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInstances();
  }, [loadInstances]);

  useEffect(() => {
    if (!immichInstance) return;
    void loadOverviewAndPhotos(selectedAlbumId, false);
    void loadBridge(false);
  }, [immichInstance, selectedAlbumId, loadOverviewAndPhotos, loadBridge]);

  // Poll /bridge every 3s while an active transfer is running
  const activeTaskName: string = bridge?.backupSummary?.activeTaskName || 'idle';
  const hasActiveTransfer = Boolean(
    bridge?.paired &&
      (bridge?.backupSummary?.activeTransfer ||
        (activeTaskName && activeTaskName !== 'idle' && activeTaskName !== 'paused'))
  );

  useEffect(() => {
    if (!immichInstance || !hasActiveTransfer) return;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void loadBridge(true);
    }, 3000);
    return () => clearInterval(id);
  }, [immichInstance, hasActiveTransfer, loadBridge]);

  // Lightbox keyboard navigation
  const activeLightboxItem = lightboxIdx !== null ? photos[lightboxIdx] || null : null;

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      else if (e.key === 'ArrowLeft') {
        setLightboxIdx((cur) => (cur === null || photos.length === 0 ? null : (cur - 1 + photos.length) % photos.length));
      } else if (e.key === 'ArrowRight') {
        setLightboxIdx((cur) => (cur === null || photos.length === 0 ? null : (cur + 1) % photos.length));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, photos.length]);

  const handleRefreshAll = async () => {
    setRefreshing(true);
    try {
      await Promise.all([loadOverviewAndPhotos(selectedAlbumId, true), loadBridge(false)]);
      toast.success('Refreshed');
    } finally {
      setRefreshing(false);
    }
  };

  const runBridgeAction = async (action: 'sync_batch' | 'clean_space' | 'reset_unverified') => {
    setBridgeBusyAction(action);
    try {
      const res = await fetch('/api/theater/photos/pixel/bridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.error) {
        toast.error(data.error || 'Action failed');
      } else {
        toast.success(data.message || 'Done');
        await loadBridge(true);
      }
    } catch (e: any) {
      toast.error(e?.message || 'Request failed');
    } finally {
      setBridgeBusyAction(null);
    }
  };

  const updateBridgeToggle = async (patch: Record<string, boolean>) => {
    try {
      const res = await fetch('/api/theater/photos/pixel/bridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_toggles', toggles: patch }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (res.ok && data.toggles) {
        setBridge((prev: any) => (prev ? { ...prev, toggles: data.toggles } : prev));
      } else {
        toast.error(data.error || 'Update failed');
      }
    } catch {
      toast.error('Update failed');
    }
  };

  const runHeal = useCallback(async () => {
    setHealing(true);
    setLastHealError(null);
    try {
      const res = await fetch('/api/theater/photos/pixel/heal', { method: 'POST' });
      const data = await res.json().catch(() => ({} as any));
      if (Array.isArray(data.logs)) {
        setSolveLogs(data.logs);
      }
      if (!res.ok || data.success === false) {
        const msg = data.error || 'Diagnostic failed';
        setLastHealError(msg);
        toast.error(msg);
      } else {
        toast.success('Diagnostics completed');
        void loadBridge(true);
      }
    } catch (e: any) {
      const msg = e?.message || 'Diagnostic failed';
      setLastHealError(msg);
      toast.error(msg);
    } finally {
      setHealing(false);
    }
  }, [loadBridge]);

  // Storage calculation from real node values (never hardcoded)
  const storageStats = useMemo(() => {
    const node = bridge?.node || bridge?.backupSummary?.node || null;
    if (!node) return { totalLabel: '—', freeLabel: '—', usedPercent: 0, hasData: false };
    const totalBytes = parseStorageToBytes(node.totalStorage);
    const freeBytes = parseStorageToBytes(node.freeStorage);
    if (totalBytes <= 0) {
      return {
        totalLabel: node.totalStorage || '—',
        freeLabel: node.freeStorage || '—',
        usedPercent: 0,
        hasData: false,
      };
    }
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    const usedPercent = Math.max(0, Math.min(100, Math.round((usedBytes / totalBytes) * 100)));
    return {
      totalLabel: String(node.totalStorage),
      freeLabel: String(node.freeStorage || '0'),
      usedPercent,
      hasData: true,
    };
  }, [bridge]);

  // Heal check statuses derived from real logs + bridge state
  const healChecks = useMemo(() => {
    const findLog = (pattern: RegExp) =>
      [...solveLogs].reverse().find((l) => pattern.test(l.step));
    const adbLog = findLog(/adb|reconnect/i);
    const mediaLog = findLog(/mediastore|lock/i);
    const storageLog = findLog(/storage|space|photos/i);

    const nodeOnline = Boolean(bridge?.paired && bridge?.node?.isOnline);
    const adbState: 'ok' | 'warn' | 'error' | 'idle' = adbLog
      ? adbLog.status
      : bridge?.paired
        ? nodeOnline
          ? 'ok'
          : 'warn'
        : 'idle';
    const mediaState: 'ok' | 'warn' | 'error' | 'idle' = mediaLog ? mediaLog.status : 'idle';
    const storageState: 'ok' | 'warn' | 'error' | 'idle' = storageLog
      ? storageLog.status
      : storageStats.hasData
        ? storageStats.usedPercent >= 90
          ? 'warn'
          : 'ok'
        : 'idle';

    return [
      { id: 'adb', label: 'ADB', status: adbState, detail: adbLog?.detail || (nodeOnline ? `${bridge?.node?.ip}:${bridge?.node?.port || 5555}` : '—') },
      { id: 'media', label: 'Index', status: mediaState, detail: mediaLog?.detail || '—' },
      { id: 'storage', label: 'Storage', status: storageState, detail: storageLog?.detail || (storageStats.hasData ? `${storageStats.freeLabel} / ${storageStats.totalLabel}` : '—') },
    ];
  }, [solveLogs, bridge, storageStats]);

  if (instancesLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
      </div>
    );
  }

  if (!immichInstance) {
    return (
      <EmptyState
        icon={<ImageIcon />}
        title="Immich"
        action={
          <Link
            href="/settings?subtopic=instances&addType=immich"
            title="Configure Immich instance in Settings"
            className="inline-flex items-center justify-center h-12 min-w-12 px-4 rounded-xl bg-[#14b8a6] border border-[#14b8a6] text-[#071312] hover:bg-[#2dd4bf] transition-colors"
          >
            <Plus className="w-6 h-6" />
          </Link>
        }
      />
    );
  }

  const pixelPaired = Boolean(bridge?.paired && bridge?.node?.ip);
  const pixelNode = bridge?.node || null;
  const pixelStats = bridge?.stats || {};
  const backupSummary = bridge?.backupSummary || null;
  const transferProgress = backupSummary?.activeTransferProgress || null;
  const pixelToggles = bridge?.toggles || null;

  return (
    <div className="space-y-5">
      {/* Top Utility Bar — ALWAYS visible when Immich exists */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <IconTabs
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as PhotosSubTab)}
          items={[
            { id: 'overview', icon: <ImageIcon />, title: 'Photos', badge: photos.length || undefined },
            { id: 'pixel', icon: <Smartphone />, title: 'Phone' },
            { id: 'heal', icon: <Wrench />, title: 'Fix' },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            tone={pixelPaired ? (pixelNode?.isOnline ? 'ok' : 'warn') : 'neutral'}
            title={
              pixelPaired
                ? `${pixelNode.cleanModel || pixelNode.model || 'Pixel'} (${pixelNode.ip}:${pixelNode.port || 5555})`
                : 'No Pixel bridge paired'
            }
          >
            {pixelPaired
              ? pixelNode?.isOnline
                ? pixelNode.cleanModel || pixelNode.model || 'Online'
                : 'Offline'
              : 'Unpaired'}
          </Badge>

          {pixelPaired ? (
            <IconButton
              icon={<Wrench />}
              title="Run Pixel connection fix"
              variant={activeTab === 'heal' ? 'active' : 'default'}
              loading={healing}
              onClick={() => {
                setActiveTab('heal');
                void runHeal();
              }}
            />
          ) : (
            <IconButton
              icon={<Smartphone />}
              title="Connect Pixel device"
              variant="primary"
              onClick={() => setSetupOpen(true)}
            />
          )}

          <IconButton
            icon={<RefreshCw />}
            title="Refresh photos and Pixel status"
            loading={refreshing}
            onClick={() => void handleRefreshAll()}
          />

          <a
            href={immichInstance.url}
            target="_blank"
            rel="noreferrer"
            title={`Open ${immichInstance.name || 'Immich'}`}
            aria-label={`Open ${immichInstance.name || 'Immich'}`}
            className="inline-flex items-center justify-center h-11 min-w-11 px-3 rounded-xl bg-[#1b212b] border border-white/[0.1] text-[#dce3ee] hover:bg-[#232b38] hover:text-white hover:border-white/[0.16] transition-colors shrink-0"
          >
            <ExternalLink className="w-[22px] h-[22px]" />
          </a>
        </div>
      </div>

      {/* ── SUBTAB 1: OVERVIEW (PHOTOS) ── */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          {/* Album Filter Chips */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 hide-scrollbar">
            <TextButton
              size="sm"
              active={selectedAlbumId === 'all'}
              onClick={() => setSelectedAlbumId('all')}
              title="All recent photos and videos"
            >
              All
            </TextButton>
            {albums.map((album) => (
              <TextButton
                key={album.id}
                size="sm"
                active={selectedAlbumId === album.id}
                onClick={() => setSelectedAlbumId(album.id)}
                title={`${album.name} (${album.assetCount})`}
              >
                {album.name} ({album.assetCount})
              </TextButton>
            ))}
          </div>

          {photosLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
            </div>
          ) : photos.length === 0 ? (
            <EmptyState icon={<ImageIcon />} title="Empty" />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3">
              {photos.map((asset, idx) => {
                const isVideo = asset.category === 'video';
                const durLabel = isVideo ? formatVideoDuration(asset.duration) : '';
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => setLightboxIdx(idx)}
                    title={asset.title}
                    className="group relative aspect-square rounded-xl overflow-hidden bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6]/65 transition-colors cursor-pointer text-left"
                  >
                    <MediaThumb
                      src={asset.posterUrl}
                      alt={asset.title}
                      fallback={isVideo ? <Film /> : <ImageIcon />}
                      className="w-full h-full group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    {isVideo && (
                      <div className="absolute top-2 right-2 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-black/75 border border-white/15 text-white text-sm font-semibold tabular-nums">
                        <Play className="w-4 h-4 fill-white text-white shrink-0" />
                        {durLabel && <span>{durLabel}</span>}
                      </div>
                    )}
                    {asset.city && (
                      <div className="absolute bottom-2 left-2 right-2 truncate px-2 py-0.5 rounded-md bg-black/65 text-sm text-[#e5ebf3] opacity-0 group-hover:opacity-100 transition-opacity">
                        {asset.city}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── SUBTAB 2: PIXEL PHONE BRIDGE ── */}
      {activeTab === 'pixel' && (
        <div className="space-y-4">
          {bridgeLoading && !bridge ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
            </div>
          ) : !pixelPaired ? (
            <EmptyState
              icon={<Smartphone />}
              title="Pixel"
              action={
                <IconButton
                  icon={<Plus />}
                  title="Pair Pixel device"
                  variant="primary"
                  size="lg"
                  onClick={() => setSetupOpen(true)}
                />
              }
            />
          ) : (
            <>
              {/* Hardware Node Card */}
              <Card className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[#0d1016] border border-white/[0.07] flex items-center justify-center text-[#14b8a6] shrink-0">
                      <Smartphone className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xl font-semibold text-white truncate">
                          {pixelNode.cleanModel || pixelNode.model || 'Pixel'}
                        </span>
                        <Badge tone={pixelNode.isOnline ? 'ok' : 'warn'}>
                          {pixelNode.isOnline ? 'Online' : 'Offline'}
                        </Badge>
                      </div>
                      <div className="text-sm font-mono text-[#aeb8c9] tabular-nums">
                        {pixelNode.ip}:{pixelNode.port || 5555}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={pixelNode.isCharging ? 'ok' : (pixelNode.batteryLevel || 0) < 20 ? 'danger' : 'neutral'}
                      title={pixelNode.isCharging ? 'Charging' : 'Battery level'}
                    >
                      {pixelNode.isCharging ? (
                        <BatteryCharging className="w-4 h-4" />
                      ) : (
                        <Battery className="w-4 h-4" />
                      )}
                      <span>{pixelNode.batteryLevel ?? 0}%</span>
                    </Badge>

                    <IconButton
                      icon={<UploadCloud />}
                      title="Sync batch to Pixel staging"
                      variant="primary"
                      loading={bridgeBusyAction === 'sync_batch'}
                      onClick={() => void runBridgeAction('sync_batch')}
                    />
                    <IconButton
                      icon={<HardDrive />}
                      title="Free up space on Pixel via Google Photos"
                      loading={bridgeBusyAction === 'clean_space'}
                      onClick={() => void runBridgeAction('clean_space')}
                    />
                    <IconButton
                      icon={<RotateCcw />}
                      title="Reset unverified backup items"
                      loading={bridgeBusyAction === 'reset_unverified'}
                      onClick={() => void runBridgeAction('reset_unverified')}
                    />
                    <IconButton
                      icon={<Settings />}
                      title="Reconfigure Pixel pairing"
                      onClick={() => setSetupOpen(true)}
                    />
                  </div>
                </div>

                {/* Real Storage Bar */}
                <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-[#cbd4e1]">Storage</span>
                    <span className="font-mono text-[#aeb8c9] tabular-nums">
                      {storageStats.freeLabel} free / {storageStats.totalLabel} ({storageStats.usedPercent}%)
                    </span>
                  </div>
                  <ProgressBar
                    percent={storageStats.usedPercent}
                    tone={
                      storageStats.usedPercent >= 90
                        ? 'danger'
                        : storageStats.usedPercent >= 75
                          ? 'warn'
                          : 'accent'
                    }
                    height="lg"
                  />
                </div>
              </Card>

              {/* 3 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card className="space-y-1.5">
                  <div className="text-sm font-semibold text-[#aeb8c9]">Backed Up</div>
                  <div className="text-3xl font-semibold text-white tabular-nums">
                    {pixelStats.uploadedCount ?? 0}
                  </div>
                  {(backupSummary?.counts?.totalBytesTransferred || 0) > 0 && (
                    <div className="text-sm text-[#14b8a6] tabular-nums">
                      {formatBytes(backupSummary.counts.totalBytesTransferred)}
                    </div>
                  )}
                </Card>

                <Card className="space-y-1.5">
                  <div className="text-sm font-semibold text-[#aeb8c9]">Freed</div>
                  <div className="text-3xl font-semibold text-white tabular-nums">
                    {pixelStats.cleanedCount ?? 0}
                  </div>
                  {(backupSummary?.counts?.totalBytesCleaned || 0) > 0 && (
                    <div className="text-sm text-[#22c55e] tabular-nums">
                      {formatBytes(backupSummary.counts.totalBytesCleaned)}
                    </div>
                  )}
                </Card>

                <Card className="space-y-1.5">
                  <div className="text-sm font-semibold text-[#aeb8c9]">Pending</div>
                  <div className="text-3xl font-semibold text-white tabular-nums">
                    {pixelStats.pendingCount ?? 0}
                  </div>
                  {pixelStats.lastSyncTime && (
                    <div className="text-sm text-[#7f8ba0] truncate">
                      {formatRelative(pixelStats.lastSyncTime)}
                    </div>
                  )}
                </Card>
              </div>

              {/* Active Transfer Progress Card */}
              <Card className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Activity className="w-5 h-5 text-[#14b8a6]" />
                    <span className="text-lg font-semibold text-white">Transfer</span>
                  </div>
                  <Badge tone={hasActiveTransfer ? 'accent' : 'neutral'}>
                    {transferProgress?.stepName || activeTaskName || 'Idle'}
                  </Badge>
                </div>

                {transferProgress && transferProgress.item ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                      <MediaThumb
                        src={transferProgress.item.thumbnailUrl}
                        alt={transferProgress.item.filename}
                        fallback={transferProgress.item.mediaType === 'video' ? <Film /> : <ImageIcon />}
                        className="w-12 h-12 rounded-lg shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-base font-semibold text-white truncate">
                          {transferProgress.item.filename}
                        </div>
                        <div className="text-sm text-[#aeb8c9] tabular-nums">
                          {formatBytes(transferProgress.item.sizeBytes)} · {Math.round(transferProgress.percent || 0)}%
                        </div>
                      </div>
                    </div>
                    <ProgressBar percent={transferProgress.percent || 0} tone="accent" height="md" />
                    {Array.isArray(transferProgress.steps) && transferProgress.steps.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {transferProgress.steps.map((st: any) => (
                          <div
                            key={st.stepNumber}
                            className="p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07] flex items-center justify-between gap-2"
                          >
                            <span className="text-sm font-medium text-[#cbd4e1] truncate">{st.name}</span>
                            <Badge
                              tone={
                                st.status === 'completed'
                                  ? 'ok'
                                  : st.status === 'active'
                                    ? 'accent'
                                    : 'neutral'
                              }
                            >
                              {st.percent}%
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <span className="text-base text-[#cbd4e1]">
                      {backupSummary?.statusMessage || 'Idle'}
                    </span>
                    {pixelStats.lastCleanTime && (
                      <Badge tone="neutral">{formatRelative(pixelStats.lastCleanTime)}</Badge>
                    )}
                  </div>
                )}
              </Card>

              {/* Bridge Automation Toggles */}
              {pixelToggles && (
                <Card className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {[
                    { key: 'syncEnabled', label: 'Sync', title: 'Enable automated Pixel sync' },
                    { key: 'autoStage', label: 'Stage', title: 'Automatically stage new Immich media' },
                    { key: 'autoClean', label: 'Clean', title: 'Auto-clean verified media on Pixel' },
                    { key: 'autoHeal', label: 'Heal', title: 'Auto-heal stale ADB connections' },
                    { key: 'chargingOnly', label: 'Charging', title: 'Sync only while Pixel is charging' },
                  ].map((t) => (
                    <div
                      key={t.key}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                    >
                      <span className="text-base font-medium text-white">{t.label}</span>
                      <Switch
                        checked={Boolean(pixelToggles[t.key])}
                        onChange={(v) => void updateBridgeToggle({ [t.key]: v })}
                        title={t.title}
                      />
                    </div>
                  ))}
                </Card>
              )}
            </>
          )}
        </div>
      )}

      {/* ── SUBTAB 3: HEAL / FIX ── */}
      {activeTab === 'heal' && (
        <div className="space-y-4">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Wrench className="w-5 h-5 text-[#14b8a6]" />
                <span className="text-lg font-semibold text-white">Diagnostics</span>
                {pixelStats.lastHealStatus && (
                  <Badge tone={lastHealError ? 'danger' : 'neutral'}>{pixelStats.lastHealStatus}</Badge>
                )}
              </div>

              <div className="flex items-center gap-2">
                {!pixelPaired && (
                  <IconButton
                    icon={<Smartphone />}
                    title="Pair Pixel device first"
                    onClick={() => setSetupOpen(true)}
                  />
                )}
                <IconButton
                  icon={<Zap />}
                  title="Run Pixel connection and sync fix"
                  variant="primary"
                  loading={healing}
                  onClick={() => void runHeal()}
                />
              </div>
            </div>

            {/* 3 Check Indicators */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {healChecks.map((chk) => {
                const icon =
                  chk.status === 'ok' ? (
                    <CheckCircle2 className="w-6 h-6 text-[#22c55e] shrink-0" />
                  ) : chk.status === 'warn' ? (
                    <AlertTriangle className="w-6 h-6 text-[#f59e0b] shrink-0" />
                  ) : chk.status === 'error' ? (
                    <XCircle className="w-6 h-6 text-[#ef4444] shrink-0" />
                  ) : (
                    <Activity className="w-6 h-6 text-[#7f8ba0] shrink-0" />
                  );
                return (
                  <div
                    key={chk.id}
                    className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] flex items-center gap-3"
                  >
                    {icon}
                    <div className="min-w-0 flex-1">
                      <div className="text-base font-semibold text-white">{chk.label}</div>
                      <div className="text-sm text-[#aeb8c9] truncate" title={chk.detail}>
                        {chk.detail}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live solveLogs Output */}
            {lastHealError && (
              <div className="p-3.5 rounded-xl bg-[#ef4444]/12 border border-[#ef4444]/40 text-base text-[#fca5a5]">
                {lastHealError}
              </div>
            )}

            {solveLogs.length > 0 && (
              <div className="space-y-2">
                {solveLogs.map((entry, idx) => (
                  <div
                    key={`${entry.step}-${idx}`}
                    className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-base font-semibold text-white">{entry.step}</div>
                      <div className="text-sm text-[#cbd4e1] break-words">{entry.detail}</div>
                    </div>
                    <Badge
                      tone={
                        entry.status === 'ok'
                          ? 'ok'
                          : entry.status === 'warn'
                            ? 'warn'
                            : 'danger'
                      }
                    >
                      {entry.status.toUpperCase()}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ── PHOTO / VIDEO LIGHTBOX MODAL ── */}
      {activeLightboxItem && lightboxIdx !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeLightboxItem.title}
          className="fixed inset-0 z-[360] bg-black/92 backdrop-blur-md flex flex-col"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxIdx(null);
          }}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.07] bg-[#0d1016] shrink-0">
            <div className="min-w-0 flex-1">
              <div className="text-base sm:text-lg font-semibold text-white truncate">
                {activeLightboxItem.title}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm text-[#aeb8c9] tabular-nums">
                <span>
                  {lightboxIdx + 1} / {photos.length}
                </span>
                {activeLightboxItem.sizeBytes ? (
                  <span>· {formatBytes(activeLightboxItem.sizeBytes)}</span>
                ) : null}
                {activeLightboxItem.city ? <span>· {activeLightboxItem.city}</span> : null}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={activeLightboxItem.streamUrl}
                download={activeLightboxItem.name || activeLightboxItem.title}
                title="Download original file"
                aria-label="Download original file"
                className="inline-flex items-center justify-center h-10 w-10 rounded-lg bg-[#1b212b] border border-white/[0.1] text-[#dce3ee] hover:text-white"
              >
                <Download className="w-5 h-5" />
              </a>
              <IconButton
                icon={<X />}
                title="Close viewer"
                variant="ghost"
                size="sm"
                onClick={() => setLightboxIdx(null)}
              />
            </div>
          </div>

          <div className="relative flex-1 flex items-center justify-center p-4 min-h-0 overflow-hidden">
            {photos.length > 1 && (
              <>
                <div className="absolute left-3 top-1/2 -translate-y-1/2 z-10">
                  <IconButton
                    icon={<ChevronLeft />}
                    title="Previous item"
                    onClick={() => setLightboxIdx((lightboxIdx - 1 + photos.length) % photos.length)}
                  />
                </div>
                <div className="absolute right-3 top-1/2 -translate-y-1/2 z-10">
                  <IconButton
                    icon={<ChevronRight />}
                    title="Next item"
                    onClick={() => setLightboxIdx((lightboxIdx + 1) % photos.length)}
                  />
                </div>
              </>
            )}

            {activeLightboxItem.category === 'video' ? (
              <video
                key={activeLightboxItem.id}
                src={activeLightboxItem.streamUrl}
                poster={activeLightboxItem.posterUrl}
                controls
                autoPlay
                playsInline
                className="max-h-[82dvh] max-w-full rounded-xl bg-black shadow-2xl"
              />
            ) : (
              <img
                key={activeLightboxItem.id}
                src={activeLightboxItem.streamUrl || activeLightboxItem.posterUrl}
                alt={activeLightboxItem.title}
                className="max-h-[82dvh] max-w-full object-contain rounded-xl shadow-2xl"
              />
            )}
          </div>
        </div>
      )}

      <PixelSetupDialog
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        targetIp={pixelNode?.ip || ''}
        onSuccess={() => {
          setSetupOpen(false);
          void loadBridge(false);
        }}
      />
    </div>
  );
}
