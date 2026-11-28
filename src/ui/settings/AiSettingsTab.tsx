'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sliders,
  Table2,
  Cpu,
  KeyRound,
  Plus,
  Trash2,
  Unlink,
  Eye,
  EyeOff,
  Check,
  Sparkles,
  Image as ImageIcon,
  Gauge,
  Mic,
  FileText,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Save,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Card,
  Badge,
  IconButton,
  TextButton,
  IconTabs,
  Switch,
  Select,
  NumberField,
  TextField,
  ProgressBar,
  ConfirmDialog,
} from '@/ui/primitives';
import { AudiobookVoicePicker, UnifiedCleanerDialog, UNIFIED_ART_STYLES } from '@/ui/shared';
import { VideoAiSection } from './VideoAiSection';

export type AiSubTab = 'studio' | 'matrix' | 'video';

interface ApiKeyProbe {
  provider: string;
  label: string;
  providerLabel?: string;
  valid: boolean;
  tier: string;
  rateLimitInfo: string;
  recommendedRpm: number;
  rateLimitRpm?: number;
  recommendedDailyQuota: number;
  message: string;
  statusMessage?: string;
}

interface StudioApiKeyEntry {
  id: string;
  key: string;
  maskedKey: string;
  provider: string;
  label: string;
  role: 'primary' | 'backup';
  enabled: boolean;
  valid: boolean;
  tier: string;
  rateLimitInfo: string;
  requestsCount: number;
  successCount: number;
  errorCount: number;
  lastError?: string;
}

interface StudioConfig {
  enabled: boolean;
  aiPaused?: boolean;
  aiFeaturesEnabled?: boolean;
  transcribeEnabled?: boolean;
  sceningEnabled?: boolean;
  imagingEnabled?: boolean;
  voiceEnabled?: boolean;
  autoGroupSeriesEnabled?: boolean;
  scheduleMode: 'continuous_low_cpu' | 'hourly' | 'overnight' | 'manual_only';
  cpuThreads: number;
  voiceNarrationMode?: 'timbre_filter' | 'neural_tts';
  defaultActivePersonas?: string[];
  defaultActiveTimbres?: string[];
  artProvider: 'pollinations_flux' | 'openai' | 'gemini' | 'custom';
  detectedProvider?: string;
  apiKeys?: StudioApiKeyEntry[];
  keyPool?: StudioApiKeyEntry[];
  keyRoutingMode?: 'failover' | 'load_balance';
  apiMetrics?: {
    totalRequests: number;
    totalSuccess: number;
    totalErrors: number;
  };
  dailyImageQuota: number;
  maxRequestsPerMinute: number;
  imagesGeneratedToday: number;
  artStyle: string;
  artResolution: '1024x1024' | '1280x720' | '1536x1024' | '768x768';
  artFocus: 'auto-choice' | 'characters' | 'ambient' | 'theme' | 'landscapes';
  dynamicPromptEnabled: boolean;
  customPromptTemplate: string;
  lastKeyProbe?: ApiKeyProbe | null;
}

interface ImageProviderEntry {
  id: 'pollinations_flux' | 'gemini' | 'openai' | 'custom';
  name: string;
  enabled: boolean;
  dailyQuota: number;
}

const DEFAULT_CONFIG: StudioConfig = {
  enabled: true,
  aiFeaturesEnabled: true,
  transcribeEnabled: true,
  sceningEnabled: true,
  imagingEnabled: true,
  voiceEnabled: false,
  autoGroupSeriesEnabled: true,
  scheduleMode: 'continuous_low_cpu',
  cpuThreads: 2,
  voiceNarrationMode: 'timbre_filter',
  defaultActivePersonas: ['original'],
  defaultActiveTimbres: ['original'],
  artProvider: 'pollinations_flux',
  detectedProvider: 'free',
  apiKeys: [],
  keyPool: [],
  keyRoutingMode: 'failover',
  apiMetrics: { totalRequests: 0, totalSuccess: 0, totalErrors: 0 },
  dailyImageQuota: 50,
  maxRequestsPerMinute: 5,
  imagesGeneratedToday: 0,
  artStyle: 'Auto',
  artResolution: '1280x720',
  artFocus: 'auto-choice',
  dynamicPromptEnabled: true,
  customPromptTemplate: 'Rich atmospheric book illustration, detailed lighting, no text or watermarks.',
  lastKeyProbe: null,
};

const DEFAULT_PROVIDERS: ImageProviderEntry[] = [
  { id: 'pollinations_flux', name: 'Pollinations Flux', enabled: true, dailyQuota: 50 },
  { id: 'gemini', name: 'Google Imagen', enabled: true, dailyQuota: 50 },
  { id: 'openai', name: 'OpenAI DALL-E', enabled: false, dailyQuota: 50 },
  { id: 'custom', name: 'Custom', enabled: false, dailyQuota: 50 },
];

const SCHEDULE_OPTIONS = [
  { value: 'continuous_low_cpu', label: 'Continuous' },
  { value: 'hourly', label: 'Hourly' },
  { value: 'overnight', label: 'Overnight' },
  { value: 'manual_only', label: 'Manual' },
];

const RESOLUTION_OPTIONS = [
  { value: '1280x720', label: '1280×720' },
  { value: '1024x1024', label: '1024×1024' },
  { value: '1536x1024', label: '1536×1024' },
  { value: '768x768', label: '768×768' },
];

const FOCUS_OPTIONS = [
  { value: 'auto-choice', label: 'Auto' },
  { value: 'characters', label: 'Characters' },
  { value: 'ambient', label: 'Ambient' },
  { value: 'landscapes', label: 'Landscapes' },
];

const DAILY_CAP_PRESETS = [15, 50, 85, 100];
const RPM_PRESETS = [2, 5, 10, 15];
const THREAD_OPTIONS = [1, 2, 3, 4, 6, 8];

type PipelineStageKey = 'transcribeEnabled' | 'sceningEnabled' | 'imagingEnabled' | 'voiceEnabled';

