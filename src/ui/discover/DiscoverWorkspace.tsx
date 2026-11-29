'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Film,
  Tv,
  Music,
  Zap,
  FolderCog,
  RefreshCw,
  SlidersHorizontal,
  LayoutGrid,
  List,
  ArrowUpNarrowWide,
  ArrowDownWideNarrow,
  Plus,
  Search,
  PlayCircle,
  ArrowLeftRight,
  Trash2,
  Settings,
  ChevronLeft,
  ChevronRight,
  X,
  Check,
  Loader2,
  Disc,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  PageHeader,
  IconButton,
  TextButton,
  SearchBar,
  Select,
  Switch,
  Modal,
  Badge,
  EmptyState,
  MediaThumb,
  Popover,
  MenuSection,
} from '@/ui/primitives';
import {
  MediaDetailsModal,
  InteractiveSearchDialog,
  DeleteMediaDialog,
  MusicInspectorDialog,
  ManageLibrariesDialog,
  PersonDetailsModal,
  type DeleteMediaOptions,
} from '@/ui/shared';
import { AudiobooksStudio } from './AudiobooksStudio';
import { PhotosManager } from './PhotosManager';
import { IptvManager } from '@/ui/iptv/IptvManager';
import { formatBytes, proxyImageUrl } from '@/ui/utils/format';
import { twColorToHex } from '@/lib/instanceColor';

type MediaTab = 'movie' | 'series' | 'music' | 'audiobooks' | 'photos' | 'iptv_dvr';

const NETWORKS = ['All', 'Netflix', 'HBO', 'Disney+', 'Amazon', 'Apple TV+', 'Hulu', 'Paramount+'];
const YEARS = ['All', '2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018', '2015', '2010', '2000'];
const MUSIC_GENRES = ['Pop', 'Rock', 'Electronic', 'Hip-Hop', 'Soundtrack', 'Classical', 'Jazz', 'Metal', 'Indie', 'Country', 'R&B', 'Reggae'];

const TAB_TITLES: Record<MediaTab, string> = {
  movie: 'Movies',
  series: 'Series',
  music: 'Music',
  audiobooks: 'Books',
  photos: 'Photos',
  iptv_dvr: 'Live',
};

function parseTabParam(raw: string | null): MediaTab {
  const s = String(raw || '').toLowerCase();
  if (s === 'iptv' || s === 'live' || s === 'dvr' || s === 'iptv_dvr') return 'iptv_dvr';
  if (s === 'audiobooks' || s === 'audiobook' || s === 'books') return 'audiobooks';
  if (s === 'photos' || s === 'photo' || s === 'immich') return 'photos';
  if (s === 'tv' || s === 'series' || s === 'shows') return 'series';
  if (s === 'music') return 'music';
  return 'movie';
}

