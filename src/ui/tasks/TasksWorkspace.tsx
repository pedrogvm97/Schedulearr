'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  ArrowUpToLine,
  Battery,
  BatteryCharging,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Cpu,
  ExternalLink,
  Film,
  Globe,
  HardDrive,
  Headphones,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Loader2,
  Mic,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  Shuffle,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Subtitles,
  Terminal,
  Trash2,
  Upload,
  Video,
  Wand2,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  IconButton,
  TextButton,
  Modal,
  Switch,
  Select,
  TextField,
  SearchBar,
  Card,
  Badge,
  ProgressBar,
  PageHeader,
  EmptyState,
  MediaThumb,
  Popover,
  MenuSection,
} from '@/ui/primitives';
import { UnifiedCleanerDialog } from '@/ui/shared';
import {
  formatBytes,
  formatClock,
  formatDurationHuman,
  formatRelative,
  formatSpeed,
  proxyImageUrl,
  safeDate,
  cn,
} from '@/ui/utils/format';
import { parseBookMeta, canonicalizeAuthor } from '@/ui/utils/bookMeta';

type TaskTab = 'audiobooks' | 'tv_movies' | 'music' | 'photos' | 'system';
type OverviewMetricMode = 'duration' | 'units';
type PhotoStatusFilter = 'all' | 'queued' | 'transferred' | 'uploaded' | 'cleaned';
type LogLevelFilter = 'all' | 'info' | 'warn' | 'error';
type LogScopeFilter = 'all' | 'stt' | 'scheduler' | 'pixel' | 'streamguard' | 'dvr' | 'media' | 'system';

const VALID_TABS: TaskTab[] = ['audiobooks', 'tv_movies', 'music', 'photos', 'system'];
const TASK_TAB_LABELS: Record<TaskTab, string> = {
  audiobooks: 'Books',
  tv_movies: 'Video',
  music: 'Music',
  photos: 'Photos',
  system: 'System',
};
const ARR_INTERVAL_PRESETS = [15, 30, 60, 120, 360, 720];
const ARR_BATCH_PRESETS = [1, 5, 10, 20, 50];
const CAL_INTERVAL_PRESETS = [5, 10, 15, 30, 60, 120];

interface FailedTaskItem {
  id: string;
  category: string;
  title: string;
  item: string;
  stage: string;
  error: string;
  bookKey?: string;
  chapterKey?: string;
}

interface PhoneBackupItem {
  id: string;
  assetId: string;
  filename: string;
  mediaType: 'photo' | 'video';
  sizeBytes: number;
  status: 'queued' | 'staging' | 'transferred' | 'uploaded' | 'cleaned';
  sourceUrl?: string;
  thumbnailUrl?: string;
  targetPath: string;
  stagedAt: string;
  transferredAt?: string;
  uploadedAt?: string;
  cleanedAt?: string;
  speedBps?: number;
  error?: string;
}

interface SystemLogEntry {
  id: string;
  timestamp: string;
  category: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

/**
 * Isolated 1-second live countdown to avoid re-rendering TasksWorkspace every second.
 */
function CountdownText({
  target,
  fallback = '—',
  className,
}: {
  target: string | number | null | undefined;
  fallback?: string;
  className?: string;
}) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const targetDate = useMemo(() => safeDate(target), [target]);
  const targetMs = targetDate ? targetDate.getTime() : null;

  useEffect(() => {
    if (!targetMs) return;
    setNowMs(Date.now());
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [targetMs]);

  if (!targetMs) {
    return <span className={cn('tabular-nums', className)}>{fallback}</span>;
  }

  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  if (diffSec <= 0) {
    return <span className={cn('tabular-nums text-[#5eead4]', className)}>Now</span>;
  }
  if (diffSec < 3600) {
    return <span className={cn('tabular-nums', className)}>{formatClock(diffSec)}</span>;
  }
  return <span className={cn('tabular-nums', className)}>{formatDurationHuman(diffSec)}</span>;
}

function classifyLogScope(entry: SystemLogEntry): Exclude<LogScopeFilter, 'all'> {
  const hay = `${entry.category || ''} ${entry.message || ''}`.toLowerCase();
  if (/stream.?guard|plex.*stream|throttl/.test(hay)) return 'streamguard';
  if (/pixel|phone|immich|google\s*photos|adb|backup/.test(hay)) return 'pixel';
  if (/dvr|epg|iptv|live\s*tv|recording/.test(hay)) return 'dvr';
  if (/stt|whisper|transcrib|audiobook|studio|scene|voice|illustrat/.test(hay)) return 'stt';
  if (/schedul|batch|calendar|cleanup|autoclean|qbit/.test(hay)) return 'scheduler';
  if (/radarr|sonarr|lidarr|media|music|theater|download|transfer/.test(hay)) return 'media';
  return 'system';
}

function resolveImmichAssetUrl(item: PhoneBackupItem, original: boolean): string {
  const assetId = item.assetId || String(item.id || '').replace(/^pb-/, '');
  if (original) {
    if (item.sourceUrl && item.sourceUrl.includes('/api/theater/photos/immich/asset')) {
      return item.sourceUrl;
    }
    return `/api/theater/photos/immich/asset?id=${encodeURIComponent(assetId)}&size=original`;
  }
  if (item.thumbnailUrl && item.thumbnailUrl.includes('/api/theater/photos/immich/asset')) {
    return item.thumbnailUrl;
  }
  return `/api/theater/photos/immich/asset?id=${encodeURIComponent(assetId)}&size=preview`;
}

function formatIntervalLabel(minutes: number): string {
  if (minutes >= 60 && minutes % 60 === 0) return `${minutes / 60}h`;
  return `${minutes}m`;
}

function taskMetricTone(key: string): 'accent' | 'info' | 'warn' | 'ok' {
  switch (key) {
    case 'stt':
      return 'accent';
    case 'art':
      return 'info';
    case 'scening':
      return 'warn';
    case 'voice':
      return 'ok';
    default:
      return 'info';
  }
}

function photoStatusTone(status: string): 'neutral' | 'info' | 'warn' | 'ok' | 'accent' {
  switch (status) {
    case 'staging':
      return 'warn';
    case 'transferred':
      return 'info';
    case 'uploaded':
      return 'accent';
    case 'cleaned':
      return 'ok';
    default:
      return 'neutral';
  }
}

function photoStatusLabel(status: string): string {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'staging':
      return 'Staging';
    case 'transferred':
      return 'Phone';
    case 'uploaded':
      return 'Uploaded';
    case 'cleaned':
      return 'Cleaned';
    default:
      return status || 'Queued';
  }
}

