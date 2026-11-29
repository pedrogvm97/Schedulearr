'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  LayoutGrid,
  List,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Film,
  Tv,
  Download,
  BookOpen,
  Play,
  Radio,
  Check,
  ChevronUp,
  ChevronDown,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  PageHeader,
  IconButton,
  TextButton,
  SearchBar,
  Badge,
  ProgressBar,
  EmptyState,
  MediaThumb,
  Popover,
  MenuSection,
  Switch,
} from '@/ui/primitives';
import { MediaDetailsModal } from '@/ui/shared';
import { formatRelative, localDateKey, proxyImageUrl, safeDate } from '@/ui/utils/format';
import { twColorToHex } from '@/lib/instanceColor';

interface CalendarEvent {
  id: string;
  eventCategory?: 'release' | 'download' | 'transcription' | 'playback' | 'dvr' | string;
  instanceId?: string;
  instanceName?: string;
  instanceColor?: string;
  type?: string;
  mediaType?: string;
  title: string;
  fullTitle?: string;
  seriesTitle?: string;
  episodeTitle?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  releaseDate: string;
  releaseType?: string;
  monitored?: boolean;
  hasFile?: boolean;
  overview?: string;
  posterUrl?: string;
  year?: number;
  rating?: number;
  genres?: string[];
  mediaItem?: any;
}

type DatePreset = 'past90' | 'past30' | 'thisMonth' | 'default' | 'next30' | 'next90';

const CACHE_KEY = 'schedulearr_calendar_cache_v1';

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

function addDays(d: Date, days: number): Date {
  const n = new Date(d);
  n.setDate(n.getDate() + days);
  return n;
}

function rangeForPreset(preset: DatePreset): { start: Date; end: Date } {
  const today = startOfDay(new Date());
  if (preset === 'past90') return { start: addDays(today, -90), end: endOfDay(today) };
  if (preset === 'past30') return { start: addDays(today, -30), end: endOfDay(today) };
  if (preset === 'thisMonth') {
    return {
      start: new Date(today.getFullYear(), today.getMonth(), 1),
      end: endOfDay(new Date(today.getFullYear(), today.getMonth() + 1, 0)),
    };
  }
  if (preset === 'next30') return { start: today, end: endOfDay(addDays(today, 30)) };
  if (preset === 'next90') return { start: today, end: endOfDay(addDays(today, 90)) };
  return { start: addDays(today, -14), end: endOfDay(addDays(today, 45)) };
}