/**
 * Enforces strict cascading dependencies everywhere:
 * transcribeEnabled -> sceningEnabled -> imagingEnabled & voiceEnabled
 */
function computeCascadingPipelinePatch(
  stage: PipelineStageKey,
  nextVal: boolean
): Partial<StudioConfig> {
  if (stage === 'transcribeEnabled') {
    if (!nextVal) {
      return {
        transcribeEnabled: false,
        sceningEnabled: false,
        imagingEnabled: false,
        voiceEnabled: false,
      };
    }
    return { transcribeEnabled: true };
  }
  if (stage === 'sceningEnabled') {
    if (!nextVal) {
      return {
        sceningEnabled: false,
        imagingEnabled: false,
        voiceEnabled: false,
      };
    }
    return { transcribeEnabled: true, sceningEnabled: true };
  }
  if (stage === 'imagingEnabled') {
    return nextVal
      ? { transcribeEnabled: true, sceningEnabled: true, imagingEnabled: true }
      : { imagingEnabled: false };
  }
  // voiceEnabled
  return nextVal
    ? { transcribeEnabled: true, sceningEnabled: true, voiceEnabled: true }
    : { voiceEnabled: false };
}

export interface AiSettingsTabProps {
  initialSubTab?: AiSubTab;
  initialMedia?: string;
  onSubTabChange?: (sub: AiSubTab) => void;
}