export function TasksWorkspace() {
  const searchParams = useSearchParams();

  const initialTab = useMemo<TaskTab>(() => {
    const q = searchParams.get('tab') as TaskTab | null;
    return q && VALID_TABS.includes(q) ? q : 'audiobooks';
  }, [searchParams]);

  const [activeTab, setActiveTab] = useState<TaskTab>(initialTab);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [busyMap, setBusyMap] = useState<Record<string, boolean>>({});

  // Overview Command Deck
  const [overviewOpen, setOverviewOpen] = useState<boolean>(true);
  const [metricMode, setMetricMode] = useState<OverviewMetricMode>('duration');

  // Audiobooks tab state
  const [selectedAddBook, setSelectedAddBook] = useState<string>('');

  // Movie Subtitles (FlashSubs) tab state
  const [subView, setSubView] = useState<'queue' | 'generated' | 'logs'>('queue');
  const [subSearch, setSubSearch] = useState<string>('');
  const [subBrandDraft, setSubBrandDraft] = useState<string>('');

  // Photos tab state
  const [photoSearch, setPhotoSearch] = useState<string>('');
  const [photoStatus, setPhotoStatus] = useState<PhotoStatusFilter>('all');
  const [lightboxItem, setLightboxItem] = useState<PhoneBackupItem | null>(null);

  // System logs tab state
  const [logSearch, setLogSearch] = useState<string>('');
  const [logLevel, setLogLevel] = useState<LogLevelFilter>('all');
  const [logScope, setLogScope] = useState<LogScopeFilter>('all');

  // Modals
  const [errorsModalOpen, setErrorsModalOpen] = useState<boolean>(false);
  const [cleanerOpen, setCleanerOpen] = useState<boolean>(false);

  const inFlightRef = useRef<boolean>(false);

  // Sync tab with URL changes (driven by left nested navigation)
  useEffect(() => {
    const q = searchParams.get('tab') as TaskTab | null;
    const next: TaskTab = q && VALID_TABS.includes(q) ? q : 'audiobooks';
    setActiveTab(next);
  }, [searchParams]);

  const fetchTasks = useCallback(async (manual = false) => {
    if (inFlightRef.current && !manual) return;
    inFlightRef.current = true;
    if (manual) setRefreshing(true);
    try {
      const res = await fetch('/api/tasks', { cache: 'no-store' });
      const json = await res.json().catch(() => ({} as any));
      if (!res.ok || json?.ok === false) {
        if (manual) toast.error(json?.error || 'Failed to refresh tasks');
        return;
      }
      setData(json);
    } catch {
      if (manual) toast.error('Failed to connect to tasks API');
    } finally {
      inFlightRef.current = false;
      setLoading(false);
      if (manual) setRefreshing(false);
    }
  }, []);

  // Poll every 3000ms ONLY while document is visible
  useEffect(() => {
    void fetchTasks(false);

    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void fetchTasks(false);
      }
    };

    const interval = setInterval(tick, 3000);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        void fetchTasks(false);
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [fetchTasks]);

  // Keep selectedAddBook valid against availableBooks
  const availableBooks: any[] = data?.audiobookStudio?.availableBooks || [];
  useEffect(() => {
    if (availableBooks.length === 0) {
      if (selectedAddBook) setSelectedAddBook('');
      return;
    }
    if (!selectedAddBook || !availableBooks.some((b) => b.book_key === selectedAddBook)) {
      setSelectedAddBook(availableBooks[0].book_key);
    }
  }, [availableBooks, selectedAddBook]);

  // Unified POST helper that ALWAYS toasts BOTH json.message AND json.error
  const postTaskAction = useCallback(
    async (payload: Record<string, any>, busyKey?: string) => {
      if (busyKey) setBusyMap((m) => ({ ...m, [busyKey]: true }));
      try {
        const res = await fetch('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = await res.json().catch(() => ({} as any));

        if (!res.ok || json?.ok === false || json?.success === false) {
          if (json?.error) toast.error(String(json.error));
          if (json?.message && json.message !== json.error) toast.error(String(json.message));
          if (!json?.error && !json?.message) toast.error('Action failed');
          return json;
        }

        if (json?.error) toast.error(String(json.error));
        if (json?.message) toast.success(String(json.message));
        await fetchTasks(false);
        return json;
      } catch (err: any) {
        toast.error(err?.message || 'Request failed');
        return null;
      } finally {
        if (busyKey) setBusyMap((m) => ({ ...m, [busyKey]: false }));
      }
    },
    [fetchTasks]
  );

  // Derived data
  const activeCount = Number(data?.activeCount ?? 0);
  const queuedCount = Number(data?.queuedCount ?? 0);
  const failedItems: FailedTaskItem[] = Array.isArray(data?.failedItems) ? data.failedItems : [];
  const processingSummary = data?.libraryProcessingSummary || data?.processingSummary || null;
  const workloadTasks: any[] = Array.isArray(processingSummary?.tasks) ? processingSummary.tasks : [];

  const studio = data?.audiobookStudio || {};
  const studioConfig = studio.config || {};
  const studioStatus = studio.status || {};
  const studioTotals = studio.totals || {};
  const studioQueueBreakdown = studio.queueBreakdown || {};
  const queuedBooks: any[] = Array.isArray(studio.queuedBooks) ? studio.queuedBooks : [];
  const aiPaused = Boolean(studioConfig.aiPaused || !studioConfig.enabled);

  const arr = data?.arrScheduler || {};
  const cal = data?.calendarSync || {};
  const epgSchedules: any[] = Array.isArray(data?.epgSchedules) ? data.epgSchedules : [];
  const activeDvr: any[] = Array.isArray(data?.dvr?.active) ? data.dvr.active : [];
  const scheduledDvr: any[] = Array.isArray(data?.dvr?.scheduled) ? data.dvr.scheduled : [];
  const videoSubs = data?.videoSubtitles || null;
  const subQueue: any[] = Array.isArray(videoSubs?.queue) ? videoSubs.queue : [];
  const subGenerated: any[] = Array.isArray(videoSubs?.subtitles) ? videoSubs.subtitles : [];
  const subHistory: any[] = Array.isArray(videoSubs?.history) ? videoSubs.history : [];
  const subTargetLangs: string[] = Array.isArray(videoSubs?.targetLanguages) ? videoSubs.targetLanguages : ['pt', 'en'];
  const subSupportedLangs: any[] =
    Array.isArray(videoSubs?.supportedLanguages) && videoSubs.supportedLanguages.length > 0
      ? videoSubs.supportedLanguages
      : [
          { code: 'pt', name: 'Portuguese' },
          { code: 'pt-br', name: 'Portuguese (Brazil)' },
          { code: 'en', name: 'English' },
          { code: 'es', name: 'Spanish' },
          { code: 'fr', name: 'French' },
          { code: 'de', name: 'German' },
          { code: 'it', name: 'Italian' },
          { code: 'nl', name: 'Dutch' },
          { code: 'pl', name: 'Polish' },
          { code: 'ja', name: 'Japanese' },
          { code: 'ko', name: 'Korean' },
          { code: 'zh', name: 'Chinese' },
          { code: 'ru', name: 'Russian' },
          { code: 'sv', name: 'Swedish' },
          { code: 'tr', name: 'Turkish' },
          { code: 'ar', name: 'Arabic' },
        ];
  const subModels: any[] =
    Array.isArray(videoSubs?.models) && videoSubs.models.length > 0
      ? videoSubs.models
      : [
          { id: 'medium-q5_0', label: 'Medium Q5 (Recommended)', sizeMb: 539 },
          { id: 'large-v3-turbo-q5_0', label: 'Large-v3 Turbo Q5 (Max Quality)', sizeMb: 574 },
          { id: 'small', label: 'Small (Balanced)', sizeMb: 466 },
          { id: 'base', label: 'Base (Fast)', sizeMb: 142 },
          { id: 'tiny', label: 'Tiny (Fastest)', sizeMb: 75 },
        ];
  const subLibraries: any[] = Array.isArray(videoSubs?.libraries) ? videoSubs.libraries : [];
  const subActiveJob = videoSubs?.cpu?.currentJob || null;

  useEffect(() => {
    if (videoSubs?.brandLabel && !subBrandDraft) {
      setSubBrandDraft(videoSubs.brandLabel);
    }
  }, [videoSubs?.brandLabel, subBrandDraft]);

  const filteredSubQueue = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    if (!q) return subQueue;
    return subQueue.filter((item) =>
      `${item.mediaTitle || ''} ${item.libraryName || ''} ${(item.detectedSubLanguages || []).join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [subQueue, subSearch]);

  const filteredSubGenerated = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    if (!q) return subGenerated;
    return subGenerated.filter((s) =>
      `${s.media_title || ''} ${s.language_name || ''} ${s.language || ''} ${s.sub_path || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [subGenerated, subSearch]);

  const activeTransfers: any[] = Array.isArray(data?.transfers?.active) ? data.transfers.active : [];
  const recentTransfers: any[] = Array.isArray(data?.transfers?.recent) ? data.transfers.recent : [];

  const streamGuard = data?.streamGuard || null;
  const phoneBackup = data?.phoneBackupSuite || null;
  const phoneItems: PhoneBackupItem[] = Array.isArray(phoneBackup?.items) ? phoneBackup.items : [];
  const systemLogs: SystemLogEntry[] = Array.isArray(data?.recentSystemLogs) ? data.recentSystemLogs : [];

  // Overview workload max duration for relative bars
  const maxTaskDurationMs = useMemo(() => {
    return workloadTasks.reduce((max, t) => Math.max(max, Number(t.durationMs || 0)), 0);
  }, [workloadTasks]);

  // Phone backup real byte calculations + proportional lifecycle breakdown
  const photoMetrics = useMemo(() => {
    let stagedCount = 0;
    let stagedBytes = 0;
    let phoneCount = 0;
    let phoneBytes = 0;
    let uploadedOnlyCount = 0;
    let uploadedTotalCount = 0;
    let uploadedBytes = 0;
    let cleanedCount = 0;
    let cleanedBytes = 0;

    for (const item of phoneItems) {
      const sz = Number(item.sizeBytes || 0);
      if (item.status === 'queued' || item.status === 'staging') {
        stagedCount += 1;
        stagedBytes += sz;
      } else if (item.status === 'transferred') {
        phoneCount += 1;
        phoneBytes += sz;
      } else if (item.status === 'uploaded') {
        uploadedTotalCount += 1;
        uploadedBytes += sz;
        if (item.cleanedAt) {
          cleanedCount += 1;
          cleanedBytes += sz;
        } else {
          uploadedOnlyCount += 1;
        }
      } else if (item.status === 'cleaned') {
        uploadedTotalCount += 1;
        uploadedBytes += sz;
        cleanedCount += 1;
        cleanedBytes += sz;
      }
    }

    const total = phoneItems.length;
    const denom = Math.max(1, total);
    const cleanedPct = total > 0 ? (cleanedCount / denom) * 100 : 0;
    const uploadedOnlyPct = total > 0 ? (uploadedOnlyCount / denom) * 100 : 0;
    const phonePct = total > 0 ? (phoneCount / denom) * 100 : 0;
    const stagedPct = total > 0 ? (stagedCount / denom) * 100 : 0;

    const weightedProgress =
      total > 0
        ? Math.min(
            100,
            Math.round(
              ((cleanedCount * 1 + uploadedOnlyCount * 0.78 + phoneCount * 0.45 + stagedCount * 0.1) /
                denom) *
                100
            )
          )
        : 0;

    return {
      total,
      stagedCount,
      stagedBytes,
      phoneCount,
      phoneBytes,
      uploadedTotalCount,
      uploadedBytes,
      cleanedCount,
      cleanedBytes,
      cleanedPct,
      uploadedOnlyPct,
      phonePct,
      stagedPct,
      weightedProgress,
    };
  }, [phoneItems]);

  // Filtered photo ledger items
  const filteredPhotoItems = useMemo(() => {
    const q = photoSearch.trim().toLowerCase();
    return phoneItems.filter((item) => {
      if (photoStatus === 'queued' && item.status !== 'queued' && item.status !== 'staging') {
        return false;
      }
      if (photoStatus === 'transferred' && item.status !== 'transferred') return false;
      if (photoStatus === 'uploaded' && item.status !== 'uploaded') return false;
      if (photoStatus === 'cleaned' && item.status !== 'cleaned' && !(item.status === 'uploaded' && item.cleanedAt)) {
        return false;
      }
      if (q) {
        const hay = `${item.filename || ''} ${item.targetPath || ''} ${item.error || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [phoneItems, photoStatus, photoSearch]);

  // Filtered & consecutive-deduplicated system logs (with stable keys — NO Math.random!)
  const collapsedLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    const filtered = systemLogs.filter((entry) => {
      if (logLevel !== 'all' && entry.level !== logLevel) return false;
      if (logScope !== 'all' && classifyLogScope(entry) !== logScope) return false;
      if (q) {
        const hay = `${entry.category || ''} ${entry.message || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const grouped: Array<{ key: string; entry: SystemLogEntry; count: number }> = [];
    for (let i = 0; i < filtered.length; i++) {
      const cur = filtered[i];
      const prev = grouped[grouped.length - 1];
      if (
        prev &&
        prev.entry.level === cur.level &&
        prev.entry.category === cur.category &&
        prev.entry.message === cur.message
      ) {
        prev.count += 1;
      } else {
        grouped.push({
          key: cur.id || `${cur.timestamp}-${cur.category}-${i}`,
          entry: cur,
          count: 1,
        });
      }
    }
    return grouped;
  }, [systemLogs, logLevel, logScope, logSearch]);

  // Build select options preserving any custom server value
  const arrIntervalOptions = useMemo(() => {
    const vals = new Set(ARR_INTERVAL_PRESETS);
    if (typeof arr.interval === 'number' && arr.interval > 0) vals.add(arr.interval);
    return Array.from(vals)
      .sort((a, b) => a - b)
      .map((m) => ({ value: String(m), label: formatIntervalLabel(m) }));
  }, [arr.interval]);

  const arrBatchOptions = useMemo(() => {
    const vals = new Set(ARR_BATCH_PRESETS);
    if (typeof arr.batchSize === 'number' && arr.batchSize > 0) vals.add(arr.batchSize);
    return Array.from(vals)
      .sort((a, b) => a - b)
      .map((n) => ({ value: String(n), label: String(n) }));
  }, [arr.batchSize]);

  const calIntervalOptions = useMemo(() => {
    const vals = new Set(CAL_INTERVAL_PRESETS);
    if (typeof cal.intervalMin === 'number' && cal.intervalMin > 0) vals.add(cal.intervalMin);
    return Array.from(vals)
      .sort((a, b) => a - b)
      .map((m) => ({ value: String(m), label: formatIntervalLabel(m) }));
  }, [cal.intervalMin]);

  const isLocalActive =
    Boolean(studioStatus.isRunning) &&
    (studioStatus.activeTask === 'transcribing' || studioStatus.activeTask === 'enhancing');
  const isCloudActive =
    Boolean(studioStatus.isRunning) &&
    (studioStatus.activeTask === 'llm_scene_analysis' ||
      studioStatus.activeTask === 'illustrating' ||
      studioStatus.activeTask === 'cover_art');

  const sttTotals = studioTotals.transcriptions || { done: 0, total: 0, pending: 0, failed: 0 };
  const voiceTotals = studioTotals.voices || { done: 0, total: 0, pending: 0, failed: 0 };
  const sceneTotals = studioTotals.llmScenes || {
    doneChapters: 0,
    totalChapters: 0,
    detectedScenes: 0,
    pendingChapters: 0,
  };
  const artTotals = studioTotals.art || {
    doneChapters: 0,
    totalChapters: 0,
    keptScenes: 0,
    pendingChapters: 0,
    failedChapters: 0,
  };

  const quotaUsed = Number(studioConfig.imagesGeneratedToday ?? 0);
  const quotaMax = Math.max(1, Number(studioConfig.dailyImageQuota ?? 30));
  const quotaPct = Math.min(100, Math.round((quotaUsed / quotaMax) * 100));

  const validApiKeysCount = Array.isArray(studioConfig.apiKeys)
    ? studioConfig.apiKeys.filter((k: any) => k.status === 'valid').length
    : 0;

  return (
    <div className="space-y-5 min-w-0">
      {/* Top PageHeader */}
      <PageHeader
        title="Tasks"
        subtitle={TASK_TAB_LABELS[activeTab]}
        actions={
          <div className="flex items-center gap-1.5">
            <div className="hidden sm:flex items-center gap-3 mr-2 text-sm tabular-nums text-[#8794a8]">
              <span className="inline-flex items-center gap-1.5" title="Active tasks">
                <span className={cn('w-2 h-2 rounded-full', activeCount > 0 ? 'bg-[#14b8a6]' : 'bg-[#4f596b]')} />
                <span className="text-white font-medium">{activeCount}</span>
              </span>
              <span className="inline-flex items-center gap-1.5" title="Queued tasks">
                <Layers className="w-4 h-4 text-[#657185]" />
                <span>{queuedCount}</span>
              </span>
              {failedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setErrorsModalOpen(true)}
                  title="Open Error Diagnostics"
                  className="inline-flex items-center gap-1.5 text-[#fca5a5] hover:text-white cursor-pointer"
                >
                  <AlertTriangle className="w-4 h-4" />
                  <span>{failedItems.length}</span>
                </button>
              )}
            </div>
            <IconButton
              size="sm"
              icon={aiPaused ? <Play /> : <Pause />}
              variant={aiPaused ? 'warning' : 'ghost'}
              title={aiPaused ? 'Resume all AI tasks' : 'Pause all AI tasks'}
              loading={Boolean(busyMap.globalAiPause)}
              onClick={() =>
                void postTaskAction({ action: 'set_ai_paused', paused: !aiPaused }, 'globalAiPause')
              }
            />
            <IconButton
              size="sm"
              icon={<Trash2 />}
              variant="ghost"
              title="Clean generated AI assets"
              onClick={() => setCleanerOpen(true)}
            />
            <IconButton
              size="sm"
              icon={<RefreshCw />}
              variant="ghost"
              title="Refresh tasks telemetry"
              loading={refreshing}
              onClick={() => void fetchTasks(true)}
            />
          </div>
        }
      />

      {/* Conditional Stream Guard Active Banner */}
      {streamGuard?.isThrottled && (
        <div className="rounded-xl bg-[#f59e0b]/10 border border-[#f59e0b]/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-[#f59e0b] shrink-0" />
              <span className="text-base font-semibold text-[#fcd34d]">Stream Guard</span>
              <Badge dot tone="warn">Throttled</Badge>
              {Array.isArray(streamGuard.pausedTorrentHashes) &&
                streamGuard.pausedTorrentHashes.length > 0 && (
                  <Badge tone="warn" title="Paused qBittorrent downloads">
                    {streamGuard.pausedTorrentHashes.length} paused
                  </Badge>
                )}
            </div>
            {Array.isArray(streamGuard.activeStreams) && streamGuard.activeStreams.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {streamGuard.activeStreams.map((s: any, idx: number) => (
                  <span
                    key={s.id || `${s.title}-${idx}`}
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#090a0d]/80 border border-white/[0.08] text-sm text-[#f2f4f8]"
                  >
                    <span className="font-medium truncate max-w-[200px]">{s.title}</span>
                    <span className="text-[#8794a8]">{s.user}</span>
                    <span className="tabular-nums text-[#fcd34d]">{s.bandwidthMbps} Mbps</span>
                    {s.isTranscoding && <Badge dot tone="warn">Transcode</Badge>}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="shrink-0">
            <TextButton
              size="sm"
              variant="warning"
              title="Override Stream Guard and disable throttling"
              disabled={Boolean(busyMap.streamGuardOverride)}
              onClick={() =>
                void postTaskAction(
                  { action: 'update_stream_guard', settings: { enabled: false } },
                  'streamGuardOverride'
                )
              }
            >
              Override
            </TextButton>
          </div>
        </div>
      )}

      {/* Collapsible Overview Strip (Flat hairline-divided surface — zero nested boxes) */}
      <div className="rounded-xl bg-[#11141a] border border-white/[0.07] overflow-hidden">
        <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-white/[0.06]">
          <div className="flex items-center gap-2.5">
            <span className="text-base font-semibold text-white">Overview</span>
            <span className="text-sm font-medium tabular-nums text-[#5eead4]">
              {processingSummary?.totalPercent ?? 0}%
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {overviewOpen && (
              <div className="inline-flex items-center rounded-lg bg-white/[0.03] p-0.5">
                <button
                  type="button"
                  onClick={() => setMetricMode('duration')}
                  className={cn(
                    'h-8 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer',
                    metricMode === 'duration' ? 'bg-white/[0.1] text-white' : 'text-[#8794a8] hover:text-white'
                  )}
                >
                  Duration
                </button>
                <button
                  type="button"
                  onClick={() => setMetricMode('units')}
                  className={cn(
                    'h-8 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer',
                    metricMode === 'units' ? 'bg-white/[0.1] text-white' : 'text-[#8794a8] hover:text-white'
                  )}
                >
                  Units
                </button>
              </div>
            )}
            <IconButton
              size="sm"
              variant="ghost"
              icon={overviewOpen ? <ChevronUp /> : <ChevronDown />}
              title={overviewOpen ? 'Collapse overview' : 'Expand overview'}
              onClick={() => setOverviewOpen((v) => !v)}
            />
          </div>
        </div>

        {overviewOpen && (
          <div>
            {/* 4 KPIs in ONE flat hairline-divided strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06] border-b border-white/[0.06]">
              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2 text-sm text-[#8794a8]">
                  <span>Progress</span>
                  <span className="tabular-nums text-[#9aa6b8]">
                    {processingSummary?.totalDone ?? 0}/{processingSummary?.totalUnits ?? 0}
                  </span>
                </div>
                <div className="text-2xl font-semibold tabular-nums text-white">
                  {processingSummary?.totalPercent ?? 0}%
                </div>
                <ProgressBar percent={processingSummary?.totalPercent ?? 0} tone="accent" height="sm" />
              </div>

              <div className="p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-sm text-[#8794a8]">
                  <span>Queue</span>
                  <span className="tabular-nums text-[#9aa6b8]">{activeCount} active</span>
                </div>
                <div className="text-2xl font-semibold tabular-nums text-white">{queuedCount}</div>
              </div>

              <div className="p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-sm text-[#8794a8]">
                  <span>Time</span>
                  {processingSummary?.longestTaskLabel && (
                    <span className="text-xs text-[#657185] truncate">{processingSummary.longestTaskLabel}</span>
                  )}
                </div>
                <div className="text-2xl font-semibold tabular-nums text-white">
                  {processingSummary?.totalDurationFormatted || '0s'}
                </div>
              </div>

              {/* Errors KPI: single source of truth = failedItems.length */}
              <button
                type="button"
                title="Open Error Diagnostics"
                onClick={() => setErrorsModalOpen(true)}
                className="text-left p-4 hover:bg-white/[0.03] transition-colors cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-sm text-[#8794a8]">
                  <span>Errors</span>
                  {failedItems.length > 0 ? (
                    <span className="w-2 h-2 rounded-full bg-[#ef4444]" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-[#22c55e]" />
                  )}
                </div>
                <div
                  className={cn(
                    'text-2xl font-semibold tabular-nums',
                    failedItems.length > 0 ? 'text-[#fca5a5]' : 'text-white'
                  )}
                >
                  {failedItems.length}
                </div>
              </button>
            </div>

            {/* Workload Breakdown (flat hairline rows) */}
            {workloadTasks.length > 0 && (
              <div className="divide-y divide-white/[0.06]">
                {workloadTasks.map((t) => {
                  const barPct =
                    metricMode === 'duration'
                      ? maxTaskDurationMs > 0
                        ? Math.round((Number(t.durationMs || 0) / maxTaskDurationMs) * 100)
                        : 0
                      : Number(t.percent || 0);

                  return (
                    <div key={t.key} className="px-4 py-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-medium text-white">{t.label}</span>
                          {t.isLongest && metricMode === 'duration' && (
                            <Badge dot tone="warn">Peak</Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-sm tabular-nums">
                          <span className="text-[#8794a8]">
                            {t.done}/{t.total}
                          </span>
                          <span className="font-medium text-white">
                            {metricMode === 'duration' ? t.durationFormatted : `${t.percent}%`}
                          </span>
                        </div>
                      </div>

                      <ProgressBar
                        percent={barPct}
                        tone={t.isLongest && metricMode === 'duration' ? 'warn' : taskMetricTone(t.key)}
                        height="sm"
                      />

                      {(t.key === 'stt' || t.isCrossLibrary) &&
                        Array.isArray(t.breakdown) &&
                        t.breakdown.length > 0 && (
                          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 text-xs text-[#7b879c]">
                            {t.breakdown.map((b: any) => (
                              <span
                                key={b.id}
                                className="tabular-nums"
                                title={`${b.label}: ${b.done}/${b.total} ${b.unit} (${formatDurationHuman(
                                  Math.round((b.durationMs || 0) / 1000)
                                )})`}
                              >
                                {b.label} <span className="text-[#cbd4e1]">{b.done}/{b.total}</span>
                              </span>
                            ))}
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Initial Loading State */}
      {loading && !data ? (
        <Card className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
        </Card>
      ) : (
        <>
          {/* ── TAB 1: AUDIOBOOKS ── */}
          {activeTab === 'audiobooks' && (
            <div className="space-y-5">
              {/* Dual Pipeline Panels */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Local CPU Pipeline */}
                <div className="rounded-xl bg-[#11141a] border border-white/[0.07] overflow-hidden flex flex-col">
                  <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <Cpu className="w-5 h-5 text-[#14b8a6] shrink-0" />
                      <span className="text-base font-semibold text-white">Local</span>
                      <Badge dot tone={isLocalActive ? 'accent' : aiPaused ? 'warn' : 'neutral'}>
                        {isLocalActive ? 'Running' : aiPaused ? 'Paused' : 'Idle'}
                      </Badge>
                      {studioConfig.sttEngine && (
                        <span className="text-xs text-[#657185] truncate">{studioConfig.sttEngine}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <IconButton
                        size="sm"
                        variant="ghost"
                        icon={<Play />}
                        title="Run Local CPU pipeline (Audio to Text & Voice)"
                        loading={Boolean(busyMap.runLocal)}
                        onClick={() =>
                          void postTaskAction(
                            { action: 'trigger_audiobook_worker', target: 'local' },
                            'runLocal'
                          )
                        }
                      />
                      <IconButton
                        size="sm"
                        icon={aiPaused ? <Play /> : <Pause />}
                        variant={aiPaused ? 'warning' : 'ghost'}
                        title={aiPaused ? 'Resume audiobook worker' : 'Pause audiobook worker'}
                        loading={Boolean(busyMap.toggleWorkerLocal)}
                        onClick={() =>
                          void postTaskAction(
                            { action: 'toggle_audiobook_worker', enabled: aiPaused },
                            'toggleWorkerLocal'
                          )
                        }
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-white/[0.06] flex-1">
                    {/* Audio -> Text */}
                    <div className="px-4 py-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-white">
                          <Mic className="w-4 h-4 text-[#14b8a6]" />
                          <span>Text</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm tabular-nums">
                          <span className="text-white font-medium">{sttTotals.done}/{sttTotals.total}</span>
                          {sttTotals.failed > 0 && <Badge tone="danger">{sttTotals.failed}</Badge>}
                        </div>
                      </div>
                      <ProgressBar
                        percent={sttTotals.total > 0 ? Math.round((sttTotals.done / sttTotals.total) * 100) : 0}
                        tone="accent"
                        height="sm"
                      />
                    </div>

                    {/* Audio -> Voice */}
                    <div className="px-4 py-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-white">
                          <Headphones className="w-4 h-4 text-[#9aa6b8]" />
                          <span>Voice</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm tabular-nums">
                          <span className="text-white font-medium">{voiceTotals.done}/{voiceTotals.total}</span>
                          {voiceTotals.failed > 0 && <Badge tone="danger">{voiceTotals.failed}</Badge>}
                        </div>
                      </div>
                      <ProgressBar
                        percent={
                          voiceTotals.total > 0 ? Math.round((voiceTotals.done / voiceTotals.total) * 100) : 0
                        }
                        tone="accent"
                        height="sm"
                      />
                    </div>
                  </div>

                  {/* Live step telemetry */}
                  <div className="px-4 py-2.5 border-t border-white/[0.06] bg-white/[0.015] text-xs text-[#7b879c] truncate" title={studioStatus.currentStep || studioStatus.idleReason}>
                    {isLocalActive
                      ? `${studioStatus.activeBookTitle || ''} · ${studioStatus.currentStep || ''}`
                      : studioStatus.idleReason || 'Idle'}
                  </div>
                </div>

                {/* Cloud API Pipeline */}
                <div className="rounded-xl bg-[#11141a] border border-white/[0.07] overflow-hidden flex flex-col">
                  <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <Cloud className="w-5 h-5 text-[#14b8a6] shrink-0" />
                      <span className="text-base font-semibold text-white">Cloud</span>
                      <Badge dot tone={isCloudActive ? 'accent' : aiPaused ? 'warn' : 'neutral'}>
                        {isCloudActive ? 'Running' : aiPaused ? 'Paused' : 'Idle'}
                      </Badge>
                      {(studioConfig.detectedProvider || studioConfig.artProvider) && (
                        <span className="text-xs text-[#657185] truncate">
                          {studioConfig.detectedProvider || studioConfig.artProvider}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <IconButton
                        size="sm"
                        variant="ghost"
                        icon={<Play />}
                        title="Run Cloud API pipeline (Text to Scenes & Art)"
                        loading={Boolean(busyMap.runCloud)}
                        onClick={() =>
                          void postTaskAction(
                            { action: 'trigger_audiobook_worker', target: 'cloud' },
                            'runCloud'
                          )
                        }
                      />
                      <IconButton
                        size="sm"
                        icon={aiPaused ? <Play /> : <Pause />}
                        variant={aiPaused ? 'warning' : 'ghost'}
                        title={aiPaused ? 'Resume audiobook worker' : 'Pause audiobook worker'}
                        loading={Boolean(busyMap.toggleWorkerCloud)}
                        onClick={() =>
                          void postTaskAction(
                            { action: 'toggle_audiobook_worker', enabled: aiPaused },
                            'toggleWorkerCloud'
                          )
                        }
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-white/[0.06] flex-1">
                    {/* Text -> Scenes */}
                    <div className="px-4 py-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-white">
                          <Wand2 className="w-4 h-4 text-[#9aa6b8]" />
                          <span>Scenes</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm tabular-nums">
                          <span className="text-white font-medium">{sceneTotals.doneChapters}/{sceneTotals.totalChapters}</span>
                          <span className="text-xs text-[#7b879c]" title="Detected scenes">{sceneTotals.detectedScenes}</span>
                        </div>
                      </div>
                      <ProgressBar
                        percent={
                          sceneTotals.totalChapters > 0
                            ? Math.round((sceneTotals.doneChapters / sceneTotals.totalChapters) * 100)
                            : 0
                        }
                        tone="accent"
                        height="sm"
                      />
                    </div>

                    {/* Scenes -> Art */}
                    <div className="px-4 py-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-medium text-white">
                          <Palette className="w-4 h-4 text-[#9aa6b8]" />
                          <span>Art</span>
                        </div>
                        <div className="flex items-center gap-2 text-sm tabular-nums">
                          <span className="text-white font-medium">{artTotals.doneChapters}/{artTotals.totalChapters}</span>
                          <span className="text-xs text-[#7b879c]" title="Painted scenes">{artTotals.keptScenes}</span>
                          {artTotals.failedChapters > 0 && (
                            <Badge tone="danger">{artTotals.failedChapters}</Badge>
                          )}
                        </div>
                      </div>
                      <ProgressBar
                        percent={
                          artTotals.totalChapters > 0
                            ? Math.round((artTotals.doneChapters / artTotals.totalChapters) * 100)
                            : 0
                        }
                        tone="accent"
                        height="sm"
                      />
                    </div>
                  </div>

                  {/* Daily Quota + Reset */}
                  <div className="px-4 py-2.5 border-t border-white/[0.06] bg-white/[0.015] flex items-center gap-3">
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#8794a8]">Quota</span>
                        <span className="font-medium tabular-nums text-white">
                          {quotaUsed} / {quotaMax}
                        </span>
                      </div>
                      <ProgressBar
                        percent={quotaPct}
                        tone={quotaPct >= 100 ? 'warn' : 'accent'}
                        height="sm"
                      />
                    </div>
                    <IconButton
                      size="sm"
                      variant="ghost"
                      icon={<RotateCcw />}
                      title="Reset daily image quota counter to 0"
                      loading={Boolean(busyMap.resetQuota)}
                      onClick={() =>
                        void postTaskAction(
                          { action: 'update_studio_limits', resetDailyUsage: true },
                          'resetQuota'
                        )
                      }
                    />
                  </div>
                </div>
              </div>

              {/* Queued Books Section */}
              <Card className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="text-lg font-semibold text-[#f4f6f9]">Queue</span>
                      <Badge tone="accent">{queuedBooks.length}</Badge>
                    </div>
                    <span className="hidden sm:inline-block h-5 w-px bg-white/[0.08]" />
                    <div
                      className="flex items-center gap-2"
                      title="Automatically add a random incomplete book to the queue whenever the current item finishes"
                    >
                      <Shuffle className={cn('w-4 h-4', studioConfig.autoQueueRandomBooks ? 'text-[#14b8a6]' : 'text-[#657185]')} />
                      <span className="text-sm font-medium text-[#cbd4e1]">Auto-Random</span>
                      <Switch
                        checked={Boolean(studioConfig.autoQueueRandomBooks)}
                        disabled={Boolean(busyMap.autoRandomBooks)}
                        title="Automatically add a random incomplete book when the queue finishes"
                        onChange={(checked) =>
                          void postTaskAction(
                            { action: 'update_studio_limits', autoQueueRandomBooks: checked },
                            'autoRandomBooks'
                          )
                        }
                      />
                    </div>
                  </div>

                  {availableBooks.length > 0 && (
                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      <Select
                        value={selectedAddBook}
                        onChange={setSelectedAddBook}
                        title="Choose audiobook to queue"
                        className="flex-1 sm:w-72"
                        options={availableBooks.map((b) => ({
                          value: b.book_key,
                          label: `${parseBookMeta(b.title).cleanTitle} (${b.total_chapters || 0})`,
                        }))}
                      />
                      <IconButton
                        icon={<Plus />}
                        variant="primary"
                        title="Add book to queue"
                        disabled={!selectedAddBook}
                        loading={Boolean(busyMap.addQueueBook)}
                        onClick={() =>
                          void postTaskAction(
                            {
                              action: 'book_queue_action',
                              bookKey: selectedAddBook,
                              subAction: 'add_queue',
                            },
                            'addQueueBook'
                          )
                        }
                      />
                    </div>
                  )}
                </div>

                {queuedBooks.length === 0 ? (
                  <EmptyState icon={<BookOpen />} title="Empty" />
                ) : (
                  <>
                    {/* Desktop Table (>= md) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/[0.07] text-sm font-semibold text-[#aeb8c9]">
                            <th className="py-3 pr-4">Book</th>
                            <th className="py-3 px-2 text-center">Auto</th>
                            <th className="py-3 px-2 text-center">Text</th>
                            <th className="py-3 px-2 text-center">Scenes</th>
                            <th className="py-3 px-2 text-center">Art</th>
                            <th className="py-3 px-2 text-center">Voice</th>
                            <th className="py-3 pl-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {queuedBooks.map((book) => {
                            const meta = parseBookMeta(book.title);
                            const author = canonicalizeAuthor(book.author).author;
                            const cover = proxyImageUrl(
                              book.custom_cover_url || book.poster_url || book.thumb
                            );
                            const isActiveBook = studioStatus.activeBookKey === book.book_key && studioStatus.isRunning;
                            const totalCh = Math.max(
                              Number(book.total_chapters || 0),
                              Number(book.synced_chapters_count || 0)
                            );

                            return (
                              <tr key={book.book_key} className="hover:bg-[#0d1016]/70 transition-colors">
                                <td className="py-3.5 pr-4 min-w-[260px]">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <MediaThumb
                                      src={cover}
                                      alt={meta.cleanTitle}
                                      fallback={<BookOpen />}
                                      className="w-12 h-16 rounded-lg shrink-0 border border-white/[0.07]"
                                    />
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span
                                          className="text-base font-semibold text-[#f4f6f9] truncate"
                                          title={meta.cleanTitle}
                                        >
                                          {meta.cleanTitle}
                                        </span>
                                        {isActiveBook && <Badge tone="accent">Active</Badge>}
                                      </div>
                                      <div className="text-sm text-[#aeb8c9] truncate">{author}</div>
                                      <div className="flex flex-wrap gap-1.5">
                                        <Badge tone="neutral" title="Transcribed chapters">
                                          {book.transcribed_chapters || 0}/{totalCh}
                                        </Badge>
                                        <Badge tone="info" title="Painted / detected scenes">
                                          {book.painted_scenes_count || 0}/{book.detected_scenes_count || 0}
                                        </Badge>
                                        {Number(book.failed_chapters_count || 0) > 0 && (
                                          <Badge
                                            tone="danger"
                                            title={book.last_error || 'Failed chapters'}
                                          >
                                            {book.failed_chapters_count}
                                          </Badge>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </td>

                                {(
                                  [
                                    { field: 'queue_enabled', label: 'Auto queue' },
                                    { field: 'transcribe_enabled', label: 'Speech-to-Text' },
                                    { field: 'scening_enabled', label: 'Scene detection' },
                                    { field: 'illustrate_enabled', label: 'Artwork generation' },
                                    { field: 'enhance_audio_enabled', label: 'Voice enhancement' },
                                  ] as const
                                ).map((col) => (
                                  <td key={col.field} className="py-3.5 px-2 text-center">
                                    <Switch
                                      checked={Boolean(book[col.field])}
                                      title={`Toggle ${col.label} for ${meta.cleanTitle}`}
                                      disabled={Boolean(busyMap[`flag_${book.book_key}_${col.field}`])}
                                      onChange={() =>
                                        void postTaskAction(
                                          {
                                            action: 'book_queue_action',
                                            bookKey: book.book_key,
                                            subAction: 'toggle_flag',
                                            field: col.field,
                                          },
                                          `flag_${book.book_key}_${col.field}`
                                        )
                                      }
                                    />
                                  </td>
                                ))}

                                <td className="py-3.5 pl-3">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <IconButton
                                      size="sm"
                                      variant="primary"
                                      icon={<Play />}
                                      title="Start now"
                                      loading={Boolean(busyMap[`start_${book.book_key}`])}
                                      onClick={() =>
                                        void postTaskAction(
                                          {
                                            action: 'book_queue_action',
                                            bookKey: book.book_key,
                                            subAction: 'start_now',
                                          },
                                          `start_${book.book_key}`
                                        )
                                      }
                                    />
                                    <IconButton
                                      size="sm"
                                      icon={<ArrowUpToLine />}
                                      title="Prioritize to top of queue"
                                      loading={Boolean(busyMap[`prio_${book.book_key}`])}
                                      onClick={() =>
                                        void postTaskAction(
                                          {
                                            action: 'book_queue_action',
                                            bookKey: book.book_key,
                                            subAction: 'prioritize_top',
                                          },
                                          `prio_${book.book_key}`
                                        )
                                      }
                                    />
                                    <IconButton
                                      size="sm"
                                      icon={<RotateCcw />}
                                      variant={book.failed_chapters_count > 0 ? 'warning' : 'default'}
                                      badge={book.failed_chapters_count > 0 ? book.failed_chapters_count : undefined}
                                      badgeTone="danger"
                                      title="Retry failed chapters"
                                      loading={Boolean(busyMap[`retry_${book.book_key}`])}
                                      onClick={() =>
                                        void postTaskAction(
                                          {
                                            action: 'book_queue_action',
                                            bookKey: book.book_key,
                                            subAction: 'retry_failed',
                                          },
                                          `retry_${book.book_key}`
                                        )
                                      }
                                    />
                                    <IconButton
                                      size="sm"
                                      icon={<Sparkles />}
                                      title="Redo artwork"
                                      loading={Boolean(busyMap[`redo_${book.book_key}`])}
                                      onClick={() =>
                                        void postTaskAction(
                                          {
                                            action: 'book_queue_action',
                                            bookKey: book.book_key,
                                            subAction: 'redo_art',
                                          },
                                          `redo_${book.book_key}`
                                        )
                                      }
                                    />
                                    <Link
                                      href={`/discover?tab=audiobooks&bookKey=${encodeURIComponent(book.book_key)}`}
                                      title="Open in Audiobook Studio"
                                      aria-label="Open in Audiobook Studio"
                                      className="inline-flex items-center justify-center h-10 min-w-10 px-2.5 rounded-lg border bg-[#1b212b] border-white/[0.1] text-[#dce3ee] hover:bg-[#232b38] hover:text-white hover:border-white/[0.16] transition-colors"
                                    >
                                      <ExternalLink className="w-5 h-5" />
                                    </Link>
                                    <IconButton
                                      size="sm"
                                      variant="danger"
                                      icon={<Trash2 />}
                                      title="Remove from queue"
                                      loading={Boolean(busyMap[`rm_${book.book_key}`])}
                                      onClick={() =>
                                        void postTaskAction(
                                          {
                                            action: 'book_queue_action',
                                            bookKey: book.book_key,
                                            subAction: 'remove_queue',
                                          },
                                          `rm_${book.book_key}`
                                        )
                                      }
                                    />
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Stacked Cards (< md) */}
                    <div className="md:hidden space-y-3">
                      {queuedBooks.map((book) => {
                        const meta = parseBookMeta(book.title);
                        const author = canonicalizeAuthor(book.author).author;
                        const cover = proxyImageUrl(
                          book.custom_cover_url || book.poster_url || book.thumb
                        );
                        const isActiveBook = studioStatus.activeBookKey === book.book_key && studioStatus.isRunning;
                        const totalCh = Math.max(
                          Number(book.total_chapters || 0),
                          Number(book.synced_chapters_count || 0)
                        );

                        return (
                          <div
                            key={book.book_key}
                            className="p-3.5 rounded-2xl bg-[#0d1016] border border-white/[0.07] space-y-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <MediaThumb
                                src={cover}
                                alt={meta.cleanTitle}
                                fallback={<BookOpen />}
                                className="w-14 h-20 rounded-xl shrink-0 border border-white/[0.07]"
                              />
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="text-base font-semibold text-[#f4f6f9] line-clamp-2">
                                  {meta.cleanTitle}
                                </div>
                                <div className="text-sm text-[#aeb8c9] truncate">{author}</div>
                                <div className="flex flex-wrap gap-1.5">
                                  {isActiveBook && <Badge tone="accent">Active</Badge>}
                                  <Badge tone="neutral">
                                    {book.transcribed_chapters || 0}/{totalCh}
                                  </Badge>
                                  <Badge tone="info">
                                    {book.painted_scenes_count || 0}/{book.detected_scenes_count || 0}
                                  </Badge>
                                  {Number(book.failed_chapters_count || 0) > 0 && (
                                    <Badge tone="danger">{book.failed_chapters_count}</Badge>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-5 gap-2 pt-1">
                              {(
                                [
                                  { field: 'queue_enabled', label: 'Auto' },
                                  { field: 'transcribe_enabled', label: 'Text' },
                                  { field: 'scening_enabled', label: 'Scenes' },
                                  { field: 'illustrate_enabled', label: 'Art' },
                                  { field: 'enhance_audio_enabled', label: 'Voice' },
                                ] as const
                              ).map((col) => (
                                <div key={col.field} className="flex flex-col items-center gap-1.5">
                                  <span className="text-sm font-medium text-[#aeb8c9]">{col.label}</span>
                                  <Switch
                                    checked={Boolean(book[col.field])}
                                    title={`Toggle ${col.label} for ${meta.cleanTitle}`}
                                    disabled={Boolean(busyMap[`flag_${book.book_key}_${col.field}`])}
                                    onChange={() =>
                                      void postTaskAction(
                                        {
                                          action: 'book_queue_action',
                                          bookKey: book.book_key,
                                          subAction: 'toggle_flag',
                                          field: col.field,
                                        },
                                        `flag_${book.book_key}_${col.field}`
                                      )
                                    }
                                  />
                                </div>
                              ))}
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/[0.07]">
                              <IconButton
                                size="sm"
                                variant="primary"
                                icon={<Play />}
                                title="Start now"
                                loading={Boolean(busyMap[`start_${book.book_key}`])}
                                onClick={() =>
                                  void postTaskAction(
                                    {
                                      action: 'book_queue_action',
                                      bookKey: book.book_key,
                                      subAction: 'start_now',
                                    },
                                    `start_${book.book_key}`
                                  )
                                }
                              />
                              <IconButton
                                size="sm"
                                icon={<ArrowUpToLine />}
                                title="Prioritize to top of queue"
                                loading={Boolean(busyMap[`prio_${book.book_key}`])}
                                onClick={() =>
                                  void postTaskAction(
                                    {
                                      action: 'book_queue_action',
                                      bookKey: book.book_key,
                                      subAction: 'prioritize_top',
                                    },
                                    `prio_${book.book_key}`
                                  )
                                }
                              />
                              <IconButton
                                size="sm"
                                icon={<RotateCcw />}
                                variant={book.failed_chapters_count > 0 ? 'warning' : 'default'}
                                badge={book.failed_chapters_count > 0 ? book.failed_chapters_count : undefined}
                                badgeTone="danger"
                                title="Retry failed chapters"
                                loading={Boolean(busyMap[`retry_${book.book_key}`])}
                                onClick={() =>
                                  void postTaskAction(
                                    {
                                      action: 'book_queue_action',
                                      bookKey: book.book_key,
                                      subAction: 'retry_failed',
                                    },
                                    `retry_${book.book_key}`
                                  )
                                }
                              />
                              <IconButton
                                size="sm"
                                icon={<Sparkles />}
                                title="Redo artwork"
                                loading={Boolean(busyMap[`redo_${book.book_key}`])}
                                onClick={() =>
                                  void postTaskAction(
                                    {
                                      action: 'book_queue_action',
                                      bookKey: book.book_key,
                                      subAction: 'redo_art',
                                    },
                                    `redo_${book.book_key}`
                                  )
                                }
                              />
                              <Link
                                href={`/discover?tab=audiobooks&bookKey=${encodeURIComponent(book.book_key)}`}
                                title="Open in Audiobook Studio"
                                aria-label="Open in Audiobook Studio"
                                className="inline-flex items-center justify-center h-10 min-w-10 px-2.5 rounded-lg border bg-[#1b212b] border-white/[0.1] text-[#dce3ee] hover:bg-[#232b38] hover:text-white transition-colors"
                              >
                                <ExternalLink className="w-5 h-5" />
                              </Link>
                              <IconButton
                                size="sm"
                                variant="danger"
                                icon={<Trash2 />}
                                title="Remove from queue"
                                loading={Boolean(busyMap[`rm_${book.book_key}`])}
                                onClick={() =>
                                  void postTaskAction(
                                    {
                                      action: 'book_queue_action',
                                      bookKey: book.book_key,
                                      subAction: 'remove_queue',
                                    },
                                    `rm_${book.book_key}`
                                  )
                                }
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </Card>
            </div>
          )}

          {/* ── TAB 2: TV & MOVIES ── */}
          {activeTab === 'tv_movies' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Movie Subtitles (FlashSubs) Full-Width Engine Card */}
              <div className="lg:col-span-2 rounded-xl bg-[#11141a] border border-white/[0.07] overflow-hidden">
                {/* Header */}
                <div className="px-4 py-3.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <Subtitles className="w-5 h-5 text-[#14b8a6] shrink-0" />
                    <span className="text-lg font-semibold text-[#f4f6f9]">Subtitles</span>
                    <Badge dot tone={subActiveJob ? 'accent' : videoSubs?.enabled ? 'ok' : 'neutral'}>
                      {subActiveJob
                        ? `${subActiveJob.progressPct}%`
                        : videoSubs?.enabled
                          ? 'Active'
                          : 'Paused'}
                    </Badge>
                    <Badge tone="neutral" title="Output subtitle branding">
                      {videoSubs?.brandLabel || 'FlashSubs'} · {subTargetLangs.map((l) => l.toUpperCase()).join(', ')}
                    </Badge>
                    {Number(videoSubs?.noSubsCount || 0) > 0 && (
                      <Badge tone="warn" title="Movies with zero subtitles detected">
                        {videoSubs.noSubsCount} No Subs
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {subActiveJob ? (
                      <IconButton
                        size="sm"
                        variant="danger"
                        icon={<Square />}
                        title="Stop active subtitle job (saves checkpoint to resume later)"
                        loading={Boolean(busyMap.subStop)}
                        onClick={() =>
                          void postTaskAction({ action: 'video_ai_action', subAction: 'stop_current' }, 'subStop')
                        }
                      />
                    ) : (
                      <IconButton
                        size="sm"
                        variant="primary"
                        icon={<Play />}
                        title="Run next movie in subtitle queue now"
                        disabled={subQueue.length === 0}
                        loading={Boolean(busyMap.subRunNext)}
                        onClick={() =>
                          void postTaskAction({ action: 'video_ai_action', subAction: 'run_next' }, 'subRunNext')
                        }
                      />
                    )}

                    {/* Settings Popover (Model, Threads, Brand Label, Embed MKV, Libraries) */}
                    <Popover
                      align="right"
                      widthClass="w-80 sm:w-[360px]"
                      trigger={({ open, toggle }) => (
                        <IconButton
                          size="sm"
                          variant="ghost"
                          icon={<SlidersHorizontal />}
                          title="Subtitle engine quality, model, branding & library settings"
                          active={open}
                          onClick={toggle}
                        />
                      )}
                    >
                      <MenuSection label="Quality Model">
                        <Select
                          value={videoSubs?.modelId || 'medium-q5_0'}
                          onChange={(v) =>
                            void postTaskAction({ action: 'video_ai_action', subAction: 'set_model', modelId: v }, 'subModel')
                          }
                          options={
                            subModels.length > 0
                              ? subModels.map((m) => ({
                                  value: m.id,
                                  label: `${m.label} · ${m.sizeMb}MB${(videoSubs?.installedModels || []).includes(m.id) ? ' ✓' : ''}`,
                                }))
                              : [{ value: 'medium-q5_0', label: 'Medium Q5 (Quality)' }]
                          }
                        />
                      </MenuSection>

                      <MenuSection label="CPU Threads">
                        <Select
                          value={String(videoSubs?.cpuThreads || 2)}
                          onChange={(v) =>
                            void postTaskAction({ action: 'video_ai_action', subAction: 'set_threads', threads: Number(v) })
                          }
                          options={[1, 2, 3, 4, 6, 8].map((n) => ({ value: String(n), label: `${n} Threads` }))}
                        />
                      </MenuSection>

                      <MenuSection label="Label & Plex">
                        <div className="space-y-3">
                          <div className="flex items-end gap-1.5">
                            <TextField
                              label="Label"
                              value={subBrandDraft}
                              onChange={(e) => setSubBrandDraft(e.target.value)}
                              placeholder="FlashSubs"
                              className="flex-1"
                            />
                            <IconButton
                              size="sm"
                              variant="primary"
                              icon={<Check />}
                              title="Save subtitle label (e.g. FlashSubs - PT)"
                              loading={Boolean(busyMap.subBrand)}
                              onClick={() =>
                                void postTaskAction(
                                  { action: 'video_ai_action', subAction: 'set_brand_label', brandLabel: subBrandDraft || 'FlashSubs' },
                                  'subBrand'
                                )
                              }
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span
                              className="text-sm text-[#cbd4e1]"
                              title="Also embeds subtitle into MKV with track title e.g. 'FlashSubs - PT' so Plex displays the exact name in its subtitle menu (external .srt is always saved)"
                            >
                              Embed MKV Title
                            </span>
                            <Switch
                              checked={Boolean(videoSubs?.embedMkvTitle)}
                              title="Embed 'FlashSubs - LANG' track title into MKV containers"
                              onChange={(checked) =>
                                void postTaskAction({ action: 'video_ai_action', subAction: 'set_embed_mkv', enabled: checked })
                              }
                            />
                          </div>
                        </div>
                      </MenuSection>

                      {subLibraries.length > 0 && (
                        <MenuSection label="Libraries">
                          <div className="space-y-2">
                            {subLibraries.map((lib) => (
                              <div key={lib.id} className="flex items-center justify-between gap-2">
                                <span className="text-sm text-white truncate">
                                  {lib.name}
                                  {lib.itemCount ? ` (${lib.itemCount})` : ''}
                                </span>
                                <Switch
                                  checked={Boolean(lib.autoProcess)}
                                  title={`Toggle ${lib.name} for automatic subtitle generation`}
                                  onChange={(checked) =>
                                    void postTaskAction({
                                      action: 'video_ai_action',
                                      subAction: 'toggle_library',
                                      libraryId: lib.id,
                                      enabled: checked,
                                    })
                                  }
                                />
                              </div>
                            ))}
                          </div>
                        </MenuSection>
                      )}

                      <div className="pt-2 border-t border-white/[0.07] flex items-center justify-between gap-2">
                        <TextButton
                          size="sm"
                          className="flex-1"
                          onClick={() =>
                            void postTaskAction({ action: 'video_ai_action', subAction: 'sync_to_media' }, 'subSync')
                          }
                        >
                          Sync Folder
                        </TextButton>
                        {Number(videoSubs?.skippedCount || 0) > 0 && (
                          <TextButton
                            size="sm"
                            onClick={() =>
                              void postTaskAction({ action: 'video_ai_action', subAction: 'clear_skipped' }, 'subClearSkip')
                            }
                          >
                            Restore ({videoSubs.skippedCount})
                          </TextButton>
                        )}
                      </div>
                    </Popover>

                    <Switch
                      checked={Boolean(videoSubs?.enabled)}
                      disabled={Boolean(busyMap.subToggle)}
                      title="Enable or disable automatic movie subtitle worker"
                      onChange={(checked) =>
                        void postTaskAction(
                          { action: 'video_ai_action', subAction: 'toggle_enabled', enabled: checked },
                          'subToggle'
                        )
                      }
                    />
                  </div>
                </div>

                {/* Live Active Movie Job Telemetry Strip */}
                {subActiveJob && (
                  <div className="px-4 py-3.5 border-b border-white/[0.06] bg-[#14b8a6]/[0.06] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <Loader2 className="w-4 h-4 animate-spin text-[#14b8a6] shrink-0" />
                        <span className="text-base font-semibold text-white truncate">{subActiveJob.title}</span>
                        <Badge tone="accent">{subActiveJob.stageLabel}</Badge>
                        {subActiveJob.totalChunks > 1 && (
                          <Badge tone="neutral">
                            {subActiveJob.currentChunk}/{subActiveJob.totalChunks}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-sm tabular-nums text-[#cbd4e1]">
                        {subActiveJob.cuesDetected > 0 && <span>{subActiveJob.cuesDetected} cues</span>}
                        <span>{formatDurationHuman(subActiveJob.elapsedSeconds)}</span>
                        {subActiveJob.etaSeconds !== null && subActiveJob.etaSeconds > 0 && (
                          <span className="text-[#5eead4]">ETA {formatDurationHuman(subActiveJob.etaSeconds)}</span>
                        )}
                        <span className="font-semibold text-white">{subActiveJob.progressPct}%</span>
                      </div>
                    </div>
                    <ProgressBar percent={Number(subActiveJob.progressPct || 0)} tone="accent" height="sm" />
                  </div>
                )}

                {/* Target Languages Multi-Select Strip */}
                <div className="px-4 py-3 border-b border-white/[0.06] flex flex-wrap items-center gap-1.5">
                  <Globe className="w-4 h-4 text-[#7b879c] mr-1 shrink-0" />
                  {subSupportedLangs.map((lang) => {
                    const active = subTargetLangs.includes(lang.code);
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        title={`${lang.name} (${videoSubs?.brandLabel || 'FlashSubs'} - ${lang.code.toUpperCase()})`}
                        onClick={() => {
                          const next = active
                            ? subTargetLangs.length > 1
                              ? subTargetLangs.filter((c) => c !== lang.code)
                              : subTargetLangs
                            : [...subTargetLangs, lang.code];
                          void postTaskAction({
                            action: 'video_ai_action',
                            subAction: 'set_languages',
                            languages: next,
                          });
                        }}
                        className={cn(
                          'h-8 px-2.5 rounded-lg text-sm font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer',
                          active
                            ? 'bg-[#14b8a6]/15 border-[#14b8a6]/60 text-white'
                            : 'bg-white/[0.02] border-white/[0.06] text-[#8794a8] hover:text-white hover:border-white/[0.15]'
                        )}
                      >
                        <span>{lang.flag}</span>
                        <span>{lang.code.toUpperCase()}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Queue / Generated / Logs Switcher + Priority + Filter */}
                <div className="px-4 py-3 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5">
                  <div className="inline-flex items-center rounded-lg bg-white/[0.03] p-0.5">
                    {(
                      [
                        { id: 'queue', label: `Queue (${videoSubs?.queueCount ?? subQueue.length})` },
                        { id: 'generated', label: `Done (${subGenerated.length})` },
                        { id: 'logs', label: `Logs (${subHistory.length})` },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSubView(t.id)}
                        className={cn(
                          'h-8 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer',
                          subView === t.id ? 'bg-white/[0.1] text-white' : 'text-[#8794a8] hover:text-white'
                        )}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-none justify-end">
                    {subView === 'queue' && (
                      <Select
                        value={videoSubs?.priorityRule || 'no_subtitles_recent'}
                        title="Queue priority order"
                        onChange={(v) =>
                          void postTaskAction({ action: 'video_ai_action', subAction: 'set_priority', rule: v })
                        }
                        options={[
                          { value: 'no_subtitles_recent', label: 'No Subs · Newest' },
                          { value: 'missing_target_recent', label: 'Missing Lang · Newest' },
                          { value: 'recently_added', label: 'Recently Added' },
                          { value: 'oldest_added', label: 'Oldest Added' },
                          { value: 'smallest_size', label: 'Smallest Size' },
                          { value: 'alphabetical', label: 'A–Z' },
                        ]}
                        className="w-48"
                      />
                    )}
                    {subView !== 'logs' ? (
                      <SearchBar
                        value={subSearch}
                        onChange={setSubSearch}
                        placeholder="Filter"
                        className="w-44 sm:w-52"
                      />
                    ) : (
                      subHistory.length > 0 && (
                        <IconButton
                          size="sm"
                          variant="ghost"
                          icon={<Trash2 />}
                          title="Clear subtitle processing logs"
                          onClick={() =>
                            void postTaskAction({ action: 'video_ai_action', subAction: 'clear_history' })
                          }
                        />
                      )
                    )}
                  </div>
                </div>

                {/* Body: Queue | Generated | Logs */}
                <div className="max-h-[420px] overflow-y-auto divide-y divide-white/[0.05]">
                  {subView === 'queue' ? (
                    filteredSubQueue.length === 0 ? (
                      <EmptyState icon={<Subtitles />} title="Empty" className="border-0 bg-transparent py-10" />
                    ) : (
                      filteredSubQueue.slice(0, 60).map((item) => (
                        <div
                          key={item.id}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span className="w-7 text-sm font-mono tabular-nums text-[#657185] text-right shrink-0">
                              #{item.priorityRank}
                            </span>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-base font-medium text-white truncate">
                                  {item.mediaTitle}
                                </span>
                                {item.year && <span className="text-sm text-[#7b879c] tabular-nums">{item.year}</span>}
                                {item.status === 'processing' && <Badge dot tone="accent">Active</Badge>}
                                {item.pinned && <Badge tone="info">Pinned</Badge>}
                                {item.hasCheckpoint && (
                                  <Badge tone="accent" title="Resumable checkpoint saved on disk">
                                    Resume {item.checkpointPct}%
                                  </Badge>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-[#8794a8] tabular-nums">
                                <span>{item.libraryName}</span>
                                {item.sizeBytes > 0 && <span>· {formatBytes(item.sizeBytes)}</span>}
                                {!item.hasAnySubtitles ? (
                                  <Badge tone="warn">No Subs</Badge>
                                ) : (
                                  <Badge tone="neutral">
                                    Has: {(item.detectedSubLanguages || []).slice(0, 4).map((l: string) => l.toUpperCase()).join(', ')}
                                  </Badge>
                                )}
                                {Array.isArray(item.missingTargetLanguages) && item.missingTargetLanguages.length > 0 && (
                                  <span className="text-[#5eead4]">
                                    → {item.missingTargetLanguages.map((l: string) => l.toUpperCase()).join(', ')}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <IconButton
                              size="sm"
                              variant="primary"
                              icon={<Play />}
                              title={`Generate FlashSubs now for ${item.mediaTitle}`}
                              loading={Boolean(busyMap[`subRun_${item.id}`])}
                              onClick={() =>
                                void postTaskAction(
                                  {
                                    action: 'video_ai_action',
                                    subAction: 'run_movie',
                                    videoPath: item.videoPath,
                                    mediaTitle: item.mediaTitle,
                                    libraryId: item.libraryId,
                                    libraryName: item.libraryName,
                                    mediaType: item.mediaType,
                                  },
                                  `subRun_${item.id}`
                                )
                              }
                            />
                            <IconButton
                              size="sm"
                              variant="ghost"
                              icon={<ArrowUpToLine />}
                              title={`Prioritize ${item.mediaTitle} to #1`}
                              loading={Boolean(busyMap[`subPin_${item.id}`])}
                              onClick={() =>
                                void postTaskAction(
                                  { action: 'video_ai_action', subAction: 'pin_movie', videoPath: item.videoPath },
                                  `subPin_${item.id}`
                                )
                              }
                            />
                            <IconButton
                              size="sm"
                              variant="ghost"
                              icon={<X />}
                              title={`Skip ${item.mediaTitle}`}
                              loading={Boolean(busyMap[`subSkip_${item.id}`])}
                              onClick={() =>
                                void postTaskAction(
                                  { action: 'video_ai_action', subAction: 'skip_movie', videoPath: item.videoPath },
                                  `subSkip_${item.id}`
                                )
                              }
                            />
                          </div>
                        </div>
                      ))
                    )
                  ) : subView === 'generated' ? (
                    filteredSubGenerated.length === 0 ? (
                      <EmptyState icon={<Subtitles />} title="Empty" className="border-0 bg-transparent py-10" />
                    ) : (
                      filteredSubGenerated.map((sub) => (
                        <div
                          key={sub.id}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.02]"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-medium text-white truncate">{sub.media_title}</span>
                              <Badge tone="ok">{sub.language_name || `${videoSubs?.brandLabel || 'FlashSubs'} - ${String(sub.language || '').toUpperCase()}`}</Badge>
                              {sub.sub_size_bytes > 0 && (
                                <span className="text-xs text-[#8794a8] tabular-nums">{formatBytes(sub.sub_size_bytes)}</span>
                              )}
                            </div>
                            <div className="text-xs font-mono text-[#657185] truncate" title={sub.sub_path}>
                              {sub.sub_path}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <IconButton
                              size="sm"
                              variant="ghost"
                              icon={<Globe />}
                              title={`Translate to all selected languages (${subTargetLangs.map((l) => l.toUpperCase()).join(', ')})`}
                              loading={Boolean(busyMap[`subTr_${sub.id}`])}
                              onClick={() =>
                                void postTaskAction(
                                  {
                                    action: 'video_ai_action',
                                    subAction: 'translate_subtitle',
                                    subId: sub.id,
                                    targetLangs: subTargetLangs,
                                  },
                                  `subTr_${sub.id}`
                                )
                              }
                            />
                            <IconButton
                              size="sm"
                              variant="danger"
                              icon={<Trash2 />}
                              title="Delete generated subtitle file"
                              loading={Boolean(busyMap[`subDel_${sub.id}`])}
                              onClick={() =>
                                void postTaskAction(
                                  {
                                    action: 'video_ai_action',
                                    subAction: 'delete_subtitle',
                                    id: sub.id,
                                    subPath: sub.sub_path,
                                  },
                                  `subDel_${sub.id}`
                                )
                              }
                            />
                          </div>
                        </div>
                      ))
                    )
                  ) : subHistory.length === 0 ? (
                    <EmptyState icon={<Clock />} title="Empty" className="border-0 bg-transparent py-10" />
                  ) : (
                    subHistory.map((h) => (
                      <div key={h.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone={h.status === 'completed' ? 'ok' : 'danger'}>
                              {String(h.language || 'en').toUpperCase()}
                            </Badge>
                            <span className="font-medium text-white truncate">{h.media_title}</span>
                          </div>
                          <div className="text-xs text-[#8794a8] truncate">{h.details}</div>
                        </div>
                        <span className="text-xs font-mono text-[#657185] shrink-0 tabular-nums">
                          {h.duration_ms > 0 ? formatDurationHuman(Math.round(h.duration_ms / 1000)) : ''}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Arr Batch Search Card */}
              <Card className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Film className="w-5 h-5 text-[#14b8a6]" />
                    <span className="text-lg font-semibold text-[#f4f6f9]">Arr</span>
                    <Badge tone={arr.enabled ? 'ok' : 'neutral'}>
                      {arr.enabled ? 'Active' : 'Paused'}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <IconButton
                      size="sm"
                      variant="primary"
                      icon={<Play />}
                      title="Run Arr batch search now"
                      loading={Boolean(busyMap.arrRun)}
                      onClick={() =>
                        void postTaskAction({ action: 'update_arr_scheduler', runNow: true }, 'arrRun')
                      }
                    />
                    <Switch
                      checked={Boolean(arr.enabled)}
                      title="Enable or pause Arr batch scheduler"
                      disabled={Boolean(busyMap.arrToggle)}
                      onChange={(checked) =>
                        void postTaskAction(
                          { action: 'update_arr_scheduler', enabled: checked },
                          'arrToggle'
                        )
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select
                    label="Interval"
                    value={String(arr.interval || 60)}
                    options={arrIntervalOptions}
                    onChange={(v) =>
                      void postTaskAction({ action: 'update_arr_scheduler', interval: Number(v) })
                    }
                  />
                  <Select
                    label="Batch"
                    value={String(arr.batchSize || 10)}
                    options={arrBatchOptions}
                    onChange={(v) =>
                      void postTaskAction({ action: 'update_arr_scheduler', batchSize: Number(v) })
                    }
                  />
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                  <div className="flex items-center gap-2 text-sm font-medium text-[#aeb8c9]">
                    <Clock className="w-5 h-5 text-[#14b8a6]" />
                    <span>Next</span>
                  </div>
                  <CountdownText
                    target={arr.enabled ? arr.nextRunTimestamp : null}
                    fallback={arr.enabled ? 'Pending' : 'Paused'}
                    className="text-base font-semibold text-[#f4f6f9]"
                  />
                </div>
              </Card>

              {/* Calendar Cache Card */}
              <Card className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Calendar className="w-5 h-5 text-[#38bdf8]" />
                    <span className="text-lg font-semibold text-[#f4f6f9]">Calendar</span>
                    <Badge tone={cal.isSyncing ? 'info' : cal.enabled ? 'ok' : 'neutral'}>
                      {cal.isSyncing ? 'Syncing' : cal.enabled ? 'Active' : 'Paused'}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <IconButton
                      size="sm"
                      variant="primary"
                      icon={<RefreshCw />}
                      title="Sync calendar cache now"
                      loading={Boolean(busyMap.calSync) || Boolean(cal.isSyncing)}
                      onClick={() =>
                        void postTaskAction({ action: 'update_calendar_sync', runNow: true }, 'calSync')
                      }
                    />
                    <Switch
                      checked={Boolean(cal.enabled)}
                      title="Enable or pause periodic calendar sync"
                      disabled={Boolean(busyMap.calToggle)}
                      onChange={(checked) =>
                        void postTaskAction(
                          { action: 'update_calendar_sync', enabled: checked },
                          'calToggle'
                        )
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <div className="text-sm text-[#aeb8c9]">Cached</div>
                    <div className="text-xl font-semibold tabular-nums text-[#f4f6f9] mt-0.5">
                      {cal.cachedCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <div className="text-sm text-[#aeb8c9]">Synced</div>
                    <div className="text-base font-semibold text-[#f4f6f9] mt-1 truncate">
                      {cal.lastSync ? formatRelative(cal.lastSync) : '—'}
                    </div>
                  </div>
                </div>

                <Select
                  label="Interval"
                  value={String(cal.intervalMin || 15)}
                  options={calIntervalOptions}
                  onChange={(v) =>
                    void postTaskAction({ action: 'update_calendar_sync', intervalMin: Number(v) })
                  }
                />
              </Card>

              {/* EPG Sync Card */}
              <Card className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Radio className="w-5 h-5 text-[#f59e0b]" />
                    <span className="text-lg font-semibold text-[#f4f6f9]">EPG</span>
                    <Badge tone="neutral">{epgSchedules.length}</Badge>
                  </div>
                  <IconButton
                    size="sm"
                    variant="primary"
                    icon={<RefreshCw />}
                    title="Sync EPG for all providers"
                    loading={Boolean(busyMap.epgSyncAll)}
                    onClick={() => void postTaskAction({ action: 'trigger_epg_sync' }, 'epgSyncAll')}
                  />
                </div>

                {epgSchedules.length === 0 ? (
                  <EmptyState icon={<Radio />} title="Empty" className="py-8" />
                ) : (
                  <div className="space-y-2.5">
                    {epgSchedules.map((epg) => {
                      const isSyncing = epg.status === 'syncing' || epg.status === 'running';
                      return (
                        <div
                          key={epg.libraryId}
                          className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="text-base font-semibold text-[#f4f6f9] truncate">
                                {epg.libraryName}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                <Badge tone={isSyncing ? 'info' : 'neutral'}>
                                  {epg.programCount || 0}
                                </Badge>
                                <span className="text-sm text-[#aeb8c9]">
                                  {epg.lastSync ? formatRelative(epg.lastSync) : '—'}
                                </span>
                              </div>
                            </div>
                            <IconButton
                              size="sm"
                              icon={<RefreshCw />}
                              title={`Sync EPG for ${epg.libraryName}`}
                              loading={Boolean(busyMap[`epg_${epg.libraryId}`]) || isSyncing}
                              onClick={() =>
                                void postTaskAction(
                                  { action: 'trigger_epg_sync', libraryId: epg.libraryId },
                                  `epg_${epg.libraryId}`
                                )
                              }
                            />
                          </div>
                          {isSyncing && (
                            <ProgressBar percent={Number(epg.progressPercent || 15)} tone="info" height="sm" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              {/* DVR Recordings Card — shows BOTH active AND scheduled */}
              <Card className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Video className="w-5 h-5 text-[#ef4444]" />
                    <span className="text-lg font-semibold text-[#f4f6f9]">DVR</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge tone={activeDvr.length > 0 ? 'danger' : 'neutral'}>
                      {activeDvr.length} live
                    </Badge>
                    <Badge tone={scheduledDvr.length > 0 ? 'info' : 'neutral'}>
                      {scheduledDvr.length} scheduled
                    </Badge>
                  </div>
                </div>

                {activeDvr.length === 0 && scheduledDvr.length === 0 ? (
                  <EmptyState icon={<Video />} title="Empty" className="py-8" />
                ) : (
                  <div className="space-y-2.5">
                    {activeDvr.map((rec) => (
                      <div
                        key={rec.id}
                        className="p-3.5 rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/40 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <Badge tone="danger">Live</Badge>
                            <span className="text-base font-semibold text-[#f4f6f9] truncate">
                              {rec.program_title}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-sm text-[#cbd4e1]">
                            <span>{rec.channel_name}</span>
                            {rec.file_size > 0 && <span>{formatBytes(rec.file_size)}</span>}
                          </div>
                        </div>
                        <IconButton
                          size="sm"
                          variant="danger"
                          icon={<Square />}
                          title="Stop active DVR recording"
                          loading={Boolean(busyMap[`dvr_${rec.id}`])}
                          onClick={() =>
                            void postTaskAction(
                              { action: 'stop_dvr_recording', recordingId: rec.id },
                              `dvr_${rec.id}`
                            )
                          }
                        />
                      </div>
                    ))}

                    {scheduledDvr.map((rec) => {
                      const startDt = safeDate(rec.start_time);
                      return (
                        <div
                          key={rec.id}
                          className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2">
                              <Badge tone="info">Scheduled</Badge>
                              <span className="text-base font-semibold text-[#f4f6f9] truncate">
                                {rec.program_title}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-sm text-[#aeb8c9]">
                              <span>{rec.channel_name}</span>
                              {startDt && <span>{startDt.toLocaleString()}</span>}
                              <CountdownText target={rec.start_time} className="text-[#5eead4] font-semibold" />
                            </div>
                          </div>
                          <IconButton
                            size="sm"
                            variant="danger"
                            icon={<X />}
                            title="Cancel scheduled DVR recording"
                            loading={Boolean(busyMap[`dvr_${rec.id}`])}
                            onClick={() =>
                              void postTaskAction(
                                { action: 'stop_dvr_recording', recordingId: rec.id },
                                `dvr_${rec.id}`
                              )
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* ── TAB 3: MUSIC ── */}
          {activeTab === 'music' && (
            <div className="space-y-4">
              {activeTransfers.length === 0 && recentTransfers.length === 0 ? (
                <EmptyState icon={<Music />} title="Empty" />
              ) : (
                <>
                  {activeTransfers.length > 0 && (
                    <Card className="space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Music className="w-5 h-5 text-[#14b8a6]" />
                          <span className="text-lg font-semibold text-[#f4f6f9]">Active</span>
                        </div>
                        <Badge tone="accent">{activeTransfers.length}</Badge>
                      </div>
                      <div className="space-y-3">
                        {activeTransfers.map((job) => (
                          <div
                            key={job.id}
                            className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] flex flex-col sm:flex-row sm:items-center gap-3.5"
                          >
                            <MediaThumb
                              src={proxyImageUrl(job.coverUrl)}
                              alt={job.title}
                              fallback={<Music />}
                              className="w-14 h-14 rounded-xl shrink-0 border border-white/[0.07]"
                            />
                            <div className="flex-1 min-w-0 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-base font-semibold text-[#f4f6f9] truncate">
                                    {job.title}
                                  </div>
                                  <div className="text-sm text-[#aeb8c9] truncate">
                                    {job.artist}
                                    {job.album ? ` · ${job.album}` : ''}
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge tone={job.status === 'downloading' ? 'accent' : 'neutral'}>
                                    {job.status === 'downloading' ? `${job.progress || 0}%` : 'Queued'}
                                  </Badge>
                                  {job.qualityLabel && <Badge tone="neutral">{job.qualityLabel}</Badge>}
                                  {job.speedBps > 0 && <Badge tone="info">{formatSpeed(job.speedBps)}</Badge>}
                                </div>
                              </div>
                              <ProgressBar percent={Number(job.progress || 0)} tone="accent" height="sm" />
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  )}

                  {recentTransfers.length > 0 && (
                    <Card className="space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-lg font-semibold text-[#f4f6f9]">Recent</span>
                        <Badge tone="neutral">{recentTransfers.length}</Badge>
                      </div>
                      <div className="space-y-2.5">
                        {recentTransfers.map((job) => (
                          <div
                            key={job.id}
                            className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <MediaThumb
                                src={proxyImageUrl(job.coverUrl)}
                                alt={job.title}
                                fallback={<Music />}
                                className="w-12 h-12 rounded-lg shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-base font-semibold text-[#f4f6f9] truncate">
                                  {job.title}
                                </div>
                                <div className="text-sm text-[#aeb8c9] truncate">
                                  {job.artist}
                                  {job.album ? ` · ${job.album}` : ''}
                                </div>
                                {job.error && (
                                  <div className="text-sm text-[#fca5a5] truncate">{job.error}</div>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone={job.status === 'completed' ? 'ok' : 'danger'}>
                                {job.status === 'completed' ? 'Done' : 'Failed'}
                              </Badge>
                              {job.sizeBytes > 0 && (
                                <Badge tone="neutral">{formatBytes(job.sizeBytes)}</Badge>
                              )}
                              {job.completedAt && (
                                <span className="text-sm text-[#7f8ba0]">
                                  {formatRelative(job.completedAt)}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── TAB 4: PHOTOS (PIXEL BACKUP SUITE) ── */}
          {activeTab === 'photos' && (
            <div className="space-y-5">
              {/* Pixel Hardware Node Card — REAL fields only, zero hardcoded fallbacks */}
              <Card className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <Smartphone className="w-6 h-6 text-[#14b8a6] shrink-0" />
                    <span className="text-lg font-semibold text-[#f4f6f9]">
                      {phoneBackup?.node?.cleanModel || phoneBackup?.node?.model || 'Pixel'}
                    </span>
                    {phoneBackup?.node ? (
                      <Badge tone={phoneBackup.node.isOnline ? 'ok' : 'danger'}>
                        {phoneBackup.node.isOnline ? (
                          <Wifi className="w-4 h-4" />
                        ) : (
                          <WifiOff className="w-4 h-4" />
                        )}
                        {phoneBackup.node.isOnline ? 'Online' : 'Offline'}
                      </Badge>
                    ) : (
                      <Badge tone="neutral">Unpaired</Badge>
                    )}
                    {phoneBackup?.node?.ip && (
                      <Badge tone="neutral">
                        {phoneBackup.node.ip}
                        {phoneBackup.node.port ? `:${phoneBackup.node.port}` : ''}
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <IconButton
                      variant="primary"
                      icon={<Upload />}
                      title="Push batch to Pixel"
                      loading={Boolean(busyMap.pixelPush)}
                      onClick={() =>
                        void postTaskAction({ action: 'trigger_phone_backup_batch' }, 'pixelPush')
                      }
                    />
                    <IconButton
                      icon={<Trash2 />}
                      title="Clean space on Pixel (Google Photos Free Up Space)"
                      loading={Boolean(busyMap.pixelClean)}
                      onClick={() =>
                        void postTaskAction({ action: 'trigger_phone_backup_clean' }, 'pixelClean')
                      }
                    />
                    <IconButton
                      icon={<Zap />}
                      title="Wake Google Photos and scan"
                      loading={Boolean(busyMap.pixelWake)}
                      onClick={() =>
                        void postTaskAction({ action: 'trigger_google_photos_wake' }, 'pixelWake')
                      }
                    />
                    <Link
                      href="/settings?subtopic=instances"
                      title="Pixel & Immich Settings"
                      aria-label="Pixel & Immich Settings"
                      className="inline-flex items-center justify-center h-11 min-w-11 px-3 rounded-xl border bg-[#1b212b] border-white/[0.1] text-[#dce3ee] hover:bg-[#232b38] hover:text-white hover:border-white/[0.16] transition-colors"
                    >
                      <Settings className="w-[22px] h-[22px]" />
                    </Link>
                  </div>
                </div>

                {/* Real Hardware Telemetry Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-[#aeb8c9]">
                      {phoneBackup?.node?.isCharging ? (
                        <BatteryCharging className="w-5 h-5 text-[#22c55e]" />
                      ) : (
                        <Battery className="w-5 h-5 text-[#aeb8c9]" />
                      )}
                      <span>Battery</span>
                    </div>
                    <span className="text-base font-semibold tabular-nums text-[#f4f6f9]">
                      {typeof phoneBackup?.node?.batteryLevel === 'number'
                        ? `${phoneBackup.node.batteryLevel}%`
                        : '—'}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-[#aeb8c9]">
                      <HardDrive className="w-5 h-5 text-[#38bdf8]" />
                      <span>Storage</span>
                    </div>
                    <span className="text-base font-semibold tabular-nums text-[#f4f6f9]">
                      {phoneBackup?.node?.freeStorage
                        ? phoneBackup.node.totalStorage
                          ? `${phoneBackup.node.freeStorage} / ${phoneBackup.node.totalStorage}`
                          : phoneBackup.node.freeStorage
                        : '—'}
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[#aeb8c9]">State</span>
                    <Badge tone={phoneBackup?.activeTaskName === 'idle' ? 'neutral' : 'accent'}>
                      {phoneBackup?.activeTaskName || 'Idle'}
                    </Badge>
                  </div>
                </div>

                {phoneBackup?.statusMessage && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#0b0d10] border border-white/[0.07] text-sm text-[#cbd4e1] truncate" title={phoneBackup.statusMessage}>
                    {phoneBackup.statusMessage}
                  </div>
                )}
              </Card>

              {/* 4 Stage Counter Strip + Proportional Lifecycle Bar */}
              <div className="rounded-xl bg-[#11141a] border border-white/[0.07] overflow-hidden">
                <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06] border-b border-white/[0.06]">
                  <div className="p-4 space-y-1">
                    <div className="text-sm text-[#8794a8]">Staged</div>
                    <div className="text-2xl font-semibold tabular-nums text-white">{photoMetrics.stagedCount}</div>
                    <div className="text-xs tabular-nums text-[#657185]">{formatBytes(photoMetrics.stagedBytes)}</div>
                  </div>
                  <div className="p-4 space-y-1">
                    <div className="text-sm text-[#8794a8]">Phone</div>
                    <div className="text-2xl font-semibold tabular-nums text-white">{photoMetrics.phoneCount}</div>
                    <div className="text-xs tabular-nums text-[#657185]">{formatBytes(photoMetrics.phoneBytes)}</div>
                  </div>
                  <div className="p-4 space-y-1">
                    <div className="text-sm text-[#8794a8]">Uploaded</div>
                    <div className="text-2xl font-semibold tabular-nums text-white">{photoMetrics.uploadedTotalCount}</div>
                    <div className="text-xs tabular-nums text-[#657185]">{formatBytes(photoMetrics.uploadedBytes)}</div>
                  </div>
                  <div className="p-4 space-y-1">
                    <div className="text-sm text-[#8794a8]">Cleaned</div>
                    <div className="text-2xl font-semibold tabular-nums text-white">{photoMetrics.cleanedCount}</div>
                    <div className="text-xs tabular-nums text-[#657185]">{formatBytes(photoMetrics.cleanedBytes)}</div>
                  </div>
                </div>

                {/* Proportional Multi-Segment Lifecycle Progress Bar */}
                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#8794a8]">Pipeline</span>
                    <span className="font-medium tabular-nums text-white">
                      {photoMetrics.weightedProgress}% · {photoMetrics.total}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-white/[0.07] overflow-hidden flex">
                    {photoMetrics.cleanedPct > 0 && (
                      <div
                        title={`Cleaned: ${photoMetrics.cleanedCount}`}
                        className="h-full bg-[#22c55e] transition-all duration-300"
                        style={{ width: `${photoMetrics.cleanedPct}%` }}
                      />
                    )}
                    {photoMetrics.uploadedOnlyPct > 0 && (
                      <div
                        title={`Uploaded: ${photoMetrics.uploadedTotalCount - photoMetrics.cleanedCount}`}
                        className="h-full bg-[#14b8a6] transition-all duration-300"
                        style={{ width: `${photoMetrics.uploadedOnlyPct}%` }}
                      />
                    )}
                    {photoMetrics.phonePct > 0 && (
                      <div
                        title={`On Phone: ${photoMetrics.phoneCount}`}
                        className="h-full bg-[#38bdf8] transition-all duration-300"
                        style={{ width: `${photoMetrics.phonePct}%` }}
                      />
                    )}
                    {photoMetrics.stagedPct > 0 && (
                      <div
                        title={`Staged: ${photoMetrics.stagedCount}`}
                        className="h-full bg-[#f59e0b]/70 transition-all duration-300"
                        style={{ width: `${photoMetrics.stagedPct}%` }}
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Media Ledger */}
              <Card className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="text-base font-semibold text-white">Ledger</span>
                    <span className="text-sm tabular-nums text-[#7b879c]">{filteredPhotoItems.length}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <SearchBar
                      value={photoSearch}
                      onChange={setPhotoSearch}
                      placeholder="Search"
                      title="Search filename or path"
                      className="w-44 sm:w-60"
                    />
                    <Popover
                      align="right"
                      widthClass="w-56"
                      trigger={({ open, toggle }) => (
                        <IconButton
                          size="sm"
                          variant="ghost"
                          icon={<SlidersHorizontal />}
                          title="Filter ledger status"
                          active={open || photoStatus !== 'all'}
                          onClick={toggle}
                        />
                      )}
                    >
                      <MenuSection label="Status">
                        <div className="flex flex-col gap-1">
                          {(
                            [
                              { id: 'all', label: 'All' },
                              { id: 'queued', label: 'Queued' },
                              { id: 'transferred', label: 'Phone' },
                              { id: 'uploaded', label: 'Uploaded' },
                              { id: 'cleaned', label: 'Cleaned' },
                            ] as const
                          ).map((st) => (
                            <TextButton
                              key={st.id}
                              size="sm"
                              active={photoStatus === st.id}
                              onClick={() => setPhotoStatus(st.id)}
                              className="justify-start"
                            >
                              {st.label}
                            </TextButton>
                          ))}
                        </div>
                      </MenuSection>
                    </Popover>
                    <IconButton
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 />}
                      title="Purge cleaned items from history"
                      disabled={photoMetrics.cleanedCount === 0}
                      loading={Boolean(busyMap.purgeCleaned)}
                      onClick={() =>
                        void postTaskAction({ action: 'clear_cleaned_phone_backup' }, 'purgeCleaned')
                      }
                    />
                  </div>
                </div>

                {filteredPhotoItems.length === 0 ? (
                  <EmptyState icon={<ImageIcon />} title="Empty" className="py-10" />
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-white/[0.07] text-sm font-semibold text-[#aeb8c9]">
                            <th className="py-3 pr-4">Item</th>
                            <th className="py-3 px-3">Type</th>
                            <th className="py-3 px-3">Size</th>
                            <th className="py-3 px-3">Status</th>
                            <th className="py-3 px-3">Time</th>
                            <th className="py-3 pl-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.06]">
                          {filteredPhotoItems.slice(0, 120).map((item) => (
                            <tr
                              key={item.id}
                              onClick={() => setLightboxItem(item)}
                              className="hover:bg-[#0d1016]/80 transition-colors cursor-pointer"
                            >
                              <td className="py-3 pr-4">
                                <div className="flex items-center gap-3 min-w-0">
                                  <MediaThumb
                                    src={resolveImmichAssetUrl(item, false)}
                                    alt={item.filename}
                                    fallback={item.mediaType === 'video' ? <Video /> : <ImageIcon />}
                                    className="w-12 h-12 rounded-lg shrink-0 border border-white/[0.07]"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-base font-semibold text-[#f4f6f9] truncate max-w-[300px]">
                                      {item.filename}
                                    </div>
                                    {item.error && (
                                      <div className="text-sm text-[#fca5a5] truncate max-w-[300px]">
                                        {item.error}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <Badge tone="neutral">
                                  {item.mediaType === 'video' ? 'Video' : 'Photo'}
                                </Badge>
                              </td>
                              <td className="py-3 px-3 text-sm tabular-nums text-[#cbd4e1]">
                                {formatBytes(item.sizeBytes)}
                              </td>
                              <td className="py-3 px-3">
                                <Badge tone={photoStatusTone(item.status)}>
                                  {photoStatusLabel(item.status)}
                                </Badge>
                              </td>
                              <td className="py-3 px-3 text-sm text-[#aeb8c9]">
                                {formatRelative(
                                  item.cleanedAt || item.uploadedAt || item.transferredAt || item.stagedAt
                                ) || '—'}
                              </td>
                              <td className="py-3 pl-3 text-right">
                                <IconButton
                                  size="sm"
                                  icon={<RotateCcw />}
                                  title="Re-queue item"
                                  loading={Boolean(busyMap[`retry_pb_${item.id}`])}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void postTaskAction(
                                      { action: 'retry_phone_backup_item', itemId: item.id },
                                      `retry_pb_${item.id}`
                                    );
                                  }}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Stacked Cards */}
                    <div className="md:hidden space-y-2.5">
                      {filteredPhotoItems.slice(0, 120).map((item) => (
                        <div
                          key={item.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setLightboxItem(item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setLightboxItem(item);
                            }
                          }}
                          className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] flex items-center gap-3 cursor-pointer hover:border-[#14b8a6]/60 transition-colors"
                        >
                          <MediaThumb
                            src={resolveImmichAssetUrl(item, false)}
                            alt={item.filename}
                            fallback={item.mediaType === 'video' ? <Video /> : <ImageIcon />}
                            className="w-14 h-14 rounded-xl shrink-0 border border-white/[0.07]"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-base font-semibold text-[#f4f6f9] truncate">
                              {item.filename}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone={photoStatusTone(item.status)}>
                                {photoStatusLabel(item.status)}
                              </Badge>
                              <Badge tone="neutral">{formatBytes(item.sizeBytes)}</Badge>
                            </div>
                            {item.error && (
                              <div className="text-sm text-[#fca5a5] truncate">{item.error}</div>
                            )}
                          </div>
                          <IconButton
                            size="sm"
                            icon={<RotateCcw />}
                            title="Re-queue item"
                            loading={Boolean(busyMap[`retry_pb_${item.id}`])}
                            onClick={(e) => {
                              e.stopPropagation();
                              void postTaskAction(
                                { action: 'retry_phone_backup_item', itemId: item.id },
                                `retry_pb_${item.id}`
                              );
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </Card>
            </div>
          )}

          {/* ── TAB 5: SYSTEM ── */}
          {activeTab === 'system' && (
            <div className="space-y-5">
              {/* Flat Hairline-Divided 4-Column Resource Strip */}
              <div className="rounded-xl bg-[#11141a] border border-white/[0.07] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.06] overflow-hidden">
                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-sm text-[#8794a8]">
                    <span className="inline-flex items-center gap-1.5"><KeyRound className="w-4 h-4 text-[#14b8a6]" /> LLMs</span>
                    <span className="text-xs text-[#657185] truncate">{studioConfig.detectedProvider || 'free'}</span>
                  </div>
                  <div className="text-2xl font-semibold tabular-nums text-white">
                    {validApiKeysCount}/{studioConfig.apiKeysCount ?? 0}
                  </div>
                  <div className="text-xs text-[#7b879c] tabular-nums">
                    {studioConfig.rateLimitRpm || 10} rpm · {studioConfig.apiMetrics?.artPromptRequests ?? 0} prompts
                  </div>
                </div>

                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-sm text-[#8794a8]">
                    <span className="inline-flex items-center gap-1.5"><Cpu className="w-4 h-4 text-[#9aa6b8]" /> CPU</span>
                    <Badge dot tone={studioStatus.activeCategory === 'cpu' ? 'accent' : 'neutral'}>
                      {studioStatus.activeCategory === 'cpu' ? 'Active' : 'Idle'}
                    </Badge>
                  </div>
                  <div className="text-base font-medium text-white truncate">
                    {studioConfig.sttEngine || 'whisper_tiny_local'}
                  </div>
                  <div className="text-xs text-[#7b879c] tabular-nums">
                    {(studioQueueBreakdown.transcriptionQueue?.length || 0) +
                      (studioQueueBreakdown.voiceQueue?.length || 0)}{' '}
                    queued
                  </div>
                </div>

                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-sm text-[#8794a8]">
                    <span className="inline-flex items-center gap-1.5"><Palette className="w-4 h-4 text-[#9aa6b8]" /> Art</span>
                    <span className="text-xs text-[#657185] truncate">{studioConfig.artProvider || 'pollinations_flux'}</span>
                  </div>
                  <div className="text-2xl font-semibold tabular-nums text-white">
                    {studioConfig.apiMetrics?.imagePaintRequests ?? 0}
                  </div>
                  <div className="text-xs text-[#7b879c] tabular-nums">
                    {studioQueueBreakdown.artQueue?.length || 0} queued · {studioConfig.imagesPerChapter || 3}/ch
                  </div>
                </div>

                <div className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-sm text-[#8794a8]">
                    <span className="inline-flex items-center gap-1.5"><Activity className="w-4 h-4 text-[#9aa6b8]" /> Quota</span>
                    <span className="text-xs tabular-nums text-[#9aa6b8]">{quotaPct}%</span>
                  </div>
                  <div className="text-2xl font-semibold tabular-nums text-white">
                    {quotaUsed}/{quotaMax}
                  </div>
                  <ProgressBar
                    percent={quotaPct}
                    tone={quotaPct >= 100 ? 'warn' : 'accent'}
                    height="sm"
                  />
                </div>
              </div>

              {/* System Logs & Event Telemetry */}
              <div className="rounded-xl bg-[#11141a] border border-white/[0.07] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Terminal className="w-5 h-5 text-[#14b8a6]" />
                    <span className="text-base font-semibold text-white">Logs</span>
                    <span className="text-sm tabular-nums text-[#7b879c]">{collapsedLogs.length}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <SearchBar
                      value={logSearch}
                      onChange={setLogSearch}
                      placeholder="Search"
                      title="Filter system logs"
                      className="w-44 sm:w-64"
                    />
                    <Popover
                      align="right"
                      widthClass="w-72"
                      trigger={({ open, toggle }) => (
                        <IconButton
                          size="sm"
                          variant="ghost"
                          icon={<SlidersHorizontal />}
                          title="Filter logs by level & scope"
                          active={open || logLevel !== 'all' || logScope !== 'all'}
                          badge={(logLevel !== 'all' ? 1 : 0) + (logScope !== 'all' ? 1 : 0) || undefined}
                          badgeTone="accent"
                          onClick={toggle}
                        />
                      )}
                    >
                      <MenuSection label="Level">
                        <div className="grid grid-cols-2 gap-1.5">
                          {(
                            [
                              { id: 'all', label: 'All' },
                              { id: 'info', label: 'Info' },
                              { id: 'warn', label: 'Warn' },
                              { id: 'error', label: 'Error' },
                            ] as const
                          ).map((lv) => (
                            <TextButton
                              key={lv.id}
                              size="sm"
                              active={logLevel === lv.id}
                              onClick={() => setLogLevel(lv.id)}
                            >
                              {lv.label}
                            </TextButton>
                          ))}
                        </div>
                      </MenuSection>
                      <MenuSection label="Scope">
                        <Select
                          value={logScope}
                          onChange={(v) => setLogScope(v as LogScopeFilter)}
                          title="Filter logs by subsystem"
                          options={[
                            { value: 'all', label: 'All' },
                            { value: 'stt', label: 'STT' },
                            { value: 'scheduler', label: 'Scheduler' },
                            { value: 'pixel', label: 'Pixel' },
                            { value: 'streamguard', label: 'StreamGuard' },
                            { value: 'dvr', label: 'DVR' },
                            { value: 'media', label: 'Media' },
                            { value: 'system', label: 'System' },
                          ]}
                        />
                      </MenuSection>
                    </Popover>
                  </div>
                </div>

                {collapsedLogs.length === 0 ? (
                  <EmptyState icon={<Terminal />} title="Empty" className="py-12" />
                ) : (
                  <div className="divide-y divide-white/[0.05] max-h-[560px] overflow-y-auto">
                    {collapsedLogs.map(({ key, entry, count }) => {
                      const dt = safeDate(entry.timestamp);
                      const timeStr = dt
                        ? dt.toLocaleTimeString([], {
                            hour12: false,
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })
                        : '—';

                      return (
                        <div
                          key={key}
                          className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-3 text-sm hover:bg-white/[0.02]"
                        >
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span className="font-mono tabular-nums text-[#657185]">{timeStr}</span>
                            <Badge
                              dot
                              tone={
                                entry.level === 'error'
                                  ? 'danger'
                                  : entry.level === 'warn'
                                    ? 'warn'
                                    : 'neutral'
                              }
                            >
                              {entry.category}
                            </Badge>
                            {count > 1 && <span className="text-xs font-mono text-[#5eead4]">×{count}</span>}
                          </div>
                          <div className="text-[#d6dde8] break-words flex-1 min-w-0">
                            {entry.message}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Photo / Video Lightbox Modal */}
      <Modal
        open={Boolean(lightboxItem)}
        onClose={() => setLightboxItem(null)}
        title={lightboxItem?.filename || 'Media'}
        size="xl"
        zIndexClass="z-[310]"
        footer={
          lightboxItem ? (
            <div className="flex flex-wrap items-center justify-between gap-3 w-full">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Badge tone={photoStatusTone(lightboxItem.status)}>
                  {photoStatusLabel(lightboxItem.status)}
                </Badge>
                <Badge tone="neutral">{formatBytes(lightboxItem.sizeBytes)}</Badge>
              </div>
              <IconButton
                size="sm"
                icon={<RotateCcw />}
                title="Re-queue item for transfer"
                loading={Boolean(busyMap[`retry_pb_${lightboxItem.id}`])}
                onClick={() =>
                  void postTaskAction(
                    { action: 'retry_phone_backup_item', itemId: lightboxItem.id },
                    `retry_pb_${lightboxItem.id}`
                  )
                }
              />
            </div>
          ) : undefined
        }
      >
        {lightboxItem && (
          <div className="space-y-3">
            {lightboxItem.mediaType === 'video' ? (
              <video
                key={lightboxItem.id}
                src={resolveImmichAssetUrl(lightboxItem, true)}
                poster={resolveImmichAssetUrl(lightboxItem, false)}
                controls
                autoPlay
                playsInline
                className="w-full max-h-[68dvh] rounded-xl bg-black border border-white/[0.07]"
              />
            ) : (
              <img
                src={resolveImmichAssetUrl(lightboxItem, true)}
                alt={lightboxItem.filename}
                onError={(e) => {
                  const fallback = resolveImmichAssetUrl(lightboxItem, false);
                  if (e.currentTarget.src !== fallback) {
                    e.currentTarget.src = fallback;
                  }
                }}
                className="w-full max-h-[68dvh] object-contain rounded-xl bg-[#0b0d10] border border-white/[0.07]"
              />
            )}
            <div className="text-sm font-mono text-[#aeb8c9] break-all">
              {lightboxItem.targetPath}
            </div>
            {lightboxItem.error && (
              <div className="p-3 rounded-xl bg-[#ef4444]/12 border border-[#ef4444]/40 text-sm text-[#fca5a5]">
                {lightboxItem.error}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Error Diagnostics Modal */}
      <Modal
        open={errorsModalOpen}
        onClose={() => setErrorsModalOpen(false)}
        title="Errors"
        size="lg"
        zIndexClass="z-[310]"
        headerLeft={<AlertTriangle className="w-6 h-6 text-[#ef4444]" />}
        headerRight={
          <div className="flex items-center gap-1.5">
            <IconButton
              size="sm"
              variant="primary"
              icon={<RotateCcw />}
              title="Retry all failed tasks"
              disabled={failedItems.length === 0}
              loading={Boolean(busyMap.retryAllFailed)}
              onClick={() =>
                void postTaskAction({ action: 'retry_all_failed_tasks' }, 'retryAllFailed')
              }
            />
            <IconButton
              size="sm"
              variant="danger"
              icon={<Trash2 />}
              title="Clear all failed task flags"
              disabled={failedItems.length === 0}
              loading={Boolean(busyMap.clearAllFailed)}
              onClick={() =>
                void postTaskAction({ action: 'clear_failed_tasks' }, 'clearAllFailed')
              }
            />
          </div>
        }
      >
        {failedItems.length === 0 ? (
          <EmptyState icon={<CheckCircle2 />} title="Clear" className="py-10" />
        ) : (
          <div className="space-y-3">
            {failedItems.map((err) => (
              <div
                key={err.id}
                className="p-3.5 rounded-xl bg-[#0d1016] border border-[#ef4444]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="danger">{err.stage}</Badge>
                    <span className="text-base font-semibold text-[#f4f6f9]">
                      {parseBookMeta(err.title).cleanTitle}
                    </span>
                    <span className="text-sm text-[#aeb8c9]">{err.item}</span>
                  </div>
                  <div className="text-sm text-[#fca5a5] break-words">{err.error}</div>
                </div>
                {err.bookKey && err.chapterKey && (
                  <IconButton
                    size="sm"
                    icon={<RotateCcw />}
                    title={`Retry ${err.item}`}
                    loading={Boolean(busyMap[`retry_item_${err.id}`])}
                    onClick={() =>
                      void postTaskAction(
                        {
                          action: 'retry_task_item',
                          bookKey: err.bookKey,
                          chapterKey: err.chapterKey,
                        },
                        `retry_item_${err.id}`
                      )
                    }
                  />
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Unified Cleaner Dialog */}
      <UnifiedCleanerDialog
        open={cleanerOpen}
        onClose={() => setCleanerOpen(false)}
        onSuccess={() => void fetchTasks(true)}
      />
    </div>
  );
}
