'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cpu,
  FolderOpen,
  Languages,
  ListOrdered,
  Subtitles,
  History,
  Play,
  Download,
  Trash2,
  FolderSync,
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
  ProgressBar,
  ConfirmDialog,
  EmptyState,
} from '@/ui/primitives';
import { formatBytes, formatClock } from '@/ui/utils/format';

interface CpuTelemetry {
  systemCpuPercent: number;
  cores: number;
  model: string;
  speedMhz: number;
  threadsAllocated: number;
  isProcessingActive: boolean;
  currentJob: {
    title: string;
    language: string;
    startedAt: string;
    elapsedSeconds: number;
    cpuPowerPct: number;
  } | null;
}

interface VideoLibrary {
  id: string;
  name: string;
  type: 'radarr' | 'sonarr' | 'iptv_dvr';
  color?: string;
  autoProcess: boolean;
  itemCount?: number;
}

interface SupportedLang {
  code: string;
  name: string;
  flag: string;
}

interface QueueItem {
  id: string;
  videoPath: string;
  mediaTitle: string;
  mediaType: 'movie' | 'episode' | 'recording';
  libraryId: string;
  libraryName: string;
  sizeBytes: number;
  addedTimestamp: number;
  priorityRank: number;
  status: 'queued' | 'processing' | 'completed' | 'failed';
}

interface SubtitleRecord {
  id: string;
  video_path: string;
  media_title: string;
  media_type?: string;
  library_id?: string;
  library_name?: string;
  language?: string;
  language_name?: string;
  sub_path: string;
  sub_size_bytes?: number;
  status: string;
  created_at?: string;
}

interface HistoryRecord {
  id: string;
  video_path: string;
  media_title: string;
  library_name?: string;
  language?: string;
  action?: string;
  status: 'completed' | 'failed' | 'running';
  duration_ms?: number;
  details?: string;
  created_at?: string;
}

interface VideoAiState {
  cpu: CpuTelemetry | null;
  libraries: VideoLibrary[];
  priorityRule: string;
  cpuThreads: number;
  queue: QueueItem[];
  subtitles: SubtitleRecord[];
  history: HistoryRecord[];
  targetLanguages: string[];
  supportedLanguages: SupportedLang[];
}

const PRIORITY_OPTIONS = [
  { value: 'recently_added', label: 'Newest' },
  { value: 'oldest_added', label: 'Oldest' },
  { value: 'alphabetical', label: 'Aâ€“Z' },
  { value: 'smallest_size', label: 'Smallest' },
];

const THREAD_PRESETS = [1, 2, 4, 8];

