'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Server,
  Plus,
  Save,
  X,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  KeyRound,
  ExternalLink,
  Smartphone,
  Radar,
  Zap,
  HelpCircle,
  RotateCcw,
  Wrench,
  Unlink,
  Link2,
  BatteryCharging,
  Battery,
  HardDrive,
  Upload,
  Clock,
  Globe,
  Check,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Card,
  Badge,
  IconButton,
  TextButton,
  Switch,
  Select,
  TextField,
  ConfirmDialog,
  ProgressBar,
  EmptyState,
} from '@/ui/primitives';
import { PixelSetupDialog } from '@/ui/shared';
import { twColorToHex } from '@/lib/instanceColor';

export type InstanceType = 'radarr' | 'sonarr' | 'lidarr' | 'prowlarr' | 'qbittorrent' | 'plex' | 'immich';

export interface InstanceItem {
  id: string;
  type: InstanceType;
  name: string;
  url: string;
  api_key: string;
  color?: string;
  colorHex?: string;
  enabled: boolean;
}

const INSTANCE_TYPE_OPTIONS: Array<{ value: InstanceType; label: string }> = [
  { value: 'radarr', label: 'Radarr' },
  { value: 'sonarr', label: 'Sonarr' },
  { value: 'lidarr', label: 'Lidarr' },
  { value: 'prowlarr', label: 'Prowlarr' },
  { value: 'qbittorrent', label: 'qBittorrent' },
  { value: 'plex', label: 'Plex' },
  { value: 'immich', label: 'Immich' },
];

const COLOR_SWATCHES = [
  'bg-red-500', 'bg-orange-500', 'bg-amber-500', 'bg-yellow-500', 'bg-lime-500',
  'bg-green-500', 'bg-emerald-500', 'bg-teal-500', 'bg-cyan-500', 'bg-sky-500',
  'bg-blue-500', 'bg-indigo-500', 'bg-violet-500', 'bg-purple-500', 'bg-fuchsia-500',
  'bg-pink-500', 'bg-rose-500', 'bg-zinc-500', 'bg-slate-500', 'bg-stone-500',
];

const STREAMING_COUNTRIES = [
  { code: 'PT', name: 'Portugal', flag: '🇵🇹' },
  { code: 'ES', name: 'Spain', flag: '🇪🇸' },
  { code: 'FR', name: 'France', flag: '🇫🇷' },
  { code: 'US', name: 'United States', flag: '🇺🇸' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
  { code: 'DE', name: 'Germany', flag: '🇩🇪' },
  { code: 'IT', name: 'Italy', flag: '🇮🇹' },
  { code: 'BR', name: 'Brazil', flag: '🇧🇷' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺' },
  { code: 'NL', name: 'Netherlands', flag: '🇳🇱' },
  { code: 'SE', name: 'Sweden', flag: '🇸🇪' },
  { code: 'NO', name: 'Norway', flag: '🇳🇴' },
  { code: 'DK', name: 'Denmark', flag: '🇩🇰' },
  { code: 'FI', name: 'Finland', flag: '🇫🇮' },
  { code: 'IE', name: 'Ireland', flag: '🇮🇪' },
  { code: 'CH', name: 'Switzerland', flag: '🇨🇭' },
  { code: 'AT', name: 'Austria', flag: '🇦🇹' },
  { code: 'BE', name: 'Belgium', flag: '🇧🇪' },
  { code: 'PL', name: 'Poland', flag: '🇵🇱' },
  { code: 'JP', name: 'Japan', flag: '🇯🇵' },
  { code: 'KR', name: 'South Korea', flag: '🇰🇷' },
  { code: 'MX', name: 'Mexico', flag: '🇲🇽' },
  { code: 'AR', name: 'Argentina', flag: '🇦🇷' },
];

const VALID_TYPES = new Set<string>(INSTANCE_TYPE_OPTIONS.map((o) => o.value));

/**
 * Hoisted outside InstancesTab so parent re-renders NEVER unmount/remount or re-trigger health fetches.
 */
function InstanceHealthBadge({ instanceId }: { instanceId: string }) {
  const [status, setStatus] = useState<'checking' | 'online' | 'offline'>('checking');

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const res = await fetch(`/api/instances/health?id=${encodeURIComponent(instanceId)}`);
        const data = await res.json().catch(() => ({} as any));
        if (!cancelled) {
          setStatus(res.ok && data.status === 'online' ? 'online' : 'offline');
        }
      } catch {
        if (!cancelled) setStatus('offline');
      }
    };

    void check();
    const timer = setInterval(() => void check(), 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [instanceId]);

  if (status === 'checking') {
    return (
      <span
        title="Checking connection"
        className="w-3 h-3 rounded-full bg-[#7f8ba0] animate-pulse shrink-0"
      />
    );
  }
  if (status === 'online') {
    return (
      <span
        title="Online"
        className="w-3 h-3 rounded-full bg-[#22c55e] shrink-0"
      />
    );
  }
  return (
    <span
      title="Offline"
      className="w-3 h-3 rounded-full bg-[#ef4444] shrink-0"
    />
  );
}

