'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CalendarRange,
  LayoutGrid,
  List,
  RefreshCw,
  Film,
  Tv,
  Download,
  BookOpen,
  Play,
  Radio,
  ChevronLeft,
  ChevronRight,
  X,
  CheckCircle2,
  Clock,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  IconButton,
  TextButton,
  SearchBar,
  Select,
  IconTabs,
  Card,
  Badge,
  ProgressBar,
  PageHeader,
  EmptyState,
  MediaThumb,
} from '@/ui/primitives';
import { MediaDetailsModal } from '@/ui/shared';
import {
  safeDate,
  localDateKey,
  proxyImageUrl,
  formatRelative,
  cn,
} from '@/ui/utils/format';
import { twColorToHex } from '@/lib/instanceColor';

const CACHE_KEY = 'schedulearr_calendar_cache_v1';
const CACHE_LIMIT = 600;

type ViewMode = 'timeline' | 'grid' | 'compact';
type DatePreset = 'past90' | 'past30' | 'thisMonth' | 'default' | 'next30' | 'next90' | 'custom';
type MediaTypeFilter = 'all' | 'movie' | 'series';
type StatusFilter = 'all' | 'hasFile' | 'missing';
type ReleaseTypeFilter = 'all' | 'cinemas' | 'digital' | 'physical' | 'tv';
type ActivityLayer = 'release' | 'download' | 'transcription' | 'playback' | 'dvr';

export interface CalendarEvent {
  id: string;
  eventCategory?: ActivityLayer;
  instanceId: string;
  instanceName: string;
  instanceColor?: string;
  type: string;
  mediaType: string;
  title: string;
  fullTitle?: string;
  seriesTitle?: string;
  episodeTitle?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  releaseDate: string;
  releaseType: string;
  monitored?: boolean;
  hasFile?: boolean;
  overview?: string;
  posterUrl?: string;
  year?: number;
  rating?: number;
  genres?: string[];
  mediaItem?: any | null;
}

interface ConsolidatedTimelineCard {
  key: string;
  isMultiEpisode: boolean;
  primary: CalendarEvent;
  episodes: CalendarEvent[];
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
  return next;
}

function parseDateKey(key: string): Date {
  const [y, m, da] = key.split('-').map((n) => parseInt(n, 10));
  return new Date(y, (m || 1) - 1, da || 1);
}

function shiftDateKey(key: string, days: number): string {
  return localDateKey(addDays(parseDateKey(key), days));
}

function getPresetWindow(preset: Exclude<DatePreset, 'custom'>): { startKey: string; endKey: string } {
  const today = startOfDay(new Date());
  switch (preset) {
    case 'past90':
      return { startKey: localDateKey(addDays(today, -90)), endKey: localDateKey(endOfDay(today)) };
    case 'past30':
      return { startKey: localDateKey(addDays(today, -30)), endKey: localDateKey(endOfDay(today)) };
    case 'thisMonth': {
      const first = new Date(today.getFullYear(), today.getMonth(), 1);
      const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { startKey: localDateKey(startOfDay(first)), endKey: localDateKey(endOfDay(last)) };
    }
    case 'next30':
      return { startKey: localDateKey(today), endKey: localDateKey(endOfDay(addDays(today, 30))) };
    case 'next90':
      return { startKey: localDateKey(today), endKey: localDateKey(endOfDay(addDays(today, 90))) };
    case 'default':
    default:
      return {
        startKey: localDateKey(addDays(today, -14)),
        endKey: localDateKey(endOfDay(addDays(today, 45))),
      };
  }
}

function getEventCategory(ev: CalendarEvent): ActivityLayer {
  if (ev.eventCategory) return ev.eventCategory;
  const rt = String(ev.releaseType || '').toLowerCase();
  if (rt === 'download' || rt === 'transcription' || rt === 'playback' || rt === 'dvr') {
    return rt;
  }
  return 'release';
}

function formatEpisodeCode(season?: number, episode?: number): string {
  const s = String(season ?? 0).padStart(2, '0');
  const e = String(episode ?? 0).padStart(2, '0');
  return `S${s}E${e}`;
}