export function VideoAiSection() {
  const [state, setState] = useState<VideoAiState>({
    cpu: null,
    libraries: [],
    priorityRule: 'recently_added',
    cpuThreads: 2,
    queue: [],
    subtitles: [],
    history: [],
    targetLanguages: ['en', 'pt'],
    supportedLanguages: [],
  });
  const [loading, setLoading] = useState(true);
  const [threadBusy, setThreadBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [transcribingPath, setTranscribingPath] = useState<string | null>(null);
  const [translatingSubId, setTranslatingSubId] = useState<string | null>(null);
  const [deleteSubTarget, setDeleteSubTarget] = useState<SubtitleRecord | null>(null);
  const [deletingSub, setDeletingSub] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'completed' | 'failed'>('all');
  const [clearHistoryOpen, setClearHistoryOpen] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);

  const fetchVideoAi = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    try {
      const res = await fetch('/api/ai/video');
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.ok === false) return;
      setState({
        cpu: data.cpu || null,
        libraries: Array.isArray(data.libraries) ? data.libraries : [],
        priorityRule: data.priorityRule || 'recently_added',
        cpuThreads: Number(data.cpuThreads || data.cpu?.threadsAllocated || 2),
        queue: Array.isArray(data.queue) ? data.queue : [],
        subtitles: Array.isArray(data.subtitles) ? data.subtitles : [],
        history: Array.isArray(data.history) ? data.history : [],
        targetLanguages: Array.isArray(data.targetLanguages) ? data.targetLanguages : ['en'],
        supportedLanguages: Array.isArray(data.supportedLanguages) ? data.supportedLanguages : [],
      });
    } catch {
      // ignore transient poll failures
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchVideoAi();
    const timer = setInterval(() => void fetchVideoAi(), 3000);
    const onVis = () => {
      if (document.visibilityState === 'visible') void fetchVideoAi();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [fetchVideoAi]);

  const handleSetThreads = async (threads: number) => {
    const prev = state.cpuThreads;
    setState((s) => ({ ...s, cpuThreads: threads }));
    setThreadBusy(true);
    try {
      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_cpu_threads', threads }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'Failed to update threads');
      toast.success(`${threads}T allocated`);
    } catch (err: any) {
      setState((s) => ({ ...s, cpuThreads: prev }));
      toast.error(err?.message || 'Failed to update threads');
    } finally {
      setThreadBusy(false);
    }
  };

  const handleSyncToMedia = async () => {
    setSyncBusy(true);
    try {
      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_to_media' }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'Sync failed');
      toast.success(`Synced ${data.syncedCount ?? data.copied ?? 0} subtitles`);
    } catch (err: any) {
      toast.error(err?.message || 'Sync failed');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleToggleLibrary = async (libraryId: string, enabled: boolean) => {
    const prevLibs = state.libraries;
    setState((s) => ({
      ...s,
      libraries: s.libraries.map((l) => (l.id === libraryId ? { ...l, autoProcess: enabled } : l)),
    }));
    try {
      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_library', libraryId, enabled }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'Update failed');
      toast.success(enabled ? 'Library enabled' : 'Library paused');
    } catch (err: any) {
      setState((s) => ({ ...s, libraries: prevLibs }));
      toast.error(err?.message || 'Failed to update library');
    }
  };

  const handleToggleLanguage = async (code: string) => {
    const prev = state.targetLanguages;
    const exists = prev.includes(code);
    const next = exists ? prev.filter((c) => c !== code) : [...prev, code];
    if (next.length === 0) {
      toast.warning('Keep at least one language');
      return;
    }
    setState((s) => ({ ...s, targetLanguages: next }));
    try {
      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_target_languages', languages: next }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'Failed to save languages');
    } catch (err: any) {
      setState((s) => ({ ...s, targetLanguages: prev }));
      toast.error(err?.message || 'Failed to update languages');
    }
  };

  const handlePriorityChange = async (rule: string) => {
    const prev = state.priorityRule;
    setState((s) => ({ ...s, priorityRule: rule }));
    try {
      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_priority_rule', rule }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'Failed to set priority');
      void fetchVideoAi();
    } catch (err: any) {
      setState((s) => ({ ...s, priorityRule: prev }));
      toast.error(err?.message || 'Failed to update priority');
    }
  };

  const handleTranscribeNow = async (item: QueueItem) => {
    setTranscribingPath(item.videoPath);
    try {
      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'transcribe_now',
          videoPath: item.videoPath,
          mediaTitle: item.mediaTitle,
          targetLang: state.targetLanguages[0] || 'en',
          libraryId: item.libraryId,
          libraryName: item.libraryName,
          mediaType: item.mediaType,
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'Transcription failed');
      toast.success(`Transcribed ${item.mediaTitle}`);
      void fetchVideoAi();
    } catch (err: any) {
      toast.error(err?.message || 'Transcription failed');
    } finally {
      setTranscribingPath(null);
    }
  };

  const handleTranslateSubtitle = async (sub: SubtitleRecord) => {
    setTranslatingSubId(sub.id);
    try {
      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'translate_subtitle',
          subId: sub.id,
          videoPath: sub.video_path,
          targetLangs: state.targetLanguages,
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'Translation failed');
      toast.success('Translated');
      void fetchVideoAi();
    } catch (err: any) {
      toast.error(err?.message || 'Translation failed');
    } finally {
      setTranslatingSubId(null);
    }
  };

  const handleDeleteSubtitle = async () => {
    if (!deleteSubTarget) return;
    setDeletingSub(true);
    try {
      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_subtitle',
          id: deleteSubTarget.id,
          subPath: deleteSubTarget.sub_path,
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'Delete failed');
      toast.success('Subtitle removed');
      setDeleteSubTarget(null);
      void fetchVideoAi();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete subtitle');
    } finally {
      setDeletingSub(false);
    }
  };

  const handleClearHistory = async () => {
    setClearingHistory(true);
    try {
      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear_history' }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'Clear failed');
      toast.success('History cleared');
      setClearHistoryOpen(false);
      void fetchVideoAi();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to clear history');
    } finally {
      setClearingHistory(false);
    }
  };

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'all') return state.history;
    return state.history.filter((h) => h.status === historyFilter);
  }, [state.history, historyFilter]);

  const cpuPct = state.cpu?.systemCpuPercent ?? 0;
  const cpuTone: 'ok' | 'warn' | 'danger' = cpuPct >= 85 ? 'danger' : cpuPct >= 65 ? 'warn' : 'ok';

  return (
    <div className="space-y-6">
      {/* Row 1: Power + Libraries */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Power */}
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Cpu className="w-6 h-6 text-[#14b8a6]" />
              <h2 className="text-xl font-semibold text-white">Power</h2>
              <Badge tone={state.cpu?.isProcessingActive ? 'warn' : 'ok'}>
                {state.cpu?.isProcessingActive ? 'Active' : 'Idle'}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <IconButton
                icon={<FolderSync />}
                title="Sync generated subtitles into media folders"
                size="sm"
                loading={syncBusy}
                onClick={() => void handleSyncToMedia()}
              />
              <IconButton
                icon={<RefreshCw />}
                title="Refresh telemetry"
                size="sm"
                onClick={() => void fetchVideoAi()}
              />
            </div>
          </div>

          <div className="space-y-2 p-4 rounded-xl bg-[#0d1016] border border-white/[0.07]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-[#aeb8c9] truncate" title={state.cpu?.model || 'CPU'}>
                {state.cpu?.model || (loading ? '...' : 'CPU')}
              </span>
              <span className="text-lg font-semibold text-white tabular-nums shrink-0">
                {cpuPct}%
              </span>
            </div>
            <ProgressBar percent={cpuPct} tone={cpuTone} />
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Badge tone="neutral">{state.cpu?.cores ?? 'â€”'} Cores</Badge>
              <Badge tone="accent">{state.cpuThreads}T</Badge>
            </div>
          </div>

          {/* Thread Allocation Presets */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-base font-medium text-[#cbd4e1]">Threads</span>
            <div className="flex flex-wrap items-center gap-2">
              {THREAD_PRESETS.map((t) => (
                <TextButton
                  key={t}
                  size="sm"
                  active={state.cpuThreads === t}
                  disabled={threadBusy}
                  title={`Allocate ${t} CPU thread${t > 1 ? 's' : ''} for Whisper`}
                  onClick={() => void handleSetThreads(t)}
                >
                  {t}T
                </TextButton>
              ))}
            </div>
          </div>

          {/* Active Job */}
          {state.cpu?.currentJob && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-[#0d1016] border border-[#14b8a6]/40">
              <span className="text-base font-semibold text-white truncate">
                {state.cpu.currentJob.title}
              </span>
              <div className="flex items-center gap-2">
                <Badge tone="info">{state.cpu.currentJob.language.toUpperCase()}</Badge>
                <Badge tone="accent">{formatClock(state.cpu.currentJob.elapsedSeconds)}</Badge>
              </div>
            </div>
          )}
        </Card>

        {/* 2. Libraries */}
        <Card padding="lg" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <FolderOpen className="w-6 h-6 text-[#14b8a6]" />
              <h2 className="text-xl font-semibold text-white">Libraries</h2>
              <Badge tone="accent">{state.libraries.length}</Badge>
            </div>
          </div>

          {state.libraries.length === 0 ? (
            <EmptyState icon={<FolderOpen />} title="None" />
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {state.libraries.map((lib) => (
                <div
                  key={lib.id}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-base font-semibold text-white truncate">{lib.name}</span>
                    <Badge tone="neutral">{lib.type}</Badge>
                    {typeof lib.itemCount === 'number' && (
                      <Badge tone="info">{lib.itemCount}</Badge>
                    )}
                  </div>
                  <Switch
                    checked={Boolean(lib.autoProcess)}
                    onChange={(v) => void handleToggleLibrary(lib.id, v)}
                    title={`Toggle Auto-STT for ${lib.name}`}
                  />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* 3. Languages */}
      <Card padding="lg" className="space-y-4">
        <div className="flex items-center gap-2.5">
          <Languages className="w-6 h-6 text-[#14b8a6]" />
          <h2 className="text-xl font-semibold text-white">Languages</h2>
          <Badge tone="accent">{state.targetLanguages.length}</Badge>
        </div>

        <div className="flex flex-wrap gap-2">
          {state.supportedLanguages.map((lang) => {
            const active = state.targetLanguages.includes(lang.code);
            return (
              <button
                key={lang.code}
                type="button"
                title={`${active ? 'Disable' : 'Enable'} ${lang.name} (${lang.code.toUpperCase()})`}
                onClick={() => void handleToggleLanguage(lang.code)}
                className={`inline-flex items-center gap-2 h-11 px-3.5 rounded-xl border text-base font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-white'
                    : 'bg-[#0d1016] border-white/[0.07] text-[#aeb8c9] hover:border-white/[0.16] hover:text-white'
                }`}
              >
                <span className="text-lg leading-none">{lang.flag}</span>
                <span>{lang.name}</span>
              </button>
            );
          })}
        </div>
      </Card>

      {/* 4. Queue */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ListOrdered className="w-6 h-6 text-[#14b8a6]" />
            <h2 className="text-xl font-semibold text-white">Queue</h2>
            <Badge tone="accent">{state.queue.length}</Badge>
          </div>
          <Select
            value={state.priorityRule}
            onChange={(v) => void handlePriorityChange(v)}
            options={PRIORITY_OPTIONS}
            title="Queue priority order"
            className="w-44"
          />
        </div>

        {state.queue.length === 0 ? (
          <EmptyState icon={<ListOrdered />} title="Empty" />
        ) : (
          <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
            {state.queue.slice(0, 60).map((item, idx) => (
              <div
                key={item.id || `${item.videoPath}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neutral">#{idx + 1}</Badge>
                    <span className="text-base font-semibold text-white truncate">
                      {item.mediaTitle}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="info">{item.libraryName}</Badge>
                    {item.sizeBytes > 0 && (
                      <Badge tone="neutral">{formatBytes(item.sizeBytes)}</Badge>
                    )}
                  </div>
                </div>
                <IconButton
                  icon={<Play />}
                  title={`Transcribe ${item.mediaTitle} now`}
                  variant="primary"
                  size="sm"
                  loading={transcribingPath === item.videoPath}
                  disabled={transcribingPath !== null}
                  onClick={() => void handleTranscribeNow(item)}
                />
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* 5. Subtitles */}
      <Card padding="lg" className="space-y-4">
        <div className="flex items-center gap-2.5">
          <Subtitles className="w-6 h-6 text-[#14b8a6]" />
          <h2 className="text-xl font-semibold text-white">Subtitles</h2>
          <Badge tone="accent">{state.subtitles.length}</Badge>
        </div>

        {state.subtitles.length === 0 ? (
          <EmptyState icon={<Subtitles />} title="Empty" />
        ) : (
          <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
            {state.subtitles.map((sub) => (
              <div
                key={sub.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-white truncate">
                      {sub.media_title}
                    </span>
                    {sub.language && (
                      <Badge tone="accent">{sub.language.toUpperCase()}</Badge>
                    )}
                    {sub.sub_size_bytes ? (
                      <Badge tone="neutral">{formatBytes(sub.sub_size_bytes)}</Badge>
                    ) : null}
                  </div>
                  <div className="text-sm font-mono text-[#7f8ba0] truncate" title={sub.sub_path}>
                    {sub.sub_path}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <IconButton
                    icon={<Languages />}
                    title={`Translate to ${state.targetLanguages.join(', ').toUpperCase()}`}
                    size="sm"
                    loading={translatingSubId === sub.id}
                    onClick={() => void handleTranslateSubtitle(sub)}
                  />
                  <a
                    href={`/api/theater/subtitles?fetchVttPath=${encodeURIComponent(sub.sub_path)}`}
                    download
                    title="Download subtitle file"
                    className="inline-flex items-center justify-center h-10 min-w-10 px-2.5 rounded-lg bg-[#1b212b] border border-white/[0.1] text-[#dce3ee] hover:bg-[#232b38] hover:text-white transition-colors"
                  >
                    <Download className="w-5 h-5" />
                  </a>
                  <IconButton
                    icon={<Trash2 />}
                    title={`Delete subtitle for ${sub.media_title}`}
                    variant="danger"
                    size="sm"
                    onClick={() => setDeleteSubTarget(sub)}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* 6. History */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <History className="w-6 h-6 text-[#14b8a6]" />
            <h2 className="text-xl font-semibold text-white">History</h2>
            <Badge tone="accent">{filteredHistory.length}</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['all', 'completed', 'failed'] as const).map((f) => (
              <TextButton
                key={f}
                size="sm"
                active={historyFilter === f}
                onClick={() => setHistoryFilter(f)}
              >
                {f === 'all' ? 'All' : f === 'completed' ? 'Done' : 'Failed'}
              </TextButton>
            ))}
            <IconButton
              icon={<Trash2 />}
              title="Clear processing history"
              variant="danger"
              size="sm"
              disabled={state.history.length === 0}
              onClick={() => setClearHistoryOpen(true)}
            />
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <EmptyState icon={<History />} title="Empty" />
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {filteredHistory.map((h) => (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={h.status === 'completed' ? 'ok' : h.status === 'failed' ? 'danger' : 'info'}>
                      {h.status}
                    </Badge>
                    <span className="text-base font-semibold text-white truncate">
                      {h.media_title}
                    </span>
                    {h.language && <Badge tone="neutral">{h.language.toUpperCase()}</Badge>}
                  </div>
                  {h.details && (
                    <div className="text-sm text-[#aeb8c9] truncate" title={h.details}>
                      {h.details}
                    </div>
                  )}
                </div>
                {h.duration_ms ? (
                  <Badge tone="neutral">{formatClock(Math.round(h.duration_ms / 1000))}</Badge>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(deleteSubTarget)}
        onClose={() => setDeleteSubTarget(null)}
        onConfirm={handleDeleteSubtitle}
        title="Delete"
        message={deleteSubTarget ? deleteSubTarget.media_title : ''}
        variant="danger"
        confirmTitle="Delete subtitle"
        loading={deletingSub}
      />

      <ConfirmDialog
        open={clearHistoryOpen}
        onClose={() => setClearHistoryOpen(false)}
        onConfirm={handleClearHistory}
        title="Clear"
        message={`${state.history.length}`}
        variant="danger"
        confirmTitle="Clear all video AI history"
        loading={clearingHistory}
      />
    </div>
  );
}