interface PixelToggles {
  syncEnabled: boolean;
  autoClean: boolean;
  autoStage: boolean;
  autoHeal: boolean;
  chargingOnly: boolean;
  minFreeGb?: number;
  batchSize?: number;
}

interface PixelBridgeData {
  paired: boolean;
  node: {
    ip: string;
    port?: number;
    model?: string;
    device?: string;
    androidVersion?: string;
    unlimitedTier?: 'original_quality' | 'storage_saver' | 'none';
    role?: 'upload_bridge' | 'sync_target';
    isOnline?: boolean;
    batteryLevel?: number;
    isCharging?: boolean;
    totalStorage?: string;
    freeStorage?: string;
  } | null;
  toggles: PixelToggles;
  stats?: {
    stagedCount: number;
    uploadedCount: number;
    cleanedCount: number;
    pendingCount: number;
    lastSyncTime?: string;
    lastCleanTime?: string;
    lastHealTime?: string;
    lastHealStatus?: string;
  };
  backupSummary?: {
    activeTransfer?: { fileName?: string; progress?: number } | null;
    counts?: {
      queued: number;
      staging: number;
      transferred: number;
      uploaded: number;
      cleaned: number;
    };
  } | null;
}

interface DiscoveredPixel {
  ip: string;
  port: number;
  model: string;
  device: string;
  androidVersion: string;
  unlimitedTier: 'original_quality' | 'storage_saver' | 'none';
  role?: 'upload_bridge' | 'sync_target';
  freeStorage?: string;
  totalStorage?: string;
  batteryLevel?: number;
  isCharging?: boolean;
  isOnline: boolean;
  adbActive?: boolean;
  note?: string;
}

export interface InstancesTabProps {
  instances: InstanceItem[];
  allSettings: Record<string, string>;
  initialAddType?: string;
  onRefreshInstances: () => Promise<void>;
  onUpdateSetting: (key: string, value: string | number | boolean) => Promise<boolean>;
}

