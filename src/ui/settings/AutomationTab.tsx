'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  RefreshCw,
  Search,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  Download,
  Upload,
  Check,
  ChevronDown,
  ChevronUp,
  Save,
  Film,
  Tv,
  Music,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Card,
  Badge,
  IconButton,
  TextButton,
  Switch,
  Select,
  NumberField,
  SearchBar,
  PasswordDialog,
  MediaThumb,
} from '@/ui/primitives';
import {
  InteractiveSearchDialog,
  DeleteMediaDialog,
  MediaDetailsModal,
  type DeleteMediaOptions,
} from '@/ui/shared';
import { proxyImageUrl } from '@/ui/utils/format';
import { twColorToHex } from '@/lib/instanceColor';

function CountdownBadge({ nextRun }: { nextRun?: string | null }) {
  const [label, setLabel] = useState('—');
  useEffect(() => {
    if (!nextRun) {
      setLabel('—');
      return;
    }
    const tick = () => {
      const diff = Math.max(0, Math.floor((new Date(nextRun).getTime() - Date.now()) / 1000));
      const m = Math.floor(diff / 60);
      const s = diff % 60;
      setLabel(`${m}:${String(s).padStart(2, '0')}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [nextRun]);
  return <Badge tone="accent">{label}</Badge>;
}

export function AutomationTab({
  onInstancesRestored,
}: {
  onInstancesRestored?: () => Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [instances, setInstances] = useState<any[]>([]);
  const [movies, setMovies] = useState<any[]>([]);
  const [series, setSeries] = useState<any[]>([]);
  const [artists, setArtists] = useState<any[]>([]);
  const [profilesMap, setProfilesMap] = useState<Record<string, Record<string, string>>>({});
  const [sched, setSched] = useState<any>({
    enabled: true,
    interval: 60,
    batchSize: 10,
    batchBehavior: 'rotate',
    maxAttempts: 3,
    nextRun: null,
  });

  // Queue filters (persisted on Save Filters; NEVER overwritten by 60s background refresh!)
  const filtersHydratedRef = useRef(false);
  const [activeInstTab, setActiveInstTab] = useState<string>('ALL');
  const [searchQ, setSearchQ] = useState('');
  const [sortProfile, setSortProfile] = useState('recently_added');
  const [qualityFilter, setQualityFilter] = useState<'all' | 'missing' | 'upgradeable'>('missing');
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [genreLogic, setGenreLogic] = useState<'OR' | 'AND' | 'EXCLUDE'>('OR');
  const [instanceFilters, setInstanceFilters] = useState<Record<string, boolean>>({});
  const [searchToggles, setSearchToggles] = useState<Record<string, boolean>>({});
  const [hideUnmonitored, setHideUnmonitored] = useState(true);
  const [showLimit, setShowLimit] = useState<number>(25);
  const [sonarrModes, setSonarrModes] = useState<Record<string, string>>({});
  const [runningBatch, setRunningBatch] = useState(false);
  const [savingFilters, setSavingFilters] = useState(false);

  // Expanded episodes cache
  const [expandedSeriesKey, setExpandedSeriesKey] = useState<string | null>(null);
  const [episodesCache, setEpisodesCache] = useState<Record<string, any[]>>({});

  // Stream Guard state
  const [sgStatus, setSgStatus] = useState<any>(null);
  const [sgLoading, setSgLoading] = useState(false);

  // Backup / Restore Password modals
  const [pwMode, setPwMode] = useState<'export' | 'import' | null>(null);
  const [pendingImportData, setPendingImportData] = useState<any>(null);
  const [pwBusy, setPwBusy] = useState(false);

  // Media modals
  const [detailsItem, setDetailsItem] = useState<any>(null);
  const [interactiveItem, setInteractiveItem] = useState<any>(null);
  const [releases, setReleases] = useState<any[]>([]);
  const [loadingReleases, setLoadingReleases] = useState(false);
  const [grabbingGuid, setGrabbingGuid] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);

  const loadQueueData = useCallback(async (hydrateFilters = false) => {
    if (!hydrateFilters && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    try {
      const [mRes, sRes, lRes, qRes, stRes, setRes, iRes] = await Promise.all([
        fetch('/api/radarr/all').then((r) => (r.ok ? r.json() : ([] as any))),
        fetch('/api/sonarr/all').then((r) => (r.ok ? r.json() : ([] as any))),
        fetch('/api/lidarr/all').then((r) => (r.ok ? r.json() : ({} as any))),
        fetch('/api/quality').then((r) => (r.ok ? r.json() : ({} as any))),
        fetch('/api/scheduler/status').then((r) => (r.ok ? r.json() : null)),
        hydrateFilters ? fetch('/api/settings').then((r) => (r.ok ? r.json() : ({} as any))) : Promise.resolve(null),
        fetch('/api/instances').then((r) => (r.ok ? r.json() : ([] as any))),
      ]);
      setMovies((Array.isArray(mRes) ? mRes : []).map((x: any) => ({ ...x, _kind: 'movie' })));
      setSeries((Array.isArray(sRes) ? sRes : []).map((x: any) => ({ ...x, _kind: 'series' })));
      const lArr = lRes?.artists || (Array.isArray(lRes) ? lRes : []);
      setArtists(lArr.map((x: any) => ({ ...x, title: x.artistName || x.title, _kind: 'music' })));
      setProfilesMap(qRes?.profiles || {});
      if (stRes) setSched(stRes);
      setInstances((Array.isArray(iRes) ? iRes : []).filter((i: any) => ['radarr', 'sonarr', 'lidarr'].includes(i.type) && i.enabled !== false));

      if (hydrateFilters && setRes && !filtersHydratedRef.current) {
        filtersHydratedRef.current = true;
        if (setRes.priority_profile) setSortProfile(setRes.priority_profile);
        if (setRes.ui_genre_logic) setGenreLogic(setRes.ui_genre_logic);
        if (setRes.ui_hide_unmonitored !== undefined) setHideUnmonitored(setRes.ui_hide_unmonitored === 'true');
        try { if (setRes.ui_selected_genres) setSelectedGenres(JSON.parse(setRes.ui_selected_genres)); } catch {}
        try { if (setRes.ui_instance_filters) setInstanceFilters(JSON.parse(setRes.ui_instance_filters)); } catch {}
        try { if (setRes.ui_search_toggles) setSearchToggles(JSON.parse(setRes.ui_search_toggles)); } catch {}
        try { if (setRes.sonarr_search_modes) setSonarrModes(JSON.parse(setRes.sonarr_search_modes)); } catch {}
      }
    } catch {}
  }, []);

  const fetchStreamGuard = useCallback(async (manual = false) => {
    if (!manual && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (manual) setSgLoading(true);
    try {
      const r = await fetch('/api/system/stream-guard');
      if (r.ok) setSgStatus(await r.json());
    } catch {} finally {
      if (manual) setSgLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQueueData(true);
    const id = setInterval(() => void loadQueueData(false), 60000);
    return () => clearInterval(id);
  }, [loadQueueData]);

  useEffect(() => {
    void fetchStreamGuard(false);
    const id = setInterval(() => void fetchStreamGuard(false), 4000);
    return () => clearInterval(id);
  }, [fetchStreamGuard]);

  const updateSchedConfig = async (patch: Record<string, any>) => {
    const next = { ...sched, ...patch };
    setSched(next);
    try {
      const res = await fetch('/api/scheduler/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: next.enabled,
          interval: next.interval,
          batchSize: next.batchSize,
          batchBehavior: next.batchBehavior,
          maxAttempts: next.maxAttempts,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success('Scheduler updated');
      const st = await fetch('/api/scheduler/status').then((r) => (r.ok ? r.json() : null));
      if (st) setSched(st);
    } catch {
      toast.error('Failed to save scheduler config');
    }
  };

  const handleRunBatchNow = async () => {
    setRunningBatch(true);
    try {
      const res = await fetch('/api/scheduler/run', { method: 'POST' });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Run failed');
      toast.success('Batch search completed');
      await loadQueueData(false);
    } catch (e: any) {
      toast.error(e?.message || 'Batch run failed');
    } finally {
      setRunningBatch(false);
    }
  };

  const handleTriggerInstanceSearch = async (inst: any) => {
    try {
      if (inst.type === 'radarr') {
        await fetch('/api/radarr/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ instanceId: inst.id, name: 'MissingMoviesSearch' }),
        });
      } else if (inst.type === 'sonarr') {
        const mode = sonarrModes[inst.id] || 'missing';
        await fetch('/api/sonarr/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            instanceId: inst.id,
            name: mode === 'missing' ? 'MissingEpisodeSearch' : 'MissingEpisodeSearch',
          }),
        });
      } else if (inst.type === 'lidarr') {
        await fetch('/api/lidarr/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ instanceId: inst.id, name: 'MissingAlbumSearch' }),
        });
      }
      toast.success(`Triggered ${inst.name}`);
    } catch {
      toast.error('Trigger failed');
    }
  };

  const handleSaveFilters = async () => {
    setSavingFilters(true);
    try {
      const entries: Array<[string, string]> = [
        ['priority_profile', sortProfile],
        ['ui_selected_genres', JSON.stringify(selectedGenres)],
        ['ui_genre_logic', genreLogic],
        ['ui_instance_filters', JSON.stringify(instanceFilters)],
        ['ui_hide_unmonitored', String(hideUnmonitored)],
        ['ui_search_toggles', JSON.stringify(searchToggles)],
      ];
      await Promise.all(
        entries.map(([key, value]) =>
          fetch('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, value }),
          })
        )
      );
      toast.success('Filters saved');
    } catch {
      toast.error('Failed to save filters');
    } finally {
      setSavingFilters(false);
    }
  };

  const allPool = useMemo(() => [...movies, ...series, ...artists], [movies, series, artists]);

  const uniqueGenres = useMemo(() => {
    const s = new Set<string>();
    allPool.forEach((item) => (item.genres || []).forEach((g: any) => typeof g === 'string' && s.add(g)));
    return Array.from(s).sort().slice(0, 29);
  }, [allPool]);

  const combinedList = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return allPool
      .filter((item) => {
        if (activeInstTab !== 'ALL' && item.instanceId !== activeInstTab) return false;
        if (activeInstTab === 'ALL' && instanceFilters[item.instanceId] === false) return false;
        if (hideUnmonitored && item.monitored === false) return false;
        if (q && !String(item.title || '').toLowerCase().includes(q)) return false;

        const hasFile = Boolean(item.hasFile || (item.statistics?.episodeFileCount || 0) > 0 || (item.sizeOnDisk || 0) > 0);
        if (qualityFilter === 'missing' && hasFile) return false;
        if (qualityFilter === 'upgradeable' && !hasFile) return false;

        if (selectedGenres.length > 0) {
          const itemG: string[] = item.genres || [];
          if (genreLogic === 'OR' && !selectedGenres.some((g) => itemG.includes(g))) return false;
          if (genreLogic === 'AND' && !selectedGenres.every((g) => itemG.includes(g))) return false;
          if (genreLogic === 'EXCLUDE' && selectedGenres.some((g) => itemG.includes(g))) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortProfile === 'alphabetical') return String(a.title || '').localeCompare(String(b.title || ''));
        if (sortProfile === 'recently_released') return (b.year || 0) - (a.year || 0);
        if (sortProfile === 'nearly_complete') {
          const pa = a.statistics?.percentOfEpisodes ?? (a.hasFile ? 100 : 0);
          const pb = b.statistics?.percentOfEpisodes ?? (b.hasFile ? 100 : 0);
          return pb - pa;
        }
        if (sortProfile === 'random') {
          const ha = Math.sin(Number(a.id || 1) * 12.9898) * 43758.5453;
          const hb = Math.sin(Number(b.id || 1) * 12.9898) * 43758.5453;
          return (ha - Math.floor(ha)) - (hb - Math.floor(hb));
        }
        return new Date(b.added || 0).getTime() - new Date(a.added || 0).getTime();
      });
  }, [allPool, activeInstTab, instanceFilters, hideUnmonitored, searchQ, qualityFilter, selectedGenres, genreLogic, sortProfile]);

  const displayedList = showLimit === 0 ? combinedList : combinedList.slice(0, showLimit);

  const handleForceSearch = async (item: any) => {
    try {
      const res = await fetch('/api/search/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceId: item.instanceId,
          type: item._kind === 'movie' ? 'movie' : item._kind === 'episode' ? 'episode' : 'series',
          mediaId: Number(item.id),
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Search failed');
      toast.success(d.message || `Searching: ${item.title}`);
    } catch (e: any) {
      toast.error(e?.message || 'Force search failed');
    }
  };

  const handleOpenInteractive = async (item: any) => {
    if (item._kind === 'music') return;
    const type: 'movie' | 'series' | 'episode' = item._kind === 'episode' ? 'episode' : item._kind === 'movie' ? 'movie' : 'series';
    setInteractiveItem({
      type,
      id: Number(item.id),
      instanceId: item.instanceId,
      title: item.title,
      poster: item.remotePoster || item.poster,
      sizeOnDisk: item.sizeOnDisk,
      statistics: item.statistics,
    });
    setReleases([]);
    setLoadingReleases(true);
    try {
      const url =
        type === 'movie'
          ? `/api/radarr/releases?instanceId=${encodeURIComponent(item.instanceId)}&movieId=${item.id}`
          : type === 'episode'
            ? `/api/sonarr/releases?instanceId=${encodeURIComponent(item.instanceId)}&episodeId=${item.id}`
            : `/api/sonarr/releases?instanceId=${encodeURIComponent(item.instanceId)}&seriesId=${item.id}`;
      const r = await fetch(url);
      if (r.ok) setReleases(await r.json());
    } catch {} finally {
      setLoadingReleases(false);
    }
  };

  const handleGrabRelease = async (guid: string, indexerId: number) => {
    if (!interactiveItem) return;
    setGrabbingGuid(guid);
    try {
      const url = interactiveItem.type === 'movie' ? '/api/radarr/releases' : '/api/sonarr/releases';
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guid, indexerId, instanceId: interactiveItem.instanceId }),
      });
      if (!res.ok) throw new Error();
      toast.success('Grabbed');
      setInteractiveItem(null);
    } catch {
      toast.error('Grab failed');
    } finally {
      setGrabbingGuid(null);
    }
  };

  // Fixed ALL 4 delete query params (movieId / seriesId + deleteFilesOnly)
  const handleConfirmDelete = async (opts: DeleteMediaOptions) => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const isMovie = deleteTarget.type === 'movie';
      const params = new URLSearchParams({
        instanceId: deleteTarget.instanceId,
        [isMovie ? 'movieId' : 'seriesId']: String(deleteTarget.id),
        deleteFiles: String(opts.deleteFiles),
        deleteFilesOnly: String(Boolean(opts.deleteFilesOnly)),
      });
      const res = await fetch(`/api/${isMovie ? 'radarr' : 'sonarr'}/delete?${params.toString()}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      toast.success('Deleted');
      setDeleteTarget(null);
      await loadQueueData(false);
    } catch {
      toast.error('Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const handleToggleStreamGuardSetting = async (patch: Record<string, any>) => {
    if (!sgStatus?.settings) return;
    const prev = sgStatus.settings;
    const next = { ...prev, ...patch };
    setSgStatus((cur: any) => ({ ...cur, settings: next }));
    try {
      const res = await fetch('/api/system/stream-guard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: next }),
      });
      if (!res.ok) throw new Error();
      toast.success('Stream Guard updated');
    } catch {
      setSgStatus((cur: any) => ({ ...cur, settings: prev }));
      toast.error('Update failed');
    }
  };

  const handleBackupPasswordSubmit = async (password: string) => {
    setPwBusy(true);
    try {
      if (pwMode === 'export') {
        const res = await fetch('/api/instances/export', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || 'Export failed');
        const blob = new Blob([JSON.stringify(d.encryptedData ?? d, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = d.filename || 'instances_backup.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        toast.success('Backup exported');
        setPwMode(null);
      } else if (pwMode === 'import' && pendingImportData) {
        const res = await fetch('/api/instances/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password, encryptedData: pendingImportData }),
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error || 'Restore failed');
        toast.success('Backup restored');
        setPwMode(null);
        setPendingImportData(null);
        await onInstancesRestored?.();
        await loadQueueData(false);
      }
    } catch (e: any) {
      toast.error(e?.message || 'Backup operation failed');
    } finally {
      setPwBusy(false);
    }
  };

  const activeInstObj = instances.find((i) => i.id === activeInstTab) || null;
  const instColorById = useMemo(() => {
    const map = new Map<string, string>();
    for (const inst of instances) {
      map.set(inst.id, inst.colorHex || twColorToHex(inst.color));
    }
    return map;
  }, [instances]);
  let enabledRank = 0;

  return (
    <div className="space-y-6">
      {/* Instance Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <TextButton size="sm" active={activeInstTab === 'ALL'} onClick={() => setActiveInstTab('ALL')}>
          All
        </TextButton>
        {instances.map((inst) => {
          const active = activeInstTab === inst.id;
          const hex = instColorById.get(inst.id) || twColorToHex(inst.color);
          return (
            <button
              key={inst.id}
              type="button"
              onClick={() => setActiveInstTab(inst.id)}
              style={
                active
                  ? { backgroundColor: `${hex}22`, borderColor: `${hex}60` }
                  : { borderColor: `${hex}24` }
              }
              className={`inline-flex items-center gap-2 h-9 px-3 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                active ? 'text-white' : 'bg-[#0d1016] text-[#9aa6b8] hover:text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: hex }} />
              <span>{inst.name}</span>
            </button>
          );
        })}
      </div>

      {/* Master Scheduler OR Single Instance Header */}
      {activeInstTab === 'ALL' ? (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-xl font-semibold text-white">Scheduler</span>
              <CountdownBadge nextRun={sched.nextRun} />
            </div>
            <div className="flex items-center gap-2.5">
              <Switch
                checked={Boolean(sched.enabled)}
                onChange={(v) => void updateSchedConfig({ enabled: v })}
                title="Enable automated search scheduler"
              />
              <IconButton
                icon={<Play />}
                title="Run batch search now"
                variant="primary"
                loading={runningBatch}
                disabled={!sched.enabled}
                onClick={() => void handleRunBatchNow()}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5">
              <NumberField label="Interval (m)" value={sched.interval || 60} min={1} max={10080} onCommit={(v) => void updateSchedConfig({ interval: v })} />
              <div className="grid grid-cols-4 gap-1">
                {[15, 30, 60, 120].map((m) => (
                  <TextButton key={m} size="sm" active={sched.interval === m} onClick={() => void updateSchedConfig({ interval: m })} className="h-8 px-1">
                    {m >= 60 ? `${m / 60}h` : `${m}m`}
                  </TextButton>
                ))}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5">
              <NumberField label="Batch" value={sched.batchSize || 10} min={1} max={500} onCommit={(v) => void updateSchedConfig({ batchSize: v })} />
              <div className="grid grid-cols-4 gap-1">
                {[5, 10, 25, 50].map((b) => (
                  <TextButton key={b} size="sm" active={sched.batchSize === b} onClick={() => void updateSchedConfig({ batchSize: b })} className="h-8 px-1">
                    {b}
                  </TextButton>
                ))}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5">
              <span className="text-sm font-medium text-[#aeb8c9]">Rotation</span>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <TextButton size="sm" active={sched.batchBehavior === 'repeat'} onClick={() => void updateSchedConfig({ batchBehavior: 'repeat' })}>Repeat</TextButton>
                <TextButton size="sm" active={sched.batchBehavior !== 'repeat'} onClick={() => void updateSchedConfig({ batchBehavior: 'rotate' })}>Rotate</TextButton>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5">
              <NumberField label="Attempts" value={sched.maxAttempts || 3} min={1} max={20} onCommit={(v) => void updateSchedConfig({ maxAttempts: v })} />
              <div className="grid grid-cols-4 gap-1">
                {[1, 3, 5, 10].map((a) => (
                  <TextButton key={a} size="sm" active={sched.maxAttempts === a} onClick={() => void updateSchedConfig({ maxAttempts: a })} className="h-8 px-1">
                    {a}
                  </TextButton>
                ))}
              </div>
            </div>
          </div>
        </Card>
      ) : (
        activeInstObj && (() => {
          const activeHex = instColorById.get(activeInstObj.id) || twColorToHex(activeInstObj.color);
          return (
          <Card
            className="flex flex-wrap items-center justify-between gap-3"
            style={{
              borderColor: `${activeHex}2a`,
              borderLeftWidth: 3.5,
              borderLeftColor: activeHex,
              backgroundImage: `linear-gradient(90deg, ${activeHex}12 0%, transparent 45%)`,
            }}
          >
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: activeHex }} />
              <span className="text-xl font-semibold text-white">{activeInstObj.name}</span>
              <Badge tone="neutral">{activeInstObj.type}</Badge>
            </div>
            <div className="flex items-center gap-2.5">
              {activeInstObj.type === 'sonarr' && (
                <Select
                  value={sonarrModes[activeInstObj.id] || 'missing'}
                  onChange={async (v) => {
                    const next = { ...sonarrModes, [activeInstObj.id]: v };
                    setSonarrModes(next);
                    await fetch('/api/settings', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ key: 'sonarr_search_modes', value: JSON.stringify(next) }),
                    });
                  }}
                  options={[
                    { value: 'missing', label: 'Missing' },
                    { value: 'general', label: 'General' },
                  ]}
                  className="w-36"
                />
              )}
              <IconButton icon={<Play />} title={`Trigger search on ${activeInstObj.name}`} variant="primary" onClick={() => void handleTriggerInstanceSearch(activeInstObj)} />
            </div>
          </Card>
          );
        })()
      )}

      {/* Queue Filters & Items */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchBar value={searchQ} onChange={setSearchQ} placeholder="Filter queue" className="flex-1 min-w-[180px]" />
          <Select
            value={sortProfile}
            onChange={setSortProfile}
            options={[
              { value: 'recently_added', label: 'Added' },
              { value: 'recently_released', label: 'Year' },
              { value: 'alphabetical', label: 'A–Z' },
              { value: 'nearly_complete', label: 'Completion' },
              { value: 'random', label: 'Random' },
            ]}
            className="w-36"
          />
          <Select
            value={qualityFilter}
            onChange={(v) => setQualityFilter(v as any)}
            options={[
              { value: 'all', label: 'All' },
              { value: 'missing', label: 'Missing' },
              { value: 'upgradeable', label: 'Downloaded' },
            ]}
            className="w-36"
          />
          <IconButton icon={<Save />} title="Save queue filters & toggles" variant="primary" loading={savingFilters} onClick={() => void handleSaveFilters()} />
        </div>

        {/* Genre Logic & Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(['OR', 'AND', 'EXCLUDE'] as const).map((l) => (
            <TextButton key={l} size="sm" active={genreLogic === l} onClick={() => setGenreLogic(l)} className="h-9 px-2.5">
              {l}
            </TextButton>
          ))}
          <TextButton size="sm" active={selectedGenres.length === 0} onClick={() => setSelectedGenres([])} className="h-9 px-2.5">
            All
          </TextButton>
          {uniqueGenres.map((g) => (
            <TextButton
              key={g}
              size="sm"
              active={selectedGenres.includes(g)}
              onClick={() => setSelectedGenres((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]))}
              className="h-9 px-2.5"
            >
              {g}
            </TextButton>
          ))}
        </div>

        {/* Bulk & Limit Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">{displayedList.length} / {combinedList.length}</Badge>
            <TextButton
              size="sm"
              onClick={() => {
                const next = { ...searchToggles };
                displayedList.forEach((i) => { next[`${i.instanceId}-${i.id}`] = true; });
                setSearchToggles(next);
              }}
            >
              All
            </TextButton>
            <TextButton
              size="sm"
              onClick={() => {
                const next = { ...searchToggles };
                displayedList.forEach((i) => { next[`${i.instanceId}-${i.id}`] = false; });
                setSearchToggles(next);
              }}
            >
              None
            </TextButton>
            <div className="flex items-center gap-2 ml-2">
              <Switch checked={hideUnmonitored} onChange={setHideUnmonitored} title="Hide unmonitored items" />
              <span className="text-sm text-[#aeb8c9]">Monitored</span>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {[10, 25, 50, 100, 0].map((lim) => (
              <TextButton key={lim} size="sm" active={showLimit === lim} onClick={() => setShowLimit(lim)} className="h-9 px-2.5">
                {lim === 0 ? 'All' : lim}
              </TextButton>
            ))}
          </div>
        </div>

        {/* Queue Rows */}
        <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
          {displayedList.map((item) => {
            const key = `${item.instanceId}-${item.id}`;
            const included = searchToggles[key] !== false;
            const rank = included ? ++enabledRank : null;
            const batchNum = rank !== null ? Math.ceil(rank / Math.max(1, sched.batchSize || 10)) : null;
            const expanded = expandedSeriesKey === key;
            const eps = episodesCache[key] || [];
            const profName = Object.values(profilesMap).find((m) => m[String(item.qualityProfileId)])?.[String(item.qualityProfileId)];
            const rowHex = instColorById.get(item.instanceId) || (item.instanceColor ? twColorToHex(item.instanceColor) : null);

            return (
              <div
                key={key}
                style={
                  rowHex
                    ? {
                        borderColor: `${rowHex}24`,
                        borderLeftWidth: 3,
                        borderLeftColor: `${rowHex}cc`,
                        backgroundImage: `linear-gradient(90deg, ${rowHex}0d 0%, transparent 36%)`,
                      }
                    : undefined
                }
                className="rounded-xl bg-[#0d1016] border border-white/[0.07] overflow-hidden"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {rank !== null && (
                      <Badge tone={batchNum === 1 ? 'warn' : batchNum === 2 ? 'info' : 'neutral'}>
                        #{rank}
                      </Badge>
                    )}
                    <button
                      type="button"
                      onClick={() => setDetailsItem({ ...item, type: item._kind === 'movie' ? 'movie' : 'series' })}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <MediaThumb
                        src={proxyImageUrl(item.remotePoster || item.poster)}
                        alt={item.title}
                        fallback={item._kind === 'music' ? <Music /> : item._kind === 'series' ? <Tv /> : <Film />}
                        className="w-10 h-14 rounded-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-base font-semibold text-white truncate">{item.title}</div>
                        <div className="flex flex-wrap items-center gap-1.5 text-sm text-[#7f8ba0]">
                          {item.year && <span>{item.year}</span>}
                          {item.instanceName && (
                            <span
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium text-[#d8e0ec]"
                              style={
                                rowHex
                                  ? { backgroundColor: `${rowHex}1a`, border: `1px solid ${rowHex}38` }
                                  : undefined
                              }
                            >
                              {rowHex && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: rowHex }} />}
                              {item.instanceName}
                            </span>
                          )}
                          {profName && <Badge tone="neutral">{profName}</Badge>}
                        </div>
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item._kind === 'series' && (
                      <IconButton
                        icon={expanded ? <ChevronUp /> : <ChevronDown />}
                        title="Expand episodes"
                        size="sm"
                        onClick={async () => {
                          if (expanded) {
                            setExpandedSeriesKey(null);
                            return;
                          }
                          setExpandedSeriesKey(key);
                          if (!episodesCache[key]) {
                            const r = await fetch(`/api/sonarr/episodes?instanceId=${encodeURIComponent(item.instanceId)}&seriesId=${item.id}`);
                            if (r.ok) {
                              const d = await r.json();
                              setEpisodesCache((prev) => ({ ...prev, [key]: Array.isArray(d) ? d : d.episodes || [] }));
                            }
                          }
                        }}
                      />
                    )}
                    <IconButton icon={<RefreshCw />} title="Force search now" size="sm" onClick={() => void handleForceSearch(item)} />
                    {item._kind !== 'music' && (
                      <>
                        <IconButton icon={<Search />} title="Interactive release search" size="sm" onClick={() => void handleOpenInteractive(item)} />
                        <IconButton icon={<Trash2 />} title="Delete media" size="sm" variant="danger" onClick={() => setDeleteTarget({ ...item, type: item._kind === 'movie' ? 'movie' : 'series' })} />
                      </>
                    )}
                    <IconButton
                      icon={<Check />}
                      title={included ? 'Exclude from scheduled search' : 'Include in scheduled search'}
                      size="sm"
                      active={included}
                      onClick={() => setSearchToggles((prev) => ({ ...prev, [key]: !included }))}
                    />
                  </div>
                </div>

                {expanded && (
                  <div className="px-3 pb-3 pt-2 border-t border-white/[0.07] space-y-1.5 max-h-60 overflow-y-auto">
                    {eps.map((ep) => (
                      <div key={ep.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#11141a]">
                        <div className="flex items-center gap-2 min-w-0">
                          <Badge tone={ep.hasFile ? 'ok' : 'neutral'}>
                            S{String(ep.seasonNumber).padStart(2, '0')}E{String(ep.episodeNumber).padStart(2, '0')}
                          </Badge>
                          <span className="text-sm text-white truncate">{ep.title}</span>
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <IconButton icon={<RefreshCw />} title="Search episode" size="sm" onClick={() => void handleForceSearch({ ...ep, _kind: 'episode', instanceId: item.instanceId })} />
                          <IconButton icon={<Search />} title="Interactive episode search" size="sm" onClick={() => void handleOpenInteractive({ ...ep, _kind: 'episode', instanceId: item.instanceId })} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Stream Guard Card */}
      <Card className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {sgStatus?.isThrottled ? (
              <ShieldAlert className="w-6 h-6 text-[#f59e0b]" />
            ) : (
              <ShieldCheck className="w-6 h-6 text-[#14b8a6]" />
            )}
            <span className="text-xl font-semibold text-white">StreamGuard</span>
            <Badge tone={sgStatus?.isThrottled ? 'warn' : 'ok'}>
              {sgStatus?.isThrottled ? 'Throttled' : 'Ready'}
            </Badge>
          </div>
          <IconButton icon={<RefreshCw />} title="Refresh Stream Guard" size="sm" loading={sgLoading} onClick={() => void fetchStreamGuard(true)} />
        </div>

        {sgStatus?.isThrottled && sgStatus.activeStreams?.length > 0 && (
          <div className="p-3.5 rounded-xl bg-[#f59e0b]/12 border border-[#f59e0b]/40 space-y-1.5">
            {sgStatus.activeStreams.map((s: any, i: number) => (
              <div key={i} className="text-sm font-medium text-[#fcd34d]">
                {s.title} · {s.user} ({s.device})
              </div>
            ))}
          </div>
        )}

        {sgStatus?.settings && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[
              { k: 'enabled', label: 'Watchdog' },
              { k: 'pauseQbit', label: 'Torrents' },
              { k: 'pauseCpuAi', label: 'CPU AI' },
              { k: 'pausePixel', label: 'Pixel' },
              { k: 'pauseBatchSearch', label: 'Arr' },
            ].map((row) => (
              <div key={row.k} className="flex items-center justify-between p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                <span className="text-base font-medium text-white">{row.label}</span>
                <Switch
                  checked={Boolean(sgStatus.settings[row.k])}
                  onChange={(v) => void handleToggleStreamGuardSetting({ [row.k]: v })}
                  title={`Toggle ${row.label}`}
                />
              </div>
            ))}
            <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
              <Select
                label="Grace (s)"
                value={String(sgStatus.settings.gracePeriodSeconds || 30)}
                onChange={(v) => void handleToggleStreamGuardSetting({ gracePeriodSeconds: Number(v) })}
                options={[
                  { value: '15', label: '15s' },
                  { value: '30', label: '30s' },
                  { value: '60', label: '60s' },
                  { value: '120', label: '120s' },
                ]}
              />
            </div>
          </div>
        )}
      </Card>

      {/* Backup & Restore */}
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xl font-semibold text-white">Backup</span>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => {
                try {
                  setPendingImportData(JSON.parse(String(reader.result || '{}')));
                  setPwMode('import');
                } catch {
                  toast.error('Invalid backup file');
                }
              };
              reader.readAsText(file);
              e.target.value = '';
            }}
          />
          <IconButton icon={<Download />} title="Export encrypted instances backup" variant="primary" onClick={() => setPwMode('export')} />
          <IconButton icon={<Upload />} title="Restore encrypted instances backup" onClick={() => fileInputRef.current?.click()} />
        </div>
      </Card>

      <PasswordDialog
        open={pwMode !== null}
        onClose={() => setPwMode(null)}
        onSubmit={handleBackupPasswordSubmit}
        title={pwMode === 'export' ? 'Export' : 'Restore'}
        loading={pwBusy}
      />

      {detailsItem && <MediaDetailsModal item={detailsItem} onClose={() => setDetailsItem(null)} />}

      <InteractiveSearchDialog
        open={Boolean(interactiveItem)}
        onClose={() => setInteractiveItem(null)}
        item={interactiveItem}
        releases={releases}
        loading={loadingReleases}
        grabbingGuid={grabbingGuid}
        onGrab={(g, id) => void handleGrabRelease(g, id)}
      />

      <DeleteMediaDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        item={deleteTarget}
        loading={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