function shortDate(d: Date): string {
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function dayHeading(dateKey: string): { label: string; isToday: boolean } {
  const todayKey = localDateKey(new Date());
  const d = new Date(`${dateKey}T12:00:00`);
  const label = d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  return { label: dateKey === todayKey ? `Today · ${label}` : label, isToday: dateKey === todayKey };
}

export function ScheduleWorkspace() {
  const initialRange = useMemo(() => rangeForPreset('default'), []);
  const [preset, setPreset] = useState<DatePreset | null>('default');
  const [startDate, setStartDate] = useState<Date>(initialRange.start);
  const [endDate, setEndDate] = useState<Date>(initialRange.end);

  const [events, setEvents] = useState<CalendarEvent[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(CACHE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const bgRefreshedRef = useRef(false);

  // Filters & view
  const [viewMode, setViewMode] = useState<'timeline' | 'grid' | 'compact'>('timeline');
  const [searchQuery, setSearchQuery] = useState('');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'hasFile' | 'missing'>('all');
  const [releaseTypeFilter, setReleaseTypeFilter] = useState<string>('all');
  const [layers, setLayers] = useState({
    release: true,
    download: false,
    transcription: false,
    playback: false,
    dvr: false,
  });
  const [selectedInstanceIds, setSelectedInstanceIds] = useState<string[]>([]);

  // Mini calendar month
  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  // Details modal
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);

  const fetchRange = useCallback(async (start: Date, end: Date, refresh = false, mergeExisting = false) => {
    const sKey = localDateKey(start);
    const eKey = localDateKey(end);
    if (refresh) setSyncing(true);
    else setLoading(true);
    try {
      const res = await fetch(`/api/calendar?start=${sKey}&end=${eKey}${refresh ? '&refresh=true' : ''}`);
      if (!res.ok) throw new Error();
      const cacheHdr = res.headers.get('X-Calendar-Cache');
      const syncHdr = res.headers.get('X-Calendar-Last-Sync');
      if (syncHdr) setLastSync(syncHdr);
      const data: CalendarEvent[] = await res.json();
      const incoming = Array.isArray(data) ? data : [];

      setEvents((prev) => {
        let next = incoming;
        if (mergeExisting) {
          const map = new Map<string, CalendarEvent>();
          prev.forEach((ev) => map.set(ev.id, ev));
          incoming.forEach((ev) => map.set(ev.id, ev));
          next = Array.from(map.values());
        }
        if (!mergeExisting) {
          try {
            window.localStorage.setItem(CACHE_KEY, JSON.stringify(next.slice(0, 600)));
          } catch {}
        }
        return next;
      });

      if (!refresh && cacheHdr === 'HIT' && !bgRefreshedRef.current) {
        bgRefreshedRef.current = true;
        void fetchRange(start, end, true, false);
      }
    } catch {
      if (refresh) toast.error('Calendar sync failed');
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }, []);

  const mergeNextRef = useRef(false);
  useEffect(() => {
    const merge = mergeNextRef.current;
    mergeNextRef.current = false;
    void fetchRange(startDate, endDate, false, merge);
  }, [startDate, endDate, fetchRange]);

  const applyPreset = (p: DatePreset) => {
    const r = rangeForPreset(p);
    setPreset(p);
    setStartDate(r.start);
    setEndDate(r.end);
  };

  const shiftWindow = (days: number) => {
    setPreset(null);
    setStartDate((s) => addDays(s, days));
    setEndDate((e) => addDays(e, days));
  };

  const expandEarlier = () => {
    mergeNextRef.current = true;
    setPreset(null);
    setStartDate((s) => addDays(s, -30));
  };

  const expandLater = () => {
    mergeNextRef.current = true;
    setPreset(null);
    setEndDate((e) => addDays(e, 30));
  };

  const layerCounts = useMemo(() => {
    const c = { release: 0, download: 0, transcription: 0, playback: 0, dvr: 0 };
    for (const ev of events) {
      const cat = (ev.eventCategory || 'release') as keyof typeof c;
      if (cat in c) c[cat]++;
      else c.release++;
    }
    return c;
  }, [events]);

  const instances = useMemo(() => {
    const map = new Map<string, { id: string; name: string; color?: string; count: number }>();
    for (const ev of events) {
      if (!ev.instanceId || !ev.instanceName) continue;
      const cur = map.get(ev.instanceId) || { id: ev.instanceId, name: ev.instanceName, color: ev.instanceColor, count: 0 };
      cur.count++;
      map.set(ev.instanceId, cur);
    }
    return Array.from(map.values());
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sMs = startDate.getTime();
    const eMs = endDate.getTime();

    return events
      .filter((ev) => {
        const d = safeDate(ev.releaseDate);
        if (!d) return false;
        const ms = d.getTime();
        if (ms < sMs || ms > eMs) return false;

        const cat = (ev.eventCategory || 'release') as keyof typeof layers;
        if (cat in layers && !layers[cat]) return false;

        const isSeries = (ev.mediaType || ev.type || '').toLowerCase() === 'series' || Boolean(ev.seriesTitle);
        if (mediaFilter === 'movie' && isSeries) return false;
        if (mediaFilter === 'series' && !isSeries) return false;

        if (statusFilter === 'hasFile' && !ev.hasFile) return false;
        if (statusFilter === 'missing' && ev.hasFile) return false;

        if (releaseTypeFilter !== 'all' && (ev.releaseType || '').toLowerCase() !== releaseTypeFilter) return false;

        if (selectedInstanceIds.length > 0 && ev.instanceId && !selectedInstanceIds.includes(ev.instanceId)) return false;

        if (q) {
          const hay = `${ev.title || ''} ${ev.seriesTitle || ''} ${ev.episodeTitle || ''} ${ev.overview || ''} ${(ev.genres || []).join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (safeDate(a.releaseDate)?.getTime() || 0) - (safeDate(b.releaseDate)?.getTime() || 0));
  }, [events, startDate, endDate, layers, mediaFilter, statusFilter, releaseTypeFilter, selectedInstanceIds, searchQuery]);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (mediaFilter !== 'all') n++;
    if (statusFilter !== 'all') n++;
    if (releaseTypeFilter !== 'all') n++;
    if (selectedInstanceIds.length > 0) n++;
    if (!layers.release || layers.download || layers.transcription || layers.playback || layers.dvr) n++;
    return n;
  }, [mediaFilter, statusFilter, releaseTypeFilter, selectedInstanceIds, layers]);

  const resetFilters = () => {
    setMediaFilter('all');
    setStatusFilter('all');
    setReleaseTypeFilter('all');
    setSelectedInstanceIds([]);
    setLayers({ release: true, download: false, transcription: false, playback: false, dvr: false });
  };

  // Consolidate same-show episodes on the same date for Timeline view
  const groupedTimeline = useMemo(() => {
    const byDate = new Map<string, CalendarEvent[]>();
    for (const ev of filteredEvents) {
      const d = safeDate(ev.releaseDate);
      if (!d) continue;
      const key = localDateKey(d);
      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key)!.push(ev);
    }

    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, items]) => {
        const consolidated: Array<CalendarEvent & { _episodes?: CalendarEvent[] }> = [];
        const seriesBuckets = new Map<string, CalendarEvent[]>();

        for (const ev of items) {
          const isSeriesRelease = (ev.eventCategory || 'release') === 'release' && Boolean(ev.seriesTitle);
          if (isSeriesRelease) {
            const sk = `${ev.instanceId || ''}:${ev.seriesTitle}`;
            if (!seriesBuckets.has(sk)) seriesBuckets.set(sk, []);
            seriesBuckets.get(sk)!.push(ev);
          } else {
            consolidated.push(ev);
          }
        }

        for (const eps of seriesBuckets.values()) {
          eps.sort((a, b) => ((a.seasonNumber || 0) * 1000 + (a.episodeNumber || 0)) - ((b.seasonNumber || 0) * 1000 + (b.episodeNumber || 0)));
          consolidated.push({ ...eps[0], _episodes: eps });
        }

        return { dateKey, items: consolidated };
      });
  }, [filteredEvents]);

  const stats = useMemo(() => {
    let movies = 0;
    let episodes = 0;
    let digital = 0;
    let cinemas = 0;
    let available = 0;
    for (const ev of filteredEvents) {
      const isSeries = (ev.mediaType || ev.type || '').toLowerCase() === 'series' || Boolean(ev.seriesTitle);
      if (isSeries) episodes++;
      else movies++;
      if ((ev.releaseType || '').toLowerCase() === 'digital') digital++;
      if ((ev.releaseType || '').toLowerCase() === 'cinemas') cinemas++;
      if (ev.hasFile) available++;
    }
    const pct = filteredEvents.length > 0 ? Math.round((available / filteredEvents.length) * 100) : 0;
    return { movies, episodes, digital, cinemas, available, total: filteredEvents.length, pct };
  }, [filteredEvents]);

  const activeDateKeys = useMemo(() => {
    const s = new Set<string>();
    filteredEvents.forEach((ev) => {
      const d = safeDate(ev.releaseDate);
      if (d) s.add(localDateKey(d));
    });
    return s;
  }, [filteredEvents]);

  const upcomingItems = useMemo(() => {
    const todayStart = startOfDay(new Date()).getTime();
    return filteredEvents.filter((ev) => (safeDate(ev.releaseDate)?.getTime() || 0) >= todayStart).slice(0, 6);
  }, [filteredEvents]);

  const readyItems = useMemo(() => {
    return filteredEvents.filter((ev) => ev.hasFile).slice(-6).reverse();
  }, [filteredEvents]);

  const calGrid = useMemo(() => {
    const y = calMonth.getFullYear();
    const m = calMonth.getMonth();
    const firstDow = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const cells: Array<{ key: string; day: number } | null> = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ key: localDateKey(new Date(y, m, d)), day: d });
    }
    return cells;
  }, [calMonth]);

  const jumpToDate = (key: string) => {
    const el = document.getElementById(`timeline-date-${key}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const target = new Date(`${key}T12:00:00`);
    setPreset(null);
    setStartDate(addDays(target, -7));
    setEndDate(endOfDay(addDays(target, 21)));
  };

  const todayKey = localDateKey(new Date());

  return (
    <div className="space-y-6">
      {/* ── SINGLE MINIMAL 52px WORKSPACE HEADER BAR ── */}
      <PageHeader
        title="Schedule"
        actions={
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto justify-between sm:justify-end min-w-0">
            {/* Unified Date Stepper + Nested Presets Popover */}
            <div className="inline-flex items-center rounded-lg bg-white/[0.04] border border-white/[0.08] h-10 max-w-full">
              <IconButton icon={<ChevronLeft />} title="Shift 7 days earlier" size="sm" variant="ghost" onClick={() => shiftWindow(-7)} className="h-9 min-w-8 px-1.5 rounded-r-none" />
              <Popover
                align="left"
                widthClass="w-72"
                trigger={({ toggle }) => (
                  <button
                    type="button"
                    onClick={toggle}
                    title="Change date range or jump to today"
                    className="h-9 px-2 text-sm font-medium tabular-nums text-[#e5ebf3] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {shortDate(startDate)} – {shortDate(endDate)}
                  </button>
                )}
              >
                {({ close }) => (
                  <div className="space-y-1">
                    <MenuSection label="Range">
                      <div className="grid grid-cols-2 gap-1.5">
                        {([
                          ['past90', 'Past 90d'],
                          ['past30', 'Past 30d'],
                          ['thisMonth', 'Month'],
                          ['default', 'Default'],
                          ['next30', 'Next 30d'],
                          ['next90', 'Next 90d'],
                        ] as Array<[DatePreset, string]>).map(([id, label]) => (
                          <TextButton
                            key={id}
                            size="sm"
                            active={preset === id}
                            onClick={() => {
                              applyPreset(id);
                              close();
                            }}
                          >
                            {label}
                          </TextButton>
                        ))}
                      </div>
                    </MenuSection>
                    <MenuSection label="Jump">
                      <div className="grid grid-cols-3 gap-1.5">
                        <TextButton size="sm" onClick={() => { shiftWindow(-30); close(); }}>-30d</TextButton>
                        <TextButton
                          size="sm"
                          variant="primary"
                          onClick={() => {
                            applyPreset('default');
                            close();
                          }}
                        >
                          Today
                        </TextButton>
                        <TextButton size="sm" onClick={() => { shiftWindow(30); close(); }}>+30d</TextButton>
                      </div>
                    </MenuSection>
                  </div>
                )}
              </Popover>
              <IconButton icon={<ChevronRight />} title="Shift 7 days later" size="sm" variant="ghost" onClick={() => shiftWindow(7)} className="h-9 min-w-9 px-2 rounded-l-none" />
            </div>

            <SearchBar value={searchQuery} onChange={setSearchQuery} placeholder="Search" className="flex-1 min-w-[110px] sm:flex-none sm:w-36 lg:w-52" />

            {/* Nested Filter & Layers Popover */}
            <Popover
              align="right"
              widthClass="w-80"
              trigger={({ open, toggle }) => (
                <IconButton
                  icon={<SlidersHorizontal />}
                  title="Filters, release types & activity layers"
                  size="sm"
                  active={open || activeFilterCount > 0}
                  badge={activeFilterCount > 0 ? activeFilterCount : undefined}
                  badgeTone="accent"
                  onClick={toggle}
                />
              )}
            >
              <div className="space-y-1">
                <MenuSection label="Media">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['all', 'movie', 'series'] as const).map((m) => (
                      <TextButton key={m} size="sm" active={mediaFilter === m} onClick={() => setMediaFilter(m)}>
                        {m === 'all' ? 'All' : m === 'movie' ? 'Movies' : 'Series'}
                      </TextButton>
                    ))}
                  </div>
                </MenuSection>

                <MenuSection label="Status">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['all', 'hasFile', 'missing'] as const).map((st) => (
                      <TextButton key={st} size="sm" active={statusFilter === st} onClick={() => setStatusFilter(st)}>
                        {st === 'all' ? 'All' : st === 'hasFile' ? 'Ready' : 'Missing'}
                      </TextButton>
                    ))}
                  </div>
                </MenuSection>

                <MenuSection label="Release">
                  <div className="flex flex-wrap gap-1.5">
                    {(['all', 'cinemas', 'digital', 'physical', 'tv'] as const).map((rt) => (
                      <TextButton key={rt} size="sm" active={releaseTypeFilter === rt} onClick={() => setReleaseTypeFilter(rt)}>
                        {rt === 'all' ? 'All' : rt === 'tv' ? 'TV' : rt.charAt(0).toUpperCase() + rt.slice(1)}
                      </TextButton>
                    ))}
                  </div>
                </MenuSection>

                <MenuSection label="Layers">
                  <div className="space-y-2">
                    {([
                      ['release', 'Releases', <CalendarIcon key="r" className="w-4 h-4" />],
                      ['download', 'Downloads', <Download key="d" className="w-4 h-4" />],
                      ['transcription', 'Books', <BookOpen key="b" className="w-4 h-4" />],
                      ['playback', 'Playback', <Play key="p" className="w-4 h-4" />],
                      ['dvr', 'DVR', <Radio key="v" className="w-4 h-4" />],
                    ] as const).map(([key, label, icon]) => (
                      <div key={key} className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm text-[#cbd4e1]">
                          {icon}
                          <span>{label}</span>
                          <span className="text-[#657185] tabular-nums">{layerCounts[key]}</span>
                        </div>
                        <Switch
                          checked={layers[key]}
                          onChange={(v) => setLayers((prev) => ({ ...prev, [key]: v }))}
                          title={`Toggle ${label}`}
                        />
                      </div>
                    ))}
                  </div>
                </MenuSection>

                {instances.length > 1 && (
                  <MenuSection label="Instances">
                    <div className="flex flex-wrap gap-1.5">
                      {instances.map((inst) => {
                        const active = selectedInstanceIds.includes(inst.id);
                        const hex = twColorToHex(inst.color);
                        return (
                          <button
                            key={inst.id}
                            type="button"
                            onClick={() =>
                              setSelectedInstanceIds((prev) =>
                                prev.includes(inst.id) ? prev.filter((x) => x !== inst.id) : [...prev, inst.id]
                              )
                            }
                            style={
                              active
                                ? { backgroundColor: `${hex}22`, borderColor: `${hex}55` }
                                : { borderColor: `${hex}24` }
                            }
                            className={`inline-flex items-center gap-2 h-9 px-3 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                              active ? 'text-white' : 'bg-white/[0.02] text-[#8794a8] hover:text-white'
                            }`}
                          >
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: hex }} />
                            <span>{inst.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </MenuSection>
                )}

                {activeFilterCount > 0 && (
                  <div className="pt-2 flex justify-end">
                    <IconButton icon={<RotateCcw />} title="Reset all filters" size="sm" onClick={resetFilters} />
                  </div>
                )}
              </div>
            </Popover>

            {/* Clean Borderless View Mode Group */}
            <div className="inline-flex items-center gap-0.5 pl-1 border-l border-white/[0.08]">
              <IconButton icon={<CalendarIcon />} title="Timeline view" size="sm" active={viewMode === 'timeline'} onClick={() => setViewMode('timeline')} />
              <IconButton icon={<LayoutGrid />} title="Grid view" size="sm" active={viewMode === 'grid'} onClick={() => setViewMode('grid')} />
              <IconButton icon={<List />} title="Compact list" size="sm" active={viewMode === 'compact'} onClick={() => setViewMode('compact')} />
            </div>

            <IconButton
              icon={<RefreshCw />}
              title={lastSync ? `Sync calendar (synced ${formatRelative(lastSync)})` : 'Sync calendar'}
              size="sm"
              loading={syncing || loading}
              onClick={() => void fetchRange(startDate, endDate, true, false)}
            />
          </div>
        }
      />

      {/* ── MAIN EDITORIAL TWO-COLUMN LAYOUT ── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Left Feed (8 cols) */}
        <div className="xl:col-span-8 space-y-6 min-w-0">
          {/* Subtle Hairline Earlier Trigger */}
          <button
            type="button"
            onClick={expandEarlier}
            title="Load 30 days earlier"
            className="w-full py-2 flex items-center justify-center gap-2 text-sm text-[#657185] hover:text-[#e5ebf3] border-b border-white/[0.06] hover:border-white/[0.14] transition-colors cursor-pointer"
          >
            <ChevronUp className="w-4 h-4" />
            <span>-30d</span>
          </button>

          {filteredEvents.length === 0 ? (
            <EmptyState icon={<CalendarIcon />} title="Empty" />
          ) : viewMode === 'timeline' ? (
            <div className="space-y-8">
              {groupedTimeline.map(({ dateKey, items }) => {
                const { label, isToday } = dayHeading(dateKey);
                return (
                  <section key={dateKey} id={`timeline-date-${dateKey}`} className="space-y-3.5">
                    <div className="flex items-baseline justify-between pb-2 border-b border-white/[0.07]">
                      <h2 className={`text-lg font-semibold ${isToday ? 'text-[#14b8a6]' : 'text-[#e5ebf3]'}`}>
                        {label}
                      </h2>
                      <span className="text-sm font-mono text-[#657185] tabular-nums">{items.length}</span>
                    </div>

                    <div className={items.length === 1 ? 'grid grid-cols-1' : 'grid grid-cols-1 md:grid-cols-2 gap-3.5'}>
                      {items.map((ev) => {
                        const clickable = Boolean(ev.mediaItem);
                        const hex = ev.instanceColor ? twColorToHex(ev.instanceColor) : null;
                        const eps = ev._episodes || [];
                        const epLabel =
                          eps.length > 1
                            ? `${eps.length} episodes`
                            : ev.seasonNumber !== undefined && ev.episodeNumber !== undefined
                              ? `S${String(ev.seasonNumber).padStart(2, '0')}E${String(ev.episodeNumber).padStart(2, '0')}${ev.episodeTitle ? ` · ${ev.episodeTitle}` : ''}`
                              : ev.episodeTitle || '';

                        return (
                          <div
                            key={ev.id}
                            onClick={() => clickable && setSelectedEvent(ev)}
                            style={
                              hex
                                ? {
                                    borderColor: `${hex}26`,
                                    borderLeftWidth: 3,
                                    borderLeftColor: hex,
                                    backgroundImage: `linear-gradient(90deg, ${hex}12 0%, transparent 42%)`,
                                  }
                                : undefined
                            }
                            className={`flex gap-4 p-3.5 rounded-xl bg-[#11141a] border border-white/[0.06] transition-colors ${
                              clickable ? 'hover:border-white/[0.18] hover:bg-[#151922] cursor-pointer' : ''
                            }`}
                          >
                            <MediaThumb
                              src={proxyImageUrl(ev.posterUrl)}
                              alt={ev.seriesTitle || ev.title}
                              fallback={ev.seriesTitle ? <Tv /> : <Film />}
                              className="w-[74px] h-[110px] rounded-lg shrink-0"
                            />
                            <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
                              <div className="space-y-1">
                                <div className="text-base sm:text-lg font-semibold text-white line-clamp-1">
                                  {ev.seriesTitle || ev.title}
                                </div>
                                {epLabel && <div className="text-sm text-[#95a1b5] truncate">{epLabel}</div>}
                                {items.length === 1 && ev.overview && (
                                  <p className="text-sm text-[#7b879c] line-clamp-2 pt-0.5">{ev.overview}</p>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-sm">
                                <Badge dot tone={ev.hasFile ? 'ok' : 'warn'}>
                                  {ev.hasFile ? 'Ready' : 'Missing'}
                                </Badge>
                                {ev.releaseType && <Badge tone="neutral">{ev.releaseType}</Badge>}
                                {ev.instanceName && (
                                  <span
                                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-sm font-medium text-[#d8e0ec]"
                                    style={
                                      hex
                                        ? {
                                            backgroundColor: `${hex}18`,
                                            border: `1px solid ${hex}36`,
                                          }
                                        : undefined
                                    }
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: hex || twColorToHex(ev.instanceColor) }}
                                    />
                                    {ev.instanceName}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {filteredEvents.map((ev) => {
                const clickable = Boolean(ev.mediaItem);
                const hex = ev.instanceColor ? twColorToHex(ev.instanceColor) : null;
                return (
                  <div
                    key={ev.id}
                    onClick={() => clickable && setSelectedEvent(ev)}
                    style={
                      hex
                        ? {
                            borderColor: `${hex}26`,
                            borderBottomWidth: 2,
                            borderBottomColor: `${hex}99`,
                            backgroundImage: `linear-gradient(180deg, transparent 74%, ${hex}12 100%)`,
                          }
                        : undefined
                    }
                    className={`rounded-xl bg-[#11141a] border border-white/[0.06] overflow-hidden flex flex-col transition-colors ${
                      clickable ? 'hover:border-white/[0.18] cursor-pointer' : ''
                    }`}
                  >
                    <MediaThumb
                      src={proxyImageUrl(ev.posterUrl)}
                      alt={ev.seriesTitle || ev.title}
                      fallback={ev.seriesTitle ? <Tv /> : <Film />}
                      className="w-full aspect-[2/3]"
                    />
                    <div className="p-3 space-y-1">
                      <div className="text-base font-semibold text-white line-clamp-1">{ev.seriesTitle || ev.title}</div>
                      <div className="flex items-center justify-between gap-2 text-sm text-[#7b879c]">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          {hex && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: hex }} />}
                          <span>{shortDate(safeDate(ev.releaseDate) || new Date())}</span>
                        </span>
                        <span className={`w-2 h-2 rounded-full shrink-0 ${ev.hasFile ? 'bg-[#22c55e]' : 'bg-[#f59e0b]'}`} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] border-y border-white/[0.06]">
              {filteredEvents.map((ev) => {
                const clickable = Boolean(ev.mediaItem);
                const hex = ev.instanceColor ? twColorToHex(ev.instanceColor) : null;
                return (
                  <div
                    key={ev.id}
                    onClick={() => clickable && setSelectedEvent(ev)}
                    style={
                      hex
                        ? {
                            borderLeftWidth: 3,
                            borderLeftColor: `${hex}cc`,
                            backgroundImage: `linear-gradient(90deg, ${hex}0c 0%, transparent 32%)`,
                          }
                        : undefined
                    }
                    className={`flex items-center justify-between gap-4 py-3 px-3 transition-colors ${
                      clickable ? 'hover:bg-white/[0.03] cursor-pointer' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${ev.hasFile ? 'bg-[#22c55e]' : 'bg-[#f59e0b]'}`} />
                      <span className="text-base font-medium text-white truncate">{ev.seriesTitle || ev.title}</span>
                      {ev.seasonNumber !== undefined && ev.episodeNumber !== undefined && (
                        <span className="text-sm font-mono text-[#7b879c] shrink-0">
                          S{String(ev.seasonNumber).padStart(2, '0')}E{String(ev.episodeNumber).padStart(2, '0')}
                        </span>
                      )}
                      {ev.instanceName && (
                        <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-[#8794a8] shrink-0">
                          {hex && <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: hex }} />}
                          {ev.instanceName}
                        </span>
                      )}
                    </div>
                    <span className="text-sm text-[#7b879c] tabular-nums shrink-0">
                      {shortDate(safeDate(ev.releaseDate) || new Date())}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Subtle Hairline Later Trigger */}
          <button
            type="button"
            onClick={expandLater}
            title="Load 30 days later"
            className="w-full py-2 flex items-center justify-center gap-2 text-sm text-[#657185] hover:text-[#e5ebf3] border-t border-white/[0.06] hover:border-white/[0.14] transition-colors cursor-pointer"
          >
            <span>+30d</span>
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>

        {/* Right Editorial Sidebar (4 cols — flat hairline sections, ZERO box-in-box soup!) */}
        <aside className="xl:col-span-4 xl:pl-7 xl:border-l xl:border-white/[0.07] space-y-7 xl:sticky xl:top-6">
          {/* Availability Strip */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-base font-semibold text-white">Availability</span>
              <span className="text-sm font-mono tabular-nums text-[#95a1b5]">
                {stats.pct}% · {stats.available}/{stats.total}
              </span>
            </div>
            <ProgressBar percent={stats.pct} height="md" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-3 sm:divide-x divide-white/[0.07] pt-1">
              {[
                { label: 'Movies', val: stats.movies },
                { label: 'Episodes', val: stats.episodes },
                { label: 'Digital', val: stats.digital },
                { label: 'Cinemas', val: stats.cinemas },
              ].map((s) => (
                <div key={s.label} className="sm:px-2.5 sm:first:pl-0 sm:last:pr-0">
                  <div className="text-xs text-[#657185] truncate">{s.label}</div>
                  <div className="text-xl font-semibold tabular-nums text-[#f2f4f8] mt-0.5">{s.val}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Mini Calendar */}
          <div className="pt-6 border-t border-white/[0.07] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-base font-semibold text-white">
                {calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              </span>
              <div className="flex items-center gap-0.5">
                <IconButton
                  icon={<ChevronLeft />}
                  title="Previous month"
                  size="sm"
                  onClick={() => setCalMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
                />
                <IconButton
                  icon={<ChevronRight />}
                  title="Next month"
                  size="sm"
                  onClick={() => setCalMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
                />
              </div>
            </div>

            <div className="grid grid-cols-7 text-center text-xs text-[#657185] pb-1">
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calGrid.map((cell, i) => {
                if (!cell) return <div key={i} className="h-9" />;
                const hasEv = activeDateKeys.has(cell.key);
                const isToday = cell.key === todayKey;
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => jumpToDate(cell.key)}
                    className={`relative h-9 rounded-lg text-sm tabular-nums flex items-center justify-center transition-colors cursor-pointer ${
                      isToday
                        ? 'bg-[#14b8a6]/20 text-[#5eead4] font-semibold'
                        : hasEv
                          ? 'text-white hover:bg-white/[0.08] font-medium'
                          : 'text-[#657185] hover:bg-white/[0.04]'
                    }`}
                  >
                    {cell.day}
                    {hasEv && <span className="absolute bottom-1 w-1 h-1 rounded-full bg-[#14b8a6]" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Upcoming */}
          {upcomingItems.length > 0 && (
            <div className="pt-6 border-t border-white/[0.07] space-y-2.5">
              <div className="text-base font-semibold text-white">Upcoming</div>
              <div className="divide-y divide-white/[0.05]">
                {upcomingItems.map((ev) => {
                  const hex = ev.instanceColor ? twColorToHex(ev.instanceColor) : null;
                  return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => ev.mediaItem && setSelectedEvent(ev)}
                    className="w-full flex items-center justify-between gap-3 py-2.5 text-left hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      {hex && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: hex }} />}
                      <span className="text-sm font-medium text-[#d8e0ec] truncate">{ev.seriesTitle || ev.title}</span>
                    </span>
                    <span className="text-sm font-mono text-[#657185] shrink-0">
                      {shortDate(safeDate(ev.releaseDate) || new Date())}
                    </span>
                  </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Ready */}
          {readyItems.length > 0 && (
            <div className="pt-6 border-t border-white/[0.07] space-y-2.5">
              <div className="text-base font-semibold text-white">Ready</div>
              <div className="divide-y divide-white/[0.05]">
                {readyItems.map((ev) => {
                  const hex = ev.instanceColor ? twColorToHex(ev.instanceColor) : null;
                  return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => ev.mediaItem && setSelectedEvent(ev)}
                    className="w-full flex items-center justify-between gap-3 py-2.5 text-left hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      {hex && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: hex }} />}
                      <span className="text-sm font-medium text-[#d8e0ec] truncate">{ev.seriesTitle || ev.title}</span>
                    </span>
                    <Check className="w-4 h-4 text-[#14b8a6] shrink-0" />
                  </button>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>

      {selectedEvent?.mediaItem && (
        <MediaDetailsModal
          item={selectedEvent.mediaItem}
          libStatus={{
            exists: true,
            hasFile: Boolean(selectedEvent.hasFile),
            isDownloading: false,
            sizeOnDisk: selectedEvent.mediaItem?.sizeOnDisk || 0,
            percentage: selectedEvent.hasFile ? 100 : 0,
            qualityProfileId: selectedEvent.mediaItem?.qualityProfileId,
            instances: selectedEvent.instanceId
              ? [
                  {
                    id: selectedEvent.instanceId,
                    name: selectedEvent.instanceName,
                    internalId: selectedEvent.mediaItem?.id || selectedEvent.mediaItem?.seriesId,
                    colorHex: selectedEvent.instanceColor,
                  },
                ]
              : [],
          }}
          onClose={() => setSelectedEvent(null)}
        />
      )}
    </div>
  );
}