export function AiSettingsTab({ initialSubTab, initialMedia, onSubTabChange }: AiSettingsTabProps) {
  const [subTab, setSubTab] = useState<AiSubTab>(() => {
    if (initialMedia === 'video') return 'video';
    return initialSubTab || 'studio';
  });

  useEffect(() => {
    if (initialMedia === 'video') {
      setSubTab('video');
    } else if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, initialMedia]);

  const handleSelectSubTab = (id: string) => {
    const next = id as AiSubTab;
    setSubTab(next);
    onSubTabChange?.(next);
  };

  const [config, setConfig] = useState<StudioConfig>(DEFAULT_CONFIG);
  const [saving, setSaving] = useState(false);

  // API Key inputs
  const [primaryKeyInput, setPrimaryKeyInput] = useState('');
  const [showPrimaryKey, setShowPrimaryKey] = useState(false);
  const [verifyingKey, setVerifyingKey] = useState(false);
  const [disconnectKeyTarget, setDisconnectKeyTarget] = useState<StudioApiKeyEntry | null>(null);
  const [removingKey, setRemovingKey] = useState(false);

  const [backupKeyInput, setBackupKeyInput] = useState('');
  const [backupLabelInput, setBackupLabelInput] = useState('');
  const [addingBackup, setAddingBackup] = useState(false);
  const [routingBusy, setRoutingBusy] = useState(false);

  // Image providers priority state
  const [providers, setProviders] = useState<ImageProviderEntry[]>(DEFAULT_PROVIDERS);
  const providersInitRef = useRef(false);

  // Voice draft state (kept synced with config unless actively saving)
  const [voiceStyles, setVoiceStyles] = useState<string[]>(['original']);
  const [voicePersons, setVoicePersons] = useState<string[]>(['original']);

  // Custom prompt draft (never clobbered by 5s poll while user is typing!)
  const [promptDraft, setPromptDraft] = useState(DEFAULT_CONFIG.customPromptTemplate);
  const promptFocusedRef = useRef(false);

  // Cleaner modal
  const [cleanerOpen, setCleanerOpen] = useState(false);

  // Real Video AI state for Matrix tab
  const [videoLibs, setVideoLibs] = useState<Array<{ id: string; name: string; autoProcess: boolean }>>([]);
  const [videoLangs, setVideoLangs] = useState<string[]>([]);
  const [togglingVideoMatrix, setTogglingVideoMatrix] = useState(false);

  const hydrateFromConfig = useCallback((cfg: StudioConfig) => {
    setConfig(cfg);
    setVoiceStyles(
      Array.isArray(cfg.defaultActiveTimbres) && cfg.defaultActiveTimbres.length > 0
        ? cfg.defaultActiveTimbres
        : ['original']
    );
    setVoicePersons(
      Array.isArray(cfg.defaultActivePersonas) && cfg.defaultActivePersonas.length > 0
        ? cfg.defaultActivePersonas
        : ['original']
    );
    if (!promptFocusedRef.current) {
      setPromptDraft(cfg.customPromptTemplate || '');
    }
    if (!providersInitRef.current) {
      providersInitRef.current = true;
      setProviders((prev) => {
        const sorted = [...prev].sort((a, b) =>
          a.id === cfg.artProvider ? -1 : b.id === cfg.artProvider ? 1 : 0
        );
        return sorted.map((p) => ({
          ...p,
          enabled: p.id === cfg.artProvider ? true : p.enabled,
          dailyQuota: cfg.dailyImageQuota || p.dailyQuota,
        }));
      });
    }
  }, []);

  const fetchStudio = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    try {
      const res = await fetch('/api/theater/audiobooks/studio');
      const data = await res.json().catch(() => ({} as any));
      if (res.ok && data.config) {
        hydrateFromConfig({ ...DEFAULT_CONFIG, ...data.config });
      }
    } catch {
      // ignore transient poll failures
    }
  }, [hydrateFromConfig]);

  const fetchVideoMatrix = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    try {
      const res = await fetch('/api/ai/video');
      const data = await res.json().catch(() => ({} as any));
      if (res.ok && data.ok !== false) {
        setVideoLibs(Array.isArray(data.libraries) ? data.libraries : []);
        setVideoLangs(Array.isArray(data.targetLanguages) ? data.targetLanguages : []);
      }
    } catch {
      // ignore
    }
  }, []);

  // Poll Studio every 5s ONLY when studio or matrix subtab is active & visible
  useEffect(() => {
    if (subTab === 'video') return;
    void fetchStudio();
    if (subTab === 'matrix') void fetchVideoMatrix();
    const timer = setInterval(() => {
      void fetchStudio();
      if (subTab === 'matrix') void fetchVideoMatrix();
    }, 5000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void fetchStudio();
        if (subTab === 'matrix') void fetchVideoMatrix();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [subTab, fetchStudio, fetchVideoMatrix]);

  const saveConfigPatch = useCallback(
    async (patch: Partial<StudioConfig>, silent = false) => {
      const prev = config;
      setConfig((c) => ({ ...c, ...patch }));
      setSaving(true);
      try {
        const res = await fetch('/api/theater/audiobooks/studio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'save_config', config: patch }),
        });
        const data = await res.json().catch(() => ({} as any));
        if (!res.ok || data.success === false) {
          throw new Error(data.error || 'Failed to save configuration');
        }
        if (data.config) {
          hydrateFromConfig({ ...DEFAULT_CONFIG, ...data.config });
        }
        if (!silent) toast.success('Saved');
      } catch (err: any) {
        setConfig(prev);
        toast.error(err?.message || 'Save failed');
      } finally {
        setSaving(false);
      }
    },
    [config, hydrateFromConfig]
  );

  // Key actions
  const handleDetectPrimaryKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = primaryKeyInput.trim();
    if (!clean) {
      toast.warning('Enter an API key');
      return;
    }
    setVerifyingKey(true);
    try {
      const res = await fetch('/api/theater/audiobooks/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'detect_api_key', apiKey: clean }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Key verification failed');
      }
      if (data.config) hydrateFromConfig({ ...DEFAULT_CONFIG, ...data.config });
      setPrimaryKeyInput('');
      toast.success(data.probe?.label ? `Verified ${data.probe.label}` : 'API key verified');
    } catch (err: any) {
      toast.error(err?.message || 'Verification failed');
    } finally {
      setVerifyingKey(false);
    }
  };

  const handleAddBackupKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = backupKeyInput.trim();
    if (!clean) {
      toast.warning('Enter a backup key');
      return;
    }
    setAddingBackup(true);
    try {
      const res = await fetch('/api/theater/audiobooks/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_backup_api_key',
          apiKey: clean,
          label: backupLabelInput.trim() || undefined,
          role: 'backup',
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to add backup key');
      }
      if (data.config) hydrateFromConfig({ ...DEFAULT_CONFIG, ...data.config });
      setBackupKeyInput('');
      setBackupLabelInput('');
      toast.success('Backup key added');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add backup key');
    } finally {
      setAddingBackup(false);
    }
  };

  const handleRemoveKey = async () => {
    if (!disconnectKeyTarget) return;
    setRemovingKey(true);
    try {
      const res = await fetch('/api/theater/audiobooks/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove_api_key', keyId: disconnectKeyTarget.id }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to remove key');
      }
      if (data.config) hydrateFromConfig({ ...DEFAULT_CONFIG, ...data.config });
      setDisconnectKeyTarget(null);
      toast.success('Key removed');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to remove key');
    } finally {
      setRemovingKey(false);
    }
  };

  const handleSetRoutingMode = async (mode: 'failover' | 'load_balance') => {
    setRoutingBusy(true);
    const prev = config.keyRoutingMode || 'failover';
    setConfig((c) => ({ ...c, keyRoutingMode: mode }));
    try {
      const res = await fetch('/api/theater/audiobooks/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_key_routing_mode', mode }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.success === false) throw new Error(data.error || 'Routing update failed');
      if (data.config) hydrateFromConfig({ ...DEFAULT_CONFIG, ...data.config });
      toast.success(mode === 'load_balance' ? 'Round-robin active' : 'Failover active');
    } catch (err: any) {
      setConfig((c) => ({ ...c, keyRoutingMode: prev }));
      toast.error(err?.message || 'Failed to update routing');
    } finally {
      setRoutingBusy(false);
    }
  };

  // Image provider ordering
  const handleMoveProvider = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= providers.length) return;
    const next = [...providers];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    setProviders(next);
    const primary = next.find((p) => p.enabled) || next[0];
    void saveConfigPatch({ artProvider: primary.id });
  };

  const handleToggleProvider = (id: ImageProviderEntry['id'], enabled: boolean) => {
    const next = providers.map((p) => (p.id === id ? { ...p, enabled } : p));
    setProviders(next);
    const primary = next.find((p) => p.enabled) || next[0];
    void saveConfigPatch({ artProvider: primary.id });
  };

  const handleCommitProviderQuota = (id: ImageProviderEntry['id'], quota: number) => {
    const safe = Math.max(0, Math.round(quota));
    setProviders((prev) => prev.map((p) => (p.id === id ? { ...p, dailyQuota: safe } : p)));
    void saveConfigPatch({ dailyImageQuota: safe });
  };

  const handleResetDailyQuota = async () => {
    try {
      const res = await fetch('/api/theater/audiobooks/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_daily_quota' }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.success === false) throw new Error(data.error || 'Reset failed');
      if (data.config) hydrateFromConfig({ ...DEFAULT_CONFIG, ...data.config });
      toast.success('Daily quota reset');
    } catch (err: any) {
      toast.error(err?.message || 'Reset failed');
    }
  };

  // Voice picker toggles
  const handleToggleStyle = (id: string) => {
    setVoiceStyles((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((s) => s !== id) : [...prev, id];
      return next.length > 0 ? next : ['original'];
    });
  };

  const handleTogglePerson = (id: string) => {
    setVoicePersons((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((p) => p !== id) : [...prev, id];
      return next.length > 0 ? next : ['original'];
    });
  };

  const handleSaveVoice = () => {
    void saveConfigPatch({
      defaultActiveTimbres: voiceStyles,
      defaultActivePersonas: voicePersons,
    });
  };

  // Video matrix bulk toggle
  const anyVideoLibEnabled = videoLibs.some((l) => l.autoProcess);
  const handleToggleAllVideoLibs = async (enabled: boolean) => {
    if (videoLibs.length === 0) return;
    setTogglingVideoMatrix(true);
    const prev = videoLibs;
    setVideoLibs((libs) => libs.map((l) => ({ ...l, autoProcess: enabled })));
    try {
      await Promise.all(
        videoLibs.map(async (lib) => {
          const r = await fetch('/api/ai/video', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'toggle_library', libraryId: lib.id, enabled }),
          });
          if (!r.ok) throw new Error('Update failed');
        })
      );
      toast.success(enabled ? 'Video STT enabled' : 'Video STT paused');
    } catch {
      setVideoLibs(prev);
      toast.error('Failed to update video libraries');
    } finally {
      setTogglingVideoMatrix(false);
    }
  };

  const keyPool = useMemo<StudioApiKeyEntry[]>(
    () => (Array.isArray(config.apiKeys) && config.apiKeys.length > 0 ? config.apiKeys : config.keyPool || []),
    [config.apiKeys, config.keyPool]
  );
  const primaryKey = useMemo(
    () => keyPool.find((k) => k.role === 'primary') || keyPool[0] || null,
    [keyPool]
  );

  const masterAi = config.aiFeaturesEnabled !== false;
  const transcribeOn = masterAi && config.transcribeEnabled !== false;
  const sceningOn = transcribeOn && config.sceningEnabled !== false;
  const imagingOn = sceningOn && config.imagingEnabled !== false;
  const voiceOn = sceningOn && Boolean(config.voiceEnabled);

  const dailyPct =
    config.dailyImageQuota > 0
      ? Math.min(100, Math.round(((config.imagesGeneratedToday || 0) / config.dailyImageQuota) * 100))
      : 0;

  const probe = config.lastKeyProbe;
  const resolvedProviderRpm =
    probe?.rateLimitRpm ?? probe?.recommendedRpm ?? config.maxRequestsPerMinute ?? 0;
  const resolvedDailyLimit = probe?.recommendedDailyQuota ?? config.dailyImageQuota ?? 0;

  const artStyleOptions = useMemo(() => {
    const base = UNIFIED_ART_STYLES.map((s) => ({ value: s, label: s }));
    if (config.artStyle && !UNIFIED_ART_STYLES.includes(config.artStyle)) {
      base.unshift({ value: config.artStyle, label: config.artStyle });
    }
    return base;
  }, [config.artStyle]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <IconTabs
          activeId={subTab}
          onChange={handleSelectSubTab}
          items={[
            { id: 'studio', icon: <Sliders />, title: 'Studio — Keys, Pipeline, Images, Limits, Voice & Prompts' },
            { id: 'matrix', icon: <Table2 />, title: 'Matrix — Feature Toggles Across Media' },
            { id: 'video', icon: <Cpu />, title: 'Video — Whisper CPU Subtitle Engine' },
          ]}
        />
        {subTab !== 'video' && (
          <IconButton
            icon={<RefreshCw />}
            title="Refresh AI configuration"
            size="sm"
            onClick={() => void fetchStudio()}
          />
        )}
      </div>

      {/* ── Subtab 1: Studio ── */}
      {subTab === 'studio' && (
        <div className="space-y-6">
          {/* Card 1: API Key & Pool */}
          <Card padding="lg" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-6 h-6 text-[#14b8a6]" />
                <h2 className="text-xl font-semibold text-white">Keys</h2>
                <Badge tone={primaryKey?.valid ? 'ok' : 'neutral'}>
                  {primaryKey ? primaryKey.label : 'Free'}
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <TextButton
                  size="sm"
                  active={(config.keyRoutingMode || 'failover') === 'failover'}
                  disabled={routingBusy}
                  title="Use primary key and switch to backup only on rate-limit or error"
                  onClick={() => void handleSetRoutingMode('failover')}
                >
                  Failover
                </TextButton>
                <TextButton
                  size="sm"
                  active={config.keyRoutingMode === 'load_balance'}
                  disabled={routingBusy}
                  title="Distribute requests across all keys in round-robin load-balance mode"
                  onClick={() => void handleSetRoutingMode('load_balance')}
                >
                  Balance
                </TextButton>
              </div>
            </div>

            {/* Active Verified Key Summary */}
            {primaryKey && (
              <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <Badge tone={primaryKey.valid ? 'ok' : 'danger'}>
                      {primaryKey.valid ? 'Verified' : 'Error'}
                    </Badge>
                    <span className="text-lg font-semibold text-white truncate">
                      {probe?.providerLabel || primaryKey.label}
                    </span>
                    <span className="text-sm font-mono text-[#aeb8c9]">
                      {primaryKey.maskedKey}
                    </span>
                    {primaryKey.tier && <Badge tone="info">{primaryKey.tier}</Badge>}
                  </div>
                  <IconButton
                    icon={<Unlink />}
                    title="Disconnect active API key"
                    variant="danger"
                    size="sm"
                    onClick={() => setDisconnectKeyTarget(primaryKey)}
                  />
                </div>

                {/* Real Provider Health & Quota Meters (NO hardcoded Gemini values) */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-[#11141a] border border-white/[0.07]">
                    <div className="text-sm text-[#7f8ba0]">Rate</div>
                    <div className="text-base font-semibold text-white tabular-nums mt-0.5 truncate" title={primaryKey.rateLimitInfo || probe?.rateLimitInfo}>
                      {probe?.rateLimitInfo || primaryKey.rateLimitInfo || (resolvedProviderRpm > 0 ? `${resolvedProviderRpm} RPM` : '—')}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#11141a] border border-white/[0.07]">
                    <div className="text-sm text-[#7f8ba0]">Today</div>
                    <div className="text-base font-semibold text-white tabular-nums mt-0.5">
                      {config.imagesGeneratedToday || 0} / {resolvedDailyLimit || config.dailyImageQuota}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#11141a] border border-white/[0.07]">
                    <div className="text-sm text-[#7f8ba0]">Success</div>
                    <div className="text-base font-semibold text-[#86efac] tabular-nums mt-0.5">
                      {config.apiMetrics?.totalSuccess ?? primaryKey.successCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#11141a] border border-white/[0.07]">
                    <div className="text-sm text-[#7f8ba0]">Errors</div>
                    <div className="text-base font-semibold text-[#fca5a5] tabular-nums mt-0.5">
                      {config.apiMetrics?.totalErrors ?? primaryKey.errorCount ?? 0}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Detect / Verify Primary Key */}
            <form onSubmit={handleDetectPrimaryKey} className="flex flex-wrap items-center gap-2">
              <input
                type={showPrimaryKey ? 'text' : 'password'}
                value={primaryKeyInput}
                onChange={(e) => setPrimaryKeyInput(e.target.value)}
                placeholder="Gemini / OpenAI / Claude / Groq Key"
                className="flex-1 min-w-[220px] h-11 px-3.5 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base font-mono text-[#f4f6f9] placeholder:text-[#7f8ba0] focus:border-[#14b8a6] focus:outline-none"
              />
              <IconButton
                icon={showPrimaryKey ? <EyeOff /> : <Eye />}
                title={showPrimaryKey ? 'Hide key' : 'Show key'}
                onClick={() => setShowPrimaryKey((s) => !s)}
              />
              <IconButton
                type="submit"
                icon={<Check />}
                title="Detect and verify API key"
                variant="primary"
                loading={verifyingKey}
              />
            </form>

            {/* Backup Key Pool */}
            <div className="pt-4 border-t border-white/[0.07] space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-base font-semibold text-[#cbd4e1]">Pool</span>
                <Badge tone="neutral">{keyPool.length}</Badge>
              </div>

              {keyPool.length > 0 && (
                <div className="space-y-2">
                  {keyPool.map((k) => (
                    <div
                      key={k.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <Badge tone={k.role === 'primary' ? 'accent' : 'neutral'}>
                          {k.role === 'primary' ? 'Primary' : 'Backup'}
                        </Badge>
                        <span className="text-base font-semibold text-white truncate">{k.label}</span>
                        <span className="text-sm font-mono text-[#7f8ba0]">{k.maskedKey}</span>
                        <Badge tone="ok">{k.successCount || 0}</Badge>
                        {(k.errorCount || 0) > 0 && <Badge tone="danger">{k.errorCount}</Badge>}
                      </div>
                      <IconButton
                        icon={<Trash2 />}
                        title={`Remove ${k.label} (${k.maskedKey})`}
                        variant="danger"
                        size="sm"
                        onClick={() => setDisconnectKeyTarget(k)}
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Add Backup Key */}
              <form onSubmit={handleAddBackupKey} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-6">
                  <TextField
                    value={backupKeyInput}
                    onChange={(e) => setBackupKeyInput(e.target.value)}
                    placeholder="Backup API Key"
                    type="password"
                  />
                </div>
                <div className="sm:col-span-4">
                  <TextField
                    value={backupLabelInput}
                    onChange={(e) => setBackupLabelInput(e.target.value)}
                    placeholder="Label"
                  />
                </div>
                <div className="sm:col-span-2 flex items-end justify-end">
                  <IconButton
                    type="submit"
                    icon={<Plus />}
                    title="Add backup key to pool"
                    variant="primary"
                    loading={addingBackup}
                    className="w-full"
                  />
                </div>
              </form>
            </div>
          </Card>

          {/* Card 2: Pipeline */}
          <Card padding="lg" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-6 h-6 text-[#14b8a6]" />
                <h2 className="text-xl font-semibold text-white">Pipeline</h2>
                <Badge tone={masterAi ? 'ok' : 'neutral'}>{masterAi ? 'ON' : 'OFF'}</Badge>
              </div>
              <div className="flex items-center gap-3">
                <IconButton
                  icon={<Trash2 />}
                  title="Clean generated audiobook AI assets"
                  variant="danger"
                  size="sm"
                  onClick={() => setCleanerOpen(true)}
                />
                <Switch
                  checked={masterAi}
                  disabled={saving}
                  onChange={(v) => void saveConfigPatch({ aiFeaturesEnabled: v, enabled: v })}
                  title="Master AI toggle"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  key: 'transcribeEnabled' as const,
                  step: '1',
                  label: 'Transcribe',
                  checked: transcribeOn,
                  disabled: !masterAi || saving,
                  tip: 'Stage 1: Speech-to-Text audio transcription',
                },
                {
                  key: 'sceningEnabled' as const,
                  step: '2',
                  label: 'Scenes',
                  checked: sceningOn,
                  disabled: !masterAi || !transcribeOn || saving,
                  tip: 'Stage 2: LLM scene timestamp mapping (requires Transcribe)',
                },
                {
                  key: 'imagingEnabled' as const,
                  step: '3A',
                  label: 'Artwork',
                  checked: imagingOn,
                  disabled: !masterAi || !sceningOn || saving,
                  tip: 'Stage 3A: Scene artwork painting (requires Scenes)',
                },
                {
                  key: 'voiceEnabled' as const,
                  step: '3B',
                  label: 'Voice',
                  checked: voiceOn,
                  disabled: !masterAi || !sceningOn || saving,
                  tip: 'Stage 3B: Voice mastering & narration (requires Scenes)',
                },
              ].map((st) => (
                <div
                  key={st.key}
                  className="flex items-center justify-between gap-3 p-4 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge tone={st.checked ? 'accent' : 'neutral'}>{st.step}</Badge>
                    <span className="text-base font-semibold text-white truncate">{st.label}</span>
                  </div>
                  <Switch
                    checked={st.checked}
                    disabled={st.disabled}
                    onChange={(v) => void saveConfigPatch(computeCascadingPipelinePatch(st.key, v))}
                    title={st.tip}
                  />
                </div>
              ))}
            </div>
          </Card>

          {/* Row: Images + Limits */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Card 3: Images */}
            <Card padding="lg" className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <ImageIcon className="w-6 h-6 text-[#14b8a6]" />
                  <h2 className="text-xl font-semibold text-white">Images</h2>
                </div>
                <IconButton
                  icon={<RotateCcw />}
                  title="Reset today's generated image quota counter"
                  size="sm"
                  onClick={() => void handleResetDailyQuota()}
                />
              </div>

              <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-[#aeb8c9]">Quota</span>
                  <span className="font-semibold text-white tabular-nums">
                    {config.imagesGeneratedToday || 0} / {config.dailyImageQuota}
                  </span>
                </div>
                <ProgressBar percent={dailyPct} tone={dailyPct >= 95 ? 'danger' : dailyPct >= 75 ? 'warn' : 'accent'} />
              </div>

              <div className="space-y-2.5">
                {providers.map((p, idx) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Badge tone={idx === 0 && p.enabled ? 'accent' : 'neutral'}>#{idx + 1}</Badge>
                      <span className="text-base font-semibold text-white truncate">{p.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <NumberField
                        value={p.dailyQuota}
                        min={0}
                        max={2000}
                        title={`Daily quota for ${p.name}`}
                        onCommit={(val) => handleCommitProviderQuota(p.id, val)}
                        className="w-24"
                      />
                      <IconButton
                        icon={<ArrowUp />}
                        title={`Move ${p.name} higher`}
                        size="sm"
                        disabled={idx === 0}
                        onClick={() => handleMoveProvider(idx, -1)}
                      />
                      <IconButton
                        icon={<ArrowDown />}
                        title={`Move ${p.name} lower`}
                        size="sm"
                        disabled={idx === providers.length - 1}
                        onClick={() => handleMoveProvider(idx, 1)}
                      />
                      <Switch
                        checked={p.enabled}
                        onChange={(v) => handleToggleProvider(p.id, v)}
                        title={`Toggle ${p.name}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* Card 4: Limits */}
            <Card padding="lg" className="space-y-5">
              <div className="flex items-center gap-2.5">
                <Gauge className="w-6 h-6 text-[#14b8a6]" />
                <h2 className="text-xl font-semibold text-white">Limits</h2>
              </div>

              <Select
                label="Schedule"
                value={config.scheduleMode}
                onChange={(v) =>
                  void saveConfigPatch({ scheduleMode: v as StudioConfig['scheduleMode'] })
                }
                options={SCHEDULE_OPTIONS}
              />

              {/* Daily Cap */}
              <div className="space-y-2.5">
                <NumberField
                  label="Daily"
                  value={config.dailyImageQuota}
                  min={1}
                  max={2000}
                  suffix="/d"
                  onCommit={(v) => void saveConfigPatch({ dailyImageQuota: v })}
                />
                <div className="flex flex-wrap gap-2">
                  {DAILY_CAP_PRESETS.map((n) => (
                    <TextButton
                      key={n}
                      size="sm"
                      active={config.dailyImageQuota === n}
                      onClick={() => void saveConfigPatch({ dailyImageQuota: n })}
                    >
                      {n}
                    </TextButton>
                  ))}
                </div>
              </div>

              {/* Speed RPM */}
              <div className="space-y-2.5">
                <NumberField
                  label="Speed"
                  value={config.maxRequestsPerMinute}
                  min={1}
                  max={120}
                  suffix="RPM"
                  onCommit={(v) => void saveConfigPatch({ maxRequestsPerMinute: v })}
                />
                <div className="flex flex-wrap gap-2">
                  {RPM_PRESETS.map((n) => (
                    <TextButton
                      key={n}
                      size="sm"
                      active={config.maxRequestsPerMinute === n}
                      onClick={() => void saveConfigPatch({ maxRequestsPerMinute: n })}
                    >
                      {n}
                    </TextButton>
                  ))}
                </div>
              </div>
            </Card>
          </div>

          {/* Card 5: Voice */}
          <Card padding="lg" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Mic className="w-6 h-6 text-[#14b8a6]" />
                <h2 className="text-xl font-semibold text-white">Voice</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <TextButton
                  size="sm"
                  active={(config.voiceNarrationMode || 'timbre_filter') === 'timbre_filter'}
                  title="FFmpeg DSP timbre filters"
                  onClick={() => void saveConfigPatch({ voiceNarrationMode: 'timbre_filter' })}
                >
                  DSP
                </TextButton>
                <TextButton
                  size="sm"
                  active={config.voiceNarrationMode === 'neural_tts'}
                  title="Neural TTS voice synthesis"
                  onClick={() => void saveConfigPatch({ voiceNarrationMode: 'neural_tts' })}
                >
                  Neural
                </TextButton>
              </div>
            </div>

            <AudiobookVoicePicker
              enabled={voiceOn}
              disabled={!masterAi || !sceningOn || saving}
              onToggleEnabled={(v) => void saveConfigPatch(computeCascadingPipelinePatch('voiceEnabled', v))}
              selectedStyles={voiceStyles}
              onToggleStyle={handleToggleStyle}
              selectedPersons={voicePersons}
              onTogglePerson={handleTogglePerson}
              onSave={handleSaveVoice}
              saving={saving}
            />

            {/* CPU Threads (1..8) */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <span className="text-base font-medium text-[#cbd4e1]">Threads</span>
                <Badge tone="accent">{config.cpuThreads || 2}T</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {THREAD_OPTIONS.map((t) => (
                  <TextButton
                    key={t}
                    size="sm"
                    active={(config.cpuThreads || 2) === t}
                    onClick={() => void saveConfigPatch({ cpuThreads: t })}
                  >
                    {t}
                  </TextButton>
                ))}
              </div>
            </div>
          </Card>

          {/* Card 6: Prompts */}
          <Card padding="lg" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <FileText className="w-6 h-6 text-[#14b8a6]" />
                <h2 className="text-xl font-semibold text-white">Prompts</h2>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-[#aeb8c9]">Dynamic</span>
                <Switch
                  checked={Boolean(config.dynamicPromptEnabled)}
                  onChange={(v) => void saveConfigPatch({ dynamicPromptEnabled: v })}
                  title="Enable dynamic context-aware art prompts"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Select
                label="Style"
                value={config.artStyle || 'Auto'}
                onChange={(v) => void saveConfigPatch({ artStyle: v })}
                options={artStyleOptions}
              />
              <Select
                label="Resolution"
                value={config.artResolution || '1280x720'}
                onChange={(v) =>
                  void saveConfigPatch({ artResolution: v as StudioConfig['artResolution'] })
                }
                options={RESOLUTION_OPTIONS}
              />
              <Select
                label="Focus"
                value={config.artFocus === 'theme' ? 'ambient' : config.artFocus || 'auto-choice'}
                onChange={(v) =>
                  void saveConfigPatch({ artFocus: v as StudioConfig['artFocus'] })
                }
                options={FOCUS_OPTIONS}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-[#aeb8c9]">Template</span>
                <IconButton
                  icon={<Save />}
                  title="Save custom prompt template"
                  variant="primary"
                  size="sm"
                  loading={saving}
                  onClick={() => void saveConfigPatch({ customPromptTemplate: promptDraft })}
                />
              </div>
              <textarea
                rows={3}
                value={promptDraft}
                onFocus={() => {
                  promptFocusedRef.current = true;
                }}
                onChange={(e) => setPromptDraft(e.target.value)}
                onBlur={() => {
                  promptFocusedRef.current = false;
                  if (promptDraft !== (config.customPromptTemplate || '')) {
                    void saveConfigPatch({ customPromptTemplate: promptDraft });
                  }
                }}
                placeholder="Custom prompt template"
                className="w-full p-3.5 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base text-[#f4f6f9] placeholder:text-[#7f8ba0] focus:border-[#14b8a6] focus:outline-none resize-y"
              />
            </div>
          </Card>
        </div>
      )}

      {/* ── Subtab 2: Matrix ── */}
      {subTab === 'matrix' && (
        <Card padding="lg" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Table2 className="w-6 h-6 text-[#14b8a6]" />
              <h2 className="text-xl font-semibold text-white">Matrix</h2>
            </div>
            <Badge tone={masterAi ? 'ok' : 'neutral'}>{masterAi ? 'Active' : 'Paused'}</Badge>
          </div>

          {/* Desktop 4-Column Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-white/[0.07] text-sm font-semibold text-[#aeb8c9]">
                  <th className="py-3 px-4">Feature</th>
                  <th className="py-3 px-4">Audiobooks</th>
                  <th className="py-3 px-4">Video</th>
                  <th className="py-3 px-4">Music</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-base">
                <tr>
                  <td className="py-4 px-4 font-semibold text-white">Master</td>
                  <td className="py-4 px-4">
                    <Switch
                      checked={masterAi}
                      disabled={saving}
                      onChange={(v) => void saveConfigPatch({ aiFeaturesEnabled: v, enabled: v })}
                      title="Master Audiobook AI toggle"
                    />
                  </td>
                  <td className="py-4 px-4">
                    {videoLibs.length > 0 ? (
                      <div className="flex items-center gap-2.5">
                        <Switch
                          checked={anyVideoLibEnabled}
                          disabled={togglingVideoMatrix}
                          onChange={(v) => void handleToggleAllVideoLibs(v)}
                          title="Enable or disable automatic Whisper STT across all video libraries"
                        />
                        <Badge tone={anyVideoLibEnabled ? 'ok' : 'neutral'}>
                          {videoLibs.filter((l) => l.autoProcess).length}/{videoLibs.length}
                        </Badge>
                      </div>
                    ) : (
                      <Badge tone="neutral">—</Badge>
                    )}
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone="neutral">Manual</Badge>
                  </td>
                </tr>

                <tr>
                  <td className="py-4 px-4 font-semibold text-white">Transcribe</td>
                  <td className="py-4 px-4">
                    <Switch
                      checked={transcribeOn}
                      disabled={!masterAi || saving}
                      onChange={(v) => void saveConfigPatch(computeCascadingPipelinePatch('transcribeEnabled', v))}
                      title="Audiobook speech-to-text transcription"
                    />
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone={anyVideoLibEnabled ? 'ok' : 'neutral'}>
                      {anyVideoLibEnabled ? 'Whisper' : 'Idle'}
                    </Badge>
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone="info">Lyrics</Badge>
                  </td>
                </tr>

                <tr>
                  <td className="py-4 px-4 font-semibold text-white">Scenes</td>
                  <td className="py-4 px-4">
                    <Switch
                      checked={sceningOn}
                      disabled={!masterAi || !transcribeOn || saving}
                      onChange={(v) => void saveConfigPatch(computeCascadingPipelinePatch('sceningEnabled', v))}
                      title="Audiobook LLM scene mapping (requires Transcribe)"
                    />
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone="neutral">—</Badge>
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone="neutral">—</Badge>
                  </td>
                </tr>

                <tr>
                  <td className="py-4 px-4 font-semibold text-white">Artwork</td>
                  <td className="py-4 px-4">
                    <Switch
                      checked={imagingOn}
                      disabled={!masterAi || !sceningOn || saving}
                      onChange={(v) => void saveConfigPatch(computeCascadingPipelinePatch('imagingEnabled', v))}
                      title="Audiobook scene artwork generation (requires Scenes)"
                    />
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone="neutral">—</Badge>
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone="neutral">—</Badge>
                  </td>
                </tr>

                <tr>
                  <td className="py-4 px-4 font-semibold text-white">Voice</td>
                  <td className="py-4 px-4">
                    <Switch
                      checked={voiceOn}
                      disabled={!masterAi || !sceningOn || saving}
                      onChange={(v) => void saveConfigPatch(computeCascadingPipelinePatch('voiceEnabled', v))}
                      title="Audiobook voice mastering (requires Scenes)"
                    />
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone={videoLangs.length > 0 ? 'accent' : 'neutral'}>
                      {videoLangs.length > 0 ? videoLangs.join(' · ').toUpperCase() : '—'}
                    </Badge>
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone="neutral">—</Badge>
                  </td>
                </tr>

                <tr>
                  <td className="py-4 px-4 font-semibold text-white">Series</td>
                  <td className="py-4 px-4">
                    <Switch
                      checked={masterAi && config.autoGroupSeriesEnabled !== false}
                      disabled={!masterAi || saving}
                      onChange={(v) => void saveConfigPatch({ autoGroupSeriesEnabled: v })}
                      title="Auto-group audiobook series"
                    />
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone="neutral">—</Badge>
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone="neutral">—</Badge>
                  </td>
                </tr>

                <tr>
                  <td className="py-4 px-4 font-semibold text-white">Prompts</td>
                  <td className="py-4 px-4">
                    <Switch
                      checked={masterAi && Boolean(config.dynamicPromptEnabled)}
                      disabled={!masterAi || saving}
                      onChange={(v) => void saveConfigPatch({ dynamicPromptEnabled: v })}
                      title="Dynamic audiobook art prompts"
                    />
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone="neutral">—</Badge>
                  </td>
                  <td className="py-4 px-4">
                    <Badge tone="neutral">—</Badge>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="md:hidden space-y-3">
            {[
              {
                name: 'Master',
                audio: (
                  <Switch
                    checked={masterAi}
                    disabled={saving}
                    onChange={(v) => void saveConfigPatch({ aiFeaturesEnabled: v, enabled: v })}
                    title="Master Audiobook AI toggle"
                  />
                ),
                video:
                  videoLibs.length > 0 ? (
                    <Switch
                      checked={anyVideoLibEnabled}
                      disabled={togglingVideoMatrix}
                      onChange={(v) => void handleToggleAllVideoLibs(v)}
                      title="Toggle all Video Whisper STT libraries"
                    />
                  ) : (
                    <Badge tone="neutral">—</Badge>
                  ),
                music: <Badge tone="neutral">Manual</Badge>,
              },
              {
                name: 'Transcribe',
                audio: (
                  <Switch
                    checked={transcribeOn}
                    disabled={!masterAi || saving}
                    onChange={(v) => void saveConfigPatch(computeCascadingPipelinePatch('transcribeEnabled', v))}
                    title="Audiobook transcription"
                  />
                ),
                video: <Badge tone={anyVideoLibEnabled ? 'ok' : 'neutral'}>{anyVideoLibEnabled ? 'Whisper' : 'Idle'}</Badge>,
                music: <Badge tone="info">Lyrics</Badge>,
              },
              {
                name: 'Scenes',
                audio: (
                  <Switch
                    checked={sceningOn}
                    disabled={!masterAi || !transcribeOn || saving}
                    onChange={(v) => void saveConfigPatch(computeCascadingPipelinePatch('sceningEnabled', v))}
                    title="Audiobook scenes"
                  />
                ),
                video: <Badge tone="neutral">—</Badge>,
                music: <Badge tone="neutral">—</Badge>,
              },
              {
                name: 'Artwork',
                audio: (
                  <Switch
                    checked={imagingOn}
                    disabled={!masterAi || !sceningOn || saving}
                    onChange={(v) => void saveConfigPatch(computeCascadingPipelinePatch('imagingEnabled', v))}
                    title="Audiobook artwork"
                  />
                ),
                video: <Badge tone="neutral">—</Badge>,
                music: <Badge tone="neutral">—</Badge>,
              },
              {
                name: 'Voice',
                audio: (
                  <Switch
                    checked={voiceOn}
                    disabled={!masterAi || !sceningOn || saving}
                    onChange={(v) => void saveConfigPatch(computeCascadingPipelinePatch('voiceEnabled', v))}
                    title="Audiobook voice"
                  />
                ),
                video: (
                  <Badge tone={videoLangs.length > 0 ? 'accent' : 'neutral'}>
                    {videoLangs.length > 0 ? videoLangs.join('·').toUpperCase() : '—'}
                  </Badge>
                ),
                music: <Badge tone="neutral">—</Badge>,
              },
              {
                name: 'Series',
                audio: (
                  <Switch
                    checked={masterAi && config.autoGroupSeriesEnabled !== false}
                    disabled={!masterAi || saving}
                    onChange={(v) => void saveConfigPatch({ autoGroupSeriesEnabled: v })}
                    title="Auto-group audiobook series"
                  />
                ),
                video: <Badge tone="neutral">—</Badge>,
                music: <Badge tone="neutral">—</Badge>,
              },
              {
                name: 'Prompts',
                audio: (
                  <Switch
                    checked={masterAi && Boolean(config.dynamicPromptEnabled)}
                    disabled={!masterAi || saving}
                    onChange={(v) => void saveConfigPatch({ dynamicPromptEnabled: v })}
                    title="Dynamic prompts"
                  />
                ),
                video: <Badge tone="neutral">—</Badge>,
                music: <Badge tone="neutral">—</Badge>,
              },
            ].map((row) => (
              <div key={row.name} className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-3">
                <div className="text-base font-semibold text-white">{row.name}</div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.07]">
                  <div className="space-y-1">
                    <div className="text-sm text-[#7f8ba0]">Books</div>
                    {row.audio}
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm text-[#7f8ba0]">Video</div>
                    {row.video}
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm text-[#7f8ba0]">Music</div>
                    {row.music}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ── Subtab 3: Video Whisper CPU Engine ── */}
      {subTab === 'video' && <VideoAiSection />}

      {/* Dialogs */}
      <ConfirmDialog
        open={Boolean(disconnectKeyTarget)}
        onClose={() => setDisconnectKeyTarget(null)}
        onConfirm={handleRemoveKey}
        title="Remove"
        message={disconnectKeyTarget ? `${disconnectKeyTarget.label} (${disconnectKeyTarget.maskedKey})` : ''}
        variant="danger"
        confirmTitle="Remove API key"
        loading={removingKey}
      />

      <UnifiedCleanerDialog
        open={cleanerOpen}
        onClose={() => setCleanerOpen(false)}
        onSuccess={() => void fetchStudio()}
      />
    </div>
  );
}
