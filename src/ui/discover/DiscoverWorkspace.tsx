'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Film,
  Tv,
  Music,
  BookOpen,
  Camera,
  Radio,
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
} from 'lucide-react';
import { toast } from 'sonner';
import {
  PageHeader,
  IconTabs,
  IconButton,
  TextButton,
  SearchBar,
  Select,
  Switch,
  Modal,
  Card,
  Badge,
  EmptyState,
  MediaThumb,
} from '@/ui/primitives';
import {
  MediaDetailsModal,
  PersonDetailsModal,
  InteractiveSearchDialog,
  DeleteMediaDialog,
  MusicInspectorDialog,
  ManageLibrariesDialog,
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
  const router = useRouter();

  const [mediaType, setMediaType] = useState<MediaTab>(() =>
    parseTabParam(searchParams.get('tab') || searchParams.get('type') || searchParams.get('media'))
  );
  const [statusFilter, setStatusFilter] = useState<'all' | 'in_library' | 'not_in_library'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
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
  const [selectedPersonId, setSelectedPersonId] = useState<number | null>(null);
  const [selectedMusic, setSelectedMusic] = useState<any>(null);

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

  // Sync URL params
  useEffect(() => {
    const t = searchParams.get('tab') || searchParams.get('type') || searchParams.get('media');
    if (t) setMediaType(parseTabParam(t));
    if (searchParams.get('manage') === 'libraries') setLibrariesOpen(true);
  }, [searchParams]);

  const switchMediaType = (next: MediaTab) => {
    setMediaType(next);
    setPage(1);
    setTmdbPage(1);
    setSearchQuery('');
    setFilterGenre('All');
    setFilterNetwork('All');
    setFilterYear('All');
    setStatusFilter(next === 'music' ? 'in_library' : 'all');
    router.replace(`/discover?tab=${next}`, { scroll: false });
  };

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

        const r = await fetch(`/api/${targetArrType}/lookup?${params.toString()}`);
        if (r.ok) {
          const d = await r.json();
          const list = (Array.isArray(d) ? d : d.results || []).map((x: any) => ({ ...x, type: mediaType }));
          setDiscoverItems((prev) => (append ? [...prev, ...list] : list));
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

  const filteredSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedPool
      .filter((item) => {
        const title = String(item.title || item.artistName || item.name || '').toLowerCase();
        if (q && item._inLibrary && !title.includes(q)) return false;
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
  }, [unifiedPool, searchQuery, filterGenre, filterYear, filterMinSizeGb, sortBy, sortDir, mediaType]);

  const pageSize = 30;
  const totalPages = Math.max(1, Math.ceil(filteredSorted.length / pageSize));
  const pagedItems = filteredSorted.slice((page - 1) * pageSize, page * pageSize);

  // Add Media Modal loaders
  const openAddModal = (item: any) => {
    setAddItem(item);
    const first = matchingInstances[0]?.id || '';
    setAddInstId(first);
    setAddStartSearch(subtabSettings[mediaType]?.autoStartSearch !== false);
    setAddInstant(Boolean(subtabSettings[mediaType]?.defaultInstantDownload));
  };

  useEffect(() => {
    if (!addItem || !addInstId || !targetArrType || targetArrType === 'lidarr') return;
    Promise.all([
      fetch(`/api/instances/profiles?instanceId=${encodeURIComponent(addInstId)}`).then((r) => (r.ok ? r.json() : ([] as any))),
      fetch(`/api/${targetArrType}/rootfolder?instanceId=${encodeURIComponent(addInstId)}`).then((r) => (r.ok ? r.json() : ([] as any))),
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
  }, [addItem, addInstId, targetArrType]);

  const handleConfirmAdd = async () => {
    if (!addItem || !addInstId || !targetArrType) return;
    setAdding(true);
    try {
      const res = await fetch(`/api/${targetArrType}/add`, {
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

  return (
    <div className="space-y-5">
      <PageHeader
        title={TAB_TITLES[mediaType]}
        tabs={
          <IconTabs
            activeId={mediaType}
            onChange={(id) => switchMediaType(id as MediaTab)}
            items={[
              { id: 'movie', icon: <Film />, title: 'Movies library & discovery' },
              { id: 'series', icon: <Tv />, title: 'Series library & discovery' },
              { id: 'music', icon: <Music />, title: 'Music library & charts' },
              { id: 'audiobooks', icon: <BookOpen />, title: 'Audiobook Studio' },
              { id: 'photos', icon: <Camera />, title: 'Photos & Pixel backup' },
              { id: 'iptv_dvr', icon: <Radio />, title: 'Live TV & DVR setup' },
            ]}
          />
        }
        actions={
          <>
            {(mediaType === 'movie' || mediaType === 'series') && instantList.length > 0 && (
              <IconButton
                icon={<Zap />}
                title="Instant stream downloads"
                badge={instantList.length}
                badgeTone="accent"
                active={showInstantBanner}
                onClick={() => setShowInstantBanner((s) => !s)}
              />
            )}
            <IconButton icon={<FolderCog />} title="Manage media libraries" onClick={() => setLibrariesOpen(true)} />
            {isArrTab && (
              <>
                <IconButton icon={<Settings />} title="Tab settings" onClick={() => setSettingsModalOpen(true)} />
                <IconButton
                  icon={<RefreshCw />}
                  title="Refresh library"
                  loading={loading}
                  onClick={() => {
                    void loadLibrary();
                    void loadDiscovery(1, false);
                  }}
                />
              </>
            )}
          </>
        }
      />

      {/* Instant Downloads Banner */}
      {showInstantBanner && instantList.length > 0 && (
        <Card padding="sm" className="space-y-2.5 bg-[#0f1217]">
          <div className="flex items-center justify-between">
            <span className="text-base font-semibold text-white">Instant</span>
            <IconButton icon={<X />} title="Hide" size="sm" variant="ghost" onClick={() => setShowInstantBanner(false)} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {instantList.slice(0, 6).map((d, i) => (
              <div key={d.id || i} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#13171e] border border-[#232a36]">
                <span className="text-sm font-medium text-white truncate">{d.title}</span>
                <Badge tone={d.status === 'upgraded_hq' || d.status === 'fast_ready' ? 'ok' : 'info'}>
                  {d.status === 'upgraded_hq' ? 'HQ' : d.status === 'fast_ready' ? 'Ready' : 'Active'}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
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
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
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

            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search"
              className="flex-1 min-w-[200px]"
            />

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
              className="w-32"
            />

            <IconButton
              icon={sortDir === 'asc' ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
              title={sortDir === 'asc' ? 'Ascending' : 'Descending'}
              size="sm"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
            />
            <IconButton
              icon={<SlidersHorizontal />}
              title="Toggle filters"
              size="sm"
              active={showFilters}
              onClick={() => setShowFilters((s) => !s)}
            />
            <IconButton
              icon={viewMode === 'grid' ? <List /> : <LayoutGrid />}
              title={viewMode === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
              size="sm"
              onClick={() => setViewMode((v) => (v === 'grid' ? 'list' : 'grid'))}
            />
          </div>

          {/* Instance Pills (ONLY when >1 matching Arr instance) */}
          {matchingInstances.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {matchingInstances.map((inst) => {
                const active = selectedInstanceIds.includes(inst.id);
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
                    className={`px-3 py-1.5 rounded-lg border text-sm font-semibold transition-colors cursor-pointer ${
                      active ? 'text-white' : 'bg-[#0f1217] border-[#232a36] text-[#7f8ba0]'
                    }`}
                    style={
                      active
                        ? { backgroundColor: `${twColorToHex(inst.color)}28`, borderColor: twColorToHex(inst.color) }
                        : undefined
                    }
                  >
                    {inst.name}
                  </button>
                );
              })}
            </div>
          )}

          {/* Collapsible Filters */}
          {showFilters && (
            <Card padding="sm" className="bg-[#0f1217] space-y-3">
              {mediaType === 'music' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    <TextButton size="sm" active={filterGenre === 'All'} onClick={() => setFilterGenre('All')}>All</TextButton>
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
                    className="w-36"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                  <Select label="Genre" value={filterGenre} onChange={setFilterGenre} options={availableGenres.map((g) => ({ value: g, label: g }))} />
                  <Select label="Network" value={filterNetwork} onChange={setFilterNetwork} options={NETWORKS.map((n) => ({ value: n, label: n }))} />
                  <Select label="Year" value={filterYear} onChange={setFilterYear} options={YEARS.map((y) => ({ value: y, label: y }))} />
                  <div className="space-y-1.5">
                    <span className="text-sm text-[#aeb8c9]">Rating ≥ {filterMinRating}</span>
                    <input type="range" min={0} max={9} step={1} value={filterMinRating} onChange={(e) => setFilterMinRating(Number(e.target.value))} className="w-full accent-[#14b8a6]" />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-sm text-[#aeb8c9]">Pop ≥ {filterPopularity}</span>
                    <input type="range" min={0} max={500} step={25} value={filterPopularity} onChange={(e) => setFilterPopularity(Number(e.target.value))} className="w-full accent-[#14b8a6]" />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-sm text-[#aeb8c9]">Size ≥ {filterMinSizeGb} GB</span>
                    <input type="range" min={0} max={50} step={2} value={filterMinSizeGb} onChange={(e) => setFilterMinSizeGb(Number(e.target.value))} className="w-full accent-[#14b8a6]" />
                  </div>
                </div>
              )}
            </Card>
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
                return (
                  <div
                    key={`${item.id || item.tmdbId || item.tvdbId || idx}-${item.instanceId || 'cat'}`}
                    className="rounded-2xl bg-[#13171e] border border-[#232a36] hover:border-[#343f52] overflow-hidden flex flex-col transition-colors"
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
                          className="text-base font-semibold text-white line-clamp-2 text-left hover:text-[#5eead4] cursor-pointer"
                        >
                          {title}
                        </button>
                        <div className="flex items-center gap-2 text-sm text-[#7f8ba0] mt-0.5 tabular-nums">
                          {year && <span>{year}</span>}
                          {size > 0 && <span>· {formatBytes(size)}</span>}
                        </div>
                      </div>

                      {mediaType !== 'music' && (
                        <div className="flex items-center justify-between gap-1 pt-1">
                          {item._inLibrary ? (
                            <>
                              <Badge tone={size > 0 ? 'ok' : 'warn'}>{size > 0 ? 'Ready' : 'Missing'}</Badge>
                              <div className="flex items-center gap-1">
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
            <div className="space-y-2">
              {pagedItems.map((item, idx) => {
                const title = item.title || item.artistName || item.name || 'Untitled';
                const poster = item.remotePoster || item.poster || item.posterUrl || item.images?.[0]?.remoteUrl || '';
                const year = item.year || String(item.release_date || item.first_air_date || '').slice(0, 4);
                const size = item.sizeOnDisk || item.statistics?.sizeOnDisk || 0;
                return (
                  <div
                    key={`${item.id || item.tmdbId || idx}-${item.instanceId || 'cat'}`}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#13171e] border border-[#232a36]"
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
                        className="w-12 h-16 rounded-xl shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-base font-semibold text-white truncate">{title}</div>
                        <div className="flex flex-wrap items-center gap-2 text-sm text-[#7f8ba0] mt-0.5">
                          {year && <span>{year}</span>}
                          {size > 0 && <span>· {formatBytes(size)}</span>}
                          {item.instanceName && <Badge tone="neutral">{item.instanceName}</Badge>}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {mediaType !== 'music' && item._inLibrary ? (
                        <>
                          <IconButton icon={<Search />} title="Interactive search" size="sm" onClick={() => void handleOpenInteractive(item)} />
                          <IconButton icon={<PlayCircle />} title="Auto search" size="sm" onClick={() => void handleQuickSearch(item)} />
                          {matchingInstances.length > 1 && (
                            <IconButton icon={<ArrowLeftRight />} title="Transfer or copy" size="sm" onClick={() => openTransferModal(item)} />
                          )}
                          <IconButton icon={<Trash2 />} title="Delete" size="sm" variant="danger" onClick={() => setDeleteItem({ ...item, type: mediaType })} />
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
          {(totalPages > 1 || (statusFilter !== 'in_library' && mediaType !== 'music' && !searchQuery.trim())) && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <IconButton icon={<ChevronLeft />} title="Previous page" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} />
              <Badge tone="neutral">{page} / {totalPages}</Badge>
              <IconButton icon={<ChevronRight />} title="Next page" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} />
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
            <IconButton icon={<X />} title="Cancel" onClick={() => setAddItem(null)} />
            <IconButton icon={<Check />} title="Add to library" variant="primary" loading={adding} onClick={() => void handleConfirmAdd()} />
          </>
        }
      >
        {addItem && (
          <div className="space-y-4">
            <div className="text-lg font-semibold text-white">{addItem.title}</div>
            <Select label="Instance" value={addInstId} onChange={setAddInstId} options={matchingInstances.map((i) => ({ value: i.id, label: i.name }))} />
            <Select label="Profile" value={addProfileId} onChange={setAddProfileId} options={addProfiles.map((p) => ({ value: String(p.id), label: p.name }))} />
            <Select label="Folder" value={addRootPath} onChange={setAddRootPath} options={addRoots.map((r) => ({ value: r.path, label: r.path }))} />
            <div className="flex items-center justify-between p-3 rounded-xl bg-[#0f1217] border border-[#232a36]">
              <span className="text-base text-white">Search</span>
              <Switch checked={addStartSearch} onChange={setAddStartSearch} title="Start search immediately" />
            </div>
            <div className="flex items-center justify-between p-3 rounded-xl bg-[#0f1217] border border-[#232a36]">
              <span className="text-base text-white">Instant</span>
              <Switch checked={addInstant} onChange={setAddInstant} title="Trigger fast instant stream download" />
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
            <IconButton icon={<X />} title="Cancel" onClick={() => setTransferItem(null)} />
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
            <div className="flex items-center justify-between p-3 rounded-xl bg-[#0f1217] border border-[#232a36]">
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
        <div className="space-y-3">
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
            <div key={row.k} className="flex items-center justify-between p-3.5 rounded-xl bg-[#0f1217] border border-[#232a36]">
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
          onSelectRecommended={(m) => setSelectedMedia(m)}
          onSelectPerson={(id) => setSelectedPersonId(id)}
          onAdd={(m) => openAddModal(m)}
          onDelete={(m) => setDeleteItem({ ...m, type: mediaType === 'movie' ? 'movie' : 'series' })}
          onTransfer={matchingInstances.length > 1 ? (m) => openTransferModal(m) : undefined}
          onInteractiveSearch={(m) => void handleOpenInteractive(m)}
          onQuickSearch={(m) => void handleQuickSearch(m)}
        />
      )}

      <PersonDetailsModal
        personId={selectedPersonId}
        tmdbApiKey={tmdbApiKey}
        onClose={() => setSelectedPersonId(null)}
        onSelectMedia={(m) => {
          setSelectedPersonId(null);
          setSelectedMedia(m);
        }}
      />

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
    </div>
  );
}
