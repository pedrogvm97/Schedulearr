'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RefreshCw,
  Sparkles,
  Activity,
  Trash2,
  Sliders,
  Check,
  AlertTriangle,
  Image as ImageIcon,
  Headphones,
  Zap,
  Cpu,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import { toast } from 'sonner';
import {
  Card,
  Badge,
  IconButton,
  TextButton,
  Modal,
  ConfirmDialog,
  Select,
  Switch,
  NumberField,
  ProgressBar,
  Popover,
  MenuSection,
} from '@/ui/primitives';

export function AiQuotasTab() {
  const [range, setRange] = useState<'24h' | '7d' | '30d' | 'all'>('24h');
  const [analytics, setAnalytics] = useState<any>(null);
  const [studio, setStudio] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState('');

  // Tier & limits editor
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [draftTierId, setDraftTierId] = useState('');
  const [draftAutoSet, setDraftAutoSet] = useState(true);
  const [draftRpm, setDraftRpm] = useState(15);
  const [draftTpm, setDraftTpm] = useState(1000000);
  const [draftRpd, setDraftRpd] = useState(1500);
  const [draftImages, setDraftImages] = useState(100);
  const [draftAudio, setDraftAudio] = useState(10);
  const [savingLimits, setSavingLimits] = useState(false);

  // Cleanup modals
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState(false);

  const fetchStudio = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    try {
      const r = await fetch('/api/theater/audiobooks/studio');
      if (r.ok) setStudio(await r.json());
    } catch {}
  }, []);

  const fetchAnalytics = useCallback(
    async (ping = false) => {
      if (!ping && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (ping) setLoading(true);
      try {
        const r = await fetch(`/api/analytics/ai-usage?range=${range}${ping ? '&ping=true' : ''}`);
        if (r.ok) {
          const d = await r.json();
          setAnalytics(d);
          if (Array.isArray(d.providers) && d.providers.length > 0) {
            setSelectedProviderId((cur) =>
              cur && d.providers.some((p: any) => p.id === cur) ? cur : d.providers[0].id
            );
          }
        }
      } catch {} finally {
        if (ping) setLoading(false);
      }
    },
    [range]
  );

  useEffect(() => {
    void fetchStudio();
    const id = setInterval(fetchStudio, 10000);
    return () => clearInterval(id);
  }, [fetchStudio]);

  useEffect(() => {
    void fetchAnalytics(false);
    const id = setInterval(() => void fetchAnalytics(false), 15000);
    return () => clearInterval(id);
  }, [fetchAnalytics]);

  const providers: any[] = analytics?.providers || [];
  const selectedProvider = providers.find((p) => p.id === selectedProviderId) || providers[0] || null;
  const buckets: any[] = useMemo(
    () =>
      (analytics?.buckets || []).map((b: any) => {
        const raw = String(b.label || b.bucket || '');
        const label = raw.length >= 16 ? raw.slice(11, 16) : raw.length >= 10 ? raw.slice(5, 10) : raw;
        return { ...b, label };
      }),
    [analytics?.buckets]
  );
  const totals = analytics?.totals || {};
  const recentEvents: any[] = analytics?.recentEvents || [];
  const aiPaused = Boolean(analytics?.aiPaused || studio?.config?.aiPaused);

  const stuckBooks = useMemo(() => {
    return (studio?.books || []).filter((b: any) => {
      const total = b.totalChapters || b.chaptersCount || 0;
      return total > 0 && (b.transcribedChapters || 0) >= total && (b.scenedChapters || 0) >= total && (b.illustratedChapters || 0) === 0;
    });
  }, [studio]);

  const runStudioAction = async (action: string, okMsg: string) => {
    try {
      const res = await fetch('/api/theater/audiobooks/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Action failed');
      toast.success(d.message || okMsg);
      void fetchStudio();
      void fetchAnalytics(false);
    } catch (e: any) {
      toast.error(e?.message || 'Action failed');
    }
  };

  const runAnalyticsAction = async (payload: Record<string, any>, okMsg: string) => {
    try {
      const res = await fetch('/api/analytics/ai-usage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Action failed');
      toast.success(d.message || okMsg);
      void fetchAnalytics(false);
      void fetchStudio();
    } catch (e: any) {
      toast.error(e?.message || 'Action failed');
    }
  };

  const openLimitsEditor = (prov: any) => {
    if (editingProviderId === prov.id) {
      setEditingProviderId(null);
      return;
    }
    setEditingProviderId(prov.id);
    setDraftTierId(prov.tierId || prov.tier?.id || 'custom');
    setDraftAutoSet(Boolean(prov.autoSetLimits));
    setDraftRpm(Number(prov.rpmLimit || 15));
    setDraftTpm(Number(prov.tpmLimit || 1000000));
    setDraftRpd(Number(prov.rpdLimit || 1500));
    setDraftImages(Number(prov.dailyImagesLimit || 100));
    setDraftAudio(Number(prov.dailyAudioHoursLimit || 10));
  };

  const handleSaveLimits = async (providerId: string) => {
    setSavingLimits(true);
    try {
      await runAnalyticsAction(
        {
          action: 'update_provider_limits',
          providerId,
          tierId: draftTierId,
          autoSetLimits: draftTierId === 'custom' ? false : draftAutoSet,
          rpmLimit: draftRpm,
          tpmLimit: draftTpm,
          rpdLimit: draftRpd,
          dailyImagesLimit: draftImages,
          dailyAudioHoursLimit: draftAudio,
        },
        'Limits saved'
      );
      setEditingProviderId(null);
    } finally {
      setSavingLimits(false);
    }
  };

  const handleConfirmClean = async () => {
    if (!confirmTarget) return;
    setCleaning(true);
    try {
      await runAnalyticsAction(
        {
          action: 'clean_generated_data',
          target: confirmTarget,
          pauseAiFirst: confirmTarget === 'all',
        },
        'Cleaned'
      );
      setConfirmTarget(null);
      setCleanupOpen(false);
    } finally {
      setCleaning(false);
    }
  };

  const imagesToday = studio?.imagesGeneratedToday ?? 0;
  const dailyLimit = studio?.config?.dailyImageQuota ?? 100;

  return (
    <div className="space-y-6">
      {/* Flat Hairline KPI Strip + Clean Popover Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/[0.07]">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:divide-x sm:divide-white/[0.07] flex-1">
          {[
            { label: 'Images', val: totals.totalImages ?? totals.imagesGenerated ?? 0 },
            { label: 'Audio', val: `${Number(totals.totalAudioHours ?? totals.audioHours ?? 0).toFixed(1)}h` },
            { label: 'Requests', val: totals.totalRequests ?? 0 },
            { label: 'Tokens', val: Number(totals.totalTokens || 0).toLocaleString() },
          ].map((k) => (
            <div key={k.label} className="sm:pl-5 first:pl-0">
              <div className="text-xs text-[#657185]">{k.label}</div>
              <div className="text-2xl font-semibold tabular-nums text-[#f2f4f8] mt-0.5">{k.val}</div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Badge dot tone={aiPaused ? 'warn' : imagesToday >= dailyLimit ? 'danger' : 'ok'}>
            {aiPaused ? 'Paused' : `${imagesToday}/${dailyLimit}`}
          </Badge>

          <Popover
            align="right"
            widthClass="w-44"
            trigger={({ toggle }) => (
              <TextButton size="sm" onClick={toggle} title="Change time range">
                {range.toUpperCase()}
              </TextButton>
            )}
          >
            {({ close }) => (
              <MenuSection label="Range">
                <div className="grid grid-cols-2 gap-1.5">
                  {(['24h', '7d', '30d', 'all'] as const).map((r) => (
                    <TextButton key={r} size="sm" active={range === r} onClick={() => { setRange(r); close(); }}>
                      {r.toUpperCase()}
                    </TextButton>
                  ))}
                </div>
              </MenuSection>
            )}
          </Popover>

          <IconButton
            icon={aiPaused ? <Play /> : <Pause />}
            title={aiPaused ? 'Resume AI workers' : 'Pause AI workers'}
            size="sm"
            active={aiPaused}
            onClick={() => void runAnalyticsAction({ action: 'set_ai_paused', paused: !aiPaused }, aiPaused ? 'Resumed' : 'Paused')}
          />

          <Popover
            align="right"
            widthClass="w-60"
            trigger={({ open, toggle }) => (
              <IconButton icon={<Sliders />} title="AI worker & quota actions" size="sm" active={open} onClick={toggle} />
            )}
          >
            {({ close }) => (
              <div className="space-y-1">
                <MenuSection label="Worker">
                  <div className="flex flex-wrap gap-1.5">
                    <TextButton size="sm" variant="primary" onClick={() => { void runStudioAction('run_queue', 'Queue triggered'); close(); }}>Run</TextButton>
                    <TextButton size="sm" onClick={() => { void runStudioAction('reset_daily_quota', 'Quota reset'); close(); }}>Reset</TextButton>
                    <TextButton size="sm" onClick={() => { void runStudioAction('retry_failed_chapters', 'Retrying failed chapters'); close(); }}>Retry</TextButton>
                  </div>
                </MenuSection>
                <MenuSection label="Providers">
                  <div className="flex flex-wrap gap-1.5">
                    <TextButton size="sm" onClick={() => { void runAnalyticsAction({ action: 'auto_detect_limits' }, 'Limits detected'); close(); }}>Detect</TextButton>
                    <TextButton size="sm" onClick={() => { void fetchAnalytics(true); close(); }}>Ping</TextButton>
                    <TextButton size="sm" variant="danger" onClick={() => { setCleanupOpen(true); close(); }}>Clean</TextButton>
                  </div>
                </MenuSection>
              </div>
            )}
          </Popover>

          <IconButton icon={<RefreshCw />} title="Refresh telemetry" size="sm" loading={loading} onClick={() => void fetchAnalytics(true)} />
        </div>
      </div>

      {/* Stuck Books Alert */}
      {stuckBooks.length > 0 && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#f59e0b]/10 border border-[#f59e0b]/30">
          <div className="flex items-center gap-2.5 text-base font-medium text-[#fcd34d]">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>{stuckBooks.length} books waiting</span>
          </div>
          <IconButton
            icon={<Play />}
            title="Reset quota and resume illustrations"
            variant="warning"
            size="sm"
            onClick={() => void runStudioAction('reset_daily_quota', 'Resumed')}
          />
        </div>
      )}

      {/* Peak Usage Trends (RPM / TPM / RPD) */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold text-white">Peaks</span>
            {selectedProvider?.detectedModel && <Badge tone="neutral">{selectedProvider.detectedModel}</Badge>}
          </div>
          {providers.length > 0 && (
            <Select
              value={selectedProvider?.id || ''}
              onChange={setSelectedProviderId}
              options={providers.map((p) => ({ value: p.id, label: p.name }))}
              className="w-52"
            />
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {[
            { title: 'RPM', key: 'peakRpm', limit: selectedProvider?.rpmLimit || 15, color: '#14b8a6' },
            { title: 'TPM', key: 'peakTpm', limit: selectedProvider?.tpmLimit || 1000000, color: '#38bdf8' },
            { title: 'RPD', key: 'peakRpd', limit: selectedProvider?.rpdLimit || 1500, color: '#f59e0b' },
          ].map((chart) => (
            <div key={chart.title} className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-base font-semibold text-white">{chart.title}</span>
                <Badge tone="neutral">{Number(chart.limit).toLocaleString()}</Badge>
              </div>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={buckets}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#232a36" />
                    <XAxis dataKey="label" stroke="#7f8ba0" tick={{ fill: '#7f8ba0', fontSize: 11 }} />
                    <YAxis stroke="#7f8ba0" tick={{ fill: '#7f8ba0', fontSize: 11 }} />
                    <Tooltip contentStyle={{ backgroundColor: '#13171e', borderColor: '#2b3444', borderRadius: 10 }} />
                    <ReferenceLine y={chart.limit} stroke="#ef4444" strokeDasharray="4 4" />
                    <Bar dataKey={chart.key} fill={chart.color} radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Dual Time-Series: Images & Audio */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[
          { title: 'Images', key: 'imagesGenerated', color: '#14b8a6' },
          { title: 'Audio (h)', key: 'audioHours', color: '#38bdf8' },
        ].map((g) => (
          <Card key={g.title} className="space-y-3">
            <div className="text-lg font-semibold text-white">{g.title}</div>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={buckets}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232a36" />
                  <XAxis dataKey="label" stroke="#7f8ba0" tick={{ fill: '#aeb8c9', fontSize: 12 }} />
                  <YAxis stroke="#7f8ba0" tick={{ fill: '#aeb8c9', fontSize: 12 }} />
                  <Tooltip contentStyle={{ backgroundColor: '#13171e', borderColor: '#2b3444', borderRadius: 10 }} />
                  <Bar dataKey={g.key} fill={g.color} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        ))}
      </div>

      {/* Providers & Quota Limits */}
      <div className="space-y-3">
        {providers.map((prov) => {
          const isEditing = editingProviderId === prov.id;
          const rpdUsed = Number(prov.requestsToday ?? prov.rpdUsed ?? 0);
          const imgUsed = Number(prov.imagesToday ?? prov.dailyImagesUsed ?? 0);
          const audUsed = Number(prov.audioHoursToday ?? prov.dailyAudioHoursUsed ?? 0);
          const latencyMs = prov.lastPingLatencyMs ?? prov.pingMs;
          const rpdPct = prov.rpdLimit ? Math.round((rpdUsed / prov.rpdLimit) * 100) : 0;
          const imgPct = prov.dailyImagesLimit ? Math.round((imgUsed / prov.dailyImagesLimit) * 100) : 0;
          const audPct = prov.dailyAudioHoursLimit ? Math.round((audUsed / prov.dailyAudioHoursLimit) * 100) : 0;
          const tiers: any[] = prov.availableTiers || [];
          const tierLabel = prov.tierLabel || tiers.find((t) => t.id === prov.tierId)?.label || prov.tierId;

          return (
            <Card key={prov.id} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-semibold text-white">{prov.name}</span>
                  <Badge tone={prov.status === 'healthy' ? 'ok' : prov.status === 'rate_limited' ? 'warn' : prov.status === 'unconfigured' ? 'neutral' : 'danger'}>
                    {prov.status || 'ready'}
                  </Badge>
                  {tierLabel && <Badge tone="info">{tierLabel}</Badge>}
                  {latencyMs !== undefined && latencyMs !== null && <Badge tone="neutral">{latencyMs} ms</Badge>}
                </div>
                <IconButton icon={<Sliders />} title="Edit provider tier & quota limits" size="sm" active={isEditing} onClick={() => openLimitsEditor(prov)} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {[
                  { label: 'RPD', used: rpdUsed, max: prov.rpdLimit || 0, pct: rpdPct },
                  { label: 'Images', used: imgUsed, max: prov.dailyImagesLimit || 0, pct: imgPct },
                  { label: 'Audio (h)', used: audUsed.toFixed(1), max: prov.dailyAudioHoursLimit || 0, pct: audPct },
                ].map((bar) => (
                  <div key={bar.label} className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-1.5">
                    <div className="flex justify-between text-sm tabular-nums">
                      <span className="text-[#aeb8c9]">{bar.label}</span>
                      <span className="text-white font-semibold">{bar.used} / {bar.max}</span>
                    </div>
                    <ProgressBar percent={bar.pct} tone={bar.pct >= 85 ? 'danger' : bar.pct >= 60 ? 'warn' : 'info'} height="sm" />
                  </div>
                ))}
              </div>

              {isEditing && (
                <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.1] space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <Select
                      label="Tier"
                      value={draftTierId}
                      onChange={(tid) => {
                        setDraftTierId(tid);
                        if (tid === 'custom') {
                          setDraftAutoSet(false);
                        } else {
                          const matched = tiers.find((t) => t.id === tid);
                          if (matched) {
                            setDraftAutoSet(true);
                            if (matched.rpmLimit) setDraftRpm(matched.rpmLimit);
                            if (matched.tpmLimit) setDraftTpm(matched.tpmLimit);
                            if (matched.rpdLimit) setDraftRpd(matched.rpdLimit);
                          }
                        }
                      }}
                      options={[
                        ...tiers.map((t) => ({ value: t.id, label: t.label })),
                        { value: 'custom', label: 'Custom' },
                      ]}
                      className="w-56"
                    />
                    <div className="flex items-center gap-3">
                      <span className="text-sm text-[#aeb8c9]">Auto</span>
                      <Switch
                        checked={draftAutoSet}
                        onChange={(v) => setDraftAutoSet(v)}
                        disabled={draftTierId === 'custom'}
                        title="Use tier default limits automatically"
                      />
                      <IconButton
                        icon={<Check />}
                        title="Save provider limits"
                        variant="primary"
                        loading={savingLimits}
                        onClick={() => void handleSaveLimits(prov.id)}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <NumberField label="RPM" value={draftRpm} min={1} onCommit={(v) => { setDraftRpm(v); setDraftAutoSet(false); }} />
                    <NumberField label="TPM" value={draftTpm} min={1000} step={1000} onCommit={(v) => { setDraftTpm(v); setDraftAutoSet(false); }} />
                    <NumberField label="RPD" value={draftRpd} min={1} onCommit={(v) => { setDraftRpd(v); setDraftAutoSet(false); }} />
                    <NumberField label="Images" value={draftImages} min={0} onCommit={(v) => { setDraftImages(v); setDraftAutoSet(false); }} />
                    <NumberField label="Audio (h)" value={draftAudio} min={0} onCommit={(v) => { setDraftAudio(v); setDraftAutoSet(false); }} />
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Recent API Events */}
      {recentEvents.length > 0 && (
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-lg font-semibold text-white">Events</span>
            <Badge tone="neutral">{recentEvents.length}</Badge>
          </div>
          <div className="space-y-1.5 max-h-64 overflow-y-auto">
            {recentEvents.slice(0, 40).map((ev, i) => {
              const isErr = ev.success === false || ev.status === 'error' || Boolean(ev.error);
              const detailText =
                [ev.task_type, ev.book_title, ev.detail].filter(Boolean).join(' · ') ||
                ev.operation ||
                ev.model ||
                ev.message ||
                'Request';
              return (
                <div key={ev.id || i} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07] text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <Badge tone={ev.rate_limited ? 'warn' : isErr ? 'danger' : 'ok'}>
                      {ev.provider_label || ev.provider || ev.type || 'API'}
                    </Badge>
                    <span className="text-white truncate">{detailText}</span>
                  </div>
                  <span className="text-[#7f8ba0] font-mono shrink-0 tabular-nums">
                    {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Cleanup Target Picker Modal */}
      <Modal open={cleanupOpen} onClose={() => setCleanupOpen(false)} title="Clean" size="sm" zIndexClass="z-[350]">
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { id: 'images', label: 'Images' },
            { id: 'scenes', label: 'Scenes' },
            { id: 'transcripts', label: 'Transcripts' },
            { id: 'voices', label: 'Voices' },
            { id: 'api_history', label: 'Logs' },
            { id: 'all', label: 'All' },
          ].map((item) => (
            <TextButton
              key={item.id}
              variant={item.id === 'all' ? 'danger' : 'default'}
              onClick={() => setConfirmTarget(item.id)}
            >
              {item.label}
            </TextButton>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={handleConfirmClean}
        title="Confirm"
        message={`Permanently delete generated ${confirmTarget} data?`}
        variant="danger"
        loading={cleaning}
      />
    </div>
  );
}