export function DiscoverWorkspace() {
  const searchParams = useSearchParams();

  const [mediaType, setMediaType] = useState<MediaTab>(() =>
    parseTabParam(searchParams.get('tab') || searchParams.get('type') || searchParams.get('media'))
  );
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_library' | 'not_in_library'>('all');
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') || '');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sortBy, setSortBy] = useState('popularity');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [tmdbPage, setTmdbPage] = useState(1);

  // Filters
  const [filterGenre, setFilterGenre] = useState('All');
  const [filterNetwork, setFilterNetwork] = useState('All');
  const [filterYear, setFilterYear] = useState('All');
  const [filterMinRating, setFilterMinRating] = useState(0);
  const [filterPopularity, setFilterPopularity] = useState(0);
  const [filterMinSizeGb, setFilterMinSizeGb] = useState(0);

  // Data
  const [instances, setInstances] = useState<any[]>([]);
  const [selectedInstanceIds, setSelectedInstanceIds] = useState<string[]>([]);
  const [tmdbApiKey, setTmdbApiKey] = useState('');
  const [subtabSettings, setSubtabSettings] = useState<Record<string, any>>({});
  const [libraryItems, setLibraryItems] = useState<any[]>([]);
  const [discoverItems, setDiscoverItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [instantList, setInstantList] = useState<any[]>([]);
  const [showInstantBanner, setShowInstantBanner] = useState(false);

  // Modals
  const [librariesOpen, setLibrariesOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState<any>(null);
  const [selectedMusic, setSelectedMusic] = useState<any>(null);
  const [searchPeople, setSearchPeople] = useState<any[]>([]);
  const [personCreditCredits, setPersonCreditCredits] = useState<any[]>([]);
  const [personModalId, setPersonModalId] = useState<number | null>(null);

  // Add Media Modal
  const [addItem, setAddItem] = useState<any>(null);
  const [addInstId, setAddInstId] = useState('');
  const [addProfiles, setAddProfiles] = useState<any[]>([]);
  const [addProfileId, setAddProfileId] = useState('');
  const [addRoots, setAddRoots] = useState<any[]>([]);
  const [addRootPath, setAddRootPath] = useState('');
  const [addStartSearch, setAddStartSearch] = useState(true);
  const [addInstant, setAddInstant] = useState(false);
  const [adding, setAdding] = useState(false);

  // Transfer Modal
  const [transferItem, setTransferItem] = useState<any>(null);
  const [transferAction, setTransferAction] = useState<'transfer' | 'copy'>('transfer');
  const [transferTargetInstId, setTransferTargetInstId] = useState('');
  const [transferProfiles, setTransferProfiles] = useState<any[]>([]);
  const [transferProfileId, setTransferProfileId] = useState('');
  const [transferRoots, setTransferRoots] = useState<any[]>([]);
  const [transferRootPath, setTransferRootPath] = useState('');
  const [movePhysicalFiles, setMovePhysicalFiles] = useState(true);
  const [transferring, setTransferring] = useState(false);

  // Interactive Search & Delete
  const [interactiveItem, setInteractiveItem] = useState<any>(null);
  const [releases, setReleases] = useState<any[]>([]);
  const [loadingReleases, setLoadingReleases] = useState(false);
  const [grabbingGuid, setGrabbingGuid] = useState<string | null>(null);
  const [deleteItem, setDeleteItem] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);

  // Sync URL params (driven by left nested navigation)
  useEffect(() => {
    const rawTab = searchParams.get('tab') || searchParams.get('type') || searchParams.get('media');
    const next = parseTabParam(rawTab);
    setMediaType((prev) => {
      if (prev !== next) {
        setPage(1);
        setTmdbPage(1);
        setFilterGenre('All');
        setFilterNetwork('All');
        setFilterYear('All');
        setFilterMinRating(0);
        setFilterPopularity(0);
        setFilterMinSizeGb(0);
        setStatusFilter(next === 'music' ? 'in_library' : 'all');
      }
      return next;
    });
    const qParam = searchParams.get('q');
    if (qParam !== null) setSearchQuery(qParam);
    if (searchParams.get('manage') === 'libraries' || rawTab === 'libraries') setLibrariesOpen(true);
  }, [searchParams]);

  const instanceColorById = useMemo(() => {
    const map = new Map<string, string>();
    for (const inst of instances) {
      map.set(inst.id, inst.colorHex || twColorToHex(inst.color));
    }
    return map;
  }, [instances]);

  // Initial settings & instances
  useEffect(() => {
    Promise.all([
      fetch('/api/instances').then((r) => (r.ok ? r.json() : ([] as any))),
      fetch('/api/settings').then((r) => (r.ok ? r.json() : ({} as any))),
    ])
      .then(([insts, sett]) => {
        setInstances(Array.isArray(insts) ? insts : []);
        setTmdbApiKey(sett.tmdb_api_key || sett.tmdbApiKey || '');
        if (sett.media_subtab_settings) {
          try {
            setSubtabSettings(JSON.parse(sett.media_subtab_settings));
          } catch {}
        }
      })
      .catch(() => {});
  }, []);

  // Poll Instant Downloads every 10s when on movie/series
  const fetchInstant = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    try {
      const r = await fetch('/api/media/instant-download');
      if (r.ok) {
        const d = await r.json();
        setInstantList(Array.isArray(d) ? d : d.downloads || d.items || []);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (mediaType !== 'movie' && mediaType !== 'series') return;
    void fetchInstant();
    const id = setInterval(fetchInstant, 10000);
    return () => clearInterval(id);
  }, [mediaType, fetchInstant]);

  const isArrTab = mediaType === 'movie' || mediaType === 'series' || mediaType === 'music';
  const targetArrType = mediaType === 'movie' ? 'radarr' : mediaType === 'series' ? 'sonarr' : mediaType === 'music' ? 'lidarr' : null;

  const matchingInstances = useMemo(
    () => (targetArrType ? instances.filter((i) => i.type === targetArrType && i.enabled !== false) : []),
    [instances, targetArrType]
  );

  useEffect(() => {
    setSelectedInstanceIds(matchingInstances.map((i) => i.id));
  }, [matchingInstances]);

  // Load Arr library (GUARDED — never runs for books/photos/iptv!)
  const loadLibrary = useCallback(async () => {
    if (!targetArrType) return;
    setLoading(true);
    try {
      const r = await fetch(`/api/${targetArrType}/all`);
      if (r.ok) {
        const d = await r.json();
        const arr = targetArrType === 'lidarr' ? d.artists || (Array.isArray(d) ? d : []) : Array.isArray(d) ? d : d.items || [];
        setLibraryItems(arr.map((x: any) => ({ ...x, _inLibrary: true, type: mediaType })));
      }
    } catch {} finally {
      setLoading(false);
    }
  }, [targetArrType, mediaType]);

  // Load external catalog / search (GUARDED — never runs for books/photos/iptv!)
  const loadDiscovery = useCallback(
    async (pageNum = 1, append = false) => {
      if (!targetArrType) return;
      setLoading(true);
      try {
        if (mediaType === 'music') {
          const q = searchQuery.trim() || (filterGenre !== 'All' ? filterGenre : '');
          if (!q) {
            const r = await fetch('/api/theater/music/online?action=charts').then((x) => (x.ok ? x.json() : ({} as any)));
            setDiscoverItems((r.results || []).map((x: any) => ({ ...x, type: 'music' })));
          } else {
            const instId = matchingInstances[0]?.id || '';
            const [lRes, oRes] = await Promise.all([
              instId
                ? fetch(`/api/lidarr/lookup?term=${encodeURIComponent(q)}&instanceId=${encodeURIComponent(instId)}`).then((x) =>
                    x.ok ? x.json() : ([] as any)
                  )
                : Promise.resolve([]),
              fetch(`/api/theater/music/online?q=${encodeURIComponent(q)}`).then((x) => (x.ok ? x.json() : ({} as any))),
            ]);
            const merged = [
              ...(Array.isArray(lRes) ? lRes : []).map((x: any) => ({ ...x, type: 'music', title: x.artistName || x.title })),
              ...(oRes.results || []).map((x: any) => ({ ...x, type: 'music' })),
            ];
            setDiscoverItems(merged);
          }
          return;
        }

        const params = new URLSearchParams();
        if (matchingInstances[0]?.id) params.set('instanceId', matchingInstances[0].id);
        if (searchQuery.trim()) {
          params.set('term', searchQuery.trim());
        } else {
          params.set('page', String(pageNum));
          if (filterNetwork !== 'All') params.set('platform', filterNetwork);
          if (filterGenre !== 'All') params.set('genre', filterGenre);
          if (filterYear !== 'All') params.set('year', filterYear);
          if (filterMinRating > 0) params.set('minRating', String(filterMinRating));
          if (filterPopularity > 0) params.set('minPopularity', String(filterPopularity));
        }

        const qTrim = searchQuery.trim();
        const [r, gRes] = await Promise.all([
          fetch(`/api/${targetArrType}/lookup?${params.toString()}`),
          qTrim.length >= 2 && !append
            ? fetch(`/api/search/global?q=${encodeURIComponent(qTrim)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null)
            : Promise.resolve(null),
        ]);

        if (!qTrim) {
          setSearchPeople([]);
          setPersonCreditCredits([]);
        } else if (gRes) {
          setSearchPeople(Array.isArray(gRes.people) ? gRes.people : []);
          setPersonCreditCredits(Array.isArray(gRes.personCreditTitles) ? gRes.personCreditTitles : []);
        }

        const personExt =
          gRes && Array.isArray(gRes.externalAvailable)
            ? gRes.externalAvailable
                .filter((e: any) =>
                  mediaType === 'movie' ? e.type === 'movie' : e.type === 'series' || e.type === 'tv'
                )
                .map((e: any) => ({
                  ...e,
                  type: mediaType,
                  remotePoster: e.posterUrl,
                  poster: e.posterUrl,
                  tmdbId: e.tmdbId || e.raw?.id,
                }))
            : [];

        if (r.ok) {
          const d = await r.json();
          const list = (Array.isArray(d) ? d : d.results || []).map((x: any) => ({ ...x, type: mediaType }));
          const seen = new Set(
            list.map((x: any) => (x.tmdbId ? `tmdb:${x.tmdbId}` : `t:${String(x.title || '').toLowerCase()}`))
          );
          const merged = [...list];
          for (const pe of personExt) {
            const k = pe.tmdbId ? `tmdb:${pe.tmdbId}` : `t:${String(pe.title || '').toLowerCase()}`;
            if (!seen.has(k)) {
              seen.add(k);
              merged.push(pe);
            }
          }
          setDiscoverItems((prev) => (append ? [...prev, ...list] : merged));
        } else if (personExt.length > 0 && !append) {
          setDiscoverItems(personExt);
        }
      } catch {} finally {
        setLoading(false);
      }
    },
    [targetArrType, mediaType, searchQuery, matchingInstances, filterNetwork, filterGenre, filterYear, filterMinRating, filterPopularity]
  );

  useEffect(() => {
    if (!isArrTab) return;
    void loadLibrary();
  }, [isArrTab, loadLibrary]);

  useEffect(() => {
    if (!isArrTab) return;
    const t = setTimeout(() => {
      setPage(1);
      setTmdbPage(1);
      void loadDiscovery(1, false);
    }, 400);
    return () => clearTimeout(t);
  }, [isArrTab, searchQuery, filterGenre, filterNetwork, filterYear, filterMinRating, filterPopularity, loadDiscovery]);

  const unifiedPool = useMemo(() => {
    const libKeys = new Set<string>();
    const scopedLib = libraryItems.filter((item) => {
      if (selectedInstanceIds.length === 0) return true;
      return !item.instanceId || selectedInstanceIds.includes(item.instanceId);
    });
    for (const item of scopedLib) {
      if (item.tmdbId) libKeys.add(`tmdb:${item.tmdbId}`);
      if (item.tvdbId) libKeys.add(`tvdb:${item.tvdbId}`);
      libKeys.add(`title:${String(item.title || item.artistName || '').toLowerCase()}`);
    }

    const catalogOnly = discoverItems.filter((item) => {
      if (item.tmdbId && libKeys.has(`tmdb:${item.tmdbId}`)) return false;
      if (item.tvdbId && libKeys.has(`tvdb:${item.tvdbId}`)) return false;
      if (libKeys.has(`title:${String(item.title || item.artistName || '').toLowerCase()}`)) return false;
      return true;
    });

    if (statusFilter === 'in_library') return scopedLib;
    if (statusFilter === 'not_in_library') return catalogOnly;
    return [...scopedLib, ...catalogOnly];
  }, [libraryItems, discoverItems, selectedInstanceIds, statusFilter]);

  const availableGenres = useMemo(() => {
    const set = new Set<string>();
    for (const item of unifiedPool) {
      for (const g of item.genres || []) {
        if (typeof g === 'string') set.add(g);
        else if (g?.name) set.add(g.name);
      }
    }
    return ['All', ...Array.from(set).sort()];
  }, [unifiedPool]);

  const personMatchSets = useMemo(() => {
    const tmdbIds = new Set<number>();
    const titles = new Set<string>();
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    for (const c of personCreditCredits) {
      if ((mediaType === 'movie' && c?.type === 'movie') || (mediaType === 'series' && c?.type === 'series')) {
        if (c.tmdbId) tmdbIds.add(Number(c.tmdbId));
        if (c.title) titles.add(norm(String(c.title)));
      }
    }
    return { tmdbIds, titles };
  }, [personCreditCredits, mediaType]);

  const filteredSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return unifiedPool
      .filter((item) => {
        const title = String(item.title || item.artistName || item.name || '').toLowerCase();
        if (q && item._inLibrary && !title.includes(q)) {
          const matchesPerson =
            (item.tmdbId && personMatchSets.tmdbIds.has(Number(item.tmdbId))) ||
            personMatchSets.titles.has(norm(title));
          if (!matchesPerson) return false;
        }
        if (filterGenre !== 'All' && mediaType !== 'music') {
          const gs = (item.genres || []).map((g: any) => (typeof g === 'string' ? g : g?.name || ''));
          if (gs.length > 0 && !gs.includes(filterGenre)) return false;
        }
        if (filterYear !== 'All') {
          const yr = String(item.year || item.release_date || item.first_air_date || '').slice(0, 4);
          if (yr && yr !== filterYear) return false;
        }
        if (filterMinSizeGb > 0) {
          const gb = (item.sizeOnDisk || item.statistics?.sizeOnDisk || 0) / 1024 ** 3;
          if (gb < filterMinSizeGb) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dir = sortDir === 'asc' ? 1 : -1;
        const getYear = (x: any) => Number(x.year || String(x.release_date || x.first_air_date || '').slice(0, 4) || 0);
        const getSize = (x: any) => Number(x.sizeOnDisk || x.statistics?.sizeOnDisk || 0);
        if (sortBy === 'alphabetical') return dir * String(a.title || a.artistName || '').localeCompare(String(b.title || b.artistName || ''));
        if (sortBy === 'year') return dir * (getYear(a) - getYear(b));
        if (sortBy === 'size') return dir * (getSize(a) - getSize(b));
        if (sortBy === 'added') return dir * (new Date(a.added || 0).getTime() - new Date(b.added || 0).getTime());
        if (sortBy === 'lastAired') return dir * (new Date(a.previousAiring || 0).getTime() - new Date(b.previousAiring || 0).getTime());
        return dir * (Number(a.popularity || a.ratings?.value || 0) - Number(b.popularity || b.ratings?.value || 0));
      });
  }, [unifiedPool, searchQuery, filterGenre, filterYear, filterMinSizeGb, sortBy, sortDir, mediaType, personMatchSets]);

  const pageSize = 30;
  const totalPages = Math.max(1, Math.ceil(filteredSorted.length / pageSize));
  const pagedItems = filteredSorted.slice((page - 1) * pageSize, page * pageSize);

  // Add Media Modal loaders (respects item.type when browsing across movies/series via cast/similar)
  const addArrType =
    addItem?.type === 'series' ? 'sonarr' : addItem?.type === 'movie' ? 'radarr' : targetArrType;
  const addMatchingInstances = useMemo(
    () => (addArrType ? instances.filter((i) => i.type === addArrType && i.enabled !== false) : matchingInstances),
    [instances, addArrType, matchingInstances]
  );

  const openAddModal = (item: any) => {
    setAddItem(item);
    const desiredArr = item?.type === 'series' ? 'sonarr' : item?.type === 'movie' ? 'radarr' : targetArrType;
    const pool = desiredArr ? instances.filter((i) => i.type === desiredArr && i.enabled !== false) : matchingInstances;
    const first = pool[0]?.id || '';
    setAddInstId(first);
    setAddStartSearch(subtabSettings[mediaType]?.autoStartSearch !== false);
    setAddInstant(Boolean(subtabSettings[mediaType]?.defaultInstantDownload));
  };

  useEffect(() => {
    if (!addItem || !addInstId || !addArrType || addArrType === 'lidarr') return;
    Promise.all([
      fetch(`/api/instances/profiles?instanceId=${encodeURIComponent(addInstId)}`).then((r) => (r.ok ? r.json() : ([] as any))),
      fetch(`/api/${addArrType}/rootfolder?instanceId=${encodeURIComponent(addInstId)}`).then((r) => (r.ok ? r.json() : ([] as any))),
    ])
      .then(([p, rf]) => {
        const pList = Array.isArray(p) ? p : p.profiles || [];
        const rList = Array.isArray(rf) ? rf : rf.folders || [];
        setAddProfiles(pList);
        setAddRoots(rList);
        if (pList[0]) setAddProfileId(String(pList[0].id));
        if (rList[0]) setAddRootPath(rList[0].path);
      })
      .catch(() => {});
  }, [addItem, addInstId, addArrType]);

  const handleConfirmAdd = async () => {
    if (!addItem || !addInstId || !addArrType) return;
    setAdding(true);
    try {
      const res = await fetch(`/api/${addArrType}/add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceId: addInstId,
          qualityProfileId: Number(addProfileId) || 1,
          rootFolderPath: addRootPath,
          startSearch: addStartSearch,
          instantDownload: addInstant,
          item: addItem,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Add failed');
      toast.success(`Added ${addItem.title}`);
      setAddItem(null);
      await loadLibrary();
      if (addInstant) setTimeout(() => void fetchInstant(), 800);
      window.dispatchEvent(new Event('media-library-updated'));
    } catch (e: any) {
      toast.error(e?.message || 'Failed to add');
    } finally {
      setAdding(false);
    }
  };

  // Transfer Modal loaders
  const openTransferModal = (item: any) => {
    setTransferItem(item);
    setTransferAction('transfer');
    setMovePhysicalFiles(true);
    const other = matchingInstances.find((i) => i.id !== item.instanceId) || matchingInstances[0];
    setTransferTargetInstId(other?.id || '');
  };

  useEffect(() => {
    if (!transferItem || !transferTargetInstId || !targetArrType || targetArrType === 'lidarr') return;
    Promise.all([
      fetch(`/api/instances/profiles?instanceId=${encodeURIComponent(transferTargetInstId)}`).then((r) => (r.ok ? r.json() : ([] as any))),
      fetch(`/api/${targetArrType}/rootfolder?instanceId=${encodeURIComponent(transferTargetInstId)}`).then((r) => (r.ok ? r.json() : ([] as any))),
    ])
      .then(([p, rf]) => {
        const pList = Array.isArray(p) ? p : p.profiles || [];
        const rList = Array.isArray(rf) ? rf : rf.folders || [];
        setTransferProfiles(pList);
        setTransferRoots(rList);
        if (pList[0]) setTransferProfileId(String(pList[0].id));
        if (rList[0]) setTransferRootPath(rList[0].path);
      })
      .catch(() => {});
  }, [transferItem, transferTargetInstId, targetArrType]);

  const handleConfirmTransfer = async () => {
    if (!transferItem || !transferTargetInstId) return;
    setTransferring(true);
    try {
      const isTransfer = transferAction === 'transfer';
      const res = await fetch('/api/media/transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: mediaType,
          mediaType,
          sourceInstanceId: transferItem.instanceId,
          targetInstanceId: transferTargetInstId,
          mediaId: transferItem.id,
          item: transferItem,
          targetProfileId: Number(transferProfileId) || 1,
          targetRootFolder: transferRootPath,
          moveFiles: isTransfer && movePhysicalFiles,
          copyFiles: !isTransfer && movePhysicalFiles,
          action: transferAction,
          deleteFromSource: isTransfer,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Transfer failed');
      toast.success(isTransfer ? 'Transferred' : 'Copied');
      setTransferItem(null);
      await loadLibrary();
    } catch (e: any) {
      toast.error(e?.message || 'Transfer failed');
    } finally {
      setTransferring(false);
    }
  };

  // Quick search / Interactive Search / Delete
  const handleQuickSearch = async (item: any) => {
    const instId = item.instanceId;
    if (!instId) return;
    try {
      const isMovie = mediaType === 'movie' || item.type === 'movie';
      const isEp = item.type === 'episode';
      const res = await fetch(isMovie ? '/api/radarr/command' : '/api/sonarr/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isMovie
            ? { instanceId: instId, name: 'MoviesSearch', movieIds: [Number(item.id)] }
            : isEp
              ? { instanceId: instId, name: 'EpisodeSearch', episodeIds: [Number(item.id)] }
              : { instanceId: instId, name: 'SeriesSearch', seriesId: Number(item.id) }
        ),
      });
      if (!res.ok) throw new Error();
      toast.success('Search queued');
    } catch {
      toast.error('Search failed');
    }
  };

  const handleOpenInteractive = async (item: any) => {
    if (mediaType === 'music') {
      toast.info('Interactive search is available for Movies & Series');
      return;
    }
    const type: 'movie' | 'series' | 'episode' = item.type === 'episode' ? 'episode' : mediaType === 'movie' ? 'movie' : 'series';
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
          ? `/api/radarr/releases?movieId=${item.id}&instanceId=${encodeURIComponent(item.instanceId)}`
          : type === 'episode'
            ? `/api/sonarr/releases?episodeId=${item.id}&instanceId=${encodeURIComponent(item.instanceId)}`
            : `/api/sonarr/releases?seriesId=${item.id}&instanceId=${encodeURIComponent(item.instanceId)}`;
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
      toast.success('Release grabbed');
      setInteractiveItem(null);
    } catch {
      toast.error('Grab failed');
    } finally {
      setGrabbingGuid(null);
    }
  };

  const handleConfirmDelete = async (opts: DeleteMediaOptions) => {
    if (!deleteItem) return;
    setDeleting(true);
    try {
      const isMovie = deleteItem.type === 'movie';
      const params = new URLSearchParams({
        instanceId: deleteItem.instanceId,
        [isMovie ? 'movieId' : 'seriesId']: String(deleteItem.id),
        deleteFiles: String(opts.deleteFiles),
        deleteFilesOnly: String(Boolean(opts.deleteFilesOnly)),
      });
      const res = await fetch(`/api/${isMovie ? 'radarr' : 'sonarr'}/delete?${params.toString()}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      toast.success('Deleted');
      setDeleteItem(null);
      await loadLibrary();
      window.dispatchEvent(new Event('media-library-updated'));
    } catch {
      toast.error('Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const toggleSubtabSetting = async (key: string, val: boolean) => {
    const nextAll = { ...subtabSettings, [mediaType]: { ...(subtabSettings[mediaType] || {}), [key]: val } };
    setSubtabSettings(nextAll);
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'media_subtab_settings', value: JSON.stringify(nextAll) }),
    });
  };

  const activeFilterCount =
    (statusFilter !== (mediaType === 'music' ? 'in_library' : 'all') ? 1 : 0) +
    (filterGenre !== 'All' ? 1 : 0) +
    (filterNetwork !== 'All' ? 1 : 0) +
    (filterYear !== 'All' ? 1 : 0) +
    (filterMinRating > 0 ? 1 : 0) +
    (filterPopularity > 0 ? 1 : 0) +
    (filterMinSizeGb > 0 ? 1 : 0) +
    (matchingInstances.length > 1 && selectedInstanceIds.length < matchingInstances.length ? 1 : 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Media"
        subtitle={TAB_TITLES[mediaType]}
        actions={
          <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap w-full sm:w-auto justify-end min-w-0">
            {isArrTab && (
              <>
                <SearchBar
                  value={searchQuery}
                  onChange={setSearchQuery}
                  placeholder="Search"
                  className="flex-1 min-w-[120px] sm:flex-none sm:w-52 lg:w-60"
                />

                <Popover
                  align="right"
                  widthClass="w-80 sm:w-[360px]"
                  trigger={({ open, toggle }) => (
                    <IconButton
                      icon={<SlidersHorizontal />}
                      title="Filters, Scope & Sort"
                      size="sm"
                      variant="ghost"
                      active={open || activeFilterCount > 0}
                      badge={activeFilterCount > 0 ? activeFilterCount : undefined}
                      badgeTone="accent"
                      onClick={toggle}
                    />
                  )}
                >
                  <MenuSection label="Scope">
                    <div className="grid grid-cols-3 gap-1.5">
                      <TextButton size="sm" active={statusFilter === 'all'} onClick={() => { setStatusFilter('all'); setPage(1); }}>
                        All ({unifiedPool.length})
                      </TextButton>
                      <TextButton size="sm" active={statusFilter === 'in_library'} onClick={() => { setStatusFilter('in_library'); setPage(1); }}>
                        Library
                      </TextButton>
                      <TextButton size="sm" active={statusFilter === 'not_in_library'} onClick={() => { setStatusFilter('not_in_library'); setPage(1); }}>
                        {mediaType === 'music' ? 'Charts' : 'Discover'}
                      </TextButton>
                    </div>
                  </MenuSection>

                  <MenuSection label="Sort">
                    <div className="flex items-center gap-2">
                      <Select
                        value={sortBy}
                        onChange={setSortBy}
                        title="Sort"
                        options={
                          mediaType === 'series'
                            ? [
                                { value: 'popularity', label: 'Popular' },
                                { value: 'lastAired', label: 'Aired' },
                                { value: 'year', label: 'Year' },
                                { value: 'alphabetical', label: 'A–Z' },
                                { value: 'added', label: 'Added' },
                                { value: 'size', label: 'Size' },
                              ]
                            : [
                                { value: 'popularity', label: 'Popular' },
                                { value: 'year', label: 'Year' },
                                { value: 'alphabetical', label: 'A–Z' },
                                { value: 'added', label: 'Added' },
                                { value: 'size', label: 'Size' },
                              ]
                        }
                        className="flex-1"
                      />
                      <IconButton
                        icon={sortDir === 'asc' ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
                        title={sortDir === 'asc' ? 'Ascending' : 'Descending'}
                        size="sm"
                        onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                      />
                    </div>
                  </MenuSection>

                  {matchingInstances.length > 1 && (
                    <MenuSection label="Instances">
                      <div className="flex flex-wrap gap-1.5">
                        {matchingInstances.map((inst) => {
                          const active = selectedInstanceIds.includes(inst.id);
                          const hex = inst.colorHex || twColorToHex(inst.color);
                          return (
                            <button
                              key={inst.id}
                              type="button"
                              onClick={() => {
                                setSelectedInstanceIds((prev) => {
                                  if (prev.includes(inst.id)) {
                                    return prev.length > 1 ? prev.filter((x) => x !== inst.id) : prev;
                                  }
                                  return [...prev, inst.id];
                                });
                              }}
                              style={
                                active
                                  ? { backgroundColor: `${hex}22`, borderColor: `${hex}55` }
                                  : { borderColor: `${hex}22` }
                              }
                              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                                active ? 'text-white' : 'bg-white/[0.02] text-[#7b879c] hover:text-white'
                              }`}
                            >
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: hex }}
                              />
                              <span>{inst.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </MenuSection>
                  )}

                  <MenuSection label="Filters">
                    {mediaType === 'music' ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap gap-1.5">
                          <TextButton size="sm" active={filterGenre === 'All'} onClick={() => setFilterGenre('All')}>
                            All
                          </TextButton>
                          {MUSIC_GENRES.map((g) => (
                            <TextButton key={g} size="sm" active={filterGenre === g} onClick={() => setFilterGenre(g)}>
                              {g}
                            </TextButton>
                          ))}
                        </div>
                        <Select
                          label="Year"
                          value={filterYear}
                          onChange={setFilterYear}
                          options={YEARS.map((y) => ({ value: y, label: y }))}
                        />
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                          <Select label="Genre" value={filterGenre} onChange={setFilterGenre} options={availableGenres.map((g) => ({ value: g, label: g }))} />
                          <Select label="Year" value={filterYear} onChange={setFilterYear} options={YEARS.map((y) => ({ value: y, label: y }))} />
                        </div>
                        <Select label="Network" value={filterNetwork} onChange={setFilterNetwork} options={NETWORKS.map((n) => ({ value: n, label: n }))} />
                        <div className="space-y-2 pt-1">
                          <div className="flex items-center justify-between text-xs text-[#9aa6b8]">
                            <span>Rating</span>
                            <span className="tabular-nums text-white">≥ {filterMinRating}</span>
                          </div>
                          <input type="range" min={0} max={9} step={1} value={filterMinRating} onChange={(e) => setFilterMinRating(Number(e.target.value))} className="w-full accent-[#14b8a6]" />
                          <div className="flex items-center justify-between text-xs text-[#9aa6b8]">
                            <span>Popularity</span>
                            <span className="tabular-nums text-white">≥ {filterPopularity}</span>
                          </div>
                          <input type="range" min={0} max={500} step={25} value={filterPopularity} onChange={(e) => setFilterPopularity(Number(e.target.value))} className="w-full accent-[#14b8a6]" />
                          <div className="flex items-center justify-between text-xs text-[#9aa6b8]">
                            <span>Size</span>
                            <span className="tabular-nums text-white">≥ {filterMinSizeGb} GB</span>
                          </div>
                          <input type="range" min={0} max={50} step={2} value={filterMinSizeGb} onChange={(e) => setFilterMinSizeGb(Number(e.target.value))} className="w-full accent-[#14b8a6]" />
                        </div>
                      </div>
                    )}
                  </MenuSection>

                  {activeFilterCount > 0 && (
                    <div className="pt-2 border-t border-white/[0.07]">
                      <TextButton
                        size="sm"
                        className="w-full"
                        onClick={() => {
                          setStatusFilter(mediaType === 'music' ? 'in_library' : 'all');
                          setFilterGenre('All');
                          setFilterNetwork('All');
                          setFilterYear('All');
                          setFilterMinRating(0);
                          setFilterPopularity(0);
                          setFilterMinSizeGb(0);
                          setSelectedInstanceIds(matchingInstances.map((i) => i.id));
                        }}
                      >
                        Reset
                      </TextButton>
                    </div>
                  )}
                </Popover>

                <IconButton
                  icon={viewMode === 'grid' ? <List /> : <LayoutGrid />}
                  title={viewMode === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
                  size="sm"
                  variant="ghost"
                  onClick={() => setViewMode((v) => (v === 'grid' ? 'list' : 'grid'))}
                />
              </>
            )}

            {(mediaType === 'movie' || mediaType === 'series') && instantList.length > 0 && (
              <IconButton
                icon={<Zap />}
                title="Instant stream downloads"
                size="sm"
                variant="ghost"
                badge={instantList.length}
                badgeTone="accent"
                active={showInstantBanner}
                onClick={() => setShowInstantBanner((s) => !s)}
              />
            )}
            <IconButton icon={<FolderCog />} title="Manage media libraries" size="sm" variant="ghost" onClick={() => setLibrariesOpen(true)} />
            {isArrTab && (
              <>
                <IconButton icon={<Settings />} title="Tab settings" size="sm" variant="ghost" onClick={() => setSettingsModalOpen(true)} />
                <IconButton
                  icon={<RefreshCw />}
                  title="Refresh library"
                  size="sm"
                  variant="ghost"
                  loading={loading}
                  onClick={() => {
                    void loadLibrary();
                    void loadDiscovery(1, false);
                  }}
                />
              </>
            )}
          </div>
        }
      />

      {/* Instant Downloads Strip */}
      {showInstantBanner && instantList.length > 0 && (
        <div className="rounded-xl bg-[#11141a] border border-white/[0.07] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/[0.06]">
            <span className="text-sm font-semibold text-white">Instant ({instantList.length})</span>
            <IconButton icon={<X />} title="Hide" size="sm" variant="ghost" onClick={() => setShowInstantBanner(false)} />
          </div>
          <div className="divide-y divide-white/[0.06]">
            {instantList.slice(0, 6).map((d, i) => (
              <div key={d.id || i} className="flex items-center justify-between gap-2 px-4 py-2.5">
                <span className="text-sm font-medium text-white truncate">{d.title}</span>
                <Badge dot tone={d.status === 'upgraded_hq' || d.status === 'fast_ready' ? 'ok' : 'info'}>
                  {d.status === 'upgraded_hq' ? 'HQ' : d.status === 'fast_ready' ? 'Ready' : 'Active'}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Specialized Sub-Workspaces */}
      {mediaType === 'audiobooks' ? (
        <AudiobooksStudio />
      ) : mediaType === 'photos' ? (
        <PhotosManager />
      ) : mediaType === 'iptv_dvr' ? (
        <IptvManager />
      ) : (
        /* Movies / Series / Music Workspace */
        <div className="space-y-5">
          {searchQuery.trim() && mediaType !== 'music' && searchPeople.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-base font-semibold text-white">People</span>
                <Badge tone="neutral">{searchPeople.length}</Badge>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {searchPeople.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => setPersonModalId(Number(person.tmdbId || person.id))}
                    title={`Inspect ${person.name} filmography`}
                    className="flex items-center gap-3 pr-4 pl-2 py-2 rounded-xl bg-[#11141a] border border-white/[0.08] hover:border-[#14b8a6]/60 hover:bg-[#151922] transition-colors cursor-pointer text-left"
                  >
                    <MediaThumb
                      src={person.profileUrl}
                      alt={person.name}
                      fallback={<Users />}
                      className="w-11 h-11 rounded-lg shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-base font-semibold text-white truncate">{person.name}</div>
                      {person.department && (
                        <div className="text-xs text-[#7f8ba0] truncate">{person.department}</div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Media Grid / List */}
          {loading && pagedItems.length === 0 ? (
            <div className="flex justify-center py-20">
              <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
            </div>
          ) : pagedItems.length === 0 ? (
            <EmptyState icon={mediaType === 'music' ? <Music /> : mediaType === 'series' ? <Tv /> : <Film />} title="Empty" />
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {pagedItems.map((item, idx) => {
                const title = item.title || item.artistName || item.name || 'Untitled';
                const poster = item.remotePoster || item.poster || item.posterUrl || item.images?.[0]?.remoteUrl || '';
                const year = item.year || String(item.release_date || item.first_air_date || '').slice(0, 4);
                const size = item.sizeOnDisk || item.statistics?.sizeOnDisk || 0;
                const hex =
                  item._inLibrary && (item.instanceId || item.instanceColor)
                    ? instanceColorById.get(item.instanceId) || (item.instanceColor ? twColorToHex(item.instanceColor) : null)
                    : null;
                return (
                  <div
                    key={`${item.id || item.tmdbId || item.tvdbId || idx}-${item.instanceId || 'cat'}`}
                    style={
                      hex
                        ? {
                            borderColor: `${hex}26`,
                            borderBottomWidth: 2,
                            borderBottomColor: `${hex}99`,
                            backgroundImage: `linear-gradient(180deg, transparent 74%, ${hex}10 100%)`,
                          }
                        : undefined
                    }
                    className="group rounded-xl bg-[#11141a] border border-white/[0.06] hover:border-white/[0.18] overflow-hidden flex flex-col transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => (mediaType === 'music' ? setSelectedMusic(item) : setSelectedMedia(item))}
                      className="text-left cursor-pointer"
                    >
                      <MediaThumb
                        src={proxyImageUrl(poster)}
                        alt={title}
                        fallback={mediaType === 'music' ? <Disc /> : mediaType === 'series' ? <Tv /> : <Film />}
                        className={`w-full ${mediaType === 'music' ? 'aspect-square' : 'aspect-[2/3]'}`}
                      />
                    </button>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => (mediaType === 'music' ? setSelectedMusic(item) : setSelectedMedia(item))}
                          className="text-base font-medium text-white line-clamp-2 text-left hover:text-[#5eead4] cursor-pointer leading-snug"
                        >
                          {title}
                        </button>
                        <div className="flex items-center gap-1.5 text-sm text-[#7b879c] mt-0.5 tabular-nums truncate">
                          {hex && (
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: hex }}
                              title={item.instanceName || ''}
                            />
                          )}
                          {year && <span>{year}</span>}
                          {size > 0 && <span>· {formatBytes(size)}</span>}
                        </div>
                      </div>

                      {mediaType !== 'music' && (
                        <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-white/[0.05]">
                          {item._inLibrary ? (
                            <>
                              <Badge dot tone={size > 0 ? 'ok' : 'warn'}>{size > 0 ? 'Ready' : 'Missing'}</Badge>
                              <div className="flex items-center gap-0.5">
                                <IconButton icon={<Search />} title="Interactive search" size="sm" variant="ghost" onClick={() => void handleOpenInteractive(item)} />
                                <IconButton icon={<PlayCircle />} title="Auto search" size="sm" variant="ghost" onClick={() => void handleQuickSearch(item)} />
                                <IconButton icon={<Trash2 />} title="Delete" size="sm" variant="ghost" onClick={() => setDeleteItem({ ...item, type: mediaType })} />
                              </div>
                            </>
                          ) : (
                            <IconButton
                              icon={<Plus />}
                              title={`Add ${title}`}
                              size="sm"
                              variant="primary"
                              onClick={() => openAddModal(item)}
                              className="ml-auto"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl bg-[#11141a] border border-white/[0.07] divide-y divide-white/[0.06] overflow-hidden">
              {pagedItems.map((item, idx) => {
                const title = item.title || item.artistName || item.name || 'Untitled';
                const poster = item.remotePoster || item.poster || item.posterUrl || item.images?.[0]?.remoteUrl || '';
                const year = item.year || String(item.release_date || item.first_air_date || '').slice(0, 4);
                const size = item.sizeOnDisk || item.statistics?.sizeOnDisk || 0;
                const hex =
                  item._inLibrary && (item.instanceId || item.instanceColor)
                    ? instanceColorById.get(item.instanceId) || (item.instanceColor ? twColorToHex(item.instanceColor) : null)
                    : null;
                return (
                  <div
                    key={`${item.id || item.tmdbId || idx}-${item.instanceId || 'cat'}`}
                    style={
                      hex
                        ? {
                            borderLeftWidth: 3,
                            borderLeftColor: `${hex}cc`,
                            backgroundImage: `linear-gradient(90deg, ${hex}0c 0%, transparent 32%)`,
                          }
                        : undefined
                    }
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.02] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => (mediaType === 'music' ? setSelectedMusic(item) : setSelectedMedia(item))}
                      className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <MediaThumb
                        src={proxyImageUrl(poster)}
                        alt={title}
                        fallback={mediaType === 'music' ? <Disc /> : mediaType === 'series' ? <Tv /> : <Film />}
                        className="w-11 h-16 rounded-lg shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-base font-medium text-white truncate">{title}</div>
                        <div className="flex flex-wrap items-center gap-2 text-sm text-[#7b879c] mt-0.5 tabular-nums">
                          {year && <span>{year}</span>}
                          {size > 0 && <span>· {formatBytes(size)}</span>}
                          {item.instanceName && (
                            <span
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium text-[#d8e0ec]"
                              style={
                                hex
                                  ? {
                                      backgroundColor: `${hex}18`,
                                      border: `1px solid ${hex}36`,
                                    }
                                  : undefined
                              }
                            >
                              {hex && <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: hex }} />}
                              {item.instanceName}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {mediaType !== 'music' && item._inLibrary ? (
                        <>
                          <IconButton icon={<Search />} title="Interactive search" size="sm" variant="ghost" onClick={() => void handleOpenInteractive(item)} />
                          <IconButton icon={<PlayCircle />} title="Auto search" size="sm" variant="ghost" onClick={() => void handleQuickSearch(item)} />
                          {matchingInstances.length > 1 && (
                            <IconButton icon={<ArrowLeftRight />} title="Transfer or copy" size="sm" variant="ghost" onClick={() => openTransferModal(item)} />
                          )}
                          <IconButton icon={<Trash2 />} title="Delete" size="sm" variant="ghost" onClick={() => setDeleteItem({ ...item, type: mediaType })} />
                        </>
                      ) : mediaType !== 'music' ? (
                        <IconButton icon={<Plus />} title={`Add ${title}`} size="sm" variant="primary" onClick={() => openAddModal(item)} />
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {pagedItems.length > 0 && (totalPages > 1 || (statusFilter !== 'in_library' && mediaType !== 'music' && !searchQuery.trim())) && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <IconButton icon={<ChevronLeft />} title="Previous page" size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} />
              <span className="text-sm font-medium tabular-nums text-[#9aa6b8]">{page} / {totalPages}</span>
              <IconButton icon={<ChevronRight />} title="Next page" size="sm" variant="ghost" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} />
              {statusFilter !== 'in_library' && mediaType !== 'music' && !searchQuery.trim() && (
                <TextButton
                  size="sm"
                  onClick={() => {
                    const nextP = tmdbPage + 1;
                    setTmdbPage(nextP);
                    void loadDiscovery(nextP, true);
                  }}
                >
                  +Page {tmdbPage + 1}
                </TextButton>
              )}
            </div>
          )}
        </div>
      )}

      {/* Add Media Modal */}
      <Modal
        open={Boolean(addItem)}
        onClose={() => setAddItem(null)}
        title="Add"
        size="md"
        zIndexClass="z-[350]"
        footer={
          <>
            <IconButton icon={<X />} title="Cancel" variant="ghost" onClick={() => setAddItem(null)} />
            <IconButton icon={<Check />} title="Add to library" variant="primary" loading={adding} onClick={() => void handleConfirmAdd()} />
          </>
        }
      >
        {addItem && (
          <div className="space-y-4">
            <div className="text-lg font-semibold text-white">{addItem.title}</div>
            <Select label="Instance" value={addInstId} onChange={setAddInstId} options={addMatchingInstances.map((i) => ({ value: i.id, label: i.name }))} />
            <Select label="Profile" value={addProfileId} onChange={setAddProfileId} options={addProfiles.map((p) => ({ value: String(p.id), label: p.name }))} />
            <Select label="Folder" value={addRootPath} onChange={setAddRootPath} options={addRoots.map((r) => ({ value: r.path, label: r.path }))} />
            <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
              <div className="flex items-center justify-between py-3">
                <span className="text-base text-white">Search</span>
                <Switch checked={addStartSearch} onChange={setAddStartSearch} title="Start search immediately" />
              </div>
              <div className="flex items-center justify-between py-3">
                <span className="text-base text-white">Instant</span>
                <Switch checked={addInstant} onChange={setAddInstant} title="Trigger fast instant stream download" />
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Transfer / Copy Modal (Fixed moveFiles polarity!) */}
      <Modal
        open={Boolean(transferItem)}
        onClose={() => setTransferItem(null)}
        title="Transfer"
        size="md"
        zIndexClass="z-[350]"
        footer={
          <>
            <IconButton icon={<X />} title="Cancel" variant="ghost" onClick={() => setTransferItem(null)} />
            <IconButton icon={<Check />} title="Execute transfer" variant="primary" loading={transferring} onClick={() => void handleConfirmTransfer()} />
          </>
        }
      >
        {transferItem && (
          <div className="space-y-4">
            <div className="text-lg font-semibold text-white">{transferItem.title}</div>
            <div className="grid grid-cols-2 gap-2">
              <TextButton active={transferAction === 'transfer'} onClick={() => setTransferAction('transfer')}>Move</TextButton>
              <TextButton active={transferAction === 'copy'} onClick={() => setTransferAction('copy')}>Copy</TextButton>
            </div>
            <Select
              label="Target"
              value={transferTargetInstId}
              onChange={setTransferTargetInstId}
              options={matchingInstances.map((i) => ({ value: i.id, label: i.name }))}
            />
            <Select label="Profile" value={transferProfileId} onChange={setTransferProfileId} options={transferProfiles.map((p) => ({ value: String(p.id), label: p.name }))} />
            <Select label="Folder" value={transferRootPath} onChange={setTransferRootPath} options={transferRoots.map((r) => ({ value: r.path, label: r.path }))} />
            <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
              <span className="text-base text-white">Files</span>
              <Switch
                checked={movePhysicalFiles}
                onChange={setMovePhysicalFiles}
                title={transferAction === 'transfer' ? 'Move physical files on disk' : 'Copy physical files on disk'}
              />
            </div>
          </div>
        )}
      </Modal>

      {/* Subtab Settings Modal */}
      <Modal open={settingsModalOpen} onClose={() => setSettingsModalOpen(false)} title="Settings" size="sm" zIndexClass="z-[350]">
        <div className="divide-y divide-white/[0.06]">
          {(mediaType === 'music'
            ? [
                { k: 'lidarrProvider', label: 'Lidarr' },
                { k: 'onlineCatalogProvider', label: 'Catalog' },
                { k: 'ytdlpAudioProvider', label: 'Audio' },
                { k: 'autoLyricsSync', label: 'Lyrics' },
              ]
            : [
                { k: mediaType === 'movie' ? 'tmdbProvider' : 'tvdbProvider', label: mediaType === 'movie' ? 'TMDB' : 'TVDB' },
                { k: 'webStreamFastProvider', label: 'Streams' },
                { k: 'defaultInstantDownload', label: 'Instant' },
                { k: 'autoStartSearch', label: 'Search' },
              ]
          ).map((row) => (
            <div key={row.k} className="flex items-center justify-between py-3.5">
              <span className="text-base text-white">{row.label}</span>
              <Switch
                checked={Boolean(subtabSettings[mediaType]?.[row.k] ?? true)}
                onChange={(v) => void toggleSubtabSetting(row.k, v)}
                title={`Toggle ${row.label}`}
              />
            </div>
          ))}
        </div>
      </Modal>

      {/* Shared Modals */}
      <ManageLibrariesDialog open={librariesOpen} onClose={() => setLibrariesOpen(false)} onLibrariesChanged={() => void loadLibrary()} />

      {selectedMedia && (
        <MediaDetailsModal
          item={selectedMedia}
          tmdbApiKey={tmdbApiKey}
          onClose={() => setSelectedMedia(null)}
          onAdd={(m) => openAddModal(m)}
          onDelete={(m) => setDeleteItem({ ...m, type: m.type || (mediaType === 'movie' ? 'movie' : 'series') })}
          onTransfer={matchingInstances.length > 1 ? (m) => openTransferModal(m) : undefined}
          onInteractiveSearch={(m) => void handleOpenInteractive(m)}
          onQuickSearch={(m) => void handleQuickSearch(m)}
        />
      )}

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
        open={Boolean(deleteItem)}
        onClose={() => setDeleteItem(null)}
        item={deleteItem}
        loading={deleting}
        onConfirm={handleConfirmDelete}
      />

      <MusicInspectorDialog
        album={selectedMusic}
        onClose={() => setSelectedMusic(null)}
        onSelectArtist={(a) => setSearchQuery(a)}
        onSelectLabel={(l) => setSearchQuery(l)}
      />

      {personModalId !== null && (
        <PersonDetailsModal
          personId={personModalId}
          tmdbApiKey={tmdbApiKey}
          onClose={() => setPersonModalId(null)}
          onSelectMedia={(m) => {
            setPersonModalId(null);
            setSelectedMedia(m);
          }}
        />
      )}
    </div>
  );
}