export function InstancesTab({
  instances,
  allSettings,
  initialAddType,
  onRefreshInstances,
  onUpdateSetting,
}: InstancesTabProps) {
  // Add / Edit Instance Form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState<InstanceType>('radarr');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [color, setColor] = useState('bg-teal-500');
  const [showKey, setShowKey] = useState(false);
  const [savingInst, setSavingInst] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<InstanceItem | null>(null);
  const [deletingInst, setDeletingInst] = useState(false);

  // Plex PIN Pairing
  const [plexPairing, setPlexPairing] = useState(false);
  const [plexPinCode, setPlexPinCode] = useState('');
  const [plexAuthUrl, setPlexAuthUrl] = useState('');
  const [plexServers, setPlexServers] = useState<Array<{ name: string; uri: string; accessToken: string }>>([]);
  const plexPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Pixel Bridge State
  const [pixelBridge, setPixelBridge] = useState<PixelBridgeData | null>(null);
  const [pixelTargetIp, setPixelTargetIp] = useState('');
  const [pixelScanning, setPixelScanning] = useState(false);
  const [pixelAutoPairing, setPixelAutoPairing] = useState(false);
  const [pixelHealing, setPixelHealing] = useState(false);
  const [pixelHealLogs, setPixelHealLogs] = useState<Array<{ step: string; status: string; detail: string }>>([]);
  const [pixelResetting, setPixelResetting] = useState(false);
  const [pixelUnpairOpen, setPixelUnpairOpen] = useState(false);
  const [pixelUnpairing, setPixelUnpairing] = useState(false);
  const [pixelSetupOpen, setPixelSetupOpen] = useState(false);
  const [discoveredPixels, setDiscoveredPixels] = useState<DiscoveredPixel[]>([]);
  const [pairingIp, setPairingIp] = useState<string | null>(null);

  // TMDB Key State
  const savedTmdbKey = allSettings['tmdb_api_key'] || '';
  const [editingTmdb, setEditingTmdb] = useState(false);
  const [tmdbDraft, setTmdbDraft] = useState(savedTmdbKey);
  const [savingTmdb, setSavingTmdb] = useState(false);

  useEffect(() => {
    if (!editingTmdb) setTmdbDraft(savedTmdbKey);
  }, [savedTmdbKey, editingTmdb]);

  // Honor ?addType= URL param
  useEffect(() => {
    if (!initialAddType || editingId) return;
    const norm = initialAddType.toLowerCase();
    if (VALID_TYPES.has(norm)) {
      const t = norm as InstanceType;
      setType(t);
      const label = INSTANCE_TYPE_OPTIONS.find((o) => o.value === t)?.label || '';
      setName((prev) => prev || label);
    }
  }, [initialAddType, editingId]);

  const stopPlexPolling = useCallback(() => {
    if (plexPollRef.current) {
      clearInterval(plexPollRef.current);
      plexPollRef.current = null;
    }
    setPlexPairing(false);
    setPlexPinCode('');
    setPlexAuthUrl('');
  }, []);

  useEffect(() => {
    return () => {
      if (plexPollRef.current) {
        clearInterval(plexPollRef.current);
        plexPollRef.current = null;
      }
    };
  }, []);

  const handleStartPlexPin = async () => {
    stopPlexPolling();
    setPlexPairing(true);
    setPlexServers([]);
    try {
      const res = await fetch('/api/plex/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create_pin' }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || !data.id || !data.authUrl) {
        throw new Error(data.error || 'Failed to create Plex PIN');
      }
      setPlexPinCode(data.code || '');
      setPlexAuthUrl(data.authUrl);
      window.open(data.authUrl, '_blank', 'noopener,noreferrer');

      const pinId = data.id;
      let attempts = 0;
      plexPollRef.current = setInterval(async () => {
        attempts += 1;
        if (attempts > 90) {
          stopPlexPolling();
          toast.error('Plex PIN expired');
          return;
        }
        try {
          const checkRes = await fetch('/api/plex/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'check_pin', pinId }),
          });
          const checkData = await checkRes.json().catch(() => ({} as any));
          if (checkData.approved && checkData.authToken) {
            stopPlexPolling();
            setApiKey(checkData.authToken);
            const servers = Array.isArray(checkData.servers) ? checkData.servers : [];
            setPlexServers(servers);
            if (servers.length > 0) {
              if (!url) setUrl(servers[0].uri || '');
              if (!name) setName(servers[0].name || 'Plex');
            }
            toast.success('Plex authenticated');
          }
        } catch {
          // transient poll failure
        }
      }, 2000);
    } catch (err: any) {
      stopPlexPolling();
      toast.error(err?.message || 'Plex pairing failed');
    }
  };

  const resetForm = () => {
    stopPlexPolling();
    setEditingId(null);
    setType('radarr');
    setName('');
    setUrl('');
    setApiKey('');
    setColor('bg-teal-500');
    setShowKey(false);
    setPlexServers([]);
  };

  const handleEditInstance = (inst: InstanceItem) => {
    stopPlexPolling();
    setEditingId(inst.id);
    setType(inst.type);
    setName(inst.name);
    setUrl(inst.url);
    setApiKey(inst.api_key);
    setColor(inst.color || 'bg-teal-500');
    setShowKey(false);
  };

  const handleSaveInstance = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanUrl = url.trim().replace(/\/+$/, '');
    const cleanKey = apiKey.trim();
    if (!cleanName || !cleanUrl || !cleanKey) {
      toast.warning('Name, URL, and key are required');
      return;
    }
    setSavingInst(true);
    try {
      const existing = editingId ? instances.find((i) => i.id === editingId) : null;
      const payload: InstanceItem = {
        id:
          editingId ||
          (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `inst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
        type,
        name: cleanName,
        url: cleanUrl,
        api_key: cleanKey,
        color,
        enabled: existing ? existing.enabled : true,
      };
      const res = await fetch('/api/instances', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data.error || 'Failed to save instance');
      toast.success(editingId ? 'Instance updated' : 'Instance added');
      resetForm();
      await onRefreshInstances();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save instance');
    } finally {
      setSavingInst(false);
    }
  };

  const handleToggleInstance = async (inst: InstanceItem, enabled: boolean) => {
    try {
      const res = await fetch('/api/instances', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: inst.id, enabled }),
      });
      if (!res.ok) throw new Error('Update failed');
      await onRefreshInstances();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to toggle instance');
    }
  };

  const handleDeleteInstance = async () => {
    if (!deleteTarget) return;
    setDeletingInst(true);
    try {
      const res = await fetch(`/api/instances?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      toast.success('Instance removed');
      if (editingId === deleteTarget.id) resetForm();
      setDeleteTarget(null);
      await onRefreshInstances();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete instance');
    } finally {
      setDeletingInst(false);
    }
  };

  // Pixel Bridge polling (4s ONLY while mounted & visible)
  const fetchPixelBridge = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    try {
      const res = await fetch('/api/theater/photos/pixel/bridge');
      if (!res.ok) return;
      const data = await res.json().catch(() => ({} as any));
      if (data && typeof data.paired === 'boolean') {
        setPixelBridge(data as PixelBridgeData);
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void fetchPixelBridge();
    const timer = setInterval(() => void fetchPixelBridge(), 4000);
    const onVis = () => {
      if (document.visibilityState === 'visible') void fetchPixelBridge();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [fetchPixelBridge]);

  const handlePixelScan = async () => {
    setPixelScanning(true);
    try {
      const res = await fetch('/api/theater/photos/pixel/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetIp: pixelTargetIp.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data.error || 'Scan failed');
      const found = Array.isArray(data.discovered) ? data.discovered : [];
      setDiscoveredPixels(found);
      toast.success(`Found ${found.length} device${found.length === 1 ? '' : 's'}`);
    } catch (err: any) {
      toast.error(err?.message || 'Scan failed');
    } finally {
      setPixelScanning(false);
    }
  };

  const handlePixelAutoPair = async () => {
    setPixelAutoPairing(true);
    try {
      const res = await fetch('/api/theater/photos/pixel/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'auto_pair', targetIp: pixelTargetIp.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.success === false) {
        toast.warning(data.message || data.error || 'Auto-pair incomplete');
      } else {
        toast.success(data.message || 'Pixel paired');
        await fetchPixelBridge();
      }
    } catch (err: any) {
      toast.error(err?.message || 'Auto-pair failed');
    } finally {
      setPixelAutoPairing(false);
    }
  };

  const handlePixelPairDiscovered = async (dev: DiscoveredPixel) => {
    setPairingIp(dev.ip);
    try {
      const res = await fetch('/api/theater/photos/pixel/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'pair', nodeData: dev }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data.error || 'Pair failed');
      toast.success(data.message || 'Paired');
      await fetchPixelBridge();
    } catch (err: any) {
      toast.error(err?.message || 'Pair failed');
    } finally {
      setPairingIp(null);
    }
  };

  const handlePixelToggle = async (key: keyof PixelToggles, val: boolean) => {
    if (!pixelBridge) return;
    const prevToggles = pixelBridge.toggles;
    const nextToggles: PixelToggles = { ...prevToggles, [key]: val };
    setPixelBridge({ ...pixelBridge, toggles: nextToggles });
    try {
      const res = await fetch('/api/theater/photos/pixel/bridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_toggles', toggles: nextToggles }),
      });
      if (!res.ok) throw new Error('Update failed');
    } catch (err: any) {
      setPixelBridge((cur) => (cur ? { ...cur, toggles: prevToggles } : cur));
      toast.error(err?.message || 'Failed to update toggle');
    }
  };

  const handlePixelResetUnverified = async () => {
    setPixelResetting(true);
    try {
      const res = await fetch('/api/theater/photos/pixel/bridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_unverified' }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data.error || 'Reset failed');
      toast.success(data.message || 'Unverified items reset');
      await fetchPixelBridge();
    } catch (err: any) {
      toast.error(err?.message || 'Reset failed');
    } finally {
      setPixelResetting(false);
    }
  };

  const handlePixelHeal = async () => {
    setPixelHealing(true);
    try {
      const res = await fetch('/api/theater/photos/pixel/heal', { method: 'POST' });
      const data = await res.json().catch(() => ({} as any));
      if (Array.isArray(data.logs)) setPixelHealLogs(data.logs);
      if (!res.ok || data.success === false) {
        toast.error(data.error || 'Auto-heal failed');
      } else {
        toast.success('Auto-heal complete');
        await fetchPixelBridge();
      }
    } catch (err: any) {
      toast.error(err?.message || 'Auto-heal failed');
    } finally {
      setPixelHealing(false);
    }
  };

  const handlePixelUnpair = async () => {
    setPixelUnpairing(true);
    try {
      const res = await fetch('/api/theater/photos/pixel/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unpair' }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data.error || 'Unpair failed');
      toast.success('Pixel unpaired');
      setPixelUnpairOpen(false);
      setPixelHealLogs([]);
      await fetchPixelBridge();
    } catch (err: any) {
      toast.error(err?.message || 'Unpair failed');
    } finally {
      setPixelUnpairing(false);
    }
  };

  // Streaming shortlist derived directly from live allSettings
  const streamingShortlist = useMemo<string[]>(() => {
    try {
      const raw = allSettings['streaming_countries_shortlist'];
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((c) => String(c).toUpperCase());
        }
      }
    } catch {
      // fallback default
    }
    return ['PT', 'ES', 'FR', 'US', 'GB'];
  }, [allSettings]);

  const handleToggleCountry = async (code: string, countryName: string) => {
    const exists = streamingShortlist.includes(code);
    let next = exists
      ? streamingShortlist.filter((c) => c !== code)
      : [...streamingShortlist, code];
    if (next.length === 0) next = ['PT'];
    const ok = await onUpdateSetting('streaming_countries_shortlist', JSON.stringify(next));
    if (ok) {
      toast.success(`${exists ? 'Removed' : 'Added'} ${countryName}`);
    }
  };

  const handleSaveTmdb = async () => {
    setSavingTmdb(true);
    try {
      const ok = await onUpdateSetting('tmdb_api_key', tmdbDraft.trim());
      if (ok) {
        toast.success('TMDB key saved');
        setEditingTmdb(false);
      }
    } finally {
      setSavingTmdb(false);
    }
  };

  const maskedTmdb = savedTmdbKey
    ? savedTmdbKey.length > 8
      ? `${savedTmdbKey.slice(0, 4)}••••••${savedTmdbKey.slice(-4)}`
      : '••••••••'
    : '';

  const transferPercent = useMemo(() => {
    if (!pixelBridge) return 0;
    const activeProg = pixelBridge.backupSummary?.activeTransfer?.progress;
    if (typeof activeProg === 'number' && Number.isFinite(activeProg)) return activeProg;
    const uploaded = pixelBridge.stats?.uploadedCount || 0;
    const pending = (pixelBridge.stats?.pendingCount || 0) + (pixelBridge.stats?.stagedCount || 0);
    const total = uploaded + pending;
    return total > 0 ? Math.round((uploaded / total) * 100) : 0;
  }, [pixelBridge]);

  const keyLabel =
    type === 'qbittorrent'
      ? 'Credentials'
      : type === 'plex'
      ? 'Token'
      : 'Key';

  const keyPlaceholder =
    type === 'qbittorrent'
      ? 'username:password'
      : type === 'plex'
      ? 'X-Plex-Token'
      : 'API Key';

  return (
    <div className="space-y-6">
      {/* ── Card 1: Add / Edit Instance ── */}
      <Card padding="lg">
        <form onSubmit={handleSaveInstance} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Server className="w-6 h-6 text-[#14b8a6]" />
              <h2 className="text-xl font-semibold text-white">
                {editingId ? 'Edit' : 'Instance'}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {type === 'plex' && (
                <IconButton
                  icon={<KeyRound />}
                  title="1-Click Plex PIN Pairing"
                  variant="warning"
                  loading={plexPairing}
                  onClick={() => void handleStartPlexPin()}
                />
              )}
              {editingId && (
                <IconButton
                  icon={<X />}
                  title="Cancel editing"
                  onClick={resetForm}
                />
              )}
              <IconButton
                type="submit"
                icon={editingId ? <Save /> : <Plus />}
                title={editingId ? 'Save instance changes' : 'Add instance'}
                variant="primary"
                loading={savingInst}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Select
              label="Type"
              value={type}
              onChange={(v) => setType(v as InstanceType)}
              options={INSTANCE_TYPE_OPTIONS}
            />
            <TextField
              label="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Radarr 4K"
            />
            <TextField
              label="URL"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="http://192.168.1.10:7878"
            />
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-[#aeb8c9]">{keyLabel}</span>
              <div className="flex items-center gap-2">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={keyPlaceholder}
                  className="w-full h-10 px-3 rounded-lg bg-white/[0.04] border border-white/[0.08] text-base text-[#f2f4f8] placeholder:text-[#657185] focus:border-[#14b8a6]/70 focus:outline-none min-w-0"
                />
                <IconButton
                  icon={showKey ? <EyeOff /> : <Eye />}
                  title={showKey ? 'Hide key' : 'Show key'}
                  onClick={() => setShowKey((s) => !s)}
                />
              </div>
            </div>
          </div>

          {/* Plex PIN Pairing Status Banner */}
          {plexPairing && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0d1016] border border-[#f59e0b]/40">
              <div className="flex flex-wrap items-center gap-3">
                <Badge tone="warn">{plexPinCode || '...'}</Badge>
                <span className="text-base font-medium text-[#cbd4e1]">Plex PIN</span>
              </div>
              <div className="flex items-center gap-2">
                {plexAuthUrl && (
                  <a
                    href={plexAuthUrl}
                    target="_blank"
                    rel="noreferrer"
                    title="Open Plex sign-in page"
                    className="inline-flex items-center justify-center h-11 min-w-11 px-3 rounded-xl bg-[#1b212b] border border-white/[0.1] text-[#dce3ee] hover:bg-[#232b38] hover:text-white transition-colors"
                  >
                    <ExternalLink className="w-5 h-5" />
                  </a>
                )}
                <IconButton
                  icon={<X />}
                  title="Cancel Plex PIN pairing"
                  variant="danger"
                  onClick={stopPlexPolling}
                />
              </div>
            </div>
          )}

          {/* Discovered Plex Servers after PIN auth */}
          {plexServers.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
              <span className="text-sm font-medium text-[#aeb8c9] mr-1">Servers</span>
              {plexServers.map((srv, idx) => (
                <TextButton
                  key={`${srv.uri}-${idx}`}
                  size="sm"
                  active={url === srv.uri}
                  title={`Use ${srv.name} (${srv.uri})`}
                  onClick={() => {
                    setUrl(srv.uri);
                    setName(srv.name || 'Plex');
                    if (srv.accessToken) setApiKey(srv.accessToken);
                  }}
                >
                  {srv.name}
                </TextButton>
              ))}
            </div>
          )}

          {/* 20 Color Swatches */}
          <div className="space-y-2">
            <span className="text-sm font-medium text-[#aeb8c9]">Color</span>
            <div className="flex flex-wrap gap-2">
              {COLOR_SWATCHES.map((sw) => {
                const hex = twColorToHex(sw);
                const selected = color === sw;
                return (
                  <button
                    key={sw}
                    type="button"
                    title={sw.replace('bg-', '').replace('-500', '')}
                    aria-label={sw}
                    onClick={() => setColor(sw)}
                    style={{ backgroundColor: hex }}
                    className={`w-9 h-9 rounded-lg flex items-center justify-center transition-transform cursor-pointer border-2 ${
                      selected ? 'border-white scale-110' : 'border-transparent opacity-80 hover:opacity-100'
                    }`}
                  >
                    {selected && <Check className="w-4 h-4 text-white drop-shadow" />}
                  </button>
                );
              })}
            </div>
          </div>
        </form>
      </Card>

      {/* ── Card 2: Configured Instances Grid ── */}
      <Card padding="lg" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-semibold text-white">Configured</h2>
            <Badge tone="accent">{instances.length}</Badge>
          </div>
          <IconButton
            icon={<RefreshCw />}
            title="Refresh instances"
            onClick={() => void onRefreshInstances()}
          />
        </div>

        {instances.length === 0 ? (
          <EmptyState icon={<Server />} title="None" />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {instances.map((inst) => {
              const hex = inst.colorHex || twColorToHex(inst.color);
              return (
                <div
                  key={inst.id}
                  className="flex flex-col justify-between gap-4 p-4 rounded-xl bg-[#0d1016] border transition-colors"
                  style={{
                    borderColor: `${hex}28`,
                    borderLeftWidth: 3.5,
                    borderLeftColor: hex,
                    backgroundImage: `linear-gradient(90deg, ${hex}12 0%, transparent 48%)`,
                  }}
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <InstanceHealthBadge instanceId={inst.id} />
                        <span className="text-lg font-semibold text-white truncate" title={inst.name}>
                          {inst.name}
                        </span>
                      </div>
                      <span
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium text-[#d8e0ec] whitespace-nowrap"
                        style={{
                          backgroundColor: `${hex}1a`,
                          border: `1px solid ${hex}36`,
                        }}
                      >
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: hex }} />
                        {inst.type}
                      </span>
                    </div>
                    <div className="text-sm font-mono text-[#aeb8c9] truncate" title={inst.url}>
                      {inst.url}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
                    <Switch
                      checked={Boolean(inst.enabled)}
                      onChange={(checked) => void handleToggleInstance(inst, checked)}
                      title={inst.enabled ? `Disable ${inst.name}` : `Enable ${inst.name}`}
                    />
                    <div className="flex items-center gap-2">
                      <IconButton
                        icon={<Pencil />}
                        title={`Edit ${inst.name}`}
                        size="sm"
                        onClick={() => handleEditInstance(inst)}
                      />
                      <IconButton
                        icon={<Trash2 />}
                        title={`Delete ${inst.name}`}
                        variant="danger"
                        size="sm"
                        onClick={() => setDeleteTarget(inst)}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* ── Card 3: Pixel Hardware Node ── */}
      <Card padding="lg" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-6 h-6 text-[#14b8a6]" />
            <h2 className="text-xl font-semibold text-white">Pixel</h2>
            {pixelBridge?.paired && pixelBridge.node && (
              <Badge tone={pixelBridge.node.isOnline ? 'ok' : 'danger'}>
                {pixelBridge.node.isOnline ? 'Online' : 'Offline'}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={pixelTargetIp}
              onChange={(e) => setPixelTargetIp(e.target.value)}
              placeholder="192.168.1.141"
              title="Optional Pixel IP or IP:port"
              className="h-11 w-44 px-3.5 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base text-[#f4f6f9] placeholder:text-[#7f8ba0] focus:border-[#14b8a6] focus:outline-none"
            />
            <IconButton
              icon={<Radar />}
              title="Scan network for Pixel devices"
              loading={pixelScanning}
              onClick={() => void handlePixelScan()}
            />
            <IconButton
              icon={<Zap />}
              title="1-Click Auto-Pair Pixel via Wi-Fi or USB"
              variant="primary"
              loading={pixelAutoPairing}
              onClick={() => void handlePixelAutoPair()}
            />
            <IconButton
              icon={<HelpCircle />}
              title="Pixel ADB setup guide"
              onClick={() => setPixelSetupOpen(true)}
            />
          </div>
        </div>

        {/* Paired Node Telemetry */}
        {pixelBridge?.paired && pixelBridge.node && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#0d1016] border border-white/[0.07]">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <span className="text-lg font-semibold text-white truncate">
                  {pixelBridge.node.model || 'Google Pixel'}
                </span>
                <Badge tone="neutral">
                  {pixelBridge.node.ip}:{pixelBridge.node.port || 5555}
                </Badge>
                {pixelBridge.node.unlimitedTier && pixelBridge.node.unlimitedTier !== 'none' && (
                  <Badge tone="accent">
                    {pixelBridge.node.unlimitedTier === 'original_quality' ? 'Original' : 'Saver'}
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-2">
                <IconButton
                  icon={<RotateCcw />}
                  title="Reset unverified backup items back to queued"
                  size="sm"
                  loading={pixelResetting}
                  onClick={() => void handlePixelResetUnverified()}
                />
                <IconButton
                  icon={<Wrench />}
                  title="Run Pixel Auto-Heal diagnostics"
                  variant="warning"
                  size="sm"
                  loading={pixelHealing}
                  onClick={() => void handlePixelHeal()}
                />
                <IconButton
                  icon={<Unlink />}
                  title="Unpair Pixel node"
                  variant="danger"
                  size="sm"
                  onClick={() => setPixelUnpairOpen(true)}
                />
              </div>
            </div>

            {/* 4 Telemetry Tiles */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-1.5">
                <div className="flex items-center justify-between text-[#aeb8c9]">
                  <span className="text-sm font-medium">Battery</span>
                  {pixelBridge.node.isCharging ? (
                    <BatteryCharging className="w-5 h-5 text-[#22c55e]" />
                  ) : (
                    <Battery className="w-5 h-5 text-[#14b8a6]" />
                  )}
                </div>
                <div className="text-2xl font-semibold text-white tabular-nums">
                  {pixelBridge.node.batteryLevel ?? 0}%
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-1.5">
                <div className="flex items-center justify-between text-[#aeb8c9]">
                  <span className="text-sm font-medium">Storage</span>
                  <HardDrive className="w-5 h-5 text-[#38bdf8]" />
                </div>
                <div className="text-xl font-semibold text-white tabular-nums truncate">
                  {pixelBridge.node.freeStorage || '—'} / {pixelBridge.node.totalStorage || '—'}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-1.5">
                <div className="flex items-center justify-between text-[#aeb8c9]">
                  <span className="text-sm font-medium">Uploaded</span>
                  <Upload className="w-5 h-5 text-[#22c55e]" />
                </div>
                <div className="text-2xl font-semibold text-white tabular-nums">
                  {pixelBridge.stats?.uploadedCount ?? 0}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-1.5">
                <div className="flex items-center justify-between text-[#aeb8c9]">
                  <span className="text-sm font-medium">Queue</span>
                  <Clock className="w-5 h-5 text-[#f59e0b]" />
                </div>
                <div className="text-2xl font-semibold text-white tabular-nums">
                  {(pixelBridge.stats?.pendingCount ?? 0) + (pixelBridge.stats?.stagedCount ?? 0)}
                </div>
              </div>
            </div>

            {/* Live Transfer Bar */}
            <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium text-[#cbd4e1] truncate">
                  {pixelBridge.backupSummary?.activeTransfer?.fileName || 'Transfer'}
                </span>
                <span className="font-semibold text-[#5eead4] tabular-nums">{transferPercent}%</span>
              </div>
              <ProgressBar percent={transferPercent} tone="accent" />
            </div>

            {/* 5 Automation Switches */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                { key: 'syncEnabled' as const, label: 'Sync', tip: 'Automatically sync queued media to Pixel' },
                { key: 'autoClean' as const, label: 'Clean', tip: 'Automatically free space after verified upload' },
                { key: 'autoStage' as const, label: 'Stage', tip: 'Automatically stage new photos for upload' },
                { key: 'autoHeal' as const, label: 'Heal', tip: 'Automatically run ADB reconnect and recovery' },
                { key: 'chargingOnly' as const, label: 'Charging', tip: 'Only transfer while Pixel is plugged in' },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                >
                  <span className="text-base font-medium text-white">{item.label}</span>
                  <Switch
                    checked={Boolean(pixelBridge.toggles?.[item.key])}
                    onChange={(v) => void handlePixelToggle(item.key, v)}
                    title={item.tip}
                  />
                </div>
              ))}
            </div>

            {/* Heal Diagnostics Output */}
            {pixelHealLogs.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[#0b0d10] border border-white/[0.07] space-y-2">
                {pixelHealLogs.map((l, idx) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge tone={l.status === 'ok' ? 'ok' : l.status === 'warn' ? 'warn' : 'danger'}>
                      {l.step}
                    </Badge>
                    <span className="text-[#cbd4e1]">{l.detail}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Discovered Pixel Devices */}
        {discoveredPixels.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold text-[#cbd4e1]">Discovered</span>
              <Badge tone="info">{discoveredPixels.length}</Badge>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {discoveredPixels.map((dev) => (
                <div
                  key={`${dev.ip}:${dev.port}`}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-white truncate">{dev.model}</span>
                      <Badge tone={dev.adbActive ? 'ok' : 'warn'}>
                        {dev.ip}:{dev.port}
                      </Badge>
                      {dev.unlimitedTier !== 'none' && (
                        <Badge tone="accent">
                          {dev.unlimitedTier === 'original_quality' ? 'Original' : 'Saver'}
                        </Badge>
                      )}
                    </div>
                    {dev.note && (
                      <div className="text-sm text-[#7f8ba0] truncate">{dev.note}</div>
                    )}
                  </div>
                  <IconButton
                    icon={<Link2 />}
                    title={`Pair ${dev.model} (${dev.ip})`}
                    variant="primary"
                    size="sm"
                    loading={pairingIp === dev.ip}
                    onClick={() => void handlePixelPairDiscovered(dev)}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* ── Card 4: General Settings (TMDB + Streaming Regions) ── */}
      <Card padding="lg" className="space-y-6">
        {/* TMDB API Key */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-6 h-6 text-[#14b8a6]" />
              <h2 className="text-xl font-semibold text-white">TMDB</h2>
              <Badge tone={savedTmdbKey ? 'ok' : 'neutral'}>
                {savedTmdbKey ? 'Active' : 'Default'}
              </Badge>
            </div>
            {!editingTmdb && (
              <IconButton
                icon={<Pencil />}
                title="Edit TMDB API Key"
                size="sm"
                onClick={() => {
                  setTmdbDraft(savedTmdbKey);
                  setEditingTmdb(true);
                }}
              />
            )}
          </div>

          {editingTmdb ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={tmdbDraft}
                onChange={(e) => setTmdbDraft(e.target.value)}
                placeholder="TMDB v3 API Key"
                className="flex-1 min-w-[220px] h-11 px-3.5 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base font-mono text-[#f4f6f9] placeholder:text-[#7f8ba0] focus:border-[#14b8a6] focus:outline-none"
              />
              <IconButton
                icon={<Save />}
                title="Save TMDB API Key"
                variant="primary"
                loading={savingTmdb}
                onClick={() => void handleSaveTmdb()}
              />
              <IconButton
                icon={<X />}
                title="Cancel"
                onClick={() => {
                  setEditingTmdb(false);
                  setTmdbDraft(savedTmdbKey);
                }}
              />
            </div>
          ) : (
            <div className="px-4 py-3 rounded-xl bg-[#0d1016] border border-white/[0.07] text-base font-mono text-[#cbd4e1]">
              {maskedTmdb || '—'}
            </div>
          )}
        </div>

        {/* Streaming Availability Regions Shortlist */}
        <div className="pt-5 border-t border-white/[0.07] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Globe className="w-6 h-6 text-[#14b8a6]" />
              <h2 className="text-xl font-semibold text-white">Regions</h2>
              <Badge tone="accent">{streamingShortlist.length}</Badge>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {STREAMING_COUNTRIES.map((c) => {
              const rank = streamingShortlist.indexOf(c.code);
              const selected = rank >= 0;
              return (
                <button
                  key={c.code}
                  type="button"
                  title={`${selected ? 'Remove' : 'Add'} ${c.name} (${c.code})`}
                  onClick={() => void handleToggleCountry(c.code, c.name)}
                  className={`inline-flex items-center gap-2 h-11 px-3.5 rounded-xl border text-sm sm:text-base font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-[#f4f6f9]'
                      : 'bg-[#0d1016] border-white/[0.07] text-[#aeb8c9] hover:border-white/[0.16] hover:text-white'
                  }`}
                >
                  <span className="text-lg leading-none">{c.flag}</span>
                  <span>{c.name}</span>
                  {selected && (
                    <span className="min-w-6 h-6 px-1.5 rounded-md bg-[#14b8a6] text-[#071312] text-sm font-bold tabular-nums inline-flex items-center justify-center">
                      {rank + 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Dialogs */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteInstance}
        title="Delete"
        message={deleteTarget ? deleteTarget.name : ''}
        variant="danger"
        confirmTitle="Delete instance"
        loading={deletingInst}
      />

      <ConfirmDialog
        open={pixelUnpairOpen}
        onClose={() => setPixelUnpairOpen(false)}
        onConfirm={handlePixelUnpair}
        title="Unpair"
        message={pixelBridge?.node?.model || 'Pixel'}
        variant="danger"
        confirmTitle="Unpair Pixel node"
        loading={pixelUnpairing}
      />

      <PixelSetupDialog
        open={pixelSetupOpen}
        onClose={() => setPixelSetupOpen(false)}
        targetIp={pixelTargetIp}
        onSuccess={() => void fetchPixelBridge()}
      />
    </div>
  );
}
