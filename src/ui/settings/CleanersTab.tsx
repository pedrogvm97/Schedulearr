'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Film,
  Download,
  Cpu,
  BookOpen,
  Database,
  Box,
  RefreshCw,
  Trash2,
  Shield,
  Sparkles,
  AlertTriangle,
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
import { formatBytes } from '@/ui/utils/format';
import { twColorToHex } from '@/lib/instanceColor';

export type CleanerSubTab = 'media' | 'torrents' | 'nvme' | 'audiobooks' | 'database' | 'vdisk';

export function CleanersTab({
  initialSubTab,
  instances,
  allSettings,
  onUpdateSetting,
}: {
  initialSubTab?: CleanerSubTab;
  instances: any[];
  allSettings: Record<string, string>;
  onUpdateSetting: (key: string, value: string | number | boolean) => Promise<boolean>;
}) {
  const [subTab, setSubTab] = useState<CleanerSubTab>(initialSubTab || 'media');

  // Media cleaner state
  const [diskInfo, setDiskInfo] = useState<any>(null);
  const [candidates, setCandidates] = useState<any[]>([]);
  const [candidatesLimit, setCandidatesLimit] = useState(30);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [libraryLimits, setLibraryLimits] = useState<Record<string, { enabled: boolean; limitGb: number }>>({});
  const [confirmMediaClean, setConfirmMediaClean] = useState(false);
  const [confirmDeleteCand, setConfirmDeleteCand] = useState<any>(null);
  const [cleaningMedia, setCleaningMedia] = useState(false);

  // Torrents cleaner
  const [exclusionsDraft, setExclusionsDraft] = useState('');
  const [cleaningTorrents, setCleaningTorrents] = useState(false);

  // NVMe state (reads REAL `categories[]` schema!)
  const [nvmeData, setNvmeData] = useState<any>(null);
  const [nvmeThreshold, setNvmeThreshold] = useState(80);
  const [nvmeWatchdog, setNvmeWatchdog] = useState(false);
  const [nvmeStrategy, setNvmeStrategy] = useState<'clean_to_threshold' | 'clean_all_selected'>('clean_to_threshold');
  const [nvmeRules, setNvmeRules] = useState<Record<string, boolean>>({});
  const [nvmeBusy, setNvmeBusy] = useState(false);

  // Audiobooks cleaner
  const [booksList, setBooksList] = useState<any[]>([]);
  const [bookScope, setBookScope] = useState<'all' | 'single'>('all');
  const [selectedBookKey, setSelectedBookKey] = useState('');
  const [bookTarget, setBookTarget] = useState<'all' | 'images' | 'scenes' | 'transcripts' | 'voices' | 'api_history'>('all');
  const [confirmBookClean, setConfirmBookClean] = useState(false);
  const [cleaningBooks, setCleaningBooks] = useState(false);

  // Database housekeeping
  const [dbStats, setDbStats] = useState<any>(null);
  const [confirmDbPrune, setConfirmDbPrune] = useState(false);
  const [pruningDb, setPruningDb] = useState(false);

  // VDisk cleaner
  const [vdisk, setVdisk] = useState<any>(null);
  const [vdiskAuto, setVdiskAuto] = useState(false);
  const [vdiskThresh, setVdiskThresh] = useState(85);
  const [vdiskBusy, setVdiskBusy] = useState(false);

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    setExclusionsDraft(allSettings.qbit_cleanup_exclusions || '');
    try {
      if (allSettings.library_storage_limits) {
        setLibraryLimits(JSON.parse(allSettings.library_storage_limits));
      }
    } catch {}
  }, [allSettings.qbit_cleanup_exclusions, allSettings.library_storage_limits]);

  const fetchDisk = useCallback(async () => {
    const r = await fetch('/api/system/disk').catch(() => null);
    if (r?.ok) setDiskInfo(await r.json());
  }, []);

  const fetchCandidates = useCallback(async () => {
    setLoadingCandidates(true);
    try {
      const r = await fetch('/api/media/smart-clean-candidates');
      if (r.ok) {
        const d = await r.json();
        setCandidates(Array.isArray(d) ? d : d.candidates || []);
      }
    } catch {} finally {
      setLoadingCandidates(false);
    }
  }, []);

  const fetchNvme = useCallback(async () => {
    setNvmeBusy(true);
    try {
      const r = await fetch('/api/system/nvme');
      if (r.ok) {
        const d = await r.json();
        setNvmeData(d);
        if (d.threshold !== undefined) setNvmeThreshold(Number(d.threshold));
        if (d.watchdogEnabled !== undefined) setNvmeWatchdog(Boolean(d.watchdogEnabled));
        if (d.strategy) setNvmeStrategy(d.strategy);
        if (d.rules && typeof d.rules === 'object') setNvmeRules(d.rules);
      }
    } catch {} finally {
      setNvmeBusy(false);
    }
  }, []);

  const fetchDbInfo = useCallback(async () => {
    const r = await fetch('/api/stats/db-info').catch(() => null);
    if (r?.ok) setDbStats(await r.json());
  }, []);

  const fetchVdisk = useCallback(async (force = false) => {
    setVdiskBusy(true);
    try {
      const r = await fetch(`/api/system/vdisk${force ? '?force=true' : ''}`);
      if (r.ok) {
        const d = await r.json();
        setVdisk(d);
        setVdiskAuto(Boolean(d.settings?.autoCleanEnabled ?? d.autoPruneEnabled));
        setVdiskThresh(Number(d.settings?.autoCleanThreshold ?? d.autoPruneThreshold ?? 85));
      }
    } catch {} finally {
      setVdiskBusy(false);
    }
  }, []);

  const fetchBooks = useCallback(async () => {
    const r = await fetch('/api/theater/audiobooks/studio').catch(() => null);
    if (r?.ok) {
      const d = await r.json();
      setBooksList(d.books || []);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'media') {
      void fetchDisk();
      void fetchCandidates();
    } else if (subTab === 'nvme') {
      void fetchNvme();
    } else if (subTab === 'audiobooks') {
      void fetchBooks();
    } else if (subTab === 'database') {
      void fetchDbInfo();
    } else if (subTab === 'vdisk') {
      void fetchVdisk(false);
    }
  }, [subTab, fetchDisk, fetchCandidates, fetchNvme, fetchBooks, fetchDbInfo, fetchVdisk]);

  // FIXED: Toggle ignore candidate persists to media_smart_clean_ignored_keys via /api/settings (NEVER calls /api/media/smart-clean!)
  const handleToggleIgnoreCandidate = async (cand: any) => {
    let keys: string[] = [];
    try { keys = JSON.parse(allSettings.media_smart_clean_ignored_keys || '[]'); } catch {}
    const kLower = String(cand.key || '').toLowerCase();
    const exists = keys.some((x) => x.toLowerCase() === kLower);
    const next = exists ? keys.filter((x) => x.toLowerCase() !== kLower) : [...keys, kLower];
    const ok = await onUpdateSetting('media_smart_clean_ignored_keys', JSON.stringify(next));
    if (ok) {
      setCandidates((prev) => prev.map((c) => (c.key === cand.key ? { ...c, ignored: !exists } : c)));
      toast.success(exists ? 'Unprotected' : 'Protected');
    }
  };

  const handleConfirmDeleteCandidate = async () => {
    if (!confirmDeleteCand) return;
    setCleaningMedia(true);
    try {
      const c = confirmDeleteCand;
      let url = '';
      if (c.type === 'movie') {
        url = `/api/radarr/delete?instanceId=${encodeURIComponent(c.instanceId)}&movieId=${c.id}&deleteFiles=true`;
      } else if (c.type === 'episode') {
        url = `/api/sonarr/delete?instanceId=${encodeURIComponent(c.instanceId)}&episodeFileId=${c.episodeFileId || c.id}&deleteFiles=true&deleteFilesOnly=true`;
      } else if (c.type === 'season') {
        url = `/api/sonarr/delete?instanceId=${encodeURIComponent(c.instanceId)}&seriesId=${c.seriesId || c.id}&seasonNumber=${c.seasonNumber}&deleteFiles=true&deleteFilesOnly=true`;
      } else {
        url = `/api/sonarr/delete?instanceId=${encodeURIComponent(c.instanceId)}&seriesId=${c.id}&deleteFiles=true`;
      }
      const res = await fetch(url, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      toast.success(`Deleted ${c.title}`);
      setConfirmDeleteCand(null);
      await fetchCandidates();
      await fetchDisk();
    } catch {
      toast.error('Delete failed');
    } finally {
      setCleaningMedia(false);
    }
  };

  const handleRunMediaSmartClean = async () => {
    setCleaningMedia(true);
    try {
      const res = await fetch('/api/media/smart-clean', { method: 'POST' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Clean failed');
      toast.success(d.message || 'Smart clean completed');
      setConfirmMediaClean(false);
      await fetchCandidates();
      await fetchDisk();
    } catch (e: any) {
      toast.error(e?.message || 'Clean failed');
    } finally {
      setCleaningMedia(false);
    }
  };

  const saveNvmeSettings = async (patch: { threshold?: number; watchdogEnabled?: boolean; strategy?: any; rules?: Record<string, boolean> }) => {
    const payload = {
      action: 'save_settings',
      threshold: patch.threshold ?? nvmeThreshold,
      watchdogEnabled: patch.watchdogEnabled ?? nvmeWatchdog,
      strategy: patch.strategy ?? nvmeStrategy,
      rules: patch.rules ?? nvmeRules,
    };
    const res = await fetch('/api/system/nvme', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const d = await res.json();
      if (d.stats) setNvmeData(d.stats);
      toast.success('NVMe settings saved');
    } else {
      toast.error('Save failed');
    }
  };

  const runNvmeClean = async (rulesOverride?: Record<string, boolean>) => {
    setNvmeBusy(true);
    try {
      const res = await fetch('/api/system/nvme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clean', rules: rulesOverride || nvmeRules }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Clean failed');
      if (d.stats) setNvmeData(d.stats);
      toast.success(d.message || 'NVMe cleaned');
    } catch (e: any) {
      toast.error(e?.message || 'Clean failed');
    } finally {
      setNvmeBusy(false);
    }
  };

  // FIXED VDisk save payload uses backend's EXACT field names: autoCleanEnabled & autoCleanThreshold!
  const saveVdiskSettings = async (enabled: boolean, threshold: number) => {
    setVdiskAuto(enabled);
    setVdiskThresh(threshold);
    const res = await fetch('/api/system/vdisk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save_settings', autoCleanEnabled: enabled, autoCleanThreshold: threshold }),
    });
    if (res.ok) toast.success('VDisk settings saved');
    else toast.error('Save failed');
  };

  const runVdiskClean = async (action: 'images' | 'build_cache' | 'dangling' | 'deep_clean') => {
    setVdiskBusy(true);
    try {
      const res = await fetch('/api/system/vdisk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Prune failed');
      setVdisk(d);
      toast.success(`Reclaimed ${formatBytes(d.spaceReclaimed || 0)}`);
    } catch (e: any) {
      toast.error(e?.message || 'Prune failed');
    } finally {
      setVdiskBusy(false);
    }
  };

  const mediaTriggerPct = Number(allSettings.disk_pause_threshold || allSettings.storage_guard_threshold || 90);
  const mediaMode = allSettings.media_smart_clean_mode || allSettings.qbit_smart_clean_mode || 'largest';
  const mediaImmunityDays = Number(allSettings.media_smart_clean_immunity_days || allSettings.qbit_smart_clean_immunity_days || 7);
  const mediaImmunityOn = (allSettings.media_smart_clean_immunity_enabled || allSettings.qbit_smart_clean_immunity_enabled) === 'true';
  const seriesLevel = allSettings.media_smart_clean_series_level || 'series';
  const protectedInsts: string[] = useMemo(() => {
    try { return JSON.parse(allSettings.media_smart_clean_ignored_instances || '[]'); } catch { return []; }
  }, [allSettings.media_smart_clean_ignored_instances]);

  const mediaArrInstances = useMemo(
    () => instances.filter((i) => ['radarr', 'sonarr', 'lidarr'].includes(i.type)),
    [instances]
  );

  const instanceColorById = useMemo(() => {
    const map = new Map<string, string>();
    for (const inst of instances) {
      map.set(inst.id, inst.colorHex || twColorToHex(inst.color));
    }
    map.set('iptv_recordings', '#f43f5e');
    map.set('iptv-dvr', '#f43f5e');
    return map;
  }, [instances]);

  const diskSegments = useMemo(() => {
    if (!diskInfo) return [];
    const total = Number(diskInfo.totalBytes || diskInfo.total || 0);
    const used = Number(diskInfo.usedBytes || diskInfo.used || 0);
    if (total <= 0) return [];
    const byInst: any[] = Array.isArray(diskInfo.byInstance) ? diskInfo.byInstance : [];
    const segs = byInst
      .filter((b) => Number(b.mediaBytes || 0) > 0)
      .map((b) => {
        const bytes = Number(b.mediaBytes || 0);
        const pct = Math.max(0, (bytes / total) * 100);
        const color = b.colorHex || twColorToHex(b.color);
        return {
          id: String(b.id || b.name),
          name: String(b.name || b.id),
          bytes,
          percent: pct,
          color,
          title: `${b.name}: ${formatBytes(bytes)} (${pct.toFixed(1)}%)`,
        };
      })
      .sort((a, b) => b.bytes - a.bytes);

    const accounted = segs.reduce((s, x) => s + x.bytes, 0);
    const otherBytes = Math.max(0, used - accounted);
    if (segs.length > 0 && otherBytes > total * 0.005) {
      const pct = (otherBytes / total) * 100;
      segs.push({
        id: '__other__',
        name: 'Other',
        bytes: otherBytes,
        percent: pct,
        color: '#475569',
        title: `Other: ${formatBytes(otherBytes)} (${pct.toFixed(1)}%)`,
      });
    }
    return segs;
  }, [diskInfo]);

  const nvmeCategories: any[] = nvmeData?.categories || [];

  return (
    <div className="space-y-5">
      <IconTabs
        activeId={subTab}
        onChange={(id) => setSubTab(id as CleanerSubTab)}
        items={[
          { id: 'media', icon: <Film />, title: 'Media storage cleaner' },
          { id: 'torrents', icon: <Download />, title: 'Downloads & stalled torrents cleaner' },
          { id: 'nvme', icon: <Cpu />, title: 'NVMe cache cleaner' },
          { id: 'audiobooks', icon: <BookOpen />, title: 'Audiobook generated assets cleaner' },
          { id: 'database', icon: <Database />, title: 'SQLite database housekeeping' },
          { id: 'vdisk', icon: <Box />, title: 'Docker VDisk cleaner' },
        ]}
      />

      {/* 1. MEDIA CLEANER */}
      {subTab === 'media' && (
        <div className="space-y-5">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="text-xl font-semibold text-white">Media</span>
                <Badge tone={allSettings.media_smart_clean_auto_enabled === 'true' ? 'ok' : 'neutral'}>
                  {allSettings.media_smart_clean_auto_enabled === 'true' ? 'Active' : 'Off'}
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <IconButton icon={<RefreshCw />} title="Refresh disk & candidates" size="sm" onClick={() => { void fetchDisk(); void fetchCandidates(); }} />
                <IconButton icon={<Sparkles />} title="Run smart media clean now" size="sm" variant="warning" onClick={() => setConfirmMediaClean(true)} />
                <Switch
                  checked={allSettings.media_smart_clean_auto_enabled === 'true'}
                  onChange={(v) => void onUpdateSetting('media_smart_clean_auto_enabled', v)}
                  title="Enable automated smart media cleaner"
                />
              </div>
            </div>

            {diskInfo && (
              <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums">
                  <span className="text-[#aeb8c9]">{formatBytes(diskInfo.usedBytes || diskInfo.used)} / {formatBytes(diskInfo.totalBytes || diskInfo.total)}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-[#7f8ba0]">Limit <span className="text-[#cbd4e1] font-medium">{mediaTriggerPct}%</span></span>
                    <span className="font-semibold text-white">{Math.round(diskInfo.usedPercent || diskInfo.percent || 0)}%</span>
                  </div>
                </div>
                <ProgressBar
                  percent={diskInfo.usedPercent || diskInfo.percent || 0}
                  segments={diskSegments.length > 0 ? diskSegments : undefined}
                  tone={(diskInfo.usedPercent || 0) >= mediaTriggerPct ? 'danger' : 'accent'}
                  thresholdPercent={mediaTriggerPct}
                  thresholdTone={diskSegments.length > 0 ? 'light' : 'danger'}
                  thresholdTitle={`Limit: ${mediaTriggerPct}%`}
                  height="lg"
                />
                {diskSegments.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs tabular-nums">
                    {diskSegments.map((seg) => (
                      <div key={seg.id} className="inline-flex items-center gap-1.5" title={seg.title}>
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                        <span className="text-[#cbd4e1] font-medium">{seg.name}</span>
                        <span className="text-[#7f8ba0]">{formatBytes(seg.bytes)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <NumberField
                label="Trigger %"
                value={mediaTriggerPct}
                min={50}
                max={99}
                suffix="%"
                onCommit={async (v) => {
                  await onUpdateSetting('storage_guard_threshold', v);
                  await onUpdateSetting('disk_pause_threshold', v);
                  await onUpdateSetting('disk_autoclean_threshold', v);
                }}
              />
              <Select
                label="Priority"
                value={mediaMode}
                onChange={async (v) => {
                  await onUpdateSetting('media_smart_clean_mode', v);
                  await onUpdateSetting('qbit_smart_clean_mode', v);
                  void fetchCandidates();
                }}
                options={[
                  { value: 'largest', label: 'Largest' },
                  { value: 'oldest', label: 'Oldest' },
                  { value: 'unplayed', label: 'Unplayed' },
                  { value: 'watched', label: 'Watched' },
                ]}
              />
              <Select
                label="TV Scope"
                value={seriesLevel}
                onChange={async (v) => {
                  await onUpdateSetting('media_smart_clean_series_level', v);
                  void fetchCandidates();
                }}
                options={[
                  { value: 'series', label: 'Series' },
                  { value: 'season', label: 'Season' },
                  { value: 'episode', label: 'Episode' },
                ]}
              />
              <NumberField
                label="Immunity (d)"
                value={mediaImmunityDays}
                min={0}
                max={365}
                onCommit={async (v) => {
                  await onUpdateSetting('media_smart_clean_immunity_days', v);
                  await onUpdateSetting('qbit_smart_clean_immunity_days', v);
                  await onUpdateSetting('media_smart_clean_immunity_enabled', v > 0);
                  await onUpdateSetting('qbit_smart_clean_immunity_enabled', v > 0);
                  void fetchCandidates();
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-3">
                <Switch
                  checked={allSettings.disk_pause_enabled === 'true'}
                  onChange={(v) => void onUpdateSetting('disk_pause_enabled', v)}
                  title="Pause downloader when disk reaches threshold"
                />
                <span className="text-sm text-[#aeb8c9]">Pause qBit</span>
              </div>
              <div className="flex items-center gap-3">
                <Switch
                  checked={mediaImmunityOn}
                  onChange={async (v) => {
                    await onUpdateSetting('media_smart_clean_immunity_enabled', v);
                    await onUpdateSetting('qbit_smart_clean_immunity_enabled', v);
                    void fetchCandidates();
                  }}
                  title="Protect recently added media"
                />
                <span className="text-sm text-[#aeb8c9]">Immunity</span>
              </div>
            </div>

            {mediaArrInstances.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                <span className="text-sm font-semibold text-[#aeb8c9]">Protected</span>
                <div className="flex flex-wrap gap-1.5">
                  {mediaArrInstances.map((inst) => {
                    const isProt = protectedInsts.includes(inst.id);
                    const hex = instanceColorById.get(inst.id) || twColorToHex(inst.color);
                    return (
                      <button
                        key={inst.id}
                        type="button"
                        onClick={() => {
                          const next = isProt ? protectedInsts.filter((x) => x !== inst.id) : [...protectedInsts, inst.id];
                          void onUpdateSetting('media_smart_clean_ignored_instances', JSON.stringify(next));
                        }}
                        style={
                          isProt
                            ? { backgroundColor: `${hex}1f`, borderColor: `${hex}55` }
                            : { borderColor: `${hex}22` }
                        }
                        className={`inline-flex items-center gap-2 h-9 px-3 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                          isProt ? 'text-white' : 'bg-[#0d1016] text-[#9aa6b8] hover:text-white'
                        }`}
                      >
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: hex }} />
                        <span>{inst.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>

          {/* Capacity Limits */}
          {mediaArrInstances.length > 0 && (
            <Card className="space-y-3">
              <div className="text-lg font-semibold text-white">Limits</div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {[...mediaArrInstances, { id: 'iptv_recordings', name: 'IPTV DVR', type: 'live' }].map((lib) => {
                  const cfg = libraryLimits[lib.id] || { enabled: false, limitGb: 500 };
                  const saveLib = (patch: Partial<{ enabled: boolean; limitGb: number }>) => {
                    const next = { ...libraryLimits, [lib.id]: { ...cfg, ...patch } };
                    setLibraryLimits(next);
                    void onUpdateSetting('library_storage_limits', JSON.stringify(next));
                  };
                  const hex = instanceColorById.get(lib.id) || twColorToHex((lib as any).color);
                  return (
                    <div
                      key={lib.id}
                      className="p-3.5 rounded-xl bg-[#0d1016] border space-y-3"
                      style={{
                        borderColor: `${hex}26`,
                        borderLeftWidth: 3,
                        borderLeftColor: hex,
                        backgroundImage: `linear-gradient(90deg, ${hex}10 0%, transparent 45%)`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: hex }} />
                          <span className="text-base font-semibold text-white truncate">{lib.name}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <IconButton
                            icon={<Sparkles />}
                            title={`Clean ${lib.name} to limit`}
                            size="sm"
                            onClick={async () => {
                              const r = await fetch('/api/media/smart-clean', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ libraryConfig: { instanceId: lib.id, ...cfg } }),
                              });
                              if (r.ok) toast.success(`Cleaned ${lib.name}`);
                              else toast.error('Clean failed');
                            }}
                          />
                          <Switch checked={cfg.enabled} onChange={(v) => saveLib({ enabled: v })} title={`Enable limit for ${lib.name}`} />
                        </div>
                      </div>
                      <NumberField label="Limit (GB)" value={cfg.limitGb} min={10} step={50} suffix="GB" onCommit={(v) => saveLib({ limitGb: v })} />
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Candidates List */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-lg font-semibold text-white">Candidates</span>
                <Badge tone="neutral">{candidates.length}</Badge>
              </div>
              <IconButton icon={<RefreshCw />} title="Refresh candidates" size="sm" loading={loadingCandidates} onClick={() => void fetchCandidates()} />
            </div>
            <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
              {candidates.slice(0, candidatesLimit).map((c, idx) => {
                const hex = instanceColorById.get(c.instanceId);
                return (
                <div
                  key={c.key || idx}
                  className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                  style={
                    hex
                      ? {
                          borderLeftWidth: 3,
                          borderLeftColor: `${hex}cc`,
                          backgroundImage: `linear-gradient(90deg, ${hex}0c 0%, transparent 32%)`,
                        }
                      : undefined
                  }
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="neutral">#{idx + 1}</Badge>
                      <span className="text-base font-medium text-white truncate">{c.title}</span>
                      {c.isWatched && <Badge tone="ok">Watched</Badge>}
                      {c.ignored && <Badge tone="info">Protected</Badge>}
                    </div>
                    <div className="flex items-center gap-1.5 text-sm text-[#7f8ba0] tabular-nums">
                      {hex && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: hex }} />}
                      <span>{c.instanceName} · {formatBytes(c.size)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <IconButton
                      icon={<Shield />}
                      title={c.ignored ? 'Remove protection' : 'Protect from smart clean'}
                      size="sm"
                      active={c.ignored}
                      onClick={() => void handleToggleIgnoreCandidate(c)}
                    />
                    <IconButton
                      icon={<Trash2 />}
                      title={`Delete ${c.title}`}
                      size="sm"
                      variant="danger"
                      onClick={() => setConfirmDeleteCand(c)}
                    />
                  </div>
                </div>
                );
              })}
              {candidates.length > candidatesLimit && (
                <div className="flex justify-center pt-2">
                  <TextButton size="sm" onClick={() => setCandidatesLimit((l) => l + 50)}>+50</TextButton>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* 2. DOWNLOADS / TORRENTS CLEANER */}
      {subTab === 'torrents' && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-xl font-semibold text-white">Downloads</span>
              <Badge tone={allSettings.qbit_cleanup_enabled === 'true' ? 'ok' : 'neutral'}>
                {allSettings.qbit_cleanup_enabled === 'true' ? 'Active' : 'Off'}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <IconButton
                icon={<Sparkles />}
                title="Trim stalled torrents now"
                size="sm"
                variant="warning"
                loading={cleaningTorrents}
                onClick={async () => {
                  setCleaningTorrents(true);
                  const r = await fetch('/api/qbittorrent/auto-cleanup', { method: 'POST' });
                  setCleaningTorrents(false);
                  if (r.ok) toast.success('Stalled torrents trimmed');
                  else toast.error('Cleanup failed');
                }}
              />
              <Switch
                checked={allSettings.qbit_cleanup_enabled === 'true'}
                onChange={(v) => void onUpdateSetting('qbit_cleanup_enabled', v)}
                title="Enable automated stalled torrent watchdog"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
              <span className="text-base text-white">Delete Files</span>
              <Switch checked={allSettings.qbit_cleanup_delete_files !== 'false'} onChange={(v) => void onUpdateSetting('qbit_cleanup_delete_files', v)} title="Delete torrent files from disk" />
            </div>
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
              <span className="text-base text-white">Blacklist</span>
              <Switch checked={allSettings.qbit_cleanup_blacklist !== 'false'} onChange={(v) => void onUpdateSetting('qbit_cleanup_blacklist', v)} title="Blacklist removed release" />
            </div>
            <NumberField
              label="Scan (m)"
              value={Number(allSettings.qbit_cleanup_interval_min || 15)}
              min={1}
              max={1440}
              onCommit={(v) => void onUpdateSetting('qbit_cleanup_interval_min', v)}
            />
            <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[#aeb8c9]">Stagnation</span>
                <Switch checked={allSettings.qbit_cleanup_stagnation_enabled !== 'false'} onChange={(v) => void onUpdateSetting('qbit_cleanup_stagnation_enabled', v)} title="Enable stagnation timeout" />
              </div>
              <NumberField
                value={Number(allSettings.qbit_cleanup_stagnation_min || 60)}
                min={5}
                max={10080}
                suffix="m"
                onCommit={(v) => void onUpdateSetting('qbit_cleanup_stagnation_min', v)}
              />
            </div>
            <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[#aeb8c9]">Max Size</span>
                <Switch checked={allSettings.qbit_cleanup_max_size_enabled === 'true'} onChange={(v) => void onUpdateSetting('qbit_cleanup_max_size_enabled', v)} title="Enable max release size guard" />
              </div>
              <NumberField
                value={Number(allSettings.qbit_cleanup_max_size_gb || 100)}
                min={1}
                max={2000}
                suffix="GB"
                onCommit={(v) => void onUpdateSetting('qbit_cleanup_max_size_gb', v)}
              />
            </div>
            <TextField
              label="Whitelist"
              value={exclusionsDraft}
              onChange={(e) => setExclusionsDraft(e.target.value)}
              onBlur={() => void onUpdateSetting('qbit_cleanup_exclusions', exclusionsDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              placeholder="tag1, tag2"
            />
          </div>
        </Card>
      )}

      {/* 3. NVME CLEANER (FIXED: reads real categories[] schema!) */}
      {subTab === 'nvme' && (
        <div className="space-y-4">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="text-xl font-semibold text-white">NVMe</span>
                {nvmeData?.mountPath && <Badge tone="neutral">{nvmeData.mountPath}</Badge>}
              </div>
              <div className="flex items-center gap-2">
                <IconButton icon={<RefreshCw />} title="Refresh NVMe occupancy" size="sm" loading={nvmeBusy} onClick={() => void fetchNvme()} />
                <IconButton icon={<Trash2 />} title="Purge selected NVMe categories" size="sm" variant="danger" loading={nvmeBusy} onClick={() => void runNvmeClean()} />
                <Switch
                  checked={nvmeWatchdog}
                  onChange={(v) => {
                    setNvmeWatchdog(v);
                    void saveNvmeSettings({ watchdogEnabled: v });
                  }}
                  title="Enable NVMe occupancy watchdog"
                />
              </div>
            </div>

            {nvmeData && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <div className="text-sm text-[#7f8ba0]">Used</div>
                    <div className="text-2xl font-semibold tabular-nums text-white">{Math.round(nvmeData.usedPercent || 0)}%</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <div className="text-sm text-[#7f8ba0]">Occupied</div>
                    <div className="text-2xl font-semibold tabular-nums text-white">{formatBytes(nvmeData.usedBytes)}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <div className="text-sm text-[#7f8ba0]">Free</div>
                    <div className="text-2xl font-semibold tabular-nums text-[#22c55e]">{formatBytes(nvmeData.freeBytes)}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <div className="text-sm text-[#7f8ba0]">Limit</div>
                    <div className="text-2xl font-semibold tabular-nums text-[#14b8a6]">{nvmeThreshold}%</div>
                  </div>
                </div>
                <ProgressBar
                  percent={nvmeData.usedPercent || 0}
                  tone={(nvmeData.usedPercent || 0) >= nvmeThreshold ? 'danger' : 'accent'}
                  thresholdPercent={nvmeThreshold}
                  thresholdTone="danger"
                  thresholdTitle={`Limit: ${nvmeThreshold}%`}
                  height="lg"
                />
              </>
            )}

            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-2">
                <NumberField
                  label="Threshold"
                  value={nvmeThreshold}
                  min={50}
                  max={98}
                  suffix="%"
                  className="w-32"
                  onCommit={(v) => {
                    setNvmeThreshold(v);
                    void saveNvmeSettings({ threshold: v });
                  }}
                />
                {[70, 75, 80, 85, 90].map((p) => (
                  <TextButton
                    key={p}
                    size="sm"
                    active={nvmeThreshold === p}
                    onClick={() => {
                      setNvmeThreshold(p);
                      void saveNvmeSettings({ threshold: p });
                    }}
                  >
                    {p}%
                  </TextButton>
                ))}
              </div>
              <div className="flex gap-1.5">
                <TextButton
                  size="sm"
                  active={nvmeStrategy === 'clean_to_threshold'}
                  onClick={() => {
                    setNvmeStrategy('clean_to_threshold');
                    void saveNvmeSettings({ strategy: 'clean_to_threshold' });
                  }}
                >
                  Limit
                </TextButton>
                <TextButton
                  size="sm"
                  active={nvmeStrategy === 'clean_all_selected'}
                  onClick={() => {
                    setNvmeStrategy('clean_all_selected');
                    void saveNvmeSettings({ strategy: 'clean_all_selected' });
                  }}
                >
                  Purge
                </TextButton>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {nvmeCategories.map((cat: any) => {
                const ruleKey = cat.ruleKey || cat.key;
                const enabled = Boolean(nvmeRules[ruleKey]);
                return (
                  <div key={cat.key || cat.id} className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-semibold text-white truncate">{cat.label || cat.name || cat.key}</span>
                      <div className="flex items-center gap-1.5">
                        {cat.cleanable !== false && (
                          <IconButton
                            icon={<Trash2 />}
                            title={`Clean ${cat.label || cat.key}`}
                            size="sm"
                            variant="danger"
                            disabled={(cat.bytes || 0) === 0}
                            onClick={() => void runNvmeClean({ [ruleKey]: true })}
                          />
                        )}
                        {ruleKey && (
                          <Switch
                            checked={enabled}
                            onChange={(v) => {
                              const next = { ...nvmeRules, [ruleKey]: v };
                              setNvmeRules(next);
                              void saveNvmeSettings({ rules: next });
                            }}
                            title={`Include ${cat.label || cat.key} in watchdog`}
                          />
                        )}
                      </div>
                    </div>
                    <div className="text-lg font-semibold tabular-nums text-[#aeb8c9]">{formatBytes(cat.bytes)}</div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* 4. AUDIOBOOKS CLEANER */}
      {subTab === 'audiobooks' && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xl font-semibold text-white">Audiobooks</span>
            <div className="flex items-center gap-3">
              <NumberField
                value={Number(allSettings.audiobook_cache_retention_days || 30)}
                min={1}
                max={365}
                suffix="d"
                className="w-28"
                onCommit={(v) => void onUpdateSetting('audiobook_cache_retention_days', v)}
              />
              <Switch
                checked={allSettings.audiobook_cache_autoclean_enabled === 'true'}
                onChange={(v) => void onUpdateSetting('audiobook_cache_autoclean_enabled', v)}
                title="Enable automated audiobook cache retention"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <TextButton size="sm" active={bookScope === 'all'} onClick={() => setBookScope('all')}>All</TextButton>
            <TextButton size="sm" active={bookScope === 'single'} onClick={() => setBookScope('single')}>Book</TextButton>
            {bookScope === 'single' && (
              <Select
                value={selectedBookKey}
                onChange={setSelectedBookKey}
                options={[
                  { value: '', label: 'Select' },
                  ...booksList.map((b) => ({ value: b.bookKey, label: b.title || b.bookKey })),
                ]}
                className="flex-1 min-w-[200px]"
              />
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(['all', 'images', 'scenes', 'transcripts', 'voices', 'api_history'] as const).map((t) => (
              <TextButton key={t} active={bookTarget === t} onClick={() => setBookTarget(t)}>
                {t === 'api_history' ? 'Logs' : t.charAt(0).toUpperCase() + t.slice(1)}
              </TextButton>
            ))}
          </div>

          <div className="flex justify-end">
            <IconButton
              icon={<Trash2 />}
              title="Clean selected audiobook assets"
              variant="danger"
              disabled={bookScope === 'single' && !selectedBookKey}
              onClick={() => setConfirmBookClean(true)}
            />
          </div>
        </Card>
      )}

      {/* 5. DATABASE HOUSEKEEPING */}
      {subTab === 'database' && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-xl font-semibold text-white">Database</span>
              {dbStats && (
                <Badge tone="accent">{formatBytes(dbStats.totalSizeBytes || dbStats.sizeBytes || (dbStats.sizeMB || 0) * 1024 * 1024)}</Badge>
              )}
            </div>
            <div className="flex items-center gap-2">
              <IconButton
                icon={<Download />}
                title="Export SQLite database backup"
                size="sm"
                onClick={() => window.open('/api/system/database/export', '_blank')}
              />
              <IconButton icon={<Sparkles />} title="Prune & vacuum database" size="sm" variant="warning" onClick={() => setConfirmDbPrune(true)} />
              <Switch
                checked={allSettings.db_autoclean_enabled === 'true'}
                onChange={(v) => void onUpdateSetting('db_autoclean_enabled', v)}
                title="Enable automated database housekeeping"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <NumberField
              label="Retention (d)"
              value={Number(allSettings.db_retention_days || 90)}
              min={1}
              max={365}
              suffix="d"
              onCommit={(v) => void onUpdateSetting('db_retention_days', v)}
            />
            <NumberField
              label="Max Size (MB)"
              value={Number(allSettings.db_size_limit_mb || 500)}
              min={50}
              max={10000}
              suffix="MB"
              onCommit={(v) => void onUpdateSetting('db_size_limit_mb', v)}
            />
          </div>

          {Array.isArray(dbStats?.tables) && dbStats.tables.length > 0 && (
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {dbStats.tables.map((t: any) => (
                <div key={t.name} className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07] text-sm">
                  <span className="font-mono text-white">{t.name}</span>
                  <Badge tone="neutral">{Number(t.count ?? t.rows ?? 0).toLocaleString()}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* 6. DOCKER VDISK CLEANER */}
      {subTab === 'vdisk' && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-xl font-semibold text-white">VDisk</span>
              {vdisk && <Badge tone={(vdisk.usedPercent || 0) >= vdiskThresh ? 'danger' : 'accent'}>{Math.round(vdisk.usedPercent || 0)}%</Badge>}
            </div>
            <div className="flex items-center gap-2">
              <IconButton icon={<RefreshCw />} title="Refresh Docker VDisk stats" size="sm" loading={vdiskBusy} onClick={() => void fetchVdisk(true)} />
              <IconButton icon={<Sparkles />} title="Run deep clean on Docker VDisk" size="sm" variant="danger" loading={vdiskBusy} onClick={() => void runVdiskClean('deep_clean')} />
            </div>
          </div>

          {vdisk && vdisk.dockerSocketAvailable === false && (
            <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-[#ef4444]/15 border border-[#ef4444]/40 text-sm text-[#fca5a5]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span className="font-mono">/var/run/docker.sock</span>
            </div>
          )}

          {vdisk && (
            <>
              <div className="space-y-2.5 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                <div className="flex flex-wrap justify-between gap-2 text-sm tabular-nums">
                  <span className="text-[#aeb8c9]">{formatBytes(vdisk.usedBytes)} / {formatBytes(vdisk.totalBytes)}</span>
                  <div className="flex items-center gap-3">
                    <span className="text-[#7f8ba0]">Limit <span className="text-[#cbd4e1] font-medium">{vdiskThresh}%</span></span>
                    <span className="text-white font-semibold">{formatBytes(vdisk.freeBytes)} free</span>
                  </div>
                </div>
                <ProgressBar
                  percent={vdisk.usedPercent || 0}
                  tone={(vdisk.usedPercent || 0) >= vdiskThresh ? 'danger' : 'accent'}
                  thresholdPercent={vdiskThresh}
                  thresholdTone="danger"
                  thresholdTitle={`Limit: ${vdiskThresh}%`}
                  height="lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { label: 'Images', bytes: vdisk.imagesReclaimableBytes ?? vdisk.imagesSizeBytes, action: 'images' as const },
                  { label: 'Cache', bytes: vdisk.buildCacheReclaimableBytes ?? vdisk.buildCacheSizeBytes, action: 'build_cache' as const },
                  { label: 'Layers', bytes: vdisk.volumesReclaimableBytes, action: 'dangling' as const },
                ].map((box) => (
                  <div key={box.label} className="flex items-center justify-between p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <div>
                      <div className="text-sm text-[#aeb8c9]">{box.label}</div>
                      <div className="text-lg font-semibold tabular-nums text-white">{formatBytes(box.bytes)}</div>
                    </div>
                    <IconButton icon={<Trash2 />} title={`Prune ${box.label}`} size="sm" variant="danger" loading={vdiskBusy} onClick={() => void runVdiskClean(box.action)} />
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.07]">
            <div className="flex items-center gap-3">
              <Switch checked={vdiskAuto} onChange={(v) => void saveVdiskSettings(v, vdiskThresh)} title="Enable automatic Docker VDisk pruning" />
              <span className="text-base text-white">Auto-Prune</span>
            </div>
            <NumberField
              label="Threshold"
              value={vdiskThresh}
              min={50}
              max={95}
              suffix="%"
              className="w-32"
              onCommit={(v) => void saveVdiskSettings(vdiskAuto, v)}
            />
          </div>
        </Card>
      )}

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmMediaClean}
        onClose={() => setConfirmMediaClean(false)}
        onConfirm={handleRunMediaSmartClean}
        title="Clean"
        message="Run Smart Media Cleanup to free disk space to target threshold?"
        variant="danger"
        loading={cleaningMedia}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteCand)}
        onClose={() => setConfirmDeleteCand(null)}
        onConfirm={handleConfirmDeleteCandidate}
        title="Delete"
        message={confirmDeleteCand?.title}
        variant="danger"
        loading={cleaningMedia}
      />

      <ConfirmDialog
        open={confirmBookClean}
        onClose={() => setConfirmBookClean(false)}
        onConfirm={async () => {
          setCleaningBooks(true);
          try {
            const payload: any = { action: 'clean_generated_data', target: bookTarget };
            if (bookScope === 'single' && selectedBookKey) payload.bookKey = selectedBookKey;
            const res = await fetch('/api/theater/audiobooks/studio', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            const d = await res.json();
            if (!res.ok) throw new Error(d.error || 'Clean failed');
            toast.success(`Cleaned ${d.deletedFiles ?? 0} files`);
            setConfirmBookClean(false);
          } catch (e: any) {
            toast.error(e?.message || 'Clean failed');
          } finally {
            setCleaningBooks(false);
          }
        }}
        title="Clean"
        message={`Delete ${bookTarget} for ${bookScope === 'single' ? booksList.find((b) => b.bookKey === selectedBookKey)?.title || selectedBookKey : 'all audiobooks'}?`}
        variant="danger"
        loading={cleaningBooks}
      />

      <ConfirmDialog
        open={confirmDbPrune}
        onClose={() => setConfirmDbPrune(false)}
        onConfirm={async () => {
          setPruningDb(true);
          try {
            const res = await fetch('/api/system/housekeeping', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                daysToKeep: Number(allSettings.db_retention_days || 90),
                sizeLimitMB: Number(allSettings.db_size_limit_mb || 500),
              }),
            });
            if (!res.ok) throw new Error();
            toast.success('Database pruned & compacted');
            setConfirmDbPrune(false);
            await fetchDbInfo();
          } catch {
            toast.error('Housekeeping failed');
          } finally {
            setPruningDb(false);
          }
        }}
        title="Prune"
        message="Prune expired records and compact SQLite WAL?"
        variant="warning"
        loading={pruningDb}
      />
    </div>
  );
}