function formatShortDate(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatDayHeading(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}

function releaseTypeLabel(rt: string): string {
  switch (String(rt || '').toLowerCase()) {
    case 'cinemas':
      return 'Cinemas';
    case 'digital':
      return 'Digital';
    case 'physical':
      return 'Physical';
    case 'tv':
      return 'TV';
    case 'download':
      return 'Download';
    case 'transcription':
      return 'Studio';
    case 'playback':
      return 'Playback';
    case 'dvr':
      return 'DVR';
    default:
      return 'Release';
  }
}

function releaseTypeTone(rt: string): 'accent' | 'info' | 'warn' | 'danger' | 'neutral' | 'ok' {
  switch (String(rt || '').toLowerCase()) {
    case 'digital':
      return 'accent';
    case 'cinemas':
      return 'warn';
    case 'physical':
      return 'info';
    case 'tv':
      return 'info';
    case 'download':
      return 'info';
    case 'transcription':
      return 'warn';
    case 'playback':
      return 'accent';
    case 'dvr':
      return 'danger';
    default:
      return 'neutral';
  }
}

function categoryFallbackIcon(ev: CalendarEvent): React.ReactNode {
  const cat = getEventCategory(ev);
  if (cat === 'download') return <Download />;
  if (cat === 'transcription') return <BookOpen />;
  if (cat === 'playback') return <Play />;
  if (cat === 'dvr') return <Radio />;
  return ev.mediaType === 'series' ? <Tv /> : <Film />;
}

function trimEventsForCache(items: CalendarEvent[]): CalendarEvent[] {
  const now = Date.now();
  const dedup = new Map<string, CalendarEvent>();
  for (const ev of items) {
    if (ev?.id) dedup.set(ev.id, ev);
  }
  const arr = Array.from(dedup.values());
  if (arr.length <= CACHE_LIMIT) return arr;
  arr.sort((a, b) => {
    const da = Math.abs((safeDate(a.releaseDate)?.getTime() ?? now) - now);
    const db = Math.abs((safeDate(b.releaseDate)?.getTime() ?? now) - now);
    return da - db;
  });
  return arr.slice(0, CACHE_LIMIT);
}

export function ScheduleWorkspace() {
  const todayKey = useMemo(() => localDateKey(new Date()), []);
  const initialWindow = useMemo(() => getPresetWindow('default'), []);

  const [view, setView] = useState<ViewMode>('timeline');
  const [preset, setPreset] = useState<DatePreset>('default');
  const [range, setRange] = useState<{ startKey: string; endKey: string }>(initialWindow);
  const [fetchNonce, setFetchNonce] = useState(0);

  const [allEvents, setAllEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [lastSync, setLastSync] = useState<string>('');

  const [search, setSearch] = useState<string>('');
  const [mediaFilter, setMediaFilter] = useState<MediaTypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [releaseFilter, setReleaseFilter] = useState<ReleaseTypeFilter>('all');
  const [activeLayers, setActiveLayers] = useState<Record<ActivityLayer, boolean>>({
    release: true,
    download: false,
    transcription: false,
    playback: false,
    dvr: false,
  });
  const [selectedInstances, setSelectedInstances] = useState<string[]>([]);

  const [calMonth, setCalMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [highlightedDateKey, setHighlightedDateKey] = useState<string | null>(null);
  const [selectedMedia, setSelectedMedia] = useState<any | null>(null);

  const forceRefreshRef = useRef<boolean>(false);
  const bgRefreshedKeysRef = useRef<Set<string>>(new Set());
  const pendingScrollDateRef = useRef<string | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hydrate cache on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setAllEvents(parsed);
          setLoading(false);
        }
      }
    } catch {}
  }, []);

  const persistCache = useCallback((eventsList: CalendarEvent[]) => {
    try {
      const trimmed = trimEventsForCache(eventsList);
      localStorage.setItem(CACHE_KEY, JSON.stringify(trimmed));
    } catch {}
  }, []);

  const mergeFetchedEvents = useCallback(
    (incoming: CalendarEvent[], startKey: string, endKey: string, replaceInWindow: boolean) => {
      const winStartMs = startOfDay(parseDateKey(startKey)).getTime();
      const winEndMs = endOfDay(parseDateKey(endKey)).getTime();

      setAllEvents((prev) => {
        const map = new Map<string, CalendarEvent>();
        for (const ev of prev) {
          if (!ev?.id) continue;
          if (replaceInWindow) {
            const d = safeDate(ev.releaseDate);
            if (d && d.getTime() >= winStartMs && d.getTime() <= winEndMs) {
              continue;
            }
          }
          map.set(ev.id, ev);
        }
        for (const ev of incoming) {
          if (ev?.id) map.set(ev.id, ev);
        }
        const merged = Array.from(map.values()).sort(
          (a, b) => (safeDate(a.releaseDate)?.getTime() ?? 0) - (safeDate(b.releaseDate)?.getTime() ?? 0)
        );
        persistCache(merged);
        return merged;
      });
    },
    [persistCache]
  );

  // Single unified fetch effect — prevents double-fetch races on Load Earlier / Load More
  useEffect(() => {
    const controller = new AbortController();
    const { startKey, endKey } = range;
    const isManualRefresh = forceRefreshRef.current;
    forceRefreshRef.current = false;

    const rangeSignature = `${startKey}_${endKey}`;
    let active = true;

    const runFetch = async () => {
      if (isManualRefresh) {
        setSyncing(true);
      } else {
        setLoading(true);
      }

      try {
        const url = `/api/calendar?start=${encodeURIComponent(startKey)}&end=${encodeURIComponent(endKey)}${
          isManualRefresh ? '&refresh=true' : ''
        }`;
        const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        const data = await res.json().catch(() => ([] as any));
        if (!active) return;

        if (!res.ok) {
          toast.error((data as any)?.error || 'Calendar sync failed');
          return;
        }

        const list: CalendarEvent[] = Array.isArray(data) ? data : [];
        const cacheHeader = res.headers.get('X-Calendar-Cache') || '';
        const lastSyncHeader = res.headers.get('X-Calendar-Last-Sync') || '';
        if (lastSyncHeader) setLastSync(lastSyncHeader);

        mergeFetchedEvents(list, startKey, endKey, isManualRefresh);
        if (isManualRefresh) {
          toast.success(`Synced ${list.length} events`);
        }

        // One-time background refresh per range when served from SQLite cache HIT
        if (!isManualRefresh && cacheHeader === 'HIT' && !bgRefreshedKeysRef.current.has(rangeSignature)) {
          bgRefreshedKeysRef.current.add(rangeSignature);
          setSyncing(true);
          try {
            const bgRes = await fetch(
              `/api/calendar?start=${encodeURIComponent(startKey)}&end=${encodeURIComponent(endKey)}&refresh=true`,
              { signal: controller.signal, cache: 'no-store' }
            );
            const bgData = await bgRes.json().catch(() => ([] as any));
            if (active && bgRes.ok && Array.isArray(bgData)) {
              const bgLastSync = bgRes.headers.get('X-Calendar-Last-Sync') || '';
              if (bgLastSync) setLastSync(bgLastSync);
              mergeFetchedEvents(bgData, startKey, endKey, true);
            }
          } catch {
            // Silent background refresh abort/error
          } finally {
            if (active) setSyncing(false);
          }
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError' && active) {
          toast.error('Failed to load schedule');
        }
      } finally {
        if (active) {
          setLoading(false);
          if (isManualRefresh) setSyncing(false);
        }
      }
    };

    void runFetch();

    return () => {
      active = false;
      controller.abort();
    };
  }, [range, fetchNonce, mergeFetchedEvents]);

  // Trigger scroll to pending date once events/view settle
  const scrollToDateKey = useCallback((key: string) => {
    const el =
      document.getElementById(`timeline-date-${key}`) ||
      (key === todayKey ? document.getElementById('timeline-today-anchor') : null);
    if (!el) return false;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedDateKey(key);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightedDateKey(null), 2200);
    return true;
  }, [todayKey]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, []);

  // Events scoped to the active [range.startKey .. range.endKey] window (inclusive end-of-day!)
  const windowEvents = useMemo(() => {
    const startMs = startOfDay(parseDateKey(range.startKey)).getTime();
    const endMs = endOfDay(parseDateKey(range.endKey)).getTime();
    return allEvents.filter((ev) => {
      const d = safeDate(ev.releaseDate);
      if (!d) return false;
      const t = d.getTime();
      return t >= startMs && t <= endMs;
    });
  }, [allEvents, range.startKey, range.endKey]);

  // Activity layer counts within active window
  const layerCounts = useMemo(() => {
    const counts: Record<ActivityLayer, number> = {
      release: 0,
      download: 0,
      transcription: 0,
      playback: 0,
      dvr: 0,
    };
    for (const ev of windowEvents) {
      const cat = getEventCategory(ev);
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [windowEvents]);

  // Unique instances in active window (for multi-select filter)
  const uniqueInstances = useMemo(() => {
    const map = new Map<string, { id: string; name: string; color: string; count: number }>();
    for (const ev of windowEvents) {
      if (!ev.instanceId) continue;
      const existing = map.get(ev.instanceId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(ev.instanceId, {
          id: ev.instanceId,
          name: ev.instanceName || ev.instanceId,
          color: twColorToHex(ev.instanceColor),
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [windowEvents]);

  // Filtered events
  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const instSet = selectedInstances.length > 0 ? new Set(selectedInstances) : null;

    return windowEvents.filter((ev) => {
      const cat = getEventCategory(ev);
      if (!activeLayers[cat]) return false;

      if (mediaFilter !== 'all' && ev.mediaType !== mediaFilter) return false;

      if (statusFilter === 'hasFile' && !ev.hasFile) return false;
      if (statusFilter === 'missing' && ev.hasFile) return false;

      if (releaseFilter !== 'all') {
        if (String(ev.releaseType || '').toLowerCase() !== releaseFilter) return false;
      }

      if (instSet && !instSet.has(ev.instanceId)) return false;

      if (q) {
        const hay = [
          ev.title,
          ev.seriesTitle,
          ev.episodeTitle,
          ev.overview,
          ...(Array.isArray(ev.genres) ? ev.genres : []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [windowEvents, activeLayers, mediaFilter, statusFilter, releaseFilter, selectedInstances, search]);

  // Group events by local date key for Timeline & Mini-Calendar Heatmap
  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of filteredEvents) {
      const d = safeDate(ev.releaseDate);
      if (!d) continue;
      const k = localDateKey(d);
      const list = map.get(k);
      if (list) list.push(ev);
      else map.set(k, [ev]);
    }
    return map;
  }, [filteredEvents]);

  // Timeline sections with same-show episode consolidation & guaranteed Today anchor
  const timelineGroups = useMemo(() => {
    const keys = new Set<string>(eventsByDate.keys());
    keys.add(todayKey);
    const sortedKeys = Array.from(keys).sort();

    return sortedKeys.map((dateKey) => {
      const dayEvents = eventsByDate.get(dateKey) || [];
      const seriesGroups = new Map<string, CalendarEvent[]>();
      const standalone: CalendarEvent[] = [];

      for (const ev of dayEvents) {
        const cat = getEventCategory(ev);
        if (cat === 'release' && ev.mediaType === 'series' && ev.seriesTitle) {
          const groupId = `${ev.instanceId}::${ev.mediaItem?.seriesId || ev.seriesTitle.toLowerCase()}`;
          const arr = seriesGroups.get(groupId);
          if (arr) arr.push(ev);
          else seriesGroups.set(groupId, [ev]);
        } else {
          standalone.push(ev);
        }
      }

      const cards: ConsolidatedTimelineCard[] = [];

      for (const [groupId, eps] of seriesGroups.entries()) {
        eps.sort((a, b) => {
          const sa = a.seasonNumber ?? 0;
          const sb = b.seasonNumber ?? 0;
          if (sa !== sb) return sa - sb;
          return (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0);
        });
        cards.push({
          key: `${dateKey}-${groupId}`,
          isMultiEpisode: eps.length > 1,
          primary: eps[0],
          episodes: eps,
        });
      }

      for (const ev of standalone) {
        cards.push({
          key: ev.id,
          isMultiEpisode: false,
          primary: ev,
          episodes: [ev],
        });
      }

      cards.sort(
        (a, b) =>
          (safeDate(a.primary.releaseDate)?.getTime() ?? 0) -
          (safeDate(b.primary.releaseDate)?.getTime() ?? 0)
      );

      return {
        dateKey,
        isToday: dateKey === todayKey,
        rawCount: dayEvents.length,
        cards,
      };
    });
  }, [eventsByDate, todayKey]);

  // Execute pending scroll after timelineGroups update
  useEffect(() => {
    const target = pendingScrollDateRef.current;
    if (!target || view !== 'timeline') return;
    const raf = requestAnimationFrame(() => {
      if (scrollToDateKey(target)) {
        pendingScrollDateRef.current = null;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [timelineGroups, view, scrollToDateKey]);

  // Sidebar statistics (computed from release events in filteredEvents)
  const sidebarStats = useMemo(() => {
    const releases = filteredEvents.filter((ev) => getEventCategory(ev) === 'release');
    const readyCount = releases.filter((ev) => ev.hasFile).length;
    const total = releases.length;
    const percent = total > 0 ? Math.round((readyCount / total) * 100) : 0;

    let movies = 0;
    let episodes = 0;
    let digital = 0;
    let cinemas = 0;

    for (const ev of releases) {
      if (ev.mediaType === 'movie') movies += 1;
      else if (ev.mediaType === 'series') episodes += 1;
      const rt = String(ev.releaseType || '').toLowerCase();
      if (rt === 'digital') digital += 1;
      if (rt === 'cinemas') cinemas += 1;
    }

    const nowMs = Date.now();
    const upcoming = releases
      .filter((ev) => (safeDate(ev.releaseDate)?.getTime() ?? 0) >= nowMs)
      .sort((a, b) => (safeDate(a.releaseDate)?.getTime() ?? 0) - (safeDate(b.releaseDate)?.getTime() ?? 0))
      .slice(0, 6);

    const readyRecent = releases
      .filter((ev) => ev.hasFile)
      .sort((a, b) => (safeDate(b.releaseDate)?.getTime() ?? 0) - (safeDate(a.releaseDate)?.getTime() ?? 0))
      .slice(0, 6);

    return {
      total,
      readyCount,
      percent,
      movies,
      episodes,
      digital,
      cinemas,
      upcoming,
      readyRecent,
    };
  }, [filteredEvents]);

  // Mini-calendar heatmap cells
  const calendarGrid = useMemo(() => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ key: string; day: number; count: number; inWindow: boolean } | null> = [];

    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const key = localDateKey(new Date(year, month, day));
      const count = eventsByDate.get(key)?.length || 0;
      const inWindow = key >= range.startKey && key <= range.endKey;
      cells.push({ key, day, count, inWindow });
    }
    return cells;
  }, [calMonth, eventsByDate, range.startKey, range.endKey]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    mediaFilter !== 'all' ||
    statusFilter !== 'all' ||
    releaseFilter !== 'all' ||
    selectedInstances.length > 0 ||
    !activeLayers.release ||
    activeLayers.download ||
    activeLayers.transcription ||
    activeLayers.playback ||
    activeLayers.dvr;

  const resetFilters = () => {
    setSearch('');
    setMediaFilter('all');
    setStatusFilter('all');
    setReleaseFilter('all');
    setSelectedInstances([]);
    setActiveLayers({
      release: true,
      download: false,
      transcription: false,
      playback: false,
      dvr: false,
    });
  };

  const applyPreset = (nextPreset: Exclude<DatePreset, 'custom'>) => {
    setPreset(nextPreset);
    setRange(getPresetWindow(nextPreset));
  };

  const shiftWindow = (days: number) => {
    setPreset('custom');
    setRange((prev) => ({
      startKey: shiftDateKey(prev.startKey, days),
      endKey: shiftDateKey(prev.endKey, days),
    }));
  };

  const jumpToToday = () => {
    const now = new Date();
    setCalMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    if (todayKey < range.startKey || todayKey > range.endKey) {
      setPreset('default');
      setRange(getPresetWindow('default'));
    }
    if (view !== 'timeline') {
      setView('timeline');
    }
    pendingScrollDateRef.current = todayKey;
    requestAnimationFrame(() => {
      if (scrollToDateKey(todayKey)) {
        pendingScrollDateRef.current = null;
      }
    });
  };

  // Single range update -> single clean fetch in useEffect (no double-fetch race!)
  const handleLoadEarlier = () => {
    setPreset('custom');
    setRange((prev) => ({
      startKey: shiftDateKey(prev.startKey, -30),
      endKey: prev.endKey,
    }));
  };

  const handleLoadMore = () => {
    setPreset('custom');
    setRange((prev) => ({
      startKey: prev.startKey,
      endKey: shiftDateKey(prev.endKey, 30),
    }));
  };

  const handleManualSync = () => {
    forceRefreshRef.current = true;
    setFetchNonce((n) => n + 1);
  };

  const handleMiniCalDayClick = (dateKey: string) => {
    if (view !== 'timeline') {
      setView('timeline');
    }
    if (dateKey < range.startKey || dateKey > range.endKey) {
      const d = parseDateKey(dateKey);
      setPreset('custom');
      setRange({
        startKey: localDateKey(startOfDay(addDays(d, -14))),
        endKey: localDateKey(endOfDay(addDays(d, 45))),
      });
      pendingScrollDateRef.current = dateKey;
      return;
    }
    pendingScrollDateRef.current = dateKey;
    requestAnimationFrame(() => {
      if (scrollToDateKey(dateKey)) {
        pendingScrollDateRef.current = null;
      }
    });
  };

  const openEventDetails = (ev: CalendarEvent) => {
    if (!ev.mediaItem) return;
    setSelectedMedia({
      ...ev.mediaItem,
      instanceId: ev.mediaItem.instanceId || ev.instanceId,
      remotePoster: ev.mediaItem.remotePoster || ev.posterUrl || '',
    });
  };

  const toggleLayer = (layer: ActivityLayer) => {
    setActiveLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  };

  const toggleInstance = (instId: string) => {
    setSelectedInstances((prev) =>
      prev.includes(instId) ? prev.filter((id) => id !== instId) : [...prev, instId]
    );
  };

  const renderEventCard = (card: ConsolidatedTimelineCard) => {
    const ev = card.primary;
    const clickable = Boolean(ev.mediaItem);
    const cat = getEventCategory(ev);
    const instColor = twColorToHex(ev.instanceColor);
    const allReady = card.episodes.every((e) => e.hasFile);
    const someReady = card.episodes.some((e) => e.hasFile);

    const primaryTitle =
      card.isMultiEpisode && ev.seriesTitle
        ? ev.seriesTitle
        : ev.mediaType === 'series' && ev.seriesTitle && cat === 'release'
          ? ev.seriesTitle
          : ev.title;

    const firstEp = card.episodes[0];
    const lastEp = card.episodes[card.episodes.length - 1];
    const epRangeLabel = card.isMultiEpisode
      ? `${formatEpisodeCode(firstEp.seasonNumber, firstEp.episodeNumber)} – ${formatEpisodeCode(
          lastEp.seasonNumber,
          lastEp.episodeNumber
        )}`
      : ev.mediaType === 'series' && ev.seasonNumber !== undefined && cat === 'release'
        ? `${formatEpisodeCode(ev.seasonNumber, ev.episodeNumber)}${ev.episodeTitle ? ` · ${ev.episodeTitle}` : ''}`
        : ev.year
          ? String(ev.year)
          : '';

    return (
      <div
        key={card.key}
        role={clickable ? 'button' : undefined}
        tabIndex={clickable ? 0 : undefined}
        onClick={clickable ? () => openEventDetails(ev) : undefined}
        onKeyDown={
          clickable
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openEventDetails(ev);
                }
              }
            : undefined
        }
        className={cn(
          'group flex gap-3.5 p-3.5 rounded-2xl bg-[#13171e] border border-[#232a36] transition-colors min-w-0',
          clickable ? 'cursor-pointer hover:border-[#14b8a6]/60 hover:bg-[#161c25]' : 'cursor-default'
        )}
      >
        <MediaThumb
          src={proxyImageUrl(ev.posterUrl)}
          alt={primaryTitle}
          fallback={categoryFallbackIcon(ev)}
          className="w-20 sm:w-24 aspect-[2/3] rounded-xl shrink-0 border border-[#232a36]"
        />

        <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
          <div className="space-y-1.5 min-w-0">
            <div className="text-base font-semibold text-[#f4f6f9] leading-snug line-clamp-2" title={ev.fullTitle || ev.title}>
              {primaryTitle}
            </div>
            {epRangeLabel && (
              <div className="text-sm text-[#aeb8c9] truncate" title={epRangeLabel}>
                {epRangeLabel}
              </div>
            )}
            {cat !== 'release' && ev.overview && (
              <div className="text-sm text-[#7f8ba0] line-clamp-2" title={ev.overview}>
                {ev.overview}
              </div>
            )}
          </div>

          {card.isMultiEpisode && (
            <div className="flex flex-wrap gap-1.5">
              {card.episodes.slice(0, 6).map((ep) => (
                <span
                  key={ep.id}
                  title={`${formatEpisodeCode(ep.seasonNumber, ep.episodeNumber)}${ep.episodeTitle ? ` — ${ep.episodeTitle}` : ''}`}
                  className={cn(
                    'px-2 py-0.5 rounded-md text-sm font-semibold tabular-nums border',
                    ep.hasFile
                      ? 'bg-[#22c55e]/15 border-[#22c55e]/40 text-[#86efac]'
                      : 'bg-[#1b212b] border-[#2b3444] text-[#cbd4e1]'
                  )}
                >
                  {formatEpisodeCode(ep.seasonNumber, ep.episodeNumber)}
                </span>
              ))}
              {card.episodes.length > 6 && (
                <span className="px-2 py-0.5 rounded-md text-sm font-semibold bg-[#1b212b] border border-[#2b3444] text-[#aeb8c9]">
                  +{card.episodes.length - 6}
                </span>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {cat === 'release' && (
              <Badge tone={allReady ? 'ok' : someReady ? 'info' : 'warn'}>
                {allReady ? 'Ready' : someReady ? 'Partial' : 'Missing'}
              </Badge>
            )}
            <Badge tone={releaseTypeTone(ev.releaseType)}>{releaseTypeLabel(ev.releaseType)}</Badge>
            {card.isMultiEpisode && <Badge tone="accent">{card.episodes.length}</Badge>}
            <span
              title={ev.instanceName}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-sm font-semibold text-[#dce3ee] bg-[#0f1217] border border-[#2b3444] truncate max-w-[160px]"
            >
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: instColor }} />
              <span className="truncate">{ev.instanceName}</span>
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Schedule"
        tabs={
          <IconTabs
            activeId={view}
            onChange={(id) => setView(id as ViewMode)}
            items={[
              { id: 'timeline', icon: <CalendarRange />, title: 'Timeline view' },
              { id: 'grid', icon: <LayoutGrid />, title: 'Grid view' },
              { id: 'compact', icon: <List />, title: 'Compact list view' },
            ]}
          />
        }
        actions={
          <>
            {lastSync && (
              <Badge tone="neutral" title={`Last synced ${new Date(lastSync).toLocaleString()}`}>
                {formatRelative(lastSync)}
              </Badge>
            )}
            <IconButton
              icon={<RefreshCw />}
              title="Sync calendar from instances"
              loading={syncing}
              onClick={handleManualSync}
            />
          </>
        }
      />

      {/* Presets, Time Machine & Filters Bar */}
      <Card padding="sm" className="space-y-3">
        {/* Row 1: Date Presets & Time Machine */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'past90', label: '-90d', title: 'Past 90 days' },
                { id: 'past30', label: '-30d', title: 'Past 30 days' },
                { id: 'thisMonth', label: 'Month', title: 'This month' },
                { id: 'default', label: 'Default', title: 'Default window (-14d to +45d)' },
                { id: 'next30', label: '+30d', title: 'Next 30 days' },
                { id: 'next90', label: '+90d', title: 'Next 90 days' },
              ] as const
            ).map((p) => (
              <TextButton
                key={p.id}
                size="sm"
                active={preset === p.id}
                title={p.title}
                onClick={() => applyPreset(p.id)}
              >
                {p.label}
              </TextButton>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <TextButton size="sm" title="Shift window back 30 days" onClick={() => shiftWindow(-30)}>
              -30d
            </TextButton>
            <TextButton size="sm" title="Shift window back 7 days" onClick={() => shiftWindow(-7)}>
              -7d
            </TextButton>
            <TextButton size="sm" variant="primary" title="Jump to Today" onClick={jumpToToday}>
              Today
            </TextButton>
            <TextButton size="sm" title="Shift window forward 7 days" onClick={() => shiftWindow(7)}>
              +7d
            </TextButton>
            <TextButton size="sm" title="Shift window forward 30 days" onClick={() => shiftWindow(30)}>
              +30d
            </TextButton>
            <Badge tone="accent" title={`${range.startKey} to ${range.endKey}`}>
              {formatShortDate(range.startKey)} – {formatShortDate(range.endKey)}
            </Badge>
            <Badge tone="neutral" title="Visible events">
              {filteredEvents.length}
            </Badge>
          </div>
        </div>

        {/* Row 2: Search, Select Filters & Activity Layers */}
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search"
            title="Search titles, episodes, overviews, or genres"
            className="w-full sm:w-64 lg:w-72"
          />

          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
            <Select
              value={mediaFilter}
              onChange={(v) => setMediaFilter(v as MediaTypeFilter)}
              title="Filter by media type"
              className="sm:w-32"
              options={[
                { value: 'all', label: 'All' },
                { value: 'movie', label: 'Movies' },
                { value: 'series', label: 'Series' },
              ]}
            />
            <Select
              value={statusFilter}
              onChange={(v) => setStatusFilter(v as StatusFilter)}
              title="Filter by availability status"
              className="sm:w-32"
              options={[
                { value: 'all', label: 'Status' },
                { value: 'hasFile', label: 'Ready' },
                { value: 'missing', label: 'Missing' },
              ]}
            />
            <Select
              value={releaseFilter}
              onChange={(v) => setReleaseFilter(v as ReleaseTypeFilter)}
              title="Filter by release type"
              className="sm:w-36"
              options={[
                { value: 'all', label: 'Releases' },
                { value: 'cinemas', label: 'Cinemas' },
                { value: 'digital', label: 'Digital' },
                { value: 'physical', label: 'Physical' },
                { value: 'tv', label: 'TV' },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            <IconButton
              size="sm"
              icon={<Calendar />}
              title="Releases layer"
              active={activeLayers.release}
              badge={layerCounts.release}
              badgeTone={activeLayers.release ? 'accent' : 'neutral'}
              onClick={() => toggleLayer('release')}
            />
            <IconButton
              size="sm"
              icon={<Download />}
              title="Downloads layer"
              active={activeLayers.download}
              badge={layerCounts.download}
              badgeTone={activeLayers.download ? 'info' : 'neutral'}
              onClick={() => toggleLayer('download')}
            />
            <IconButton
              size="sm"
              icon={<BookOpen />}
              title="Audiobook Studio layer"
              active={activeLayers.transcription}
              badge={layerCounts.transcription}
              badgeTone={activeLayers.transcription ? 'warn' : 'neutral'}
              onClick={() => toggleLayer('transcription')}
            />
            <IconButton
              size="sm"
              icon={<Play />}
              title="Playback history layer"
              active={activeLayers.playback}
              badge={layerCounts.playback}
              badgeTone={activeLayers.playback ? 'accent' : 'neutral'}
              onClick={() => toggleLayer('playback')}
            />
            <IconButton
              size="sm"
              icon={<Radio />}
              title="Live DVR layer"
              active={activeLayers.dvr}
              badge={layerCounts.dvr}
              badgeTone={activeLayers.dvr ? 'danger' : 'neutral'}
              onClick={() => toggleLayer('dvr')}
            />
            {hasActiveFilters && (
              <IconButton
                size="sm"
                icon={<X />}
                variant="danger"
                title="Reset all filters"
                onClick={resetFilters}
              />
            )}
          </div>
        </div>
      </Card>

      {/* Main 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Feed Column */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          {/* Load Earlier (-30d) */}
          <div className="flex justify-center">
            <TextButton
              size="sm"
              title="Load earlier (-30 days)"
              disabled={loading}
              onClick={handleLoadEarlier}
              className="w-full sm:w-auto min-w-[160px]"
            >
              Earlier
            </TextButton>
          </div>

          {loading && allEvents.length === 0 ? (
            <Card className="flex items-center justify-center py-16">
              <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
            </Card>
          ) : filteredEvents.length === 0 ? (
            <div className="space-y-4">
              {view === 'timeline' && (
                <div
                  id="timeline-today-anchor"
                  className="flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[#0f1217] border border-[#14b8a6]/45"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-base font-semibold text-[#f4f6f9]">{formatDayHeading(todayKey)}</span>
                    <Badge tone="accent">Today</Badge>
                  </div>
                  <Badge tone="neutral">0</Badge>
                </div>
              )}
              <EmptyState
                icon={<Calendar />}
                title="Empty"
                action={
                  hasActiveFilters ? (
                    <TextButton variant="primary" onClick={resetFilters}>
                      Reset
                    </TextButton>
                  ) : undefined
                }
              />
            </div>
          ) : view === 'timeline' ? (
            <div className="space-y-6">
              {timelineGroups.map((group) => {
                const isHighlighted = highlightedDateKey === group.dateKey;
                return (
                  <section
                    key={group.dateKey}
                    id={`timeline-date-${group.dateKey}`}
                    className={cn(
                      'space-y-3 rounded-2xl transition-colors',
                      isHighlighted && 'ring-2 ring-[#14b8a6] bg-[#14b8a6]/5 p-2'
                    )}
                  >
                    <div
                      id={group.isToday ? 'timeline-today-anchor' : undefined}
                      className={cn(
                        'flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border',
                        group.isToday
                          ? 'bg-[#14b8a6]/12 border-[#14b8a6]/50'
                          : 'bg-[#0f1217] border-[#232a36]'
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <span className="text-base sm:text-lg font-semibold text-[#f4f6f9]">
                          {formatDayHeading(group.dateKey)}
                        </span>
                        {group.isToday && <Badge tone="accent">Today</Badge>}
                      </div>
                      <Badge tone={group.rawCount > 0 ? 'neutral' : 'neutral'}>{group.rawCount}</Badge>
                    </div>

                    {group.cards.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {group.cards.map((card) => renderEventCard(card))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          ) : view === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {filteredEvents.map((ev) => {
                const clickable = Boolean(ev.mediaItem);
                const cat = getEventCategory(ev);
                const d = safeDate(ev.releaseDate);
                const dateLabel = d ? formatShortDate(localDateKey(d)) : '';
                const instColor = twColorToHex(ev.instanceColor);
                const displayTitle =
                  ev.mediaType === 'series' && ev.seriesTitle && cat === 'release'
                    ? ev.seriesTitle
                    : ev.title;
                const subLabel =
                  ev.mediaType === 'series' && ev.seasonNumber !== undefined && cat === 'release'
                    ? formatEpisodeCode(ev.seasonNumber, ev.episodeNumber)
                    : dateLabel;

                return (
                  <div
                    key={ev.id}
                    role={clickable ? 'button' : undefined}
                    tabIndex={clickable ? 0 : undefined}
                    onClick={clickable ? () => openEventDetails(ev) : undefined}
                    onKeyDown={
                      clickable
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openEventDetails(ev);
                            }
                          }
                        : undefined
                    }
                    className={cn(
                      'rounded-2xl bg-[#13171e] border border-[#232a36] overflow-hidden flex flex-col transition-colors min-w-0',
                      clickable ? 'cursor-pointer hover:border-[#14b8a6]/60' : 'cursor-default'
                    )}
                  >
                    <div className="relative">
                      <MediaThumb
                        src={proxyImageUrl(ev.posterUrl)}
                        alt={displayTitle}
                        fallback={categoryFallbackIcon(ev)}
                        className="w-full aspect-[2/3]"
                      />
                      <div className="absolute top-2 left-2 flex flex-wrap gap-1.5">
                        <Badge tone={releaseTypeTone(ev.releaseType)} className="bg-[#0b0d10]/85 backdrop-blur-sm">
                          {releaseTypeLabel(ev.releaseType)}
                        </Badge>
                      </div>
                      {cat === 'release' && (
                        <div className="absolute top-2 right-2">
                          <Badge tone={ev.hasFile ? 'ok' : 'warn'} className="bg-[#0b0d10]/85 backdrop-blur-sm">
                            {ev.hasFile ? 'Ready' : 'Missing'}
                          </Badge>
                        </div>
                      )}
                      <div
                        className="h-1 w-full"
                        style={{ backgroundColor: instColor }}
                        title={ev.instanceName}
                      />
                    </div>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-1.5 min-w-0">
                      <div className="text-base font-semibold text-[#f4f6f9] line-clamp-2 leading-snug" title={ev.fullTitle || ev.title}>
                        {displayTitle}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-sm text-[#aeb8c9]">
                        <span className="truncate font-medium">{subLabel}</span>
                        <span className="text-[#7f8ba0] shrink-0">{dateLabel}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <Card padding="none" className="divide-y divide-[#232a36] overflow-hidden">
              {filteredEvents.map((ev) => {
                const clickable = Boolean(ev.mediaItem);
                const cat = getEventCategory(ev);
                const d = safeDate(ev.releaseDate);
                const dateLabel = d ? formatShortDate(localDateKey(d)) : '—';
                const instColor = twColorToHex(ev.instanceColor);
                const displayTitle =
                  ev.mediaType === 'series' && ev.seriesTitle && cat === 'release'
                    ? ev.seriesTitle
                    : ev.title;

                return (
                  <div
                    key={ev.id}
                    role={clickable ? 'button' : undefined}
                    tabIndex={clickable ? 0 : undefined}
                    onClick={clickable ? () => openEventDetails(ev) : undefined}
                    onKeyDown={
                      clickable
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openEventDetails(ev);
                            }
                          }
                        : undefined
                    }
                    className={cn(
                      'flex flex-wrap sm:flex-nowrap items-center gap-3 p-3.5 transition-colors min-w-0',
                      clickable ? 'cursor-pointer hover:bg-[#1b212b]/70' : 'cursor-default'
                    )}
                  >
                    <MediaThumb
                      src={proxyImageUrl(ev.posterUrl)}
                      alt={displayTitle}
                      fallback={categoryFallbackIcon(ev)}
                      className="w-11 h-16 rounded-lg shrink-0 border border-[#232a36]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-base font-semibold text-[#f4f6f9] truncate" title={ev.fullTitle || ev.title}>
                        {displayTitle}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-sm text-[#aeb8c9] mt-0.5">
                        <span className="tabular-nums font-medium">{dateLabel}</span>
                        {ev.mediaType === 'series' && ev.seasonNumber !== undefined && cat === 'release' && (
                          <span className="tabular-nums text-[#cbd4e1]">
                            {formatEpisodeCode(ev.seasonNumber, ev.episodeNumber)}
                            {ev.episodeTitle ? ` · ${ev.episodeTitle}` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {cat === 'release' && (
                        <Badge tone={ev.hasFile ? 'ok' : 'warn'}>{ev.hasFile ? 'Ready' : 'Missing'}</Badge>
                      )}
                      <Badge tone={releaseTypeTone(ev.releaseType)}>{releaseTypeLabel(ev.releaseType)}</Badge>
                      <span
                        title={ev.instanceName}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-sm font-semibold text-[#dce3ee] bg-[#0f1217] border border-[#2b3444]"
                      >
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: instColor }} />
                        <span className="max-w-[120px] truncate">{ev.instanceName}</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </Card>
          )}

          {/* Load More (+30d) */}
          <div className="flex justify-center">
            <TextButton
              size="sm"
              title="Load more (+30 days)"
              disabled={loading}
              onClick={handleLoadMore}
              className="w-full sm:w-auto min-w-[160px]"
            >
              More
            </TextButton>
          </div>
        </div>

        {/* Right Sticky Sidebar */}
        <aside className="lg:col-span-4 lg:sticky lg:top-6 space-y-4 min-w-0">
          {/* 1. Availability & 2x2 Stats */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-lg font-semibold text-[#f4f6f9]">Availability</span>
              <Badge tone="accent">
                {sidebarStats.percent}% · {sidebarStats.readyCount}/{sidebarStats.total}
              </Badge>
            </div>
            <ProgressBar percent={sidebarStats.percent} tone="ok" height="md" />
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-[#0f1217] border border-[#232a36]">
                <div className="text-sm text-[#aeb8c9]">Movies</div>
                <div className="text-xl font-semibold tabular-nums text-[#f4f6f9] mt-0.5">
                  {sidebarStats.movies}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0f1217] border border-[#232a36]">
                <div className="text-sm text-[#aeb8c9]">Episodes</div>
                <div className="text-xl font-semibold tabular-nums text-[#f4f6f9] mt-0.5">
                  {sidebarStats.episodes}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0f1217] border border-[#232a36]">
                <div className="text-sm text-[#aeb8c9]">Digital</div>
                <div className="text-xl font-semibold tabular-nums text-[#5eead4] mt-0.5">
                  {sidebarStats.digital}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0f1217] border border-[#232a36]">
                <div className="text-sm text-[#aeb8c9]">Cinemas</div>
                <div className="text-xl font-semibold tabular-nums text-[#fcd34d] mt-0.5">
                  {sidebarStats.cinemas}
                </div>
              </div>
            </div>
          </Card>

          {/* 2. Interactive Mini-Calendar Heatmap */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-lg font-semibold text-[#f4f6f9]">
                {calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              </span>
              <div className="flex items-center gap-1">
                <IconButton
                  size="sm"
                  icon={<ChevronLeft />}
                  title="Previous month"
                  variant="ghost"
                  onClick={() =>
                    setCalMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
                  }
                />
                <IconButton
                  size="sm"
                  icon={<ChevronRight />}
                  title="Next month"
                  variant="ghost"
                  onClick={() =>
                    setCalMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                <div key={i} className="text-sm font-semibold text-[#7f8ba0] py-1">
                  {d}
                </div>
              ))}
              {calendarGrid.map((cell, idx) => {
                if (!cell) return <div key={`blank-${idx}`} className="h-10" />;
                const isToday = cell.key === todayKey;
                const intensity =
                  cell.count >= 6
                    ? 'bg-[#14b8a6] text-[#071312] border-[#2dd4bf]'
                    : cell.count >= 3
                      ? 'bg-[#14b8a6]/45 text-white border-[#14b8a6]/65'
                      : cell.count >= 1
                        ? 'bg-[#14b8a6]/20 text-[#5eead4] border-[#14b8a6]/40'
                        : cell.inWindow
                          ? 'bg-[#0f1217] text-[#cbd4e1] border-[#232a36]'
                          : 'bg-transparent text-[#7f8ba0] border-transparent';

                return (
                  <button
                    key={cell.key}
                    type="button"
                    title={`${cell.key} — ${cell.count} event(s)`}
                    onClick={() => handleMiniCalDayClick(cell.key)}
                    className={cn(
                      'relative h-10 rounded-lg border text-sm font-semibold tabular-nums flex items-center justify-center transition-colors cursor-pointer hover:border-[#14b8a6]',
                      intensity,
                      isToday && 'ring-2 ring-[#14b8a6] ring-offset-1 ring-offset-[#13171e]'
                    )}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>
          </Card>

          {/* 3. Releasing Soon (Next 6 Upcoming) */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-[#14b8a6]" />
                <span className="text-lg font-semibold text-[#f4f6f9]">Upcoming</span>
              </div>
              <Badge tone="neutral">{sidebarStats.upcoming.length}</Badge>
            </div>
            {sidebarStats.upcoming.length === 0 ? (
              <div className="text-sm text-[#7f8ba0] py-2">—</div>
            ) : (
              <div className="space-y-2">
                {sidebarStats.upcoming.map((ev) => {
                  const clickable = Boolean(ev.mediaItem);
                  const d = safeDate(ev.releaseDate);
                  const titleText = ev.mediaType === 'series' && ev.seriesTitle ? ev.seriesTitle : ev.title;
                  return (
                    <div
                      key={ev.id}
                      role={clickable ? 'button' : undefined}
                      tabIndex={clickable ? 0 : undefined}
                      onClick={clickable ? () => openEventDetails(ev) : undefined}
                      onKeyDown={
                        clickable
                          ? (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openEventDetails(ev);
                              }
                            }
                          : undefined
                      }
                      className={cn(
                        'flex items-center gap-3 p-2.5 rounded-xl bg-[#0f1217] border border-[#232a36] transition-colors min-w-0',
                        clickable ? 'cursor-pointer hover:border-[#14b8a6]/60' : 'cursor-default'
                      )}
                    >
                      <MediaThumb
                        src={proxyImageUrl(ev.posterUrl)}
                        alt={titleText}
                        fallback={categoryFallbackIcon(ev)}
                        className="w-10 h-14 rounded-lg shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-[#f4f6f9] truncate" title={ev.fullTitle || ev.title}>
                          {titleText}
                        </div>
                        <div className="text-sm text-[#aeb8c9] truncate">
                          {d ? formatShortDate(localDateKey(d)) : '—'}
                          {ev.mediaType === 'series' && ev.seasonNumber !== undefined
                            ? ` · ${formatEpisodeCode(ev.seasonNumber, ev.episodeNumber)}`
                            : ''}
                        </div>
                      </div>
                      <Badge tone={releaseTypeTone(ev.releaseType)}>{releaseTypeLabel(ev.releaseType)}</Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* 4. Ready (Last 6 Available) */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-[#22c55e]" />
                <span className="text-lg font-semibold text-[#f4f6f9]">Ready</span>
              </div>
              <Badge tone="ok">{sidebarStats.readyRecent.length}</Badge>
            </div>
            {sidebarStats.readyRecent.length === 0 ? (
              <div className="text-sm text-[#7f8ba0] py-2">—</div>
            ) : (
              <div className="space-y-2">
                {sidebarStats.readyRecent.map((ev) => {
                  const clickable = Boolean(ev.mediaItem);
                  const d = safeDate(ev.releaseDate);
                  const titleText = ev.mediaType === 'series' && ev.seriesTitle ? ev.seriesTitle : ev.title;
                  return (
                    <div
                      key={ev.id}
                      role={clickable ? 'button' : undefined}
                      tabIndex={clickable ? 0 : undefined}
                      onClick={clickable ? () => openEventDetails(ev) : undefined}
                      onKeyDown={
                        clickable
                          ? (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openEventDetails(ev);
                              }
                            }
                          : undefined
                      }
                      className={cn(
                        'flex items-center gap-3 p-2.5 rounded-xl bg-[#0f1217] border border-[#232a36] transition-colors min-w-0',
                        clickable ? 'cursor-pointer hover:border-[#14b8a6]/60' : 'cursor-default'
                      )}
                    >
                      <MediaThumb
                        src={proxyImageUrl(ev.posterUrl)}
                        alt={titleText}
                        fallback={categoryFallbackIcon(ev)}
                        className="w-10 h-14 rounded-lg shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-[#f4f6f9] truncate" title={ev.fullTitle || ev.title}>
                          {titleText}
                        </div>
                        <div className="text-sm text-[#aeb8c9] truncate">
                          {d ? formatShortDate(localDateKey(d)) : '—'}
                          {ev.mediaType === 'series' && ev.seasonNumber !== undefined
                            ? ` · ${formatEpisodeCode(ev.seasonNumber, ev.episodeNumber)}`
                            : ''}
                        </div>
                      </div>
                      <Badge tone="ok">Ready</Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* 5. Instance Filter Multi-Select Chips (when > 1 instance) */}
          {uniqueInstances.length > 1 && (
            <Card className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#14b8a6]" />
                  <span className="text-lg font-semibold text-[#f4f6f9]">Instances</span>
                </div>
                {selectedInstances.length > 0 && (
                  <IconButton
                    size="sm"
                    icon={<X />}
                    variant="ghost"
                    title="Clear instance filter"
                    onClick={() => setSelectedInstances([])}
                  />
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {uniqueInstances.map((inst) => {
                  const active = selectedInstances.includes(inst.id);
                  return (
                    <button
                      key={inst.id}
                      type="button"
                      title={`Filter by ${inst.name} (${inst.count})`}
                      onClick={() => toggleInstance(inst.id)}
                      className={cn(
                        'inline-flex items-center gap-2 h-10 px-3.5 rounded-xl border text-sm font-semibold transition-colors cursor-pointer',
                        active
                          ? 'bg-[#14b8a6]/18 border-[#14b8a6]/60 text-[#5eead4]'
                          : 'bg-[#0f1217] border-[#2b3444] text-[#dce3ee] hover:bg-[#1b212b]'
                      )}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: inst.color }}
                      />
                      <span className="truncate max-w-[140px]">{inst.name}</span>
                      <span className="tabular-nums text-[#aeb8c9]">{inst.count}</span>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}
        </aside>
      </div>

      {/* Media Details Modal — only real callbacks */}
      {selectedMedia && (
        <MediaDetailsModal
          item={selectedMedia}
          onClose={() => setSelectedMedia(null)}
          onSelectRecommended={(rec) => setSelectedMedia(rec)}
        />
      )}
    </div>
  );
}
