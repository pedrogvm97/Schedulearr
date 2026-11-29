'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  Film,
  Tv,
  Radio,
  Music,
  BookOpen,
  Camera,
  RefreshCw,
  Radar,
  ScanSearch,
  LayoutGrid,
  List,
  ArrowUpNarrowWide,
  ArrowDownWideNarrow,
  Play,
  Heart,
  Star,
  Plus,
  Trash2,
  Download,
  ListPlus,
  Shuffle,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  X,
  Check,
  CheckSquare,
  Square,
  SlidersHorizontal,
  Sparkles,
  Bookmark,
  CheckCircle2,
  Users,
  Disc3,
  ListMusic,
  FolderHeart,
  Library,
  FileText,
  Image as ImageIcon,
  Volume2,
  Wand2,
  Pencil,
  Info,
  MapPin,
  FolderOpen,
  Settings,
  ExternalLink,
  Layers,
  Activity,
  Clapperboard,
  RotateCw,
  ArrowLeft,
  Wrench,
  Mic,
} from 'lucide-react';
import {
  IconButton,
  TextButton,
  Modal,
  ConfirmDialog,
  Switch,
  Select,
  TextField,
  SearchBar,
  IconTabs,
  Card,
  Badge,
  ProgressBar,
  PageHeader,
  EmptyState,
  MediaThumb,
  Popover,
  MenuSection,
} from '@/ui/primitives';
import {
  MediaGradingDialog,
  HexagonRadarPlot,
  GRADE_CATEGORIES,
  AuthorDetailsDialog,
  AudiobookTranscriptDialog,
  UnifiedCleanerDialog,
  ConnectedDevicesToggle,
  AudiobookVoicePicker,
  UNIFIED_ART_STYLES,
  MediaDetailsModal,
  PersonDetailsModal,
} from '@/ui/shared';
import { LiveTvPlayer } from '@/ui/iptv/LiveTvPlayer';
import { usePlayer } from '@/ui/player/PlayerContext';
import type { MediaItem } from '@/ui/player/types';
import {
  cn,
  formatBytes,
  formatClock,
  formatDurationHuman,
  proxyImageUrl,
} from '@/ui/utils/format';
import { parseBookMeta, canonicalizeAuthor, inferBookGenre } from '@/ui/utils/bookMeta';
import { smartMatchScore, findMatchingLocalTrack } from '@/lib/searchUtils';
import { VideoPlayerOverlay } from './VideoPlayerOverlay';

type TheaterTab = 'movie' | 'show' | 'live' | 'music' | 'audiobooks' | 'photos';
type MusicSubTab = 'albums' | 'artists' | 'tracks' | 'playlists';
type AudiobookSubTab = 'books' | 'bedside' | 'authors' | 'finished';
type PhotosSubTab = 'photos' | 'albums' | 'people' | 'places';
type CodecFilter = 'all' | 'lossless' | 'flac' | 'm4a' | 'mp3' | 'opus';
type SortKey = 'added' | 'title' | 'size' | 'date';
type BookSortKey = 'title' | 'year' | 'author' | 'recent';

interface TheaterLibrary {
  id: string;
  name: string;
  type: string;
  folders?: string[];
  plexSectionId?: string;
  instanceId?: string;
  isImmich?: boolean;
}

interface IptvChannel {
  id: string;
  name: string;
  cleanName?: string;
  logo?: string;
  group: string;
  tvgId?: string;
  url: string;
  libraryId?: string;
  libraryName?: string;
  streams?: Array<{ url: string; quality: string; label: string }>;
}

interface IptvShortlist {
  id: string;
  name: string;
  channelIds: string[];
  libraryId?: string;
}

interface MusicPlaylist {
  id: string;
  name: string;
  library_id?: string;
  cover_url?: string;
  items: any[];
}

interface BookEntry {
  bookKey: string;
  rawTitle: string;
  title: string;
  author: string;
  translator: string | null;
  narrator: string | null;
  genre: string;
  releaseYear: string | null;
  collection: string | null;
  bookNumber: number | null;
  coverUrl: string;
  chapters: any[];
  studioMeta?: any;
  studioChapters?: any[];
  onBedside: boolean;
  isFinished: boolean;
  progressPercent: number;
  addedAt: string;
}

const VALID_TABS: TheaterTab[] = ['movie', 'show', 'live', 'music', 'audiobooks', 'photos'];
const THEATER_TAB_LABELS: Record<TheaterTab, string> = {
  movie: 'Movies',
  show: 'Series',
  live: 'Live',
  music: 'Music',
  audiobooks: 'Books',
  photos: 'Photos',
};
const LIBRARIES_CACHE_KEY = 'schedulearr_theater_libraries_cache';
const ACTIVE_TAB_KEY = 'schedulearr_theater_active_tab';
const BOOKSHELF_COLS_KEY = 'schedulearr_bookshelf_columns';

function libraryMatchesTab(lib: TheaterLibrary, tab: TheaterTab): boolean {
  const t = String(lib.type || '').toLowerCase();
  const name = String(lib.name || '');
  const looksBook = t === 'audiobooks' || t === 'audiobook' || /\b(audiobooks?|spoken\s*word)\b/i.test(name);
  if (tab === 'audiobooks') return looksBook;
  if (tab === 'music') return (t === 'music' || t === 'audio') && !looksBook;
  if (tab === 'movie') return t === 'movie' || t === 'movies';
  if (tab === 'show') return t === 'show' || t === 'shows' || t === 'tv' || t === 'series';
  if (tab === 'live') return t === 'live' || t === 'iptv';
  if (tab === 'photos') return t === 'photos' || t === 'photo' || Boolean(lib.isImmich);
  return false;
}

function parseEpisodeInfo(item: any): { seriesTitle: string; seasonNumber: number; episodeNumber: number } {
  const rawName = String(item.title || item.name || '');
  const seMatch = rawName.match(/S(\d{1,2})\s*E(\d{1,3})/i) || rawName.match(/(\d{1,2})x(\d{1,3})/i);
  const seasonNumber =
    item.seasonNumber !== undefined
      ? Number(item.seasonNumber)
      : seMatch
      ? parseInt(seMatch[1], 10)
      : 1;
  const episodeNumber =
    item.episodeNumber !== undefined
      ? Number(item.episodeNumber)
      : seMatch
      ? parseInt(seMatch[2], 10)
      : 1;
  const seriesTitle =
    item.seriesTitle ||
    item.showTitle ||
    (seMatch ? rawName.slice(0, seMatch.index).replace(/[-–—._\s]+$/, '').trim() : '') ||
    item.folder ||
    rawName;
  return { seriesTitle: seriesTitle || 'Series', seasonNumber, episodeNumber };
}

function getChannelResolution(ch: IptvChannel): '4K' | '1080p' | '720p' | 'SD' {
  const raw = `${ch.name || ''} ${ch.group || ''} ${(ch.streams || []).map((s) => `${s.quality} ${s.label}`).join(' ')}`.toLowerCase();
  if (raw.includes('4k') || raw.includes('2160') || raw.includes('uhd') || raw.includes('8k')) return '4K';
  if (raw.includes('1080') || raw.includes('fhd') || raw.includes('hevc') || raw.includes('raw')) return '1080p';
  if (raw.includes('720') || raw.includes('hd')) return '720p';
  return 'SD';
}

function matchesCodecFilter(ext: string | undefined, filter: CodecFilter): boolean {
  if (filter === 'all') return true;
  const e = String(ext || '').toLowerCase().replace(/^\./, '');
  if (filter === 'lossless') return ['flac', 'wav', 'alac', 'aiff', 'ape', 'dsf'].includes(e);
  return e === filter;
}

function parseLrcToLines(raw: any): Array<{ timeSec: number; text: string }> {
  if (Array.isArray(raw)) {
    return raw
      .map((l: any) => ({ timeSec: Number(l.timeSec ?? l.time ?? 0), text: String(l.text || '').trim() }))
      .filter((l) => l.text);
  }
  const str = String(raw || '');
  const out: Array<{ timeSec: number; text: string }> = [];
  for (const row of str.split(/\r?\n/)) {
    const m = row.match(/^\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
    if (m) {
      const sec = parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + (m[3] ? parseInt(m[3].padEnd(3, '0'), 10) / 1000 : 0);
      const txt = m[4].trim();
      if (txt) out.push({ timeSec: sec, text: txt });
    }
  }
  return out;
}

function formatBookSynopsis(raw?: string | null): string {
  if (!raw) return '';
  let text = String(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    // Fix smashed scraped sentences like "AmericaPRAISE", "Problem!Over", "PostThe", "Liu.Half"
    .replace(/([a-z])([A-Z]{2,}\b)/g, '$1.\n\n$2')
    .replace(/([a-z])([A-Z][a-z])/g, '$1. $2')
    .replace(/([.!?])([A-Z"“])/g, '$1 $2')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  // If publisher pasted a press-quotes block right before the real plot ("...Post. The New York Times..."),
  // separate the press quotes into their own paragraph for readability.
  text = text.replace(/\b(PRAISE FOR [^:]+:)/g, '\n\n$1\n');
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function sortMediaList(list: any[], sortBy: SortKey, dir: 'asc' | 'desc'): any[] {
  const factor = dir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    if (sortBy === 'title') {
      return String(a.title || a.name || '').localeCompare(String(b.title || b.name || '')) * factor;
    }
    if (sortBy === 'size') {
      return ((a.sizeBytes || 0) - (b.sizeBytes || 0)) * factor;
    }
    if (sortBy === 'date') {
      const ya = Number(a.year || a.releaseYear || 0);
      const yb = Number(b.year || b.releaseYear || 0);
      if (ya !== yb) return (ya - yb) * factor;
      return (new Date(a.modifiedAt || 0).getTime() - new Date(b.modifiedAt || 0).getTime()) * factor;
    }
    return (
      (new Date(a.addedAt || a.modifiedAt || 0).getTime() -
        new Date(b.addedAt || b.modifiedAt || 0).getTime()) *
      factor
    );
  });
}

export function TheaterWorkspace() {
  const searchParams = useSearchParams();
  const {
    playTrack,
    playAlbum,
    openArtistDetails,
    openDownloadTrack,
    openDownloadAlbum,
  } = usePlayer();

  // Navigation & URL Sync
  const [activeTab, setActiveTabState] = useState<TheaterTab>(() => {
    const p = searchParams.get('tab') as TheaterTab | null;
    if (p && VALID_TABS.includes(p)) return p;
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(ACTIVE_TAB_KEY) as TheaterTab | null;
      if (saved && VALID_TABS.includes(saved)) return saved;
    }
    return 'movie';
  });

  const [musicSubTab, setMusicSubTab] = useState<MusicSubTab>(() => {
    const s = searchParams.get('subtab') as MusicSubTab | null;
    return s && ['albums', 'artists', 'tracks', 'playlists'].includes(s) ? s : 'albums';
  });
  const [audiobookSubTab, setAudiobookSubTab] = useState<AudiobookSubTab>(() => {
    const s = searchParams.get('subtab') as AudiobookSubTab | null;
    return s && ['books', 'bedside', 'authors', 'finished'].includes(s) ? s : 'books';
  });
  const [photosSubTab, setPhotosSubTab] = useState<PhotosSubTab>(() => {
    const s = searchParams.get('subtab') as PhotosSubTab | null;
    return s && ['photos', 'albums', 'people', 'places'].includes(s) ? s : 'photos';
  });

  const [codecFilter, setCodecFilter] = useState<CodecFilter>(() => {
    const c = searchParams.get('codec') as CodecFilter | null;
    return c && ['all', 'lossless', 'flac', 'm4a', 'mp3', 'opus'].includes(c) ? c : 'all';
  });

  const [searchQuery, setSearchQuery] = useState(
    () => searchParams.get('search') || searchParams.get('q') || searchParams.get('play') || ''
  );
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery);

  // Core data states
  const [libraries, setLibraries] = useState<TheaterLibrary[]>([]);
  const [selectedLibIds, setSelectedLibIds] = useState<Record<TheaterTab, string[] | null>>({
    movie: null,
    show: null,
    live: null,
    music: null,
    audiobooks: null,
    photos: null,
  });
  const [itemsByLib, setItemsByLib] = useState<Record<string, any[]>>({});
  const [loadingItems, setLoadingItems] = useState(false);
  const [scanningPlex, setScanningPlex] = useState(false);

  // Ratings & Favorites
  const [ratingsMap, setRatingsMap] = useState<Record<string, any>>({});
  const [favoritesSet, setFavoritesSet] = useState<Set<string>>(new Set());
  const [gradingTarget, setGradingTarget] = useState<{
    itemKey: string;
    title: string;
    subtitle?: string;
    posterUrl?: string;
    mediaType: 'movie' | 'show' | 'book';
  } | null>(null);

  // Global & Online search
  const [globalSearch, setGlobalSearch] = useState<{
    inLibraries: any[];
    externalAvailable: any[];
    people: any[];
    personCreditTitles: any[];
  }>({
    inLibraries: [],
    externalAvailable: [],
    people: [],
    personCreditTitles: [],
  });
  const [personModalId, setPersonModalId] = useState<number | null>(null);
  const [onlineMusicResults, setOnlineMusicResults] = useState<any[]>([]);
  const [searchingOnline, setSearchingOnline] = useState(false);

  // Movies & Shows UI state
  const [sortBy, setSortBy] = useState<SortKey>('added');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [playingVideoState, setPlayingVideoState] = useState<{
    video: any;
    episodes?: any[];
  } | null>(null);
  const [selectedShow, setSelectedShow] = useState<any | null>(null);
  const [detailsMedia, setDetailsMedia] = useState<any | null>(null);
  const [showEpisodes, setShowEpisodes] = useState<any[]>([]);
  const [loadingShowEpisodes, setLoadingShowEpisodes] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<number | 'all'>('all');

  // Live TV & Shortlist Manager state
  const [iptvChannels, setIptvChannels] = useState<IptvChannel[]>([]);
  const [iptvShortlists, setIptvShortlists] = useState<IptvShortlist[]>([]);
  const [activeShortlistId, setActiveShortlistId] = useState<string | null>(null);
  const [loadingIptv, setLoadingIptv] = useState(false);
  const [isShortlistManagerOpen, setIsShortlistManagerOpen] = useState(false);
  const [editingShortlistId, setEditingShortlistId] = useState<string | null>(null);
  const [shortlistName, setShortlistName] = useState('');
  const [shortlistChanIds, setShortlistChanIds] = useState<string[]>([]);
  const [shortlistSearch, setShortlistSearch] = useState('');
  const [shortlistCategory, setShortlistCategory] = useState('ALL');
  const [shortlistResolution, setShortlistResolution] = useState<'ALL' | '4K' | '1080p' | '720p' | 'SD'>('ALL');
  const [shortlistView, setShortlistView] = useState<'grid' | 'list'>('grid');
  const [shortlistPage, setShortlistPage] = useState(1);
  const [shortlistEpgSearch, setShortlistEpgSearch] = useState(false);
  const [shortlistEpgMap, setShortlistEpgMap] = useState<Record<string, any[]>>({});
  const [loadingShortlistEpg, setLoadingShortlistEpg] = useState(false);
  const [savingShortlist, setSavingShortlist] = useState(false);

  // Music Studio state
  const [playlists, setPlaylists] = useState<MusicPlaylist[]>([]);
  const [playlistSuggestions, setPlaylistSuggestions] = useState<any[]>([]);
  const [musicQueueStatus, setMusicQueueStatus] = useState<{
    jobs: any[];
    activeCount: number;
    queuedCount: number;
  }>({ jobs: [], activeCount: 0, queuedCount: 0 });
  const [tracksLimit, setTracksLimit] = useState(120);
  const [selectedAlbum, setSelectedAlbum] = useState<any | null>(null);
  const [albumOfficialData, setAlbumOfficialData] = useState<{ album: any; tracks: any[] } | null>(null);
  const [loadingAlbumMeta, setLoadingAlbumMeta] = useState(false);
  const [grabFormat, setGrabFormat] = useState<'mp3' | 'flac' | 'm4a' | 'opus'>('mp3');
  const [albumFixMatchOpen, setAlbumFixMatchOpen] = useState(false);
  const [albumFixQuery, setAlbumFixQuery] = useState('');
  const [albumFixResults, setAlbumFixResults] = useState<any[]>([]);
  const [albumFixSearching, setAlbumFixSearching] = useState(false);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<{
    title: string;
    path?: string;
    folder?: string;
    ratingKey?: string;
    libraryId?: string;
    playlistId?: string;
  } | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  // Playlist modals
  const [createPlaylistOpen, setCreatePlaylistOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [addToPlaylistTrack, setAddToPlaylistTrack] = useState<any | null>(null);
  const [activePlaylist, setActivePlaylist] = useState<MusicPlaylist | null>(null);
  const [playlistInnerSearch, setPlaylistInnerSearch] = useState('');
  const [playlistRecs, setPlaylistRecs] = useState<any[]>([]);
  const [loadingPlaylistRecs, setLoadingPlaylistRecs] = useState(false);

  // Audiobooks state
  const [audiobookStudio, setAudiobookStudio] = useState<any>(null);
  const [bookGenreFilter, setBookGenreFilter] = useState('all');
  const [bookAuthorFilter, setBookAuthorFilter] = useState('all');
  const [bookSortBy, setBookSortBy] = useState<BookSortKey>('title');
  const [shelfCols, setShelfCols] = useState<number>(() => {
    if (typeof window === 'undefined') return 5;
    const n = Number(window.localStorage.getItem(BOOKSHELF_COLS_KEY));
    return Number.isFinite(n) && n >= 3 && n <= 6 ? n : 5;
  });
  const [selectedSaga, setSelectedSaga] = useState<{ name: string; author: string; books: BookEntry[] } | null>(null);
  const [selectedBookKey, setSelectedBookKey] = useState<string | null>(null);
  const [bookModalTab, setBookModalTab] = useState<'book' | 'ai'>('book');
  const [bookAiSubTab, setBookAiSubTab] = useState<'text' | 'scenes' | 'art' | 'voice'>('text');
  const [bookEnrichment, setBookEnrichment] = useState<any>(null);
  const [bookSynopsisExpanded, setBookSynopsisExpanded] = useState(false);
  const [bookChapterSearch, setBookChapterSearch] = useState('');
  const [editingBookMeta, setEditingBookMeta] = useState(false);
  const [bookMetaDraft, setBookMetaDraft] = useState({
    title: '',
    author: '',
    narrator: '',
    publishedYear: '',
    genre: '',
    synopsis: '',
  });
  const [bookActionBusy, setBookActionBusy] = useState<string | null>(null);
  const [authorDialogName, setAuthorDialogName] = useState<string | null>(null);
  const [transcriptModalBook, setTranscriptModalBook] = useState<{
    book: BookEntry;
    chapterIdx: number | null;
  } | null>(null);
  const [cleanerOpen, setCleanerOpen] = useState(false);
  const [voiceDraft, setVoiceDraft] = useState<{ enabled: boolean; styles: string[]; persons: string[] }>({
    enabled: false,
    styles: ['warm'],
    persons: ['original'],
  });

  // Photos / Immich Studio state
  const [immichOverview, setImmichOverview] = useState<any>(null);
  const [immichPhotos, setImmichPhotos] = useState<any[]>([]);
  const [immichDrill, setImmichDrill] = useState<{ title: string; items: any[] } | null>(null);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [immichError, setImmichError] = useState<string | null>(null);
  const [lightboxState, setLightboxState] = useState<{ items: any[]; index: number } | null>(null);
  const [lightboxMetaOpen, setLightboxMetaOpen] = useState(true);

  const initialAutoHandledRef = useRef({ artist: false, play: false });

  // Sync URL cleanly
  const syncUrlParams = useCallback(
    (nextTab: TheaterTab, nextSub?: string, nextCodec?: CodecFilter) => {
      if (typeof window === 'undefined') return;
      const url = new URL(window.location.href);
      url.searchParams.set('tab', nextTab);
      if (nextSub) url.searchParams.set('subtab', nextSub);
      else url.searchParams.delete('subtab');
      if (nextTab === 'music' && nextCodec && nextCodec !== 'all') {
        url.searchParams.set('codec', nextCodec);
      } else {
        url.searchParams.delete('codec');
      }
      window.history.replaceState({}, '', url.toString());
    },
    []
  );

  const setActiveTab = useCallback(
    (next: TheaterTab) => {
      setActiveTabState(next);
      try {
        window.localStorage.setItem(ACTIVE_TAB_KEY, next);
      } catch {}
      const sub =
        next === 'music'
          ? musicSubTab
          : next === 'audiobooks'
          ? audiobookSubTab
          : next === 'photos'
          ? photosSubTab
          : undefined;
      syncUrlParams(next, sub, codecFilter);
    },
    [musicSubTab, audiobookSubTab, photosSubTab, codecFilter, syncUrlParams]
  );

  // Debounce search query (300ms)
  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(id);
  }, [searchQuery]);

  // Sync URL searchParams changes (e.g. clicking left nested sidebar links)
  useEffect(() => {
    const t = searchParams.get('tab') as TheaterTab | null;
    if (t && VALID_TABS.includes(t)) {
      setActiveTabState(t);
      try {
        window.localStorage.setItem(ACTIVE_TAB_KEY, t);
      } catch {}
    }
    const sub = searchParams.get('subtab');
    if (sub) {
      if (['albums', 'artists', 'tracks', 'playlists'].includes(sub)) setMusicSubTab(sub as MusicSubTab);
      if (['books', 'bedside', 'authors', 'finished'].includes(sub)) setAudiobookSubTab(sub as AudiobookSubTab);
      if (['photos', 'albums', 'people', 'places'].includes(sub)) setPhotosSubTab(sub as PhotosSubTab);
    }
    const c = searchParams.get('codec') as CodecFilter | null;
    if (c && ['all', 'lossless', 'flac', 'm4a', 'mp3', 'opus'].includes(c)) setCodecFilter(c);
  }, [searchParams]);

  // Listen to popstate for browser Back/Forward
  useEffect(() => {
    const onPop = () => {
      const sp = new URLSearchParams(window.location.search);
      const t = sp.get('tab') as TheaterTab | null;
      if (t && VALID_TABS.includes(t)) setActiveTabState(t);
      const sub = sp.get('subtab');
      if (sub) {
        if (['albums', 'artists', 'tracks', 'playlists'].includes(sub)) setMusicSubTab(sub as MusicSubTab);
        if (['books', 'bedside', 'authors', 'finished'].includes(sub)) setAudiobookSubTab(sub as AudiobookSubTab);
        if (['photos', 'albums', 'people', 'places'].includes(sub)) setPhotosSubTab(sub as PhotosSubTab);
      }
      const c = sp.get('codec') as CodecFilter | null;
      if (c && ['all', 'lossless', 'flac', 'm4a', 'mp3', 'opus'].includes(c)) setCodecFilter(c);
      const q = sp.get('search') || sp.get('q') || '';
      if (q) setSearchQuery(q);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Load Libraries (cached in localStorage + live fetch)
  const fetchLibraries = useCallback(async () => {
    try {
      const res = await fetch('/api/theater/libraries');
      const data = await res.json().catch(() => ({} as any));
      const list: TheaterLibrary[] = Array.isArray(data?.libraries) ? data.libraries : [];
      setLibraries(list);
      try {
        window.localStorage.setItem(LIBRARIES_CACHE_KEY, JSON.stringify(list));
      } catch {}
    } catch {}
  }, []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LIBRARIES_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setLibraries(parsed);
      }
    } catch {}
    void fetchLibraries();

    const onUpdated = () => {
      setItemsByLib({});
      void fetchLibraries();
    };
    window.addEventListener('theater-libraries-updated', onUpdated);
    return () => window.removeEventListener('theater-libraries-updated', onUpdated);
  }, [fetchLibraries]);

  // Load Ratings & Favorites once
  const fetchRatings = useCallback(async () => {
    try {
      const res = await fetch('/api/theater/ratings');
      const data = await res.json().catch(() => ({} as any));
      if (data?.ratings && typeof data.ratings === 'object') {
        if (Array.isArray(data.ratings)) {
          const map: Record<string, any> = {};
          for (const r of data.ratings) {
            if (r?.itemKey) map[r.itemKey] = r;
          }
          setRatingsMap(map);
        } else {
          setRatingsMap(data.ratings);
        }
      }
      if (Array.isArray(data?.favorites)) {
        setFavoritesSet(new Set(data.favorites));
      }
    } catch {}
  }, []);

  useEffect(() => {
    void fetchRatings();
  }, [fetchRatings]);

  // Tab Libraries & Explicit Multi-Library Selection (Fixes "None" bug!)
  const tabLibraries = useMemo(
    () => libraries.filter((l) => libraryMatchesTab(l, activeTab)),
    [libraries, activeTab]
  );

  const activeSelectedLibIds = useMemo(() => {
    const explicit = selectedLibIds[activeTab];
    if (explicit === null) return tabLibraries.map((l) => l.id);
    const validIds = new Set(tabLibraries.map((l) => l.id));
    return explicit.filter((id) => validIds.has(id));
  }, [selectedLibIds, activeTab, tabLibraries]);

  const toggleLibraryFilter = useCallback(
    (libId: string | 'ALL') => {
      setSelectedLibIds((prev) => {
        if (libId === 'ALL') return { ...prev, [activeTab]: null };
        const allIds = tabLibraries.map((l) => l.id);
        const current = prev[activeTab];
        if (current === null) {
          // Clicking a single pill from "All" isolates that library cleanly
          return { ...prev, [activeTab]: [libId] };
        }
        const exists = current.includes(libId);
        const next = exists ? current.filter((id) => id !== libId) : [...current, libId];
        if (next.length === allIds.length) return { ...prev, [activeTab]: null };
        // Keep explicit array even if empty ([]) so "None" never silently reverts to "All"!
        return { ...prev, [activeTab]: next };
      });
    },
    [activeTab, tabLibraries]
  );

  // Fetch Library Items for movie / show / music / audiobooks
  const loadTabItems = useCallback(
    async (forceRefresh = false) => {
      if (activeTab === 'live' || activeTab === 'photos') return;
      const targets = tabLibraries.filter((l) => activeSelectedLibIds.includes(l.id));
      if (targets.length === 0) return;

      const toFetch = forceRefresh
        ? targets
        : targets.filter((l) => itemsByLib[l.id] === undefined);
      if (toFetch.length === 0) return;

      setLoadingItems(true);
      try {
        const results = await Promise.all(
          toFetch.map(async (lib) => {
            try {
              const res = await fetch(
                `/api/theater/items?libraryId=${encodeURIComponent(lib.id)}${forceRefresh ? '&refresh=true' : ''}`
              );
              const data = await res.json().catch(() => ({} as any));
              return { id: lib.id, items: Array.isArray(data?.items) ? data.items : [] };
            } catch {
              return { id: lib.id, items: [] as any[] };
            }
          })
        );
        setItemsByLib((prev) => {
          const next = { ...prev };
          for (const r of results) next[r.id] = r.items;
          return next;
        });
      } finally {
        setLoadingItems(false);
      }
    },
    [activeTab, tabLibraries, activeSelectedLibIds, itemsByLib]
  );

  useEffect(() => {
    void loadTabItems(false);
  }, [activeTab, activeSelectedLibIds.join(','), tabLibraries.length]);

  const activeItems = useMemo(() => {
    const out: any[] = [];
    for (const id of activeSelectedLibIds) {
      const list = itemsByLib[id];
      if (Array.isArray(list)) out.push(...list);
    }
    return out;
  }, [activeSelectedLibIds, itemsByLib]);

  // Global + Online Music Search (300ms debounced)
  useEffect(() => {
    if (!debouncedSearch) {
      setGlobalSearch({ inLibraries: [], externalAvailable: [], people: [], personCreditTitles: [] });
      setOnlineMusicResults([]);
      return;
    }
    const controller = new AbortController();
    setSearchingOnline(true);

    const tasks: Promise<void>[] = [
      fetch(`/api/search/global?q=${encodeURIComponent(debouncedSearch)}`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : ({} as any)))
        .then((d) => {
          setGlobalSearch({
            inLibraries: Array.isArray(d?.inLibraries) ? d.inLibraries : [],
            externalAvailable: Array.isArray(d?.externalAvailable) ? d.externalAvailable : [],
            people: Array.isArray(d?.people) ? d.people : [],
            personCreditTitles: Array.isArray(d?.personCreditTitles) ? d.personCreditTitles : [],
          });
        })
        .catch(() => {}),
    ];

    if (activeTab === 'music') {
      tasks.push(
        fetch(`/api/theater/music/online?q=${encodeURIComponent(debouncedSearch)}`, {
          signal: controller.signal,
        })
          .then((r) => (r.ok ? r.json() : ({} as any)))
          .then((d) => setOnlineMusicResults(Array.isArray(d?.results) ? d.results : []))
          .catch(() => {})
      );
    }

    Promise.all(tasks).finally(() => {
      if (!controller.signal.aborted) setSearchingOnline(false);
    });

    return () => controller.abort();
  }, [debouncedSearch, activeTab]);

  // Handle ?artist= and ?play=&autoplay=true URL parameters once
  useEffect(() => {
    const artistParam = searchParams.get('artist');
    if (artistParam && !initialAutoHandledRef.current.artist) {
      initialAutoHandledRef.current.artist = true;
      openArtistDetails(artistParam);
    }
  }, [searchParams, openArtistDetails]);

  useEffect(() => {
    const playParam = searchParams.get('play');
    const autoplay = searchParams.get('autoplay') === 'true';
    if (!playParam || !autoplay || initialAutoHandledRef.current.play || activeItems.length === 0) return;

    const match = activeItems.find(
      (it) =>
        it.id === playParam ||
        smartMatchScore(playParam, it.title, it.name, it.album, it.artist) >= 1600
    );
    if (match) {
      initialAutoHandledRef.current.play = true;
      if (match.category === 'video' || activeTab === 'movie' || activeTab === 'show') {
        if (!match.isSeries && match.streamUrl) setPlayingVideoState({ video: match });
      } else {
        playTrack(match as MediaItem);
      }
    }
  }, [searchParams, activeItems, activeTab, playTrack]);

  // Music Playlists (ONLY when on music) + Listener
  const fetchPlaylists = useCallback(async () => {
    try {
      const [pRes, sRes] = await Promise.all([
        fetch('/api/theater/music/playlists'),
        fetch('/api/theater/music/playlists/suggest'),
      ]);
      const pData = await pRes.json().catch(() => ({} as any));
      const sData = await sRes.json().catch(() => ({} as any));
      setPlaylists(Array.isArray(pData?.playlists) ? pData.playlists : []);
      setPlaylistSuggestions(Array.isArray(sData?.suggestions) ? sData.suggestions : []);
    } catch {}
  }, []);

  useEffect(() => {
    if (activeTab === 'music') {
      void fetchPlaylists();
    }
  }, [activeTab, fetchPlaylists]);

  useEffect(() => {
    const handler = () => {
      if (activeTab === 'music') void fetchPlaylists();
    };
    window.addEventListener('schedulearr:playlists-updated', handler);
    return () => window.removeEventListener('schedulearr:playlists-updated', handler);
  }, [activeTab, fetchPlaylists]);

  // Music Download Queue polling: 3s ONLY when on music OR active jobs > 0, paused when hidden!
  const musicQueuePending = musicQueueStatus.activeCount + musicQueueStatus.queuedCount;
  const fetchMusicQueue = useCallback(async () => {
    try {
      const res = await fetch('/api/theater/music/queue');
      const data = await res.json().catch(() => ({} as any));
      setMusicQueueStatus({
        jobs: Array.isArray(data?.jobs) ? data.jobs : [],
        activeCount: Number(data?.activeCount || 0),
        queuedCount: Number(data?.queuedCount || 0),
      });
    } catch {}
  }, []);

  useEffect(() => {
    if (activeTab !== 'music' && musicQueuePending === 0) return;
    void fetchMusicQueue();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void fetchMusicQueue();
    }, 3000);
    return () => clearInterval(id);
  }, [activeTab, musicQueuePending, fetchMusicQueue]);

  // Audiobook Studio polling: 6s ONLY when on audiobooks AND visible!
  const fetchAudiobookStudio = useCallback(async () => {
    try {
      const res = await fetch('/api/theater/audiobooks/studio');
      const data = await res.json().catch(() => ({} as any));
      if (data?.success !== false) setAudiobookStudio(data);
    } catch {}
  }, []);

  useEffect(() => {
    if (activeTab !== 'audiobooks') return;
    void fetchAudiobookStudio();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void fetchAudiobookStudio();
    }, 6000);
    return () => clearInterval(id);
  }, [activeTab, fetchAudiobookStudio]);

  // Live TV IPTV loader
  const fetchLiveTvData = useCallback(async () => {
    const liveLibs = libraries.filter((l) => libraryMatchesTab(l, 'live'));
    const targets = liveLibs.filter((l) =>
      selectedLibIds.live === null ? true : selectedLibIds.live.includes(l.id)
    );
    if (targets.length === 0) {
      setIptvChannels([]);
      setIptvShortlists([]);
      return;
    }
    setLoadingIptv(true);
    try {
      const results = await Promise.all(
        targets.map(async (lib) => {
          const [chRes, slRes] = await Promise.all([
            fetch(`/api/theater/iptv?libraryId=${encodeURIComponent(lib.id)}`).catch(() => null),
            fetch(`/api/theater/iptv/shortlists?libraryId=${encodeURIComponent(lib.id)}`).catch(() => null),
          ]);
          const chData = chRes && chRes.ok ? await chRes.json().catch(() => ({} as any)) : ({} as any);
          const slData = slRes && slRes.ok ? await slRes.json().catch(() => ({} as any)) : ({} as any);
          const chans = (Array.isArray(chData?.channels) ? chData.channels : []).map((c: any) => ({
            ...c,
            libraryId: lib.id,
            libraryName: lib.name,
          }));
          const lists = (Array.isArray(slData?.shortlists) ? slData.shortlists : []).map((s: any) => ({
            ...s,
            libraryId: lib.id,
          }));
          return { chans, lists };
        })
      );
      setIptvChannels(results.flatMap((r) => r.chans));
      setIptvShortlists(results.flatMap((r) => r.lists));
    } finally {
      setLoadingIptv(false);
    }
  }, [libraries, selectedLibIds.live]);

  useEffect(() => {
    if (activeTab === 'live') void fetchLiveTvData();
  }, [activeTab, fetchLiveTvData]);

  // Photos / Immich Studio loader
  const fetchPhotosStudio = useCallback(async (force = false) => {
    setLoadingPhotos(true);
    setImmichError(null);
    try {
      const [ovRes, recRes] = await Promise.all([
        fetch(`/api/theater/photos/immich/studio?action=overview${force ? '&force=true' : ''}`),
        fetch(`/api/theater/photos/immich/studio?action=photos&take=120`),
      ]);
      const ov = await ovRes.json().catch(() => ({} as any));
      if (!ovRes.ok || ov?.error) {
        setImmichError(ov?.error || 'Immich unavailable');
        setImmichOverview(null);
        setImmichPhotos([]);
        return;
      }
      setImmichOverview(ov);
      const rec = recRes.ok ? await recRes.json().catch(() => ({} as any)) : ({} as any);
      setImmichPhotos(Array.isArray(rec?.items) ? rec.items : []);
    } catch {
      setImmichError('Immich unavailable');
    } finally {
      setLoadingPhotos(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'photos' && !immichOverview && !immichError) {
      void fetchPhotosStudio(false);
    }
  }, [activeTab, immichOverview, immichError, fetchPhotosStudio]);

  // Ratings & Favorites Actions
  const handleToggleFavorite = useCallback(async (itemKey: string) => {
    setFavoritesSet((prev) => {
      const next = new Set(prev);
      if (next.has(itemKey)) next.delete(itemKey);
      else next.add(itemKey);
      return next;
    });
    try {
      const res = await fetch('/api/theater/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_favorite', itemKey }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (Array.isArray(data?.favorites)) setFavoritesSet(new Set(data.favorites));
    } catch {
      toast.error('Failed to update favorite');
    }
  }, []);

  const handleSaveRating = useCallback(async (rating: any) => {
    try {
      const res = await fetch('/api/theater/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save_rating', rating }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (data?.ratings) {
        if (Array.isArray(data.ratings)) {
          const map: Record<string, any> = {};
          for (const r of data.ratings) if (r?.itemKey) map[r.itemKey] = r;
          setRatingsMap(map);
        } else {
          setRatingsMap(data.ratings);
        }
      }
      toast.success('Grade saved');
    } catch {
      toast.error('Failed to save grade');
    }
  }, []);

  const handleDeleteRating = useCallback(async (itemKey: string) => {
    try {
      const res = await fetch('/api/theater/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_rating', itemKey }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (data?.ratings) {
        if (Array.isArray(data.ratings)) {
          const map: Record<string, any> = {};
          for (const r of data.ratings) if (r?.itemKey) map[r.itemKey] = r;
          setRatingsMap(map);
        } else {
          setRatingsMap(data.ratings);
        }
      }
      toast.success('Grade removed');
    } catch {
      toast.error('Failed to remove grade');
    }
  }, []);

  // Plex Scan & Reload View Actions
  const handleReloadView = useCallback(() => {
    if (activeTab === 'live') void fetchLiveTvData();
    else if (activeTab === 'photos') {
      setImmichDrill(null);
      void fetchPhotosStudio(true);
    } else {
      void loadTabItems(true);
      if (activeTab === 'audiobooks') void fetchAudiobookStudio();
      if (activeTab === 'music') void fetchPlaylists();
    }
    toast.info('Refreshing');
  }, [activeTab, fetchLiveTvData, fetchPhotosStudio, loadTabItems, fetchAudiobookStudio, fetchPlaylists]);

  const handlePlexScan = useCallback(
    async (all: boolean) => {
      setScanningPlex(true);
      try {
        const primaryLibId = activeSelectedLibIds[0];
        const res = await fetch('/api/plex/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(all ? { all: true } : { libraryId: primaryLibId }),
        });
        const data = await res.json().catch(() => ({} as any));
        if (!res.ok) throw new Error(data?.error || 'Scan failed');
        toast.success(all ? 'Plex scanning all libraries' : 'Plex scanning active library');
        setTimeout(() => void loadTabItems(true), 1500);
      } catch (e: any) {
        toast.error(e?.message || 'Plex scan failed');
      } finally {
        setScanningPlex(false);
      }
    },
    [activeSelectedLibIds, loadTabItems]
  );

  const personCreditMovieTitles = useMemo(() => {
    const map = new Map<string, any>();
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    for (const c of globalSearch.personCreditTitles || []) {
      if (c?.type === 'movie' && c.title) {
        const k = norm(String(c.title));
        if (k && !map.has(k)) map.set(k, c);
      }
    }
    return map;
  }, [globalSearch.personCreditTitles]);

  const personCreditShowTitles = useMemo(() => {
    const map = new Map<string, any>();
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    for (const c of globalSearch.personCreditTitles || []) {
      if (c?.type === 'series' && c.title) {
        const k = norm(String(c.title));
        if (k && !map.has(k)) map.set(k, c);
      }
    }
    return map;
  }, [globalSearch.personCreditTitles]);

  // ── TAB 1: MOVIES DATA ──
  const filteredMovies = useMemo(() => {
    if (activeTab !== 'movie') return [];
    let list = activeItems.filter((it) => it.category === 'video' || !it.category);
    if (debouncedSearch) {
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      list = list
        .map((m) => {
          const direct = smartMatchScore(
            debouncedSearch,
            m.title,
            m.name,
            m.folder,
            String(m.year || m.releaseYear || ''),
            ...(Array.isArray(m.actors) ? m.actors : []),
            ...(Array.isArray(m.directors) ? m.directors : []),
            ...(Array.isArray(m.genres) ? m.genres : []),
            m.studio
          );
          const creditHit =
            personCreditMovieTitles.get(norm(String(m.title || ''))) ||
            personCreditMovieTitles.get(norm(String(m.name || '')));
          const itemYear = parseInt(String(m.year || m.releaseYear || ''), 10);
          const creditYear = parseInt(String(creditHit?.year || ''), 10);
          const yearMatches =
            !Number.isFinite(itemYear) ||
            !Number.isFinite(creditYear) ||
            Math.abs(itemYear - creditYear) <= 1;
          const score = Math.max(direct, creditHit && yearMatches ? 85 : 0);
          return { m, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.m);
      return list;
    }
    return sortMediaList(list, sortBy, sortDir);
  }, [activeTab, activeItems, debouncedSearch, sortBy, sortDir, personCreditMovieTitles]);

  const externalMovieHits = useMemo(() => {
    if (!debouncedSearch || activeTab !== 'movie') return [];
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const localTitles = new Set(filteredMovies.map((m) => norm(String(m.title || m.name || ''))));
    return globalSearch.externalAvailable.filter(
      (e) => e.type === 'movie' && !localTitles.has(norm(String(e.title || '')))
    );
  }, [debouncedSearch, activeTab, globalSearch.externalAvailable, filteredMovies]);

  // ── TAB 2: SHOWS DATA ──
  const groupedShows = useMemo(() => {
    if (activeTab !== 'show') return [];
    const map = new Map<string, any>();

    for (const item of activeItems) {
      if (item.isSeries) {
        const key = item.ratingKey || item.id || item.title;
        map.set(key, {
          ...item,
          showKey: `show:${key}`,
          title: item.seriesTitle || item.showTitle || item.title,
          episodes: [],
        });
      } else {
        const info = parseEpisodeInfo(item);
        const key = info.seriesTitle.toLowerCase();
        const existing = map.get(key);
        const enrichedEp = {
          ...item,
          seriesTitle: info.seriesTitle,
          seasonNumber: info.seasonNumber,
          episodeNumber: info.episodeNumber,
        };
        if (existing) {
          existing.episodes.push(enrichedEp);
          existing.sizeBytes = (existing.sizeBytes || 0) + (item.sizeBytes || 0);
          existing.episodeCount = existing.episodes.length;
          if (!existing.posterUrl && item.posterUrl) existing.posterUrl = item.posterUrl;
          if (new Date(item.addedAt || 0) > new Date(existing.addedAt || 0)) {
            existing.addedAt = item.addedAt;
          }
        } else {
          map.set(key, {
            id: `show-${key}`,
            showKey: `show:${key}`,
            title: info.seriesTitle,
            posterUrl: item.posterUrl,
            sizeBytes: item.sizeBytes || 0,
            addedAt: item.addedAt || item.modifiedAt,
            modifiedAt: item.modifiedAt,
            year: item.year || item.releaseYear,
            isSeries: false,
            episodeCount: 1,
            episodes: [enrichedEp],
            libraryId: item.libraryId,
          });
        }
      }
    }

    let list = Array.from(map.values()).map((show) => {
      if (show.episodes?.length > 1) {
        show.episodes.sort(
          (a: any, b: any) =>
            (a.seasonNumber || 1) - (b.seasonNumber || 1) ||
            (a.episodeNumber || 1) - (b.episodeNumber || 1)
        );
      }
      const seasons = new Set((show.episodes || []).map((e: any) => e.seasonNumber || 1));
      return {
        ...show,
        seasonCount: show.seasonCount || seasons.size || 1,
      };
    });

    if (debouncedSearch) {
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      list = list
        .map((s) => {
          const direct = smartMatchScore(
            debouncedSearch,
            s.title,
            s.name,
            ...(Array.isArray(s.actors) ? s.actors : []),
            ...(Array.isArray(s.directors) ? s.directors : []),
            ...(Array.isArray(s.genres) ? s.genres : []),
            s.studio
          );
          const creditHit =
            personCreditShowTitles.get(norm(String(s.title || ''))) ||
            personCreditShowTitles.get(norm(String(s.name || '')));
          const score = Math.max(direct, creditHit ? 85 : 0);
          return { s, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.s);
      return list;
    }
    return sortMediaList(list, sortBy, sortDir);
  }, [activeTab, activeItems, debouncedSearch, sortBy, sortDir, personCreditShowTitles]);

  const externalShowHits = useMemo(() => {
    if (!debouncedSearch || activeTab !== 'show') return [];
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const localTitles = new Set(groupedShows.map((s) => norm(String(s.title || s.name || ''))));
    return globalSearch.externalAvailable.filter(
      (e) => (e.type === 'series' || e.type === 'tv') && !localTitles.has(norm(String(e.title || '')))
    );
  }, [debouncedSearch, activeTab, globalSearch.externalAvailable, groupedShows]);

  const openShowDetail = useCallback(async (show: any) => {
    setSelectedShow(show);
    setSelectedSeason('all');
    if (show.episodes && show.episodes.length > 0) {
      setShowEpisodes(show.episodes);
      return;
    }
    if (show.ratingKey) {
      setShowEpisodes([]);
      setLoadingShowEpisodes(true);
      try {
        const res = await fetch(
          `/api/theater/items?showRatingKey=${encodeURIComponent(show.ratingKey)}`
        );
        const data = await res.json().catch(() => ({} as any));
        const eps = (Array.isArray(data?.episodes) ? data.episodes : []).sort(
          (a: any, b: any) =>
            (a.seasonNumber || 1) - (b.seasonNumber || 1) ||
            (a.episodeNumber || 1) - (b.episodeNumber || 1)
        );
        setShowEpisodes(eps);
      } catch {
        setShowEpisodes([]);
      } finally {
        setLoadingShowEpisodes(false);
      }
    } else {
      setShowEpisodes([]);
    }
  }, []);

  const showSeasons = useMemo(() => {
    const set = new Set<number>();
    for (const ep of showEpisodes) set.add(Number(ep.seasonNumber ?? 1));
    return Array.from(set).sort((a, b) => a - b);
  }, [showEpisodes]);

  const visibleShowEpisodes = useMemo(() => {
    if (selectedSeason === 'all') return showEpisodes;
    return showEpisodes.filter((ep) => Number(ep.seasonNumber ?? 1) === selectedSeason);
  }, [showEpisodes, selectedSeason]);

  // ── TAB 3: LIVE TV SHORTLIST MANAGER COMPUTED ──
  const shortlistCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of iptvChannels) {
      const g = c.group || 'General';
      counts.set(g, (counts.get(g) || 0) + 1);
    }
    return [
      { value: 'ALL', label: `All (${iptvChannels.length})` },
      ...Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({ value: name, label: `${name} (${count})` })),
    ];
  }, [iptvChannels]);

  // Fetch EPG batch when EPG "Now Playing" search is enabled in Shortlist Manager
  useEffect(() => {
    if (!isShortlistManagerOpen || !shortlistEpgSearch || iptvChannels.length === 0) return;
    const libId = activeSelectedLibIds[0] || iptvChannels[0]?.libraryId;
    if (!libId) return;

    const tvgIds = Array.from(
      new Set(
        iptvChannels
          .filter((c) => c.tvgId && (shortlistCategory === 'ALL' || c.group === shortlistCategory))
          .map((c) => c.tvgId!)
      )
    ).slice(0, 250);
    if (tvgIds.length === 0) return;

    setLoadingShortlistEpg(true);
    const nowIso = new Date().toISOString();
    const plus2h = new Date(Date.now() + 2 * 3600 * 1000).toISOString();
    fetch(
      `/api/theater/iptv/epg?libraryId=${encodeURIComponent(libId)}&tvgIds=${encodeURIComponent(
        tvgIds.join(',')
      )}&startTime=${encodeURIComponent(nowIso)}&endTime=${encodeURIComponent(plus2h)}`
    )
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => {
        if (d?.epg && typeof d.epg === 'object') setShortlistEpgMap(d.epg);
      })
      .catch(() => {})
      .finally(() => setLoadingShortlistEpg(false));
  }, [isShortlistManagerOpen, shortlistEpgSearch, shortlistCategory, iptvChannels, activeSelectedLibIds]);

  const filteredShortlistChannels = useMemo(() => {
    let list = iptvChannels;
    if (shortlistCategory !== 'ALL') {
      list = list.filter((c) => (c.group || 'General') === shortlistCategory);
    }
    if (shortlistResolution !== 'ALL') {
      list = list.filter((c) => getChannelResolution(c) === shortlistResolution);
    }
    const q = shortlistSearch.trim();
    if (q) {
      // OR comma-separated terms
      const terms = q
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      list = list.filter((c) => {
        const epgProgs = shortlistEpgSearch && c.tvgId ? shortlistEpgMap[c.tvgId] || [] : [];
        const epgText = epgProgs.map((p: any) => `${p.title || ''} ${p.description || ''}`).join(' ');
        return terms.some(
          (term) => smartMatchScore(term, c.name, c.cleanName, c.group, epgText) > 0
        );
      });
    }
    return list;
  }, [
    iptvChannels,
    shortlistCategory,
    shortlistResolution,
    shortlistSearch,
    shortlistEpgSearch,
    shortlistEpgMap,
  ]);

  useEffect(() => {
    setShortlistPage(1);
  }, [shortlistCategory, shortlistResolution, shortlistSearch, shortlistEpgSearch]);

  const SHORTLIST_PAGE_SIZE = 48;
  const shortlistTotalPages = Math.max(1, Math.ceil(filteredShortlistChannels.length / SHORTLIST_PAGE_SIZE));
  const pagedShortlistChannels = useMemo(() => {
    const start = (shortlistPage - 1) * SHORTLIST_PAGE_SIZE;
    return filteredShortlistChannels.slice(start, start + SHORTLIST_PAGE_SIZE);
  }, [filteredShortlistChannels, shortlistPage]);

  const channelById = useMemo(() => {
    const m = new Map<string, IptvChannel>();
    for (const c of iptvChannels) m.set(c.id, c);
    return m;
  }, [iptvChannels]);

  const handleSaveShortlist = useCallback(async () => {
    const name = shortlistName.trim();
    const libId = activeSelectedLibIds[0] || iptvChannels[0]?.libraryId;
    if (!name || !libId) {
      toast.warning('Enter shortlist name');
      return;
    }
    setSavingShortlist(true);
    try {
      const res = await fetch('/api/theater/iptv/shortlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingShortlistId || undefined,
          libraryId: libId,
          name,
          channelIds: shortlistChanIds,
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) throw new Error(data?.error || 'Save failed');
      toast.success('Shortlist saved');
      await fetchLiveTvData();
      if (data?.id) setActiveShortlistId(data.id);
      setIsShortlistManagerOpen(false);
    } catch (e: any) {
      toast.error(e?.message || 'Save failed');
    } finally {
      setSavingShortlist(false);
    }
  }, [shortlistName, activeSelectedLibIds, iptvChannels, editingShortlistId, shortlistChanIds, fetchLiveTvData]);

  const handleDeleteShortlist = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/theater/iptv/shortlists?id=${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (!res.ok) throw new Error();
        toast.success('Shortlist deleted');
        if (activeShortlistId === id) setActiveShortlistId(null);
        if (editingShortlistId === id) {
          setEditingShortlistId(null);
          setShortlistName('');
          setShortlistChanIds([]);
        }
        await fetchLiveTvData();
      } catch {
        toast.error('Delete failed');
      }
    },
    [activeShortlistId, editingShortlistId, fetchLiveTvData]
  );

  // ── TAB 4: MUSIC DATA & HANDLERS ──
  const musicTracks = useMemo(() => {
    if (activeTab !== 'music') return [];
    let list = activeItems.filter((it) => matchesCodecFilter(it.extension, codecFilter));
    if (debouncedSearch) {
      list = list
        .map((t) => ({
          t,
          score: smartMatchScore(debouncedSearch, t.title, t.name, t.artist, t.album),
        }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.t);
    }
    return list;
  }, [activeTab, activeItems, codecFilter, debouncedSearch]);

  const musicAlbums = useMemo(() => {
    const map = new Map<string, any>();
    for (const trk of musicTracks) {
      const artist = trk.artist || 'Unknown Artist';
      const album = trk.album || trk.folder || 'Singles';
      const key = `${artist.toLowerCase()}:::${album.toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.tracks.push(trk);
        if (!existing.posterUrl && trk.posterUrl) existing.posterUrl = trk.posterUrl;
      } else {
        map.set(key, {
          key,
          title: album,
          artist,
          posterUrl:
            trk.posterUrl ||
            `/api/theater/music/cover?artist=${encodeURIComponent(artist)}&album=${encodeURIComponent(album)}`,
          year: trk.releaseYear || trk.year,
          extension: trk.extension,
          libraryId: trk.libraryId,
          folderPath: trk.path ? trk.path.replace(/[\\/][^\\/]+$/, '') : undefined,
          tracks: [trk],
        });
      }
    }
    return Array.from(map.values())
      .map((alb) => {
        alb.tracks.sort(
          (a: any, b: any) =>
            (a.discNumber || 1) - (b.discNumber || 1) ||
            (a.trackNumber || 999) - (b.trackNumber || 999) ||
            String(a.title || '').localeCompare(String(b.title || ''))
        );
        return alb;
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [musicTracks]);

  const musicArtists = useMemo(() => {
    const map = new Map<string, { name: string; albums: Set<string>; tracks: any[]; avatarUrl: string }>();
    for (const trk of musicTracks) {
      const name = (trk.artist || 'Unknown Artist').trim();
      const key = name.toLowerCase();
      const ex = map.get(key);
      if (ex) {
        ex.tracks.push(trk);
        if (trk.album) ex.albums.add(trk.album);
      } else {
        const s = new Set<string>();
        if (trk.album) s.add(trk.album);
        map.set(key, {
          name,
          albums: s,
          tracks: [trk],
          avatarUrl: `/api/theater/music/cover?artist=${encodeURIComponent(name)}`,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [musicTracks]);

  const downloadingTrackKeys = useMemo(() => {
    const set = new Set<string>();
    for (const j of musicQueueStatus.jobs) {
      if (j.status === 'queued' || j.status === 'downloading') {
        set.add(`${String(j.artist || '').toLowerCase()}:::${String(j.title || '').toLowerCase()}`);
      }
    }
    return set;
  }, [musicQueueStatus.jobs]);

  const openAlbumDetail = useCallback(async (alb: any) => {
    setSelectedAlbum(alb);
    setAlbumOfficialData(null);
    setAlbumFixMatchOpen(false);
    setAlbumFixQuery(`${alb.artist || ''} ${alb.title || ''}`.trim());
    setAlbumFixResults([]);
    setLoadingAlbumMeta(true);
    try {
      const res = await fetch(
        `/api/theater/music/album?artist=${encodeURIComponent(alb.artist || '')}&album=${encodeURIComponent(
          alb.title || ''
        )}`
      );
      const data = await res.json().catch(() => ({} as any));
      if (data?.album || (Array.isArray(data?.tracks) && data.tracks.length > 0)) {
        setAlbumOfficialData({
          album: data.album || null,
          tracks: Array.isArray(data.tracks) ? data.tracks : [],
        });
      }
    } catch {
      setAlbumOfficialData(null);
    } finally {
      setLoadingAlbumMeta(false);
    }
  }, []);

  // Merge official album tracks with local tracks using findMatchingLocalTrack
  const mergedAlbumTracks = useMemo(() => {
    if (!selectedAlbum) return [];
    const localTracks: any[] = selectedAlbum.tracks || [];
    const officialTracks: any[] = albumOfficialData?.tracks || [];
    if (officialTracks.length === 0) {
      return localTracks.map((t, i) => ({
        ...t,
        trackNumber: t.trackNumber || i + 1,
        isLocal: true,
      }));
    }

    const matchedKeys = new Set<string>();
    const merged: any[] = officialTracks.map((ot, i) => {
      const localMatch = findMatchingLocalTrack(ot, localTracks, matchedKeys, selectedAlbum.artist);
      if (localMatch) {
        const k = localMatch.id || localMatch.path || localMatch.name || '';
        if (k) matchedKeys.add(k);
        return {
          ...ot,
          ...localMatch,
          trackNumber: ot.trackNumber || localMatch.trackNumber || i + 1,
          isLocal: true,
        };
      }
      return {
        ...ot,
        trackNumber: ot.trackNumber || i + 1,
        isLocal: Boolean(ot.isLocal),
      };
    });

    // Append any extra local tracks not matched in official list
    for (const lt of localTracks) {
      const k = lt.id || lt.path || lt.name || '';
      if (!k || !matchedKeys.has(k)) {
        merged.push({ ...lt, isLocal: true });
      }
    }
    return merged;
  }, [selectedAlbum, albumOfficialData]);

  const handleQueueMissingTracks = useCallback(
    async (tracksToQueue: any[]) => {
      if (tracksToQueue.length === 0) {
        toast.info('All tracks already local');
        return;
      }
      try {
        const items = tracksToQueue.map((t) => ({
          title: t.title || t.name,
          artist: t.artist || selectedAlbum?.artist || 'Artist',
          album: t.album || selectedAlbum?.title || 'Album',
          format: grabFormat,
          coverUrl: t.posterUrl || albumOfficialData?.album?.coverUrl || selectedAlbum?.posterUrl,
          youtubeId: t.youtubeId || t.ytId,
          streamUrl: t.streamUrl,
          libraryId: selectedAlbum?.libraryId || activeSelectedLibIds[0],
        }));
        const res = await fetch('/api/theater/music/queue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items }),
        });
        const data = await res.json().catch(() => ({} as any));
        if (!res.ok) throw new Error(data?.error || 'Queue failed');
        toast.success(`Queued ${items.length} track(s)`);
        void fetchMusicQueue();
      } catch (e: any) {
        toast.error(e?.message || 'Queue failed');
      }
    },
    [grabFormat, selectedAlbum, albumOfficialData, activeSelectedLibIds, fetchMusicQueue]
  );

  const handleAlbumFixSearch = useCallback(async () => {
    const q = albumFixQuery.trim();
    if (!q) return;
    setAlbumFixSearching(true);
    try {
      const res = await fetch(
        `/api/theater/music/online?q=${encodeURIComponent(q)}&entity=album`
      );
      const data = await res.json().catch(() => ({} as any));
      const raw = Array.isArray(data?.results) ? data.results : [];
      // Deduplicate by album + artist
      const seen = new Set<string>();
      const unique: any[] = [];
      for (const item of raw) {
        const albName = item.album || item.title;
        const artName = item.artist || '';
        const k = `${artName.toLowerCase()}:::${albName.toLowerCase()}`;
        if (!seen.has(k)) {
          seen.add(k);
          unique.push({ ...item, albumTitle: albName });
        }
      }
      setAlbumFixResults(unique.slice(0, 10));
    } catch {
      setAlbumFixResults([]);
    } finally {
      setAlbumFixSearching(false);
    }
  }, [albumFixQuery]);

  const handleApplyAlbumFix = useCallback(async (cand: any) => {
    setLoadingAlbumMeta(true);
    setAlbumFixMatchOpen(false);
    try {
      const params = new URLSearchParams();
      if (cand.collectionId) params.set('id', String(cand.collectionId));
      else {
        params.set('artist', cand.artist || '');
        params.set('album', cand.albumTitle || cand.album || cand.title || '');
      }
      const res = await fetch(`/api/theater/music/album?${params.toString()}`);
      const data = await res.json().catch(() => ({} as any));
      setAlbumOfficialData({
        album: data?.album || null,
        tracks: Array.isArray(data?.tracks) ? data.tracks : [],
      });
      toast.success('Album match updated');
    } catch {
      toast.error('Match failed');
    } finally {
      setLoadingAlbumMeta(false);
    }
  }, []);

  // Confirm Delete Execution (Album / Track / Playlist)
  const handleConfirmDelete = useCallback(async () => {
    if (!confirmDeleteTarget) return;
    setDeletingBusy(true);
    try {
      if (confirmDeleteTarget.playlistId) {
        const res = await fetch(
          `/api/theater/music/playlists?id=${encodeURIComponent(confirmDeleteTarget.playlistId)}`,
          { method: 'DELETE' }
        );
        if (!res.ok) throw new Error('Delete failed');
        toast.success('Playlist deleted');
        if (activePlaylist?.id === confirmDeleteTarget.playlistId) setActivePlaylist(null);
        await fetchPlaylists();
        window.dispatchEvent(new Event('schedulearr:playlists-updated'));
      } else {
        const params = new URLSearchParams();
        if (confirmDeleteTarget.path) params.set('path', confirmDeleteTarget.path);
        if (confirmDeleteTarget.folder) params.set('folder', confirmDeleteTarget.folder);
        if (confirmDeleteTarget.ratingKey) params.set('ratingKey', confirmDeleteTarget.ratingKey);
        if (confirmDeleteTarget.libraryId) params.set('libraryId', confirmDeleteTarget.libraryId);
        const res = await fetch(`/api/theater/items?${params.toString()}`, { method: 'DELETE' });
        const data = await res.json().catch(() => ({} as any));
        if (!res.ok) throw new Error(data?.error || 'Delete failed');
        toast.success('Deleted');
        if (confirmDeleteTarget.folder) setSelectedAlbum(null);
        await loadTabItems(true);
      }
      setConfirmDeleteTarget(null);
    } catch (e: any) {
      toast.error(e?.message || 'Delete failed');
    } finally {
      setDeletingBusy(false);
    }
  }, [confirmDeleteTarget, activePlaylist, fetchPlaylists, loadTabItems]);

  // Playlist CRUD
  const handleCreatePlaylist = useCallback(async () => {
    const name = newPlaylistName.trim();
    if (!name) return;
    try {
      const res = await fetch('/api/theater/music/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          libraryId: activeSelectedLibIds[0] || 'global',
          items: addToPlaylistTrack ? [addToPlaylistTrack] : [],
          coverUrl: addToPlaylistTrack?.posterUrl,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success('Playlist created');
      setNewPlaylistName('');
      setCreatePlaylistOpen(false);
      setAddToPlaylistTrack(null);
      await fetchPlaylists();
      window.dispatchEvent(new Event('schedulearr:playlists-updated'));
    } catch {
      toast.error('Failed to create playlist');
    }
  }, [newPlaylistName, activeSelectedLibIds, addToPlaylistTrack, fetchPlaylists]);

  const handleUpdatePlaylistItems = useCallback(
    async (pl: MusicPlaylist, nextItems: any[], toastMsg?: string) => {
      try {
        const res = await fetch('/api/theater/music/playlists', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: pl.id,
            name: pl.name,
            items: nextItems,
            coverUrl: pl.cover_url || nextItems[0]?.posterUrl,
          }),
        });
        if (!res.ok) throw new Error();
        const updated = { ...pl, items: nextItems };
        setPlaylists((prev) => prev.map((p) => (p.id === pl.id ? updated : p)));
        if (activePlaylist?.id === pl.id) setActivePlaylist(updated);
        if (toastMsg) toast.success(toastMsg);
        window.dispatchEvent(new Event('schedulearr:playlists-updated'));
      } catch {
        toast.error('Failed to update playlist');
      }
    },
    [activePlaylist]
  );

  const openPlaylistDetail = useCallback(async (pl: MusicPlaylist) => {
    setActivePlaylist(pl);
    setPlaylistInnerSearch('');
    setPlaylistRecs([]);
    if ((pl.items || []).length > 0) {
      setLoadingPlaylistRecs(true);
      try {
        const res = await fetch('/api/theater/music/playlists/recommendations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playlistId: pl.id, items: pl.items }),
        });
        const data = await res.json().catch(() => ({} as any));
        setPlaylistRecs(Array.isArray(data?.recommendations) ? data.recommendations : []);
      } catch {
        setPlaylistRecs([]);
      } finally {
        setLoadingPlaylistRecs(false);
      }
    }
  }, []);

  // ── TAB 5: AUDIOBOOKS DATA & HANDLERS ──
  const allBooks: BookEntry[] = useMemo(() => {
    if (activeTab !== 'audiobooks') return [];
    const studioBooksList: any[] = Array.isArray(audiobookStudio?.books) ? audiobookStudio.books : [];
    const studioChaptersList: any[] = Array.isArray(audiobookStudio?.chapters)
      ? audiobookStudio.chapters
      : [];
    const colMetaMap: Record<string, any> = audiobookStudio?.collectionsState?.bookMetadata || {};

    const groups = new Map<string, { rawTitle: string; rawAuthor: string; folder?: string; chapters: any[] }>();
    for (const item of activeItems) {
      const rawAlbum = item.album || item.folder || item.title || 'Audiobook';
      const rawAuthor = item.artist || 'Unknown Author';
      const parsed = parseBookMeta(rawAlbum, item.folder, item.path);
      const canon = canonicalizeAuthor(rawAuthor);
      const key = `${canon.author.toLowerCase()}:::${parsed.cleanTitle.toLowerCase()}`;
      const existing = groups.get(key);
      if (existing) {
        existing.chapters.push(item);
      } else {
        groups.set(key, {
          rawTitle: rawAlbum,
          rawAuthor,
          folder: item.folder,
          chapters: [item],
        });
      }
    }

    const result: BookEntry[] = [];
    for (const [, grp] of groups) {
      grp.chapters.sort(
        (a, b) =>
          (a.trackNumber || a.index || 9999) - (b.trackNumber || b.index || 9999) ||
          String(a.title || a.name || '').localeCompare(String(b.title || b.name || ''))
      );
      const first = grp.chapters[0];
      const parsed = parseBookMeta(grp.rawTitle, grp.folder, first?.path);
      const canon = canonicalizeAuthor(grp.rawAuthor);
      const defaultKey = `${canon.author.toLowerCase()} - ${parsed.cleanTitle.toLowerCase()}`;

      // Match studio metadata
      const studioMeta = studioBooksList.find(
        (sb) =>
          sb.book_key === defaultKey ||
          (sb.title && sb.title.toLowerCase() === parsed.cleanTitle.toLowerCase()) ||
          (sb.title && sb.title.toLowerCase() === grp.rawTitle.toLowerCase())
      );
      const bookKey = studioMeta?.book_key || defaultKey;
      const colEnrich = colMetaMap[bookKey] || colMetaMap[defaultKey];

      const studioChapters = studioChaptersList.filter((sc) => sc.book_key === bookKey);
      const title = studioMeta?.title || colEnrich?.cleanTitle || parsed.cleanTitle;
      const author = studioMeta?.canonical_author || studioMeta?.author || canon.author;
      const collection =
        colEnrich?.collectionName !== undefined
          ? colEnrich.collectionName || null
          : parsed.collection;
      const bookNumber = colEnrich?.bookNumber ?? parsed.bookNumber;
      const releaseYear =
        studioMeta?.published_year ||
        colEnrich?.releaseYear ||
        (parsed.releaseYear ? String(parsed.releaseYear) : null) ||
        first?.releaseYear ||
        null;
      const genre = studioMeta?.genre || inferBookGenre(title, author, collection);
      const coverUrl =
        studioMeta?.use_custom_cover && studioMeta?.custom_cover_url
          ? studioMeta.custom_cover_url
          : studioMeta?.thumb || first?.posterUrl || '';

      result.push({
        bookKey,
        rawTitle: grp.rawTitle,
        title,
        author,
        translator: studioMeta?.translator || first?.translator || canon.translator,
        narrator: studioMeta?.narrator || first?.narrator || canon.narrator,
        genre,
        releaseYear,
        collection,
        bookNumber,
        coverUrl,
        chapters: grp.chapters,
        studioMeta,
        studioChapters,
        onBedside: Boolean(studioMeta?.on_bedside_table),
        isFinished: studioMeta?.reading_status === 'finished',
        progressPercent: Number(studioMeta?.progress_percent || 0),
        addedAt: first?.addedAt || first?.modifiedAt || '',
      });
    }

    return result;
  }, [activeTab, activeItems, audiobookStudio]);

  const bookGenres = useMemo(() => {
    const s = new Set<string>();
    for (const b of allBooks) if (b.genre) s.add(b.genre);
    return [{ value: 'all', label: 'All Genres' }, ...Array.from(s).sort().map((g) => ({ value: g, label: g }))];
  }, [allBooks]);

  const bookAuthorsList = useMemo(() => {
    const counts = new Map<string, { name: string; count: number; cover: string }>();
    for (const b of allBooks) {
      const ex = counts.get(b.author);
      if (ex) ex.count++;
      else counts.set(b.author, { name: b.author, count: 1, cover: b.coverUrl });
    }
    return Array.from(counts.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [allBooks]);

  const bookAuthorOptions = useMemo(
    () => [
      { value: 'all', label: 'All Authors' },
      ...bookAuthorsList.map((a) => ({ value: a.name, label: `${a.name} (${a.count})` })),
    ],
    [bookAuthorsList]
  );

  const filteredBooks = useMemo(() => {
    let list = allBooks;
    if (audiobookSubTab === 'bedside') list = list.filter((b) => b.onBedside);
    if (audiobookSubTab === 'finished') list = list.filter((b) => b.isFinished);
    if (bookGenreFilter !== 'all') list = list.filter((b) => b.genre === bookGenreFilter);
    if (bookAuthorFilter !== 'all') list = list.filter((b) => b.author === bookAuthorFilter);
    if (debouncedSearch) {
      list = list.filter(
        (b) => smartMatchScore(debouncedSearch, b.title, b.author, b.collection, b.genre) > 0
      );
    }
    return [...list].sort((a, b) => {
      if (bookSortBy === 'author') return a.author.localeCompare(b.author) || a.title.localeCompare(b.title);
      if (bookSortBy === 'year') return Number(b.releaseYear || 0) - Number(a.releaseYear || 0);
      if (bookSortBy === 'recent') {
        return new Date(b.addedAt || 0).getTime() - new Date(a.addedAt || 0).getTime();
      }
      return a.title.localeCompare(b.title);
    });
  }, [allBooks, audiobookSubTab, bookGenreFilter, bookAuthorFilter, debouncedSearch, bookSortBy]);

  // Group sagas cleanly on 'books' subtab (unless searching)
  const shelfEntries = useMemo(() => {
    if (audiobookSubTab !== 'books' || debouncedSearch) {
      return filteredBooks.map((book) => ({ kind: 'book' as const, book }));
    }
    const ungrouped = new Set<string>(audiobookStudio?.collectionsState?.ungroupedBookKeys || []);
    const sagaGroups = new Map<string, BookEntry[]>();
    const standalone: BookEntry[] = [];

    for (const b of filteredBooks) {
      if (b.collection && !ungrouped.has(b.bookKey)) {
        const arr = sagaGroups.get(b.collection) || [];
        arr.push(b);
        sagaGroups.set(b.collection, arr);
      } else {
        standalone.push(b);
      }
    }

    const entries: Array<
      | { kind: 'book'; book: BookEntry }
      | { kind: 'saga'; name: string; author: string; books: BookEntry[] }
    > = [];

    for (const [name, books] of sagaGroups) {
      if (books.length >= 2) {
        books.sort((a, b) => (a.bookNumber ?? 999) - (b.bookNumber ?? 999) || a.title.localeCompare(b.title));
        entries.push({ kind: 'saga', name, author: books[0].author, books });
      } else {
        standalone.push(...books);
      }
    }
    for (const book of standalone) entries.push({ kind: 'book', book });
    return entries;
  }, [filteredBooks, audiobookSubTab, debouncedSearch, audiobookStudio]);

  const selectedBook = useMemo(
    () => (selectedBookKey ? allBooks.find((b) => b.bookKey === selectedBookKey) || null : null),
    [selectedBookKey, allBooks]
  );

  // Sync voiceDraft & metadata draft when opening a book
  useEffect(() => {
    setBookSynopsisExpanded(false);
    setBookChapterSearch('');
    if (!selectedBook) {
      setBookEnrichment(null);
      setEditingBookMeta(false);
      return;
    }
    setBookMetaDraft({
      title: selectedBook.title,
      author: selectedBook.author,
      narrator: selectedBook.narrator || '',
      publishedYear: selectedBook.releaseYear || '',
      genre: selectedBook.genre || '',
      synopsis: selectedBook.studioMeta?.summary || '',
    });
    setVoiceDraft({
      enabled: Boolean(selectedBook.studioMeta?.enhance_audio_enabled),
      styles:
        Array.isArray(selectedBook.studioMeta?.active_personas) &&
        selectedBook.studioMeta.active_personas.length > 0
          ? selectedBook.studioMeta.active_personas
          : ['warm'],
      persons:
        Array.isArray(selectedBook.studioMeta?.active_timbres) &&
        selectedBook.studioMeta.active_timbres.length > 0
          ? selectedBook.studioMeta.active_timbres
          : ['original'],
    });

    fetch(
      `/api/theater/audiobooks?title=${encodeURIComponent(selectedBook.title)}&author=${encodeURIComponent(
        selectedBook.author
      )}&bookKey=${encodeURIComponent(selectedBook.bookKey)}`
    )
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => {
        if (d?.book) {
          setBookEnrichment(d.book);
          if (!selectedBook.studioMeta?.summary && d.book.description) {
            setBookMetaDraft((prev) => ({ ...prev, synopsis: prev.synopsis || d.book.description }));
          }
        }
      })
      .catch(() => {});
  }, [selectedBook?.bookKey]);

  const buildAudiobookQueue = useCallback((book: BookEntry): MediaItem[] => {
    return book.chapters.map((ch: any, idx: number) => {
      const studioCh = book.studioChapters?.find(
        (sc: any) => sc.chapter_key === ch.ratingKey || sc.chapter_index === idx + 1
      );
      const chapterKey = studioCh?.chapter_key || ch.ratingKey || `${book.bookKey}::ch${idx + 1}`;
      return {
        ...ch,
        id: ch.id || chapterKey,
        title: ch.title || ch.name || `Chapter ${idx + 1}`,
        artist: book.author,
        album: book.title,
        posterUrl: book.coverUrl || ch.posterUrl,
        isAudiobook: true,
        bookKey: book.bookKey,
        chapterKey,
        bookTitle: book.title,
        chapterIndex: idx,
        chaptersCount: book.chapters.length,
        narrator: book.narrator || undefined,
      };
    });
  }, []);

  const handlePlayBook = useCallback(
    (book: BookEntry, chapterIdx = 0) => {
      const tracks = buildAudiobookQueue(book);
      if (tracks.length === 0) return;
      playAlbum(tracks, chapterIdx);
      // Mark as ongoing on bedside table
      fetch('/api/theater/audiobooks/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_reading_state',
          bookKey: book.bookKey,
          title: book.title,
          author: book.author,
          thumb: book.coverUrl,
          readingStatus: 'ongoing',
          onBedsideTable: true,
        }),
      })
        .then(() => void fetchAudiobookStudio())
        .catch(() => {});
    },
    [buildAudiobookQueue, playAlbum, fetchAudiobookStudio]
  );

  const handleBookReadingState = useCallback(
    async (book: BookEntry, patch: { onBedsideTable?: boolean; readingStatus?: 'unstarted' | 'ongoing' | 'finished' }) => {
      try {
        const res = await fetch('/api/theater/audiobooks/studio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_reading_state',
            bookKey: book.bookKey,
            title: book.title,
            author: book.author,
            thumb: book.coverUrl,
            ...patch,
          }),
        });
        if (!res.ok) throw new Error();
        await fetchAudiobookStudio();
        toast.success('Updated');
      } catch {
        toast.error('Update failed');
      }
    },
    [fetchAudiobookStudio]
  );

  const handleStudioAction = useCallback(
    async (busyKey: string, payload: Record<string, any>, successMsg?: string) => {
      setBookActionBusy(busyKey);
      try {
        const res = await fetch('/api/theater/audiobooks/studio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({} as any));
        if (!res.ok || data?.success === false) {
          throw new Error(data?.error || 'Action failed');
        }
        await fetchAudiobookStudio();
        if (successMsg) toast.success(successMsg);
      } catch (e: any) {
        toast.error(e?.message || 'Action failed');
      } finally {
        setBookActionBusy(null);
      }
    },
    [fetchAudiobookStudio]
  );

  const resolveChapterStudioMeta = useCallback((book: BookEntry, ch: any, idx: number) => {
    const chKey = ch.ratingKey || `${book.bookKey}::ch${idx + 1}`;
    return (
      book.studioChapters?.find(
        (sc: any) =>
          sc.chapter_key === chKey ||
          (ch.path && sc.file_path === ch.path) ||
          sc.chapter_index === idx + 1
      ) || null
    );
  }, []);

  // ── TAB 6: PHOTOS DRILLDOWN & LIGHTBOX ──
  const openImmichDrill = useCallback(async (title: string, query: string) => {
    setLoadingPhotos(true);
    try {
      const res = await fetch(`/api/theater/photos/immich/studio?${query}`);
      const data = await res.json().catch(() => ({} as any));
      setImmichDrill({ title, items: Array.isArray(data?.items) ? data.items : [] });
    } catch {
      toast.error('Failed to load collection');
    } finally {
      setLoadingPhotos(false);
    }
  }, []);

  // Lightbox keyboard navigation
  useEffect(() => {
    if (!lightboxState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxState(null);
      else if (e.key === 'ArrowLeft') {
        setLightboxState((prev) =>
          prev ? { ...prev, index: (prev.index - 1 + prev.items.length) % prev.items.length } : null
        );
      } else if (e.key === 'ArrowRight') {
        setLightboxState((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.items.length } : null
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxState]);

  const shelfGridClass =
    shelfCols === 3
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
      : shelfCols === 4
      ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
      : shelfCols === 6
      ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
      : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5';

  const primaryLiveLibId = activeSelectedLibIds[0] || tabLibraries[0]?.id || '';
  const activeLightboxItem = lightboxState ? lightboxState.items[lightboxState.index] : null;

  const theaterFilterCount =
    (selectedLibIds[activeTab] !== null ? 1 : 0) +
    (activeTab === 'music' && codecFilter !== 'all' ? 1 : 0) +
    (activeTab === 'audiobooks' && (bookGenreFilter !== 'all' || bookAuthorFilter !== 'all' || bookSortBy !== 'title')
      ? 1
      : 0);

  return (
    <div className="space-y-5 min-w-0">
      {/* ── Top Minimal PageHeader ── */}
      <PageHeader
        title="Theater"
        subtitle={THEATER_TAB_LABELS[activeTab]}
        actions={
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 w-full sm:w-auto justify-end min-w-0">
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search"
              title="Search libraries and online catalogs"
              className="flex-1 min-w-[120px] sm:flex-none sm:w-52 lg:w-64"
            />

            {(tabLibraries.length > 1 || activeTab === 'movie' || activeTab === 'show' || activeTab === 'music' || activeTab === 'audiobooks') && (
              <Popover
                align="right"
                widthClass="w-80"
                trigger={({ open, toggle }) => (
                  <IconButton
                    size="sm"
                    variant="ghost"
                    icon={<SlidersHorizontal />}
                    title="Filters, Libraries & View"
                    active={open || theaterFilterCount > 0}
                    badge={theaterFilterCount > 0 ? theaterFilterCount : undefined}
                    badgeTone="accent"
                    onClick={toggle}
                  />
                )}
              >
                {tabLibraries.length > 1 && (
                  <MenuSection label="Libraries">
                    <div className="flex flex-wrap gap-1.5">
                      <TextButton
                        size="sm"
                        active={selectedLibIds[activeTab] === null}
                        onClick={() => toggleLibraryFilter('ALL')}
                      >
                        All
                      </TextButton>
                      {tabLibraries.map((lib) => {
                        const isSelected =
                          selectedLibIds[activeTab] === null ||
                          (selectedLibIds[activeTab] || []).includes(lib.id);
                        return (
                          <TextButton
                            key={lib.id}
                            size="sm"
                            active={isSelected && selectedLibIds[activeTab] !== null}
                            onClick={() => toggleLibraryFilter(lib.id)}
                          >
                            {lib.name}
                          </TextButton>
                        );
                      })}
                    </div>
                  </MenuSection>
                )}

                {(activeTab === 'movie' || activeTab === 'show') && (
                  <>
                    <MenuSection label="Sort">
                      <div className="flex items-center gap-2">
                        <Select
                          value={sortBy}
                          onChange={(v) => setSortBy(v as SortKey)}
                          title="Sort"
                          options={[
                            { value: 'added', label: 'Added' },
                            { value: 'title', label: 'Title' },
                            { value: 'size', label: 'Size' },
                            { value: 'date', label: 'Date' },
                          ]}
                          className="flex-1"
                        />
                        <IconButton
                          size="sm"
                          icon={sortDir === 'asc' ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
                          title={sortDir === 'asc' ? 'Ascending order' : 'Descending order'}
                          onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                        />
                      </div>
                    </MenuSection>

                    <MenuSection label="View">
                      <div className="grid grid-cols-2 gap-1.5">
                        <TextButton size="sm" active={viewMode === 'grid'} onClick={() => setViewMode('grid')}>
                          Grid
                        </TextButton>
                        <TextButton size="sm" active={viewMode === 'list'} onClick={() => setViewMode('list')}>
                          List
                        </TextButton>
                      </div>
                    </MenuSection>
                  </>
                )}

                {activeTab === 'music' && (
                  <MenuSection label="Codec">
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['all', 'lossless', 'flac', 'm4a', 'mp3', 'opus'] as CodecFilter[]).map((c) => (
                        <TextButton
                          key={c}
                          size="sm"
                          active={codecFilter === c}
                          onClick={() => {
                            setCodecFilter(c);
                            syncUrlParams('music', musicSubTab, c);
                          }}
                        >
                          {c === 'all' ? 'All' : c === 'lossless' ? 'Lossless' : c.toUpperCase()}
                        </TextButton>
                      ))}
                    </div>
                  </MenuSection>
                )}

                {activeTab === 'audiobooks' && (
                  <>
                    <MenuSection label="Filters">
                      <div className="space-y-2.5">
                        <Select
                          label="Genre"
                          value={bookGenreFilter}
                          onChange={setBookGenreFilter}
                          options={bookGenres}
                        />
                        <Select
                          label="Author"
                          value={bookAuthorFilter}
                          onChange={setBookAuthorFilter}
                          options={bookAuthorOptions}
                        />
                        <Select
                          label="Sort"
                          value={bookSortBy}
                          onChange={(v) => setBookSortBy(v as BookSortKey)}
                          options={[
                            { value: 'title', label: 'Title' },
                            { value: 'year', label: 'Year' },
                            { value: 'author', label: 'Author' },
                            { value: 'recent', label: 'Recent' },
                          ]}
                        />
                      </div>
                    </MenuSection>

                    <MenuSection label={`Shelf (${shelfCols})`}>
                      <input
                        type="range"
                        min={3}
                        max={6}
                        step={1}
                        value={shelfCols}
                        aria-label="Shelf scale"
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          setShelfCols(n);
                          try {
                            window.localStorage.setItem(BOOKSHELF_COLS_KEY, String(n));
                          } catch {}
                        }}
                        className="w-full accent-[#14b8a6] cursor-pointer"
                      />
                    </MenuSection>
                  </>
                )}
              </Popover>
            )}

            {(activeTab === 'movie' || activeTab === 'show') && (
              <IconButton
                size="sm"
                variant="ghost"
                icon={viewMode === 'grid' ? <List /> : <LayoutGrid />}
                title={viewMode === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
                onClick={() => setViewMode((v) => (v === 'grid' ? 'list' : 'grid'))}
              />
            )}

            <Popover
              align="right"
              widthClass="w-60"
              trigger={({ open, toggle }) => (
                <IconButton
                  size="sm"
                  variant="ghost"
                  icon={<RefreshCw />}
                  title="Sync & Library Scans"
                  active={open}
                  loading={loadingItems || loadingPhotos || loadingIptv || scanningPlex}
                  onClick={toggle}
                />
              )}
            >
              <MenuSection label="Sync">
                <div className="flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (activeTab === 'photos') {
                        setImmichDrill(null);
                        void fetchPhotosStudio(true);
                      } else {
                        handleReloadView();
                      }
                    }}
                    className="w-full flex items-center gap-2.5 h-10 px-3 rounded-lg text-sm font-medium text-[#d6dde8] hover:bg-white/[0.06] hover:text-white cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4 text-[#14b8a6]" />
                    <span>Reload</span>
                  </button>
                  <button
                    type="button"
                    disabled={activeTab === 'live' || activeTab === 'photos' || activeSelectedLibIds.length === 0 || scanningPlex}
                    onClick={() => void handlePlexScan(false)}
                    className="w-full flex items-center gap-2.5 h-10 px-3 rounded-lg text-sm font-medium text-[#d6dde8] hover:bg-white/[0.06] hover:text-white disabled:opacity-40 cursor-pointer"
                  >
                    <Radar className="w-4 h-4 text-[#9aa6b8]" />
                    <span>Scan Active</span>
                  </button>
                  <button
                    type="button"
                    disabled={scanningPlex}
                    onClick={() => void handlePlexScan(true)}
                    className="w-full flex items-center gap-2.5 h-10 px-3 rounded-lg text-sm font-medium text-[#d6dde8] hover:bg-white/[0.06] hover:text-white disabled:opacity-40 cursor-pointer"
                  >
                    <ScanSearch className="w-4 h-4 text-[#9aa6b8]" />
                    <span>Scan All</span>
                  </button>
                </div>
              </MenuSection>

              {(activeTab === 'audiobooks' || activeTab === 'photos') && (
                <MenuSection label="Tools">
                  <div className="flex flex-col gap-1">
                    {activeTab === 'audiobooks' && (
                      <>
                        <Link
                          href="/discover?tab=audiobooks"
                          className="w-full flex items-center gap-2.5 h-10 px-3 rounded-lg text-sm font-medium text-[#d6dde8] hover:bg-white/[0.06] hover:text-white"
                        >
                          <Wand2 className="w-4 h-4 text-[#14b8a6]" />
                          <span>Studio</span>
                        </Link>
                        <Link
                          href="/tasks"
                          className="w-full flex items-center gap-2.5 h-10 px-3 rounded-lg text-sm font-medium text-[#d6dde8] hover:bg-white/[0.06] hover:text-white"
                        >
                          <Activity className={cn('w-4 h-4', audiobookStudio?.status?.isRunning ? 'text-[#14b8a6] animate-pulse' : 'text-[#9aa6b8]')} />
                          <span>Tasks</span>
                        </Link>
                      </>
                    )}
                    {activeTab === 'photos' && (
                      <Link
                        href="/settings?subtopic=instances&addType=immich"
                        className="w-full flex items-center gap-2.5 h-10 px-3 rounded-lg text-sm font-medium text-[#d6dde8] hover:bg-white/[0.06] hover:text-white"
                      >
                        <Settings className="w-4 h-4 text-[#9aa6b8]" />
                        <span>Settings</span>
                      </Link>
                    )}
                  </div>
                </MenuSection>
              )}
            </Popover>
          </div>
        }
      />

      {/* ═══════════════════════════════════════════════════════════
          TAB 1: MOVIES
         ═══════════════════════════════════════════════════════════ */}
      {activeTab === 'movie' && (
        <div className="space-y-5">
          {debouncedSearch && globalSearch.people.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="text-base font-semibold text-white">People</span>
                <Badge tone="neutral">{globalSearch.people.length}</Badge>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {globalSearch.people.map((person) => (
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

          {filteredMovies.length === 0 ? (
            !debouncedSearch || (!searchingOnline && globalSearch.people.length === 0 && externalMovieHits.length === 0) ? (
              <EmptyState
                icon={<Film />}
                title={activeSelectedLibIds.length === 0 && tabLibraries.length > 0 ? 'None' : 'Movies'}
                action={
                  tabLibraries.length === 0 ? (
                    <Link
                      href="/discover?tab=libraries"
                      className="inline-flex items-center justify-center h-11 px-5 rounded-xl bg-[#14b8a6] text-[#071312] font-semibold text-base hover:bg-[#2dd4bf]"
                    >
                      Libraries
                    </Link>
                  ) : undefined
                }
              />
            ) : null
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {filteredMovies.map((movie) => {
                const key = `movie:${movie.ratingKey || movie.id || movie.title}`;
                const fav = favoritesSet.has(key);
                const grade = ratingsMap[key];
                return (
                  <div
                    key={movie.id || movie.path}
                    className="group rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden flex flex-col transition-colors"
                  >
                    <div
                      onClick={() => setPlayingVideoState({ video: movie })}
                      className="relative aspect-[2/3] w-full cursor-pointer overflow-hidden bg-[#0d1016]"
                    >
                      <MediaThumb
                        src={movie.posterUrl}
                        alt={movie.title}
                        fallback={<Film />}
                        className="w-full h-full"
                      />
                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <div className="w-14 h-14 rounded-full bg-[#14b8a6] text-[#071312] flex items-center justify-center shadow-lg">
                          <Play className="w-7 h-7 fill-current ml-0.5" />
                        </div>
                      </div>
                      <div className="absolute top-2 right-2 flex items-center gap-1">
                        {grade?.overallScore !== undefined && (
                          <Badge tone="accent">{grade.overallScore}</Badge>
                        )}
                      </div>
                    </div>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                      <div className="space-y-1">
                        <div className="text-base font-semibold text-white line-clamp-2 leading-snug">
                          {movie.title}
                        </div>
                        <div className="flex items-center gap-2 text-sm text-[#7f8ba0] flex-wrap">
                          {(movie.year || movie.releaseYear) && (
                            <span className="tabular-nums">{movie.year || movie.releaseYear}</span>
                          )}
                          {movie.extension && <span>{movie.extension}</span>}
                          {movie.sizeBytes > 0 && (
                            <span className="tabular-nums">{formatBytes(movie.sizeBytes)}</span>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-4 gap-1 pt-1.5 border-t border-white/[0.07]">
                        <IconButton
                          icon={<Play />}
                          title={`Play ${movie.title}`}
                          size="sm"
                          variant="primary"
                          className="!min-w-0 !px-0 w-full"
                          onClick={() => setPlayingVideoState({ video: movie })}
                        />
                        <IconButton
                          icon={<Info />}
                          title={`Details & Cast for ${movie.title}`}
                          size="sm"
                          variant="ghost"
                          className="!min-w-0 !px-0 w-full"
                          onClick={() =>
                            setDetailsMedia({
                              ...movie,
                              type: 'movie',
                              poster: movie.posterUrl,
                            })
                          }
                        />
                        <IconButton
                          icon={<Heart className={fav ? 'fill-current text-[#ef4444]' : ''} />}
                          title={fav ? 'Remove favorite' : 'Favorite'}
                          size="sm"
                          variant="ghost"
                          className="!min-w-0 !px-0 w-full"
                          onClick={() => void handleToggleFavorite(key)}
                        />
                        <IconButton
                          icon={<Star className={grade ? 'fill-current text-[#f59e0b]' : ''} />}
                          title="Grade movie"
                          size="sm"
                          variant="ghost"
                          className="!min-w-0 !px-0 w-full"
                          onClick={() =>
                            setGradingTarget({
                              itemKey: key,
                              title: movie.title,
                              subtitle: movie.year || movie.releaseYear,
                              posterUrl: movie.posterUrl,
                              mediaType: 'movie',
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredMovies.map((movie) => {
                const key = `movie:${movie.ratingKey || movie.id || movie.title}`;
                const fav = favoritesSet.has(key);
                const grade = ratingsMap[key];
                return (
                  <div
                    key={movie.id || movie.path}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-white/[0.15] transition-colors"
                  >
                    <div
                      onClick={() => setPlayingVideoState({ video: movie })}
                      className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer"
                    >
                      <MediaThumb
                        src={movie.posterUrl}
                        alt={movie.title}
                        fallback={<Film />}
                        className="w-14 h-20 rounded-xl shrink-0"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="text-base sm:text-lg font-semibold text-white truncate">
                          {movie.title}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {(movie.year || movie.releaseYear) && (
                            <Badge tone="neutral">{movie.year || movie.releaseYear}</Badge>
                          )}
                          {movie.extension && <Badge tone="neutral">{movie.extension}</Badge>}
                          {movie.sizeBytes > 0 && (
                            <Badge tone="neutral">{formatBytes(movie.sizeBytes)}</Badge>
                          )}
                          {grade?.overallScore !== undefined && (
                            <Badge tone="accent">{grade.overallScore}</Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <IconButton
                        icon={<Info />}
                        title={`Details & Cast for ${movie.title}`}
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setDetailsMedia({
                            ...movie,
                            type: 'movie',
                            poster: movie.posterUrl,
                          })
                        }
                      />
                      <IconButton
                        icon={<Heart className={fav ? 'fill-current text-[#ef4444]' : ''} />}
                        title={fav ? 'Remove favorite' : 'Favorite'}
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleToggleFavorite(key)}
                      />
                      <IconButton
                        icon={<Star className={grade ? 'fill-current text-[#f59e0b]' : ''} />}
                        title="Grade movie"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setGradingTarget({
                            itemKey: key,
                            title: movie.title,
                            subtitle: movie.year || movie.releaseYear,
                            posterUrl: movie.posterUrl,
                            mediaType: 'movie',
                          })
                        }
                      />
                      <IconButton
                        icon={<Play />}
                        title={`Play ${movie.title}`}
                        size="sm"
                        variant="primary"
                        onClick={() => setPlayingVideoState({ video: movie })}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* External Streaming Hits on Search (Never crashes VideoPlayerOverlay!) */}
          {externalMovieHits.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-white/[0.07]">
              <div className="flex items-center gap-2">
                <span className="text-lg font-semibold text-white">Online</span>
                <Badge tone="info">{externalMovieHits.length}</Badge>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {externalMovieHits.map((hit) => (
                  <div
                    key={hit.id}
                    className="group rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden flex flex-col transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setDetailsMedia({
                          ...hit,
                          type: 'movie',
                          poster: hit.posterUrl,
                          tmdbId: hit.tmdbId || hit.raw?.id,
                        })
                      }
                      className="text-left cursor-pointer"
                    >
                      <MediaThumb
                        src={hit.posterUrl}
                        alt={hit.title}
                        fallback={<Film />}
                        className="w-full aspect-[2/3]"
                      />
                    </button>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setDetailsMedia({
                              ...hit,
                              type: 'movie',
                              poster: hit.posterUrl,
                              tmdbId: hit.tmdbId || hit.raw?.id,
                            })
                          }
                          className="text-base font-semibold text-white line-clamp-2 text-left hover:text-[#5eead4] cursor-pointer"
                        >
                          {hit.title}
                        </button>
                        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                          <Badge tone="info">{hit.source || 'Online'}</Badge>
                          {hit.year && <Badge tone="neutral">{hit.year}</Badge>}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/[0.06]">
                        <IconButton
                          icon={<Info />}
                          title={`Details & Cast for ${hit.title}`}
                          size="sm"
                          variant="ghost"
                          className="!min-w-0 !px-0 w-full"
                          onClick={() =>
                            setDetailsMedia({
                              ...hit,
                              type: 'movie',
                              poster: hit.posterUrl,
                              tmdbId: hit.tmdbId || hit.raw?.id,
                            })
                          }
                        />
                        <Link
                          href={`/discover?tab=movie&q=${encodeURIComponent(hit.title || '')}`}
                          title={`Search ${hit.title} in Media`}
                          className="inline-flex items-center justify-center h-9 rounded-lg text-[#aeb8c9] hover:bg-white/[0.06] hover:text-white transition-colors"
                        >
                          <ExternalLink className="w-5 h-5" />
                        </Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════
          TAB 2: SHOWS (WORKING Grid AND List View!)
         ═══════════════════════════════════════════════════════════ */}
      {activeTab === 'show' && (
        <div className="space-y-5">
          {debouncedSearch && globalSearch.people.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="text-base font-semibold text-white">People</span>
                <Badge tone="neutral">{globalSearch.people.length}</Badge>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {globalSearch.people.map((person) => (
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

          {groupedShows.length === 0 ? (
            !debouncedSearch || (!searchingOnline && globalSearch.people.length === 0 && externalShowHits.length === 0) ? (
              <EmptyState
                icon={<Tv />}
                title={activeSelectedLibIds.length === 0 && tabLibraries.length > 0 ? 'None' : 'Shows'}
                action={
                  tabLibraries.length === 0 ? (
                    <Link
                      href="/discover?tab=libraries"
                      className="inline-flex items-center justify-center h-11 px-5 rounded-xl bg-[#14b8a6] text-[#071312] font-semibold text-base hover:bg-[#2dd4bf]"
                    >
                      Libraries
                    </Link>
                  ) : undefined
                }
              />
            ) : null
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {groupedShows.map((show) => {
                const key = show.showKey;
                const fav = favoritesSet.has(key);
                const grade = ratingsMap[key];
                return (
                  <div
                    key={show.id || key}
                    className="group rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden flex flex-col transition-colors"
                  >
                    <div
                      onClick={() => void openShowDetail(show)}
                      className="relative aspect-[2/3] w-full cursor-pointer overflow-hidden bg-[#0d1016]"
                    >
                      <MediaThumb
                        src={show.posterUrl}
                        alt={show.title}
                        fallback={<Tv />}
                        className="w-full h-full"
                      />
                      <div className="absolute top-2 left-2 flex gap-1">
                        {show.seasonCount > 0 && <Badge tone="neutral">S{show.seasonCount}</Badge>}
                      </div>
                      <div className="absolute top-2 right-2 flex gap-1">
                        {grade?.overallScore !== undefined && (
                          <Badge tone="accent">{grade.overallScore}</Badge>
                        )}
                      </div>
                    </div>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                      <div onClick={() => void openShowDetail(show)} className="cursor-pointer space-y-1">
                        <div className="text-base font-semibold text-white line-clamp-2 leading-snug">
                          {show.title}
                        </div>
                        <div className="flex items-center gap-2 text-sm text-[#7f8ba0]">
                          {show.episodeCount > 0 && (
                            <span className="tabular-nums">{show.episodeCount} ep</span>
                          )}
                          {show.year && <span className="tabular-nums">{show.year}</span>}
                        </div>
                      </div>
                      <div className="grid grid-cols-4 gap-1 pt-1.5 border-t border-white/[0.07]">
                        <IconButton
                          icon={<Clapperboard />}
                          title={`Open ${show.title}`}
                          size="sm"
                          variant="primary"
                          className="!min-w-0 !px-0 w-full"
                          onClick={() => void openShowDetail(show)}
                        />
                        <IconButton
                          icon={<Info />}
                          title={`Details & Cast for ${show.title}`}
                          size="sm"
                          variant="ghost"
                          className="!min-w-0 !px-0 w-full"
                          onClick={() =>
                            setDetailsMedia({
                              ...show,
                              type: 'series',
                              poster: show.posterUrl,
                            })
                          }
                        />
                        <IconButton
                          icon={<Heart className={fav ? 'fill-current text-[#ef4444]' : ''} />}
                          title={fav ? 'Remove favorite' : 'Favorite'}
                          size="sm"
                          variant="ghost"
                          className="!min-w-0 !px-0 w-full"
                          onClick={() => void handleToggleFavorite(key)}
                        />
                        <IconButton
                          icon={<Star className={grade ? 'fill-current text-[#f59e0b]' : ''} />}
                          title="Grade show"
                          size="sm"
                          variant="ghost"
                          className="!min-w-0 !px-0 w-full"
                          onClick={() =>
                            setGradingTarget({
                              itemKey: key,
                              title: show.title,
                              subtitle: `${show.seasonCount || 1}S · ${show.episodeCount || 0}E`,
                              posterUrl: show.posterUrl,
                              mediaType: 'show',
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2.5">
              {groupedShows.map((show) => {
                const key = show.showKey;
                const fav = favoritesSet.has(key);
                const grade = ratingsMap[key];
                return (
                  <div
                    key={show.id || key}
                    className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-white/[0.15] transition-colors"
                  >
                    <div
                      onClick={() => void openShowDetail(show)}
                      className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer"
                    >
                      <MediaThumb
                        src={show.posterUrl}
                        alt={show.title}
                        fallback={<Tv />}
                        className="w-14 h-20 rounded-xl shrink-0"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="text-base sm:text-lg font-semibold text-white truncate">
                          {show.title}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {show.seasonCount > 0 && <Badge tone="neutral">{show.seasonCount}S</Badge>}
                          {show.episodeCount > 0 && <Badge tone="neutral">{show.episodeCount}E</Badge>}
                          {show.sizeBytes > 0 && <Badge tone="neutral">{formatBytes(show.sizeBytes)}</Badge>}
                          {grade?.overallScore !== undefined && (
                            <Badge tone="accent">{grade.overallScore}</Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <IconButton
                        icon={<Info />}
                        title={`Details & Cast for ${show.title}`}
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setDetailsMedia({
                            ...show,
                            type: 'series',
                            poster: show.posterUrl,
                          })
                        }
                      />
                      <IconButton
                        icon={<Heart className={fav ? 'fill-current text-[#ef4444]' : ''} />}
                        title={fav ? 'Remove favorite' : 'Favorite'}
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleToggleFavorite(key)}
                      />
                      <IconButton
                        icon={<Star className={grade ? 'fill-current text-[#f59e0b]' : ''} />}
                        title="Grade show"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setGradingTarget({
                            itemKey: key,
                            title: show.title,
                            posterUrl: show.posterUrl,
                            mediaType: 'show',
                          })
                        }
                      />
                      <IconButton
                        icon={<Clapperboard />}
                        title={`Episodes for ${show.title}`}
                        size="sm"
                        variant="primary"
                        onClick={() => void openShowDetail(show)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {externalShowHits.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-white/[0.07]">
              <div className="flex items-center gap-2">
                <span className="text-lg font-semibold text-white">Online</span>
                <Badge tone="info">{externalShowHits.length}</Badge>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {externalShowHits.map((hit) => (
                  <div
                    key={hit.id}
                    className="group rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden flex flex-col transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setDetailsMedia({
                          ...hit,
                          type: 'series',
                          poster: hit.posterUrl,
                          tmdbId: hit.tmdbId || hit.raw?.id,
                        })
                      }
                      className="text-left cursor-pointer"
                    >
                      <MediaThumb
                        src={hit.posterUrl}
                        alt={hit.title}
                        fallback={<Tv />}
                        className="w-full aspect-[2/3]"
                      />
                    </button>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setDetailsMedia({
                              ...hit,
                              type: 'series',
                              poster: hit.posterUrl,
                              tmdbId: hit.tmdbId || hit.raw?.id,
                            })
                          }
                          className="text-base font-semibold text-white line-clamp-2 text-left hover:text-[#5eead4] cursor-pointer"
                        >
                          {hit.title}
                        </button>
                        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                          <Badge tone="info">{hit.source || 'Online'}</Badge>
                          {hit.year && <Badge tone="neutral">{hit.year}</Badge>}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/[0.06]">
                        <IconButton
                          icon={<Info />}
                          title={`Details & Cast for ${hit.title}`}
                          size="sm"
                          variant="ghost"
                          className="!min-w-0 !px-0 w-full"
                          onClick={() =>
                            setDetailsMedia({
                              ...hit,
                              type: 'series',
                              poster: hit.posterUrl,
                              tmdbId: hit.tmdbId || hit.raw?.id,
                            })
                          }
                        />
                        <Link
                          href={`/discover?tab=series&q=${encodeURIComponent(hit.title || '')}`}
                          title={`Search ${hit.title} in Media`}
                          className="inline-flex items-center justify-center h-9 rounded-lg text-[#aeb8c9] hover:bg-white/[0.06] hover:text-white transition-colors"
                        >
                          <ExternalLink className="w-5 h-5" />
                        </Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════
          TAB 3: LIVE TV
         ═══════════════════════════════════════════════════════════ */}
      {activeTab === 'live' && (
        <div className="space-y-4">
          {tabLibraries.length === 0 ? (
            <EmptyState
              icon={<Radio />}
              title="IPTV"
              action={
                <Link
                  href="/discover?tab=iptv"
                  className="inline-flex items-center justify-center h-11 px-5 rounded-xl bg-[#14b8a6] text-[#071312] font-semibold text-base hover:bg-[#2dd4bf]"
                >
                  Setup
                </Link>
              }
            />
          ) : (
            <LiveTvPlayer
              libraryId={primaryLiveLibId}
              channels={iptvChannels}
              shortlists={iptvShortlists}
              activeShortlistId={activeShortlistId}
              onSelectShortlist={setActiveShortlistId}
              onOpenShortlistManager={() => {
                setEditingShortlistId(null);
                setShortlistName('');
                setShortlistChanIds([]);
                setIsShortlistManagerOpen(true);
              }}
              onRefreshChannels={() => void fetchLiveTvData()}
            />
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════
          TAB 4: MUSIC
         ═══════════════════════════════════════════════════════════ */}
      {activeTab === 'music' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.06]">
            <IconTabs
              activeId={musicSubTab}
              onChange={(id) => {
                const next = id as MusicSubTab;
                setMusicSubTab(next);
                syncUrlParams('music', next, codecFilter);
              }}
              items={[
                { id: 'albums', icon: <Disc3 />, title: 'Albums', badge: musicAlbums.length },
                { id: 'artists', icon: <Users />, title: 'Artists', badge: musicArtists.length },
                { id: 'tracks', icon: <ListMusic />, title: 'Tracks', badge: musicTracks.length },
                { id: 'playlists', icon: <FolderHeart />, title: 'Playlists', badge: playlists.length },
              ]}
            />
            {codecFilter !== 'all' && (
              <span className="text-xs font-mono text-[#5eead4] uppercase">{codecFilter}</span>
            )}
          </div>

          {/* Music Subtab: ALBUMS */}
          {musicSubTab === 'albums' && (
            musicAlbums.length === 0 ? (
              <EmptyState icon={<Disc3 />} title="Albums" />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                {musicAlbums.map((alb) => (
                  <div
                    key={alb.key}
                    className="group rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden flex flex-col transition-colors"
                  >
                    <div
                      onClick={() => void openAlbumDetail(alb)}
                      className="relative aspect-square w-full cursor-pointer overflow-hidden bg-[#0d1016]"
                    >
                      <MediaThumb
                        src={alb.posterUrl}
                        alt={alb.title}
                        fallback={<Disc3 />}
                        className="w-full h-full"
                      />
                      <div className="absolute bottom-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <IconButton
                          icon={<Play />}
                          title={`Play ${alb.title}`}
                          variant="primary"
                          onClick={(e) => {
                            e.stopPropagation();
                            playAlbum(alb.tracks, 0);
                          }}
                        />
                      </div>
                    </div>
                    <div className="p-3 space-y-1">
                      <button
                        type="button"
                        onClick={() => void openAlbumDetail(alb)}
                        className="text-left text-base font-semibold text-white line-clamp-1 hover:text-[#5eead4] cursor-pointer w-full"
                      >
                        {alb.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => openArtistDetails(alb.artist)}
                        className="text-left text-sm text-[#aeb8c9] hover:text-white truncate cursor-pointer w-full"
                      >
                        {alb.artist}
                      </button>
                      <div className="flex items-center gap-2 text-sm text-[#7f8ba0] pt-0.5">
                        <span className="tabular-nums">{alb.tracks.length}</span>
                        {alb.extension && <span>{alb.extension}</span>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {/* Music Subtab: ARTISTS */}
          {musicSubTab === 'artists' && (
            musicArtists.length === 0 ? (
              <EmptyState icon={<Users />} title="Artists" />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {musicArtists.map((art) => (
                  <button
                    key={art.name}
                    type="button"
                    onClick={() => openArtistDetails(art.name)}
                    className="group p-4 rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6]/60 flex flex-col items-center text-center gap-3 transition-colors cursor-pointer"
                  >
                    <MediaThumb
                      src={art.avatarUrl}
                      alt={art.name}
                      fallback={<Users />}
                      className="w-28 h-28 sm:w-32 sm:h-32 rounded-full border border-white/[0.1]"
                    />
                    <div className="w-full min-w-0 space-y-1">
                      <div className="text-base font-semibold text-white truncate">{art.name}</div>
                      <div className="flex items-center justify-center gap-1.5">
                        <Badge tone="neutral">{art.albums.size}A</Badge>
                        <Badge tone="neutral">{art.tracks.length}T</Badge>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )
          )}

          {/* Music Subtab: TRACKS */}
          {musicSubTab === 'tracks' && (
            musicTracks.length === 0 ? (
              <EmptyState icon={<ListMusic />} title="Tracks" />
            ) : (
              <div className="space-y-2">
                {musicTracks.slice(0, tracksLimit).map((trk, idx) => {
                  const favKey = `track:${trk.id || trk.path || trk.title}`;
                  const fav = favoritesSet.has(favKey);
                  const dlSig = `${String(trk.artist || '').toLowerCase()}:::${String(trk.title || '').toLowerCase()}`;
                  const isDownloading = downloadingTrackKeys.has(dlSig);
                  return (
                    <div
                      key={trk.id || `${trk.path}-${idx}`}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#11141a] border border-white/[0.07] hover:border-white/[0.15]"
                    >
                      <div
                        onClick={() => playTrack(trk, musicTracks, idx)}
                        className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                      >
                        <MediaThumb
                          src={
                            trk.posterUrl ||
                            `/api/theater/music/cover?artist=${encodeURIComponent(trk.artist || '')}&album=${encodeURIComponent(trk.album || '')}`
                          }
                          alt={trk.title}
                          fallback={<Music />}
                          className="w-12 h-12 rounded-lg shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-base font-semibold text-white truncate">{trk.title}</div>
                          <div className="flex items-center gap-2 text-sm text-[#aeb8c9] truncate">
                            <span className="truncate">{trk.artist || 'Unknown'}</span>
                            {trk.album && <span className="text-[#7f8ba0] truncate">· {trk.album}</span>}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge tone={isDownloading ? 'warn' : 'ok'}>
                          {isDownloading ? 'Queue' : trk.extension || 'Local'}
                        </Badge>
                        <IconButton
                          icon={<Heart className={fav ? 'fill-current text-[#ef4444]' : ''} />}
                          title={fav ? 'Remove favorite' : 'Favorite'}
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleToggleFavorite(favKey)}
                        />
                        <IconButton
                          icon={<ListPlus />}
                          title="Add to playlist"
                          size="sm"
                          variant="ghost"
                          onClick={() => setAddToPlaylistTrack(trk)}
                        />
                        <IconButton
                          icon={<Download />}
                          title="Download track"
                          size="sm"
                          variant="ghost"
                          onClick={() => openDownloadTrack(trk)}
                        />
                        <IconButton
                          icon={<Play />}
                          title={`Play ${trk.title}`}
                          size="sm"
                          variant="primary"
                          onClick={() => playTrack(trk, musicTracks, idx)}
                        />
                      </div>
                    </div>
                  );
                })}
                {musicTracks.length > tracksLimit && (
                  <div className="flex justify-center pt-2">
                    <TextButton onClick={() => setTracksLimit((n) => n + 120)}>
                      +{Math.min(120, musicTracks.length - tracksLimit)}
                    </TextButton>
                  </div>
                )}
              </div>
            )
          )}

          {/* Music Subtab: PLAYLISTS */}
          {musicSubTab === 'playlists' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-3">
                <span className="text-lg font-semibold text-white">Playlists</span>
                <IconButton
                  icon={<Plus />}
                  title="Create playlist"
                  variant="primary"
                  onClick={() => {
                    setAddToPlaylistTrack(null);
                    setNewPlaylistName('');
                    setCreatePlaylistOpen(true);
                  }}
                />
              </div>

              {playlists.length === 0 ? (
                <EmptyState
                  icon={<FolderHeart />}
                  title="Playlists"
                  action={
                    <IconButton
                      icon={<Plus />}
                      title="Create playlist"
                      variant="primary"
                      onClick={() => setCreatePlaylistOpen(true)}
                    />
                  }
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {playlists.map((pl) => (
                    <Card key={pl.id} padding="sm" className="flex flex-col gap-3 hover:border-[#14b8a6]/60 transition-colors">
                      <div
                        onClick={() => void openPlaylistDetail(pl)}
                        className="flex items-center gap-3 cursor-pointer min-w-0"
                      >
                        <MediaThumb
                          src={pl.cover_url || pl.items?.[0]?.posterUrl}
                          alt={pl.name}
                          fallback={<FolderHeart />}
                          className="w-16 h-16 rounded-xl shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-base font-semibold text-white truncate">{pl.name}</div>
                          <Badge tone="neutral" className="mt-1">{(pl.items || []).length}</Badge>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-white/[0.07]">
                        <div className="flex items-center gap-1.5">
                          <IconButton
                            icon={<Play />}
                            title={`Play ${pl.name}`}
                            size="sm"
                            variant="primary"
                            disabled={!pl.items?.length}
                            onClick={() => playAlbum(pl.items, 0)}
                          />
                          <IconButton
                            icon={<Shuffle />}
                            title={`Shuffle ${pl.name}`}
                            size="sm"
                            disabled={!pl.items?.length}
                            onClick={() => {
                              const shuffled = [...pl.items].sort(() => Math.random() - 0.5);
                              playAlbum(shuffled, 0);
                            }}
                          />
                        </div>
                        <IconButton
                          icon={<Trash2 />}
                          title={`Delete ${pl.name}`}
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            setConfirmDeleteTarget({
                              title: pl.name,
                              playlistId: pl.id,
                            })
                          }
                        />
                      </div>
                    </Card>
                  ))}
                </div>
              )}

              {/* Curated Smart Suggestions */}
              {playlistSuggestions.length > 0 && (
                <div className="space-y-3 pt-4 border-t border-white/[0.07]">
                  <span className="text-lg font-semibold text-white block">Mixes</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {playlistSuggestions.map((mix) => (
                      <Card key={mix.id} padding="sm" className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <MediaThumb
                            src={mix.coverUrl}
                            alt={mix.title}
                            fallback={<Sparkles />}
                            className="w-16 h-16 rounded-xl shrink-0"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="text-base font-semibold text-white truncate">{mix.title}</div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Badge tone="accent">{mix.badge}</Badge>
                              <Badge tone="neutral">{mix.items?.length || 0}</Badge>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <IconButton
                            icon={<Plus />}
                            title={`Save ${mix.title} as playlist`}
                            size="sm"
                            onClick={async () => {
                              const res = await fetch('/api/theater/music/playlists', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  name: mix.title,
                                  libraryId: activeSelectedLibIds[0] || 'global',
                                  items: mix.items || [],
                                  coverUrl: mix.coverUrl,
                                }),
                              });
                              if (res.ok) {
                                toast.success('Playlist saved');
                                void fetchPlaylists();
                              }
                            }}
                          />
                          <IconButton
                            icon={<Play />}
                            title={`Play ${mix.title}`}
                            size="sm"
                            variant="primary"
                            onClick={() => playAlbum(mix.items || [], 0)}
                          />
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Online YouTube / Streaming Music Results during Search */}
          {debouncedSearch && onlineMusicResults.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-white/[0.07]">
              <div className="flex items-center gap-2">
                <span className="text-lg font-semibold text-white">Online</span>
                <Badge tone="info">{onlineMusicResults.length}</Badge>
              </div>
              <div className="space-y-2">
                {onlineMusicResults.map((trk) => {
                  const dlSig = `${String(trk.artist || '').toLowerCase()}:::${String(trk.title || '').toLowerCase()}`;
                  const isDl = downloadingTrackKeys.has(dlSig);
                  return (
                    <div
                      key={trk.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#11141a] border border-white/[0.07]"
                    >
                      <div
                        onClick={() => playTrack({ ...trk, isOnline: true })}
                        className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                      >
                        <MediaThumb
                          src={proxyImageUrl(trk.posterUrl)}
                          alt={trk.title}
                          fallback={<Music />}
                          className="w-12 h-12 rounded-lg shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-base font-semibold text-white truncate">{trk.title}</div>
                          <div className="text-sm text-[#aeb8c9] truncate">
                            {trk.artist} {trk.duration ? `· ${trk.duration}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge tone={isDl ? 'warn' : 'info'}>{isDl ? 'Queue' : trk.source || 'Online'}</Badge>
                        <IconButton
                          icon={<ListPlus />}
                          title="Add to playlist"
                          size="sm"
                          variant="ghost"
                          onClick={() => setAddToPlaylistTrack(trk)}
                        />
                        <IconButton
                          icon={<Download />}
                          title="Download track"
                          size="sm"
                          onClick={() => openDownloadTrack(trk)}
                        />
                        <IconButton
                          icon={<Play />}
                          title={`Stream ${trk.title}`}
                          size="sm"
                          variant="primary"
                          onClick={() => playTrack({ ...trk, isOnline: true })}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════
          TAB 5: AUDIOBOOKS
         ═══════════════════════════════════════════════════════════ */}
      {activeTab === 'audiobooks' && (
        <div className="space-y-5">
          {/* Minimal Underline Subtabs */}
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.06]">
            <IconTabs
              activeId={audiobookSubTab}
              onChange={(id) => {
                const next = id as AudiobookSubTab;
                setAudiobookSubTab(next);
                syncUrlParams('audiobooks', next);
              }}
              items={[
                { id: 'books', icon: <Library />, title: 'Books', badge: allBooks.length },
                {
                  id: 'bedside',
                  icon: <Bookmark />,
                  title: 'Bedside',
                  badge: allBooks.filter((b) => b.onBedside).length || undefined,
                },
                { id: 'authors', icon: <Users />, title: 'Authors', badge: bookAuthorsList.length },
                {
                  id: 'finished',
                  icon: <CheckCircle2 />,
                  title: 'Finished',
                  badge: allBooks.filter((b) => b.isFinished).length || undefined,
                },
              ]}
            />
            {audiobookStudio?.status?.isRunning && (
              <Link href="/tasks" title="Live AI worker status" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5eead4]">
                <span className="w-2 h-2 rounded-full bg-[#14b8a6] animate-pulse" />
                <span>AI</span>
              </Link>
            )}
          </div>

          {/* Authors Subtab */}
          {audiobookSubTab === 'authors' ? (
            bookAuthorsList.length === 0 ? (
              <EmptyState icon={<Users />} title="Authors" />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {bookAuthorsList.map((a) => (
                  <button
                    key={a.name}
                    type="button"
                    onClick={() => setAuthorDialogName(a.name)}
                    className="p-4 rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6]/60 flex items-center gap-3.5 text-left transition-colors cursor-pointer"
                  >
                    <MediaThumb
                      src={a.cover}
                      alt={a.name}
                      fallback={<Users />}
                      className="w-16 h-16 rounded-full shrink-0 border border-white/[0.1]"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="text-base font-semibold text-white line-clamp-2">{a.name}</div>
                      <Badge tone="accent">{a.count}</Badge>
                    </div>
                  </button>
                ))}
              </div>
            )
          ) : shelfEntries.length === 0 ? (
            <EmptyState
              icon={<BookOpen />}
              title={activeSelectedLibIds.length === 0 && tabLibraries.length > 0 ? 'None' : 'Books'}
            />
          ) : (
            <div className={cn('grid gap-4', shelfGridClass)}>
              {shelfEntries.map((entry) => {
                if (entry.kind === 'saga') {
                  return (
                    <div
                      key={`saga-${entry.name}`}
                      onClick={() =>
                        setSelectedSaga({ name: entry.name, author: entry.author, books: entry.books })
                      }
                      className="group rounded-2xl bg-[#11141a] border border-white/[0.1] hover:border-[#14b8a6] overflow-hidden flex flex-col cursor-pointer transition-colors"
                    >
                      <div className="relative aspect-[3/4] w-full bg-[#0d1016] grid grid-cols-2 gap-0.5 overflow-hidden">
                        {entry.books.slice(0, 4).map((b) => (
                          <MediaThumb
                            key={b.bookKey}
                            src={b.coverUrl}
                            alt={b.title}
                            fallback={<BookOpen />}
                            className="w-full h-full"
                          />
                        ))}
                        <div className="absolute top-2.5 left-2.5">
                          <Badge tone="accent">
                            <Layers className="w-4 h-4" />
                            {entry.books.length}
                          </Badge>
                        </div>
                      </div>
                      <div className="p-3.5 space-y-1">
                        <div className="text-base font-semibold text-white line-clamp-2 leading-snug">
                          {entry.name}
                        </div>
                        <div className="text-sm text-[#aeb8c9] truncate">{entry.author}</div>
                      </div>
                    </div>
                  );
                }

                const book = entry.book;
                const favKey = `book:${book.bookKey}`;
                const fav = favoritesSet.has(favKey);
                const grade = ratingsMap[favKey];
                return (
                  <div
                    key={book.bookKey}
                    className="group rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden flex flex-col transition-colors"
                  >
                    <div
                      onClick={() => {
                        setBookModalTab('book');
                        setSelectedBookKey(book.bookKey);
                      }}
                      className="relative aspect-[3/4] w-full bg-[#0d1016] cursor-pointer overflow-hidden"
                    >
                      <MediaThumb
                        src={book.coverUrl}
                        alt={book.title}
                        fallback={<BookOpen />}
                        className="w-full h-full"
                      />
                      <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                        {book.releaseYear && <Badge tone="neutral">{book.releaseYear}</Badge>}
                      </div>
                      <div className="absolute top-2 right-2 flex gap-1">
                        {grade?.overallScore !== undefined && (
                          <Badge tone="accent">{grade.overallScore}</Badge>
                        )}
                      </div>
                      {book.progressPercent > 0 && (
                        <div className="absolute bottom-0 inset-x-0">
                          <ProgressBar percent={book.progressPercent} height="sm" />
                        </div>
                      )}
                    </div>

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                      <div
                        onClick={() => {
                          setBookModalTab('book');
                          setSelectedBookKey(book.bookKey);
                        }}
                        className="cursor-pointer space-y-1"
                      >
                        <div className="text-base font-semibold text-white line-clamp-2 leading-snug">
                          {book.title}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAuthorDialogName(book.author);
                          }}
                          className="text-left text-sm text-[#aeb8c9] hover:text-[#5eead4] truncate cursor-pointer w-full"
                        >
                          {book.author}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-1 pt-2 border-t border-white/[0.07]">
                        <IconButton
                          icon={<Play />}
                          title={`Play ${book.title}`}
                          size="sm"
                          variant="primary"
                          onClick={() => handlePlayBook(book, 0)}
                        />
                        <div className="flex items-center gap-0.5">
                          <IconButton
                            icon={<Bookmark className={book.onBedside ? 'fill-current text-[#14b8a6]' : ''} />}
                            title={book.onBedside ? 'Remove from Bedside' : 'Add to Bedside'}
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              void handleBookReadingState(book, { onBedsideTable: !book.onBedside })
                            }
                          />
                          <IconButton
                            icon={<CheckCircle2 className={book.isFinished ? 'text-[#22c55e]' : ''} />}
                            title={book.isFinished ? 'Mark unfinished' : 'Mark finished'}
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              void handleBookReadingState(book, {
                                readingStatus: book.isFinished ? 'unstarted' : 'finished',
                              })
                            }
                          />
                          <IconButton
                            icon={<Heart className={fav ? 'fill-current text-[#ef4444]' : ''} />}
                            title={fav ? 'Remove favorite' : 'Favorite'}
                            size="sm"
                            variant="ghost"
                            onClick={() => void handleToggleFavorite(favKey)}
                          />
                          <IconButton
                            icon={<Star className={grade ? 'fill-current text-[#f59e0b]' : ''} />}
                            title="Grade book"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setGradingTarget({
                                itemKey: favKey,
                                title: book.title,
                                subtitle: book.author,
                                posterUrl: book.coverUrl,
                                mediaType: 'book',
                              })
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════
          TAB 6: PHOTOS (IMMICH STUDIO)
         ═══════════════════════════════════════════════════════════ */}
      {activeTab === 'photos' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.06]">
            <IconTabs
              activeId={photosSubTab}
              onChange={(id) => {
                const next = id as PhotosSubTab;
                setPhotosSubTab(next);
                setImmichDrill(null);
                syncUrlParams('photos', next);
              }}
              items={[
                { id: 'photos', icon: <ImageIcon />, title: 'Photos', badge: immichPhotos.length || undefined },
                { id: 'albums', icon: <FolderOpen />, title: 'Albums', badge: immichOverview?.albumsCount },
                { id: 'people', icon: <Users />, title: 'People', badge: immichOverview?.peopleCount },
                { id: 'places', icon: <MapPin />, title: 'Places', badge: immichOverview?.placesCount },
              ]}
            />
            {immichOverview?.totalGeotaggedCount > 0 && (
              <span className="text-xs tabular-nums text-[#7b879c]">
                {immichOverview.totalGeotaggedCount} GPS
              </span>
            )}
          </div>

          {immichError ? (
            <EmptyState
              icon={<Camera />}
              title="Immich"
              action={
                <Link
                  href="/settings?subtopic=instances&addType=immich"
                  className="inline-flex items-center justify-center h-11 px-5 rounded-xl bg-[#14b8a6] text-[#071312] font-semibold text-base hover:bg-[#2dd4bf]"
                >
                  Settings
                </Link>
              }
            />
          ) : immichDrill ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <IconButton
                  icon={<ArrowLeft />}
                  title="Back"
                  onClick={() => setImmichDrill(null)}
                />
                <span className="text-xl font-semibold text-white truncate">{immichDrill.title}</span>
                <Badge tone="accent">{immichDrill.items.length}</Badge>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                {immichDrill.items.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLightboxState({ items: immichDrill.items, index: idx })}
                    className="relative aspect-square rounded-xl overflow-hidden bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6] cursor-pointer"
                  >
                    <MediaThumb
                      src={item.posterUrl}
                      alt={item.title}
                      fallback={<Camera />}
                      className="w-full h-full"
                    />
                    {item.category === 'video' && (
                      <div className="absolute bottom-2 right-2">
                        <Badge tone="accent">{item.duration || 'Video'}</Badge>
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ) : photosSubTab === 'photos' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {immichPhotos.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLightboxState({ items: immichPhotos, index: idx })}
                  className="relative aspect-square rounded-xl overflow-hidden bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6] cursor-pointer"
                >
                  <MediaThumb
                    src={item.posterUrl}
                    alt={item.title}
                    fallback={<Camera />}
                    className="w-full h-full"
                  />
                  {item.category === 'video' && (
                    <div className="absolute bottom-2 right-2">
                      <Badge tone="accent">{item.duration || 'Video'}</Badge>
                    </div>
                  )}
                </button>
              ))}
            </div>
          ) : photosSubTab === 'albums' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {(immichOverview?.albums || []).map((alb: any) => (
                <button
                  key={alb.id}
                  type="button"
                  onClick={() =>
                    void openImmichDrill(alb.name, `action=album_assets&albumId=${encodeURIComponent(alb.id)}`)
                  }
                  className="text-left rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6] overflow-hidden cursor-pointer"
                >
                  <MediaThumb
                    src={alb.coverUrl}
                    alt={alb.name}
                    fallback={<FolderOpen />}
                    className="w-full aspect-square"
                  />
                  <div className="p-3 space-y-1">
                    <div className="text-base font-semibold text-white truncate">{alb.name}</div>
                    <Badge tone="neutral">{alb.assetCount}</Badge>
                  </div>
                </button>
              ))}
            </div>
          ) : photosSubTab === 'people' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-4">
              {(immichOverview?.people || []).map((p: any) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    void openImmichDrill(
                      p.name || 'Person',
                      `action=person_assets&personId=${encodeURIComponent(p.id)}`
                    )
                  }
                  className="p-3.5 rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6] flex flex-col items-center gap-2.5 cursor-pointer"
                >
                  <MediaThumb
                    src={p.avatarUrl}
                    alt={p.name || 'Person'}
                    fallback={<Users />}
                    className="w-24 h-24 rounded-full border border-white/[0.1]"
                  />
                  <div className="text-base font-semibold text-white truncate max-w-full">
                    {p.name || '—'}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {(immichOverview?.places || []).map((pl: any) => (
                <button
                  key={`${pl.name}-${pl.country}`}
                  type="button"
                  onClick={() =>
                    void openImmichDrill(
                      pl.name,
                      `action=place_assets&city=${encodeURIComponent(pl.name)}&country=${encodeURIComponent(
                        pl.country || ''
                      )}`
                    )
                  }
                  className="text-left rounded-2xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6] overflow-hidden cursor-pointer"
                >
                  <MediaThumb
                    src={pl.coverUrl}
                    alt={pl.name}
                    fallback={<MapPin />}
                    className="w-full aspect-video"
                  />
                  <div className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-base font-semibold text-white truncate">{pl.name}</div>
                      {pl.country && <div className="text-sm text-[#7f8ba0] truncate">{pl.country}</div>}
                    </div>
                    <Badge tone="accent">{pl.count}</Badge>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Floating Music Download Queue Pill ── */}
      {musicQueuePending > 0 && (
        <Link
          href="/downloads?tab=music"
          title="View active music download queue"
          className="fixed bottom-20 sm:bottom-6 left-4 sm:left-24 z-[170] inline-flex items-center gap-2.5 h-12 px-4 rounded-2xl bg-[#11141a] border border-[#14b8a6]/60 text-white shadow-2xl hover:bg-[#1b212b] transition-colors"
        >
          <Download className="w-5 h-5 text-[#14b8a6] animate-bounce" />
          <Badge tone="accent">{musicQueuePending}</Badge>
        </Link>
      )}

      {/* ═══════════════════════════════════════════════════════════
          MODAL: TV SHOW DETAIL & EPISODES
         ═══════════════════════════════════════════════════════════ */}
      <Modal
        open={Boolean(selectedShow)}
        onClose={() => setSelectedShow(null)}
        title={selectedShow?.title || 'Show'}
        size="xl"
        headerRight={
          selectedShow && (
            <div className="flex items-center gap-1.5">
              <IconButton
                icon={<Play />}
                title="Play S1E1"
                size="sm"
                variant="primary"
                disabled={showEpisodes.length === 0}
                onClick={() => {
                  if (showEpisodes[0]) {
                    setPlayingVideoState({ video: showEpisodes[0], episodes: showEpisodes });
                  }
                }}
              />
              <IconButton
                icon={<Info />}
                title={`Details & Cast for ${selectedShow.title}`}
                size="sm"
                variant="ghost"
                onClick={() =>
                  setDetailsMedia({
                    ...selectedShow,
                    type: 'series',
                    poster: selectedShow.posterUrl,
                  })
                }
              />
              <IconButton
                icon={
                  <Heart
                    className={favoritesSet.has(selectedShow.showKey) ? 'fill-current text-[#ef4444]' : ''}
                  />
                }
                title="Toggle favorite"
                size="sm"
                variant="ghost"
                onClick={() => void handleToggleFavorite(selectedShow.showKey)}
              />
              <IconButton
                icon={
                  <Star
                    className={ratingsMap[selectedShow.showKey] ? 'fill-current text-[#f59e0b]' : ''}
                  />
                }
                title="Grade show"
                size="sm"
                variant="ghost"
                onClick={() =>
                  setGradingTarget({
                    itemKey: selectedShow.showKey,
                    title: selectedShow.title,
                    posterUrl: selectedShow.posterUrl,
                    mediaType: 'show',
                  })
                }
              />
            </div>
          )
        }
      >
        {selectedShow && (
          <div className="space-y-4">
            {showSeasons.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <TextButton
                  size="sm"
                  active={selectedSeason === 'all'}
                  onClick={() => setSelectedSeason('all')}
                >
                  All ({showEpisodes.length})
                </TextButton>
                {showSeasons.map((s) => (
                  <TextButton
                    key={s}
                    size="sm"
                    active={selectedSeason === s}
                    onClick={() => setSelectedSeason(s)}
                  >
                    S{s}
                  </TextButton>
                ))}
              </div>
            )}

            {loadingShowEpisodes ? (
              <div className="py-12 text-center text-base text-[#7f8ba0]">Loading...</div>
            ) : visibleShowEpisodes.length === 0 ? (
              <EmptyState icon={<Tv />} title="Episodes" />
            ) : (
              <div className="space-y-2">
                {visibleShowEpisodes.map((ep, idx) => {
                  const code = `S${String(ep.seasonNumber ?? 1).padStart(2, '0')}E${String(
                    ep.episodeNumber ?? idx + 1
                  ).padStart(2, '0')}`;
                  return (
                    <div
                      key={ep.id || idx}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-white/[0.15]"
                    >
                      <div
                        onClick={() => setPlayingVideoState({ video: ep, episodes: showEpisodes })}
                        className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                      >
                        <MediaThumb
                          src={ep.posterUrl || selectedShow.posterUrl}
                          alt={ep.title}
                          fallback={<Play />}
                          className="w-24 h-14 rounded-lg shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Badge tone="accent">{code}</Badge>
                            <span className="text-base font-semibold text-white truncate">
                              {ep.title || ep.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-sm text-[#7f8ba0] mt-1 tabular-nums">
                            {ep.durationMs && <span>{formatDurationHuman(ep.durationMs / 1000)}</span>}
                            {ep.sizeBytes > 0 && <span>{formatBytes(ep.sizeBytes)}</span>}
                            {ep.extension && <span>{ep.extension}</span>}
                          </div>
                        </div>
                      </div>
                      <IconButton
                        icon={<Play />}
                        title={`Play ${code}`}
                        size="sm"
                        variant="primary"
                        onClick={() => setPlayingVideoState({ video: ep, episodes: showEpisodes })}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ═══════════════════════════════════════════════════════════
          MODAL: CURATED IPTV SHORTLIST MANAGER
         ═══════════════════════════════════════════════════════════ */}
      <Modal
        open={isShortlistManagerOpen}
        onClose={() => setIsShortlistManagerOpen(false)}
        title="Shortlists"
        size="full"
        footer={
          <>
            <IconButton icon={<X />} title="Cancel" onClick={() => setIsShortlistManagerOpen(false)} />
            <IconButton
              icon={<Check />}
              title="Save shortlist"
              variant="primary"
              loading={savingShortlist}
              onClick={() => void handleSaveShortlist()}
            />
          </>
        }
      >
        <div className="space-y-4">
          {/* Existing Shortlists Switcher */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <IconButton
              icon={<Plus />}
              title="New shortlist"
              size="sm"
              variant={editingShortlistId === null ? 'active' : 'default'}
              onClick={() => {
                setEditingShortlistId(null);
                setShortlistName('');
                setShortlistChanIds([]);
              }}
            />
            {iptvShortlists.map((sl) => (
              <div key={sl.id} className="inline-flex items-center gap-1 shrink-0">
                <TextButton
                  size="sm"
                  active={editingShortlistId === sl.id}
                  onClick={() => {
                    setEditingShortlistId(sl.id);
                    setShortlistName(sl.name);
                    setShortlistChanIds([...(sl.channelIds || [])]);
                  }}
                >
                  {sl.name} ({sl.channelIds?.length || 0})
                </TextButton>
                <IconButton
                  icon={<Trash2 />}
                  title={`Delete ${sl.name}`}
                  size="sm"
                  variant="danger"
                  onClick={() => void handleDeleteShortlist(sl.id)}
                />
              </div>
            ))}
          </div>

          {/* Filter & Search Bar */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <TextField
              value={shortlistName}
              onChange={(e) => setShortlistName(e.target.value)}
              placeholder="Name"
              className="lg:col-span-3"
            />
            <SearchBar
              value={shortlistSearch}
              onChange={setShortlistSearch}
              placeholder="sport, news, hbo"
              title="Search channels (use commas for OR terms)"
              className="lg:col-span-4"
            />
            <Select
              value={shortlistCategory}
              onChange={setShortlistCategory}
              options={shortlistCategories}
              title="Filter channel category"
              className="lg:col-span-3"
            />
            <div className="lg:col-span-2 flex items-center justify-between gap-2 px-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
              <span className="text-sm font-semibold text-[#cbd4e1]">EPG</span>
              <Switch
                checked={shortlistEpgSearch}
                onChange={setShortlistEpgSearch}
                title="Include Now Playing EPG guide in search"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['ALL', '4K', '1080p', '720p', 'SD'] as const).map((res) => (
                <TextButton
                  key={res}
                  size="sm"
                  active={shortlistResolution === res}
                  onClick={() => setShortlistResolution(res)}
                >
                  {res}
                </TextButton>
              ))}
              {loadingShortlistEpg && <Badge tone="info">EPG...</Badge>}
            </div>

            <div className="flex items-center gap-1.5">
              <IconButton
                icon={<CheckSquare />}
                title="Select all filtered channels"
                size="sm"
                onClick={() => {
                  const add = filteredShortlistChannels.map((c) => c.id);
                  setShortlistChanIds((prev) => Array.from(new Set([...prev, ...add])));
                }}
              />
              <IconButton
                icon={<Square />}
                title="Deselect filtered channels"
                size="sm"
                onClick={() => {
                  const rm = new Set(filteredShortlistChannels.map((c) => c.id));
                  setShortlistChanIds((prev) => prev.filter((id) => !rm.has(id)));
                }}
              />
              <IconButton
                icon={<Trash2 />}
                title="Clear all selected channels"
                size="sm"
                variant="danger"
                onClick={() => setShortlistChanIds([])}
              />
              <IconTabs
                activeId={shortlistView}
                onChange={(id) => setShortlistView(id as 'grid' | 'list')}
                items={[
                  { id: 'grid', icon: <LayoutGrid />, title: 'Grid' },
                  { id: 'list', icon: <List />, title: 'List' },
                ]}
              />
            </div>
          </div>

          {/* Two-Pane Browser + Selected Reorder */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Available Channels */}
            <div className="lg:col-span-8 space-y-3">
              <div
                className={cn(
                  shortlistView === 'grid'
                    ? 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2'
                    : 'space-y-1.5'
                )}
              >
                {pagedShortlistChannels.map((ch) => {
                  const selected = shortlistChanIds.includes(ch.id);
                  const resTag = getChannelResolution(ch);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() =>
                        setShortlistChanIds((prev) =>
                          prev.includes(ch.id)
                            ? prev.filter((id) => id !== ch.id)
                            : [...prev, ch.id]
                        )
                      }
                      className={cn(
                        'w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl border text-left cursor-pointer transition-colors',
                        selected
                          ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-white'
                          : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1] hover:border-white/[0.15]'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <MediaThumb
                          src={ch.logo}
                          alt={ch.name}
                          fallback={<Radio />}
                          className="w-10 h-10 rounded-lg shrink-0 object-contain p-1"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{ch.cleanName || ch.name}</div>
                          <div className="text-sm text-[#7f8ba0] truncate">{ch.group}</div>
                        </div>
                      </div>
                      <Badge tone={resTag === '4K' ? 'accent' : 'neutral'}>{resTag}</Badge>
                    </button>
                  );
                })}
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between pt-2">
                <Badge tone="neutral">{filteredShortlistChannels.length}</Badge>
                <div className="flex items-center gap-2">
                  <IconButton
                    icon={<ChevronLeft />}
                    title="Previous page"
                    size="sm"
                    disabled={shortlistPage <= 1}
                    onClick={() => setShortlistPage((p) => Math.max(1, p - 1))}
                  />
                  <span className="text-sm font-semibold tabular-nums text-white">
                    {shortlistPage} / {shortlistTotalPages}
                  </span>
                  <IconButton
                    icon={<ChevronRight />}
                    title="Next page"
                    size="sm"
                    disabled={shortlistPage >= shortlistTotalPages}
                    onClick={() => setShortlistPage((p) => Math.min(shortlistTotalPages, p + 1))}
                  />
                </div>
              </div>
            </div>

            {/* Selected Channels Reorder Panel */}
            <div className="lg:col-span-4 rounded-2xl bg-[#0d1016] border border-white/[0.07] p-3.5 space-y-2.5 max-h-[58dvh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="text-base font-semibold text-white">Selected</span>
                <Badge tone="accent">{shortlistChanIds.length}</Badge>
              </div>
              {shortlistChanIds.map((id, idx) => {
                const ch = channelById.get(id);
                return (
                  <div
                    key={id}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[#11141a] border border-white/[0.07]"
                  >
                    <span className="text-sm font-medium text-white truncate flex-1">
                      {idx + 1}. {ch?.cleanName || ch?.name || id}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <IconButton
                        icon={<ChevronUp />}
                        title="Move up"
                        size="sm"
                        variant="ghost"
                        disabled={idx === 0}
                        onClick={() =>
                          setShortlistChanIds((prev) => {
                            const copy = [...prev];
                            [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                            return copy;
                          })
                        }
                      />
                      <IconButton
                        icon={<ChevronDown />}
                        title="Move down"
                        size="sm"
                        variant="ghost"
                        disabled={idx === shortlistChanIds.length - 1}
                        onClick={() =>
                          setShortlistChanIds((prev) => {
                            const copy = [...prev];
                            [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                            return copy;
                          })
                        }
                      />
                      <IconButton
                        icon={<X />}
                        title="Remove"
                        size="sm"
                        variant="ghost"
                        onClick={() => setShortlistChanIds((prev) => prev.filter((x) => x !== id))}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </Modal>

      {/* ═══════════════════════════════════════════════════════════
          MODAL: MUSIC ALBUM DETAIL
         ═══════════════════════════════════════════════════════════ */}
      <Modal
        open={Boolean(selectedAlbum)}
        onClose={() => setSelectedAlbum(null)}
        title={albumOfficialData?.album?.title || selectedAlbum?.title || 'Album'}
        size="xl"
        headerRight={
          selectedAlbum && (
            <div className="flex items-center gap-1.5">
              <IconButton
                icon={<Play />}
                title="Play album"
                size="sm"
                variant="primary"
                onClick={() => playAlbum(mergedAlbumTracks.filter((t) => t.streamUrl), 0)}
              />
              <IconButton
                icon={<Download />}
                title="Download album"
                size="sm"
                onClick={() =>
                  openDownloadAlbum(selectedAlbum.tracks, selectedAlbum.title, selectedAlbum.artist)
                }
              />
              <IconButton
                icon={<Wrench />}
                title="Fix album match"
                size="sm"
                active={albumFixMatchOpen}
                onClick={() => setAlbumFixMatchOpen((v) => !v)}
              />
              {selectedAlbum.folderPath && (
                <IconButton
                  icon={<Trash2 />}
                  title="Delete album from disk"
                  size="sm"
                  variant="danger"
                  onClick={() =>
                    setConfirmDeleteTarget({
                      title: selectedAlbum.title,
                      folder: selectedAlbum.folderPath,
                      libraryId: selectedAlbum.libraryId,
                    })
                  }
                />
              )}
            </div>
          )
        }
      >
        {selectedAlbum && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
              <div className="flex items-center gap-4 min-w-0">
                <MediaThumb
                  src={albumOfficialData?.album?.coverUrl || selectedAlbum.posterUrl}
                  alt={selectedAlbum.title}
                  fallback={<Disc3 />}
                  className="w-24 h-24 rounded-2xl shrink-0"
                />
                <div className="min-w-0 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => openArtistDetails(selectedAlbum.artist)}
                    className="text-lg font-semibold text-[#5eead4] hover:underline truncate block cursor-pointer"
                  >
                    {selectedAlbum.artist}
                  </button>
                  <div className="flex flex-wrap gap-1.5">
                    {albumOfficialData?.album?.releaseYear && (
                      <Badge tone="neutral">{albumOfficialData.album.releaseYear}</Badge>
                    )}
                    {albumOfficialData?.album?.genre && (
                      <Badge tone="neutral">{albumOfficialData.album.genre}</Badge>
                    )}
                    <Badge tone="ok">
                      {mergedAlbumTracks.filter((t) => t.isLocal).length} / {mergedAlbumTracks.length}
                    </Badge>
                  </div>
                </div>
              </div>

              {/* Grab Format + Download Missing Batch */}
              {mergedAlbumTracks.some((t) => !t.isLocal) && (
                <div className="flex items-center gap-2 shrink-0">
                  <Select
                    value={grabFormat}
                    onChange={(v) => setGrabFormat(v as any)}
                    title="Download format"
                    options={[
                      { value: 'mp3', label: 'MP3' },
                      { value: 'flac', label: 'FLAC' },
                      { value: 'm4a', label: 'M4A' },
                      { value: 'opus', label: 'OPUS' },
                    ]}
                    className="w-28"
                  />
                  <IconButton
                    icon={<Download />}
                    title="Download all missing album tracks"
                    variant="primary"
                    badge={mergedAlbumTracks.filter((t) => !t.isLocal).length}
                    onClick={() =>
                      void handleQueueMissingTracks(mergedAlbumTracks.filter((t) => !t.isLocal))
                    }
                  />
                </div>
              )}
            </div>

            {/* Inline Fix Match Panel */}
            {albumFixMatchOpen && (
              <div className="p-4 rounded-2xl bg-[#0d1016] border border-white/[0.1] space-y-3">
                <div className="flex items-center gap-2">
                  <SearchBar
                    value={albumFixQuery}
                    onChange={setAlbumFixQuery}
                    onSubmit={() => void handleAlbumFixSearch()}
                    placeholder="Artist Album"
                    className="flex-1"
                  />
                  <IconButton
                    icon={<Search />}
                    title="Search matching albums"
                    variant="primary"
                    loading={albumFixSearching}
                    onClick={() => void handleAlbumFixSearch()}
                  />
                </div>
                {albumFixResults.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
                    {albumFixResults.map((cand) => (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => void handleApplyAlbumFix(cand)}
                        className="flex items-center gap-3 p-2.5 rounded-xl bg-[#11141a] border border-white/[0.07] hover:border-[#14b8a6] text-left cursor-pointer"
                      >
                        <MediaThumb
                          src={proxyImageUrl(cand.posterUrl)}
                          alt={cand.albumTitle}
                          fallback={<Disc3 />}
                          className="w-12 h-12 rounded-lg shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{cand.albumTitle}</div>
                          <div className="text-sm text-[#7f8ba0] truncate">{cand.artist}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tracklist */}
            {loadingAlbumMeta && mergedAlbumTracks.length === 0 ? (
              <div className="py-10 text-center text-base text-[#7f8ba0]">Loading...</div>
            ) : (
              <div className="space-y-2">
                {mergedAlbumTracks.map((trk, idx) => {
                  const dlSig = `${String(trk.artist || selectedAlbum.artist || '').toLowerCase()}:::${String(
                    trk.title || ''
                  ).toLowerCase()}`;
                  const isDl = downloadingTrackKeys.has(dlSig);
                  return (
                    <div
                      key={trk.id || idx}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                    >
                      <div
                        onClick={() => playTrack(trk, mergedAlbumTracks, idx)}
                        className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                      >
                        <span className="w-7 text-sm font-mono tabular-nums text-[#7f8ba0] text-right shrink-0">
                          {trk.trackNumber || idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-base font-semibold text-white truncate">{trk.title}</div>
                          {trk.duration && (
                            <div className="text-sm text-[#7f8ba0] tabular-nums">{trk.duration}</div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge tone={trk.isLocal ? 'ok' : isDl ? 'warn' : 'info'}>
                          {trk.isLocal ? trk.extension || 'Local' : isDl ? 'Queue' : 'Online'}
                        </Badge>
                        <IconButton
                          icon={<ListPlus />}
                          title="Add to playlist"
                          size="sm"
                          variant="ghost"
                          onClick={() => setAddToPlaylistTrack(trk)}
                        />
                        {!trk.isLocal && (
                          <IconButton
                            icon={<Download />}
                            title="Queue track download"
                            size="sm"
                            onClick={() => void handleQueueMissingTracks([trk])}
                          />
                        )}
                        {trk.isLocal && (trk.path || trk.ratingKey) && (
                          <IconButton
                            icon={<Trash2 />}
                            title="Delete track"
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              setConfirmDeleteTarget({
                                title: trk.title,
                                path: trk.path,
                                ratingKey: trk.ratingKey,
                                libraryId: trk.libraryId || selectedAlbum.libraryId,
                              })
                            }
                          />
                        )}
                        <IconButton
                          icon={<Play />}
                          title={`Play ${trk.title}`}
                          size="sm"
                          variant="primary"
                          onClick={() => playTrack(trk, mergedAlbumTracks, idx)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ═══════════════════════════════════════════════════════════
          MODAL: CREATE PLAYLIST & ADD TO PLAYLIST
         ═══════════════════════════════════════════════════════════ */}
      <Modal
        open={createPlaylistOpen}
        onClose={() => setCreatePlaylistOpen(false)}
        title="Playlist"
        size="sm"
        footer={
          <>
            <IconButton icon={<X />} title="Cancel" onClick={() => setCreatePlaylistOpen(false)} />
            <IconButton
              icon={<Check />}
              title="Create playlist"
              variant="primary"
              disabled={!newPlaylistName.trim()}
              onClick={() => void handleCreatePlaylist()}
            />
          </>
        }
      >
        <TextField
          value={newPlaylistName}
          onChange={(e) => setNewPlaylistName(e.target.value)}
          placeholder="Name"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleCreatePlaylist();
          }}
        />
      </Modal>

      <Modal
        open={Boolean(addToPlaylistTrack)}
        onClose={() => setAddToPlaylistTrack(null)}
        title="Playlist"
        size="sm"
        headerRight={
          <IconButton
            icon={<Plus />}
            title="New playlist"
            size="sm"
            variant="primary"
            onClick={() => setCreatePlaylistOpen(true)}
          />
        }
      >
        {addToPlaylistTrack && (
          <div className="space-y-2.5">
            <div className="text-base font-semibold text-white truncate">{addToPlaylistTrack.title}</div>
            {playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => {
                  const next = [
                    ...(pl.items || []).filter((i) => i.id !== addToPlaylistTrack.id),
                    addToPlaylistTrack,
                  ];
                  void handleUpdatePlaylistItems(pl, next, `Added to ${pl.name}`);
                  setAddToPlaylistTrack(null);
                }}
                className="w-full flex items-center justify-between p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6] cursor-pointer"
              >
                <span className="text-base font-medium text-white truncate">{pl.name}</span>
                <Badge tone="neutral">{(pl.items || []).length}</Badge>
              </button>
            ))}
          </div>
        )}
      </Modal>

      {/* ═══════════════════════════════════════════════════════════
          MODAL: PLAYLIST DETAIL (PLAY, SHUFFLE, REORDER, RECS)
         ═══════════════════════════════════════════════════════════ */}
      <Modal
        open={Boolean(activePlaylist)}
        onClose={() => setActivePlaylist(null)}
        title={activePlaylist?.name || 'Playlist'}
        size="xl"
        headerRight={
          activePlaylist && (
            <div className="flex items-center gap-1.5">
              <IconButton
                icon={<Play />}
                title="Play playlist"
                size="sm"
                variant="primary"
                disabled={!activePlaylist.items?.length}
                onClick={() => playAlbum(activePlaylist.items, 0)}
              />
              <IconButton
                icon={<Shuffle />}
                title="Shuffle playlist"
                size="sm"
                disabled={!activePlaylist.items?.length}
                onClick={() =>
                  playAlbum([...activePlaylist.items].sort(() => Math.random() - 0.5), 0)
                }
              />
              <IconButton
                icon={<Download />}
                title="Download playlist"
                size="sm"
                disabled={!activePlaylist.items?.length}
                onClick={() => openDownloadAlbum(activePlaylist.items, activePlaylist.name, 'Playlist')}
              />
            </div>
          )
        }
      >
        {activePlaylist && (
          <div className="space-y-5">
            <SearchBar
              value={playlistInnerSearch}
              onChange={setPlaylistInnerSearch}
              placeholder="Filter"
              title="Search tracks in playlist"
            />

            <div className="space-y-2">
              {(activePlaylist.items || [])
                .map((trk, rawIdx) => ({ trk, rawIdx }))
                .filter(({ trk }) =>
                  playlistInnerSearch.trim()
                    ? smartMatchScore(playlistInnerSearch, trk.title, trk.artist, trk.album) > 0
                    : true
                )
                .map(({ trk, rawIdx }) => (
                  <div
                    key={`${trk.id}-${rawIdx}`}
                    className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                  >
                    <div
                      onClick={() => playTrack(trk, activePlaylist.items, rawIdx)}
                      className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                    >
                      <MediaThumb
                        src={trk.posterUrl}
                        alt={trk.title}
                        fallback={<Music />}
                        className="w-11 h-11 rounded-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-base font-semibold text-white truncate">{trk.title}</div>
                        <div className="text-sm text-[#aeb8c9] truncate">{trk.artist}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <IconButton
                        icon={<ChevronUp />}
                        title="Move up"
                        size="sm"
                        variant="ghost"
                        disabled={rawIdx === 0}
                        onClick={() => {
                          const next = [...activePlaylist.items];
                          [next[rawIdx - 1], next[rawIdx]] = [next[rawIdx], next[rawIdx - 1]];
                          void handleUpdatePlaylistItems(activePlaylist, next);
                        }}
                      />
                      <IconButton
                        icon={<ChevronDown />}
                        title="Move down"
                        size="sm"
                        variant="ghost"
                        disabled={rawIdx === activePlaylist.items.length - 1}
                        onClick={() => {
                          const next = [...activePlaylist.items];
                          [next[rawIdx], next[rawIdx + 1]] = [next[rawIdx + 1], next[rawIdx]];
                          void handleUpdatePlaylistItems(activePlaylist, next);
                        }}
                      />
                      <IconButton
                        icon={<Trash2 />}
                        title="Remove from playlist"
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          const next = activePlaylist.items.filter((_, i) => i !== rawIdx);
                          void handleUpdatePlaylistItems(activePlaylist, next, 'Removed');
                        }}
                      />
                    </div>
                  </div>
                ))}
            </div>

            {/* Recommendations */}
            <div className="space-y-3 pt-4 border-t border-white/[0.07]">
              <div className="flex items-center justify-between">
                <span className="text-base font-semibold text-white">Recommended</span>
                {loadingPlaylistRecs && <Badge tone="info">...</Badge>}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {playlistRecs.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MediaThumb
                        src={proxyImageUrl(rec.posterUrl)}
                        alt={rec.title}
                        fallback={<Music />}
                        className="w-10 h-10 rounded-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">{rec.title}</div>
                        <div className="text-sm text-[#7f8ba0] truncate">{rec.artist}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <IconButton
                        icon={<Play />}
                        title={`Preview ${rec.title}`}
                        size="sm"
                        variant="ghost"
                        onClick={() => playTrack(rec)}
                      />
                      <IconButton
                        icon={<Plus />}
                        title={`Add ${rec.title} to playlist`}
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          const next = [...(activePlaylist.items || []), rec];
                          void handleUpdatePlaylistItems(activePlaylist, next, 'Added');
                          setPlaylistRecs((prev) => prev.filter((x) => x.id !== rec.id));
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ═══════════════════════════════════════════════════════════
          MODAL: AUDIOBOOK SAGA COLLECTION
         ═══════════════════════════════════════════════════════════ */}
      <Modal
        open={Boolean(selectedSaga)}
        onClose={() => setSelectedSaga(null)}
        title={selectedSaga?.name || 'Saga'}
        size="xl"
        headerRight={
          selectedSaga && (
            <IconButton
              icon={<Play />}
              title="Play entire saga"
              size="sm"
              variant="primary"
              onClick={() => {
                const allTracks = selectedSaga.books.flatMap((b) => buildAudiobookQueue(b));
                if (allTracks.length > 0) playAlbum(allTracks, 0);
              }}
            />
          )
        }
      >
        {selectedSaga && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {selectedSaga.books.map((book) => (
              <div
                key={book.bookKey}
                onClick={() => {
                  setSelectedSaga(null);
                  setBookModalTab('book');
                  setSelectedBookKey(book.bookKey);
                }}
                className="rounded-2xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6] overflow-hidden cursor-pointer transition-colors"
              >
                <div className="relative aspect-[3/4]">
                  <MediaThumb
                    src={book.coverUrl}
                    alt={book.title}
                    fallback={<BookOpen />}
                    className="w-full h-full"
                  />
                  {book.bookNumber !== null && (
                    <div className="absolute top-2 left-2">
                      <Badge tone="accent">#{book.bookNumber}</Badge>
                    </div>
                  )}
                </div>
                <div className="p-3">
                  <div className="text-base font-semibold text-white line-clamp-2">{book.title}</div>
                  {book.releaseYear && (
                    <div className="text-sm text-[#7f8ba0] tabular-nums mt-0.5">{book.releaseYear}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* ═══════════════════════════════════════════════════════════
          MODAL: AUDIOBOOK DETAIL (BOOK & AI TABS)
         ═══════════════════════════════════════════════════════════ */}
      <Modal
        open={Boolean(selectedBook)}
        onClose={() => setSelectedBookKey(null)}
        title={selectedBook?.title || 'Book'}
        size="xl"
        headerRight={
          selectedBook && (
            <div className="flex items-center gap-1.5">
              <TextButton
                size="sm"
                active={bookModalTab === 'book'}
                onClick={() => setBookModalTab('book')}
              >
                Book
              </TextButton>
              <TextButton
                size="sm"
                active={bookModalTab === 'ai'}
                onClick={() => setBookModalTab('ai')}
              >
                AI
              </TextButton>
              <IconButton
                icon={<Trash2 />}
                title="Clean generated AI data"
                size="sm"
                variant="danger"
                onClick={() => setCleanerOpen(true)}
              />
            </div>
          )
        }
      >
        {selectedBook && bookModalTab === 'book' && (() => {
          const totalDurSec = selectedBook.chapters.reduce(
            (acc: number, ch: any) => acc + (ch.durationMs ? ch.durationMs / 1000 : Number(ch.durationSec || 0)),
            0
          );
          let readyTextCount = 0;
          let readyScenesCount = 0;
          let readyArtCount = 0;
          selectedBook.chapters.forEach((ch: any, idx: number) => {
            const sm = resolveChapterStudioMeta(selectedBook, ch, idx);
            if (sm?.synced_lyrics) readyTextCount++;
            const imgs = Array.isArray(sm?.images) ? sm.images : [];
            if (imgs.length > 0) readyScenesCount += imgs.length;
            readyArtCount += imgs.filter((i: any) => i.url && !String(i.url).endsWith('.svg')).length;
          });
          const rawSynopsis = selectedBook.studioMeta?.summary || bookEnrichment?.description || '';
          const cleanSynopsis = formatBookSynopsis(rawSynopsis);
          const showNarrator =
            Boolean(selectedBook.narrator) &&
            selectedBook.narrator!.trim().toLowerCase() !== selectedBook.author.trim().toLowerCase();
          const bookGrade = ratingsMap[`book:${selectedBook.bookKey}`];
          const isBookQueued = Boolean(selectedBook.studioMeta?.queue_enabled);
          const chQuery = bookChapterSearch.trim().toLowerCase();
          const visibleBookChapters = selectedBook.chapters
            .map((ch: any, idx: number) => ({ ch, idx }))
            .filter(({ ch, idx }) => {
              if (!chQuery) return true;
              const name = String(ch.title || ch.name || `Chapter ${idx + 1}`).toLowerCase();
              return name.includes(chQuery) || String(idx + 1).includes(chQuery);
            });

          return (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Cover + Primary Play + Utility Strip + Grade Card */}
              <div className="lg:col-span-4 space-y-4">
                <div className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0d1016] shadow-2xl max-w-[300px] mx-auto lg:max-w-none">
                  <MediaThumb
                    src={selectedBook.coverUrl}
                    alt={selectedBook.title}
                    fallback={<BookOpen />}
                    className="w-full aspect-[2/3]"
                  />
                  {selectedBook.progressPercent > 0 && (
                    <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/60">
                      <div
                        className="h-full bg-[#14b8a6]"
                        style={{ width: `${Math.min(100, selectedBook.progressPercent)}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Primary Action + Even 5-Icon Utility Bar */}
                <div className="space-y-2 max-w-[300px] mx-auto lg:max-w-none">
                  <button
                    type="button"
                    onClick={() => handlePlayBook(selectedBook, 0)}
                    title={selectedBook.progressPercent > 0 ? 'Resume audiobook' : 'Play audiobook'}
                    className="w-full h-11 rounded-xl bg-[#14b8a6] hover:bg-[#2dd4bf] text-[#061211] font-semibold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    <span>{selectedBook.progressPercent > 0 ? `Resume · ${selectedBook.progressPercent}%` : 'Play'}</span>
                  </button>

                  <div className="grid grid-cols-5 gap-1.5">
                    <IconButton
                      icon={<Layers className={isBookQueued ? 'text-[#14b8a6]' : ''} />}
                      title={isBookQueued ? 'Remove from AI processing queue' : 'Add book to AI processing queue'}
                      size="sm"
                      variant={isBookQueued ? 'active' : 'default'}
                      className="!min-w-0 !px-0 w-full"
                      loading={bookActionBusy === 'queue-toggle'}
                      onClick={() =>
                        void handleStudioAction(
                          'queue-toggle',
                          {
                            action: 'update_book_settings',
                            bookKey: selectedBook.bookKey,
                            title: selectedBook.title,
                            author: selectedBook.author,
                            thumb: selectedBook.coverUrl,
                            queueEnabled: !isBookQueued,
                          },
                          isBookQueued ? 'Removed from queue' : 'Added to AI queue'
                        )
                      }
                    />
                    <IconButton
                      icon={<Sparkles />}
                      title="Generate AI cover art"
                      size="sm"
                      variant="default"
                      className="!min-w-0 !px-0 w-full"
                      loading={bookActionBusy === 'cover'}
                      onClick={() =>
                        void handleStudioAction(
                          'cover',
                          {
                            action: 'generate_book_cover',
                            bookKey: selectedBook.bookKey,
                            activateImmediately: true,
                          },
                          'AI cover generated'
                        )
                      }
                    />
                    <IconButton
                      icon={<Pencil />}
                      title="Edit metadata"
                      size="sm"
                      variant={editingBookMeta ? 'active' : 'default'}
                      className="!min-w-0 !px-0 w-full"
                      onClick={() => setEditingBookMeta((e) => !e)}
                    />
                    <IconButton
                      icon={<Bookmark className={selectedBook.onBedside ? 'fill-current text-[#14b8a6]' : ''} />}
                      title={selectedBook.onBedside ? 'Remove from Bedside' : 'Add to Bedside'}
                      size="sm"
                      variant={selectedBook.onBedside ? 'active' : 'default'}
                      className="!min-w-0 !px-0 w-full"
                      onClick={() =>
                        void handleBookReadingState(selectedBook, { onBedsideTable: !selectedBook.onBedside })
                      }
                    />
                    <IconButton
                      icon={<CheckCircle2 className={selectedBook.isFinished ? 'text-[#22c55e]' : ''} />}
                      title={selectedBook.isFinished ? 'Mark unread' : 'Mark finished'}
                      size="sm"
                      variant={selectedBook.isFinished ? 'active' : 'default'}
                      className="!min-w-0 !px-0 w-full"
                      onClick={() =>
                        void handleBookReadingState(selectedBook, {
                          readingStatus: selectedBook.isFinished ? 'unstarted' : 'finished',
                        })
                      }
                    />
                  </div>
                </div>

                {/* Compact Grade Card tucked cleanly under Cover */}
                <button
                  type="button"
                  title="Grade this book"
                  onClick={() =>
                    setGradingTarget({
                      itemKey: `book:${selectedBook.bookKey}`,
                      title: selectedBook.title,
                      subtitle: selectedBook.author,
                      posterUrl: selectedBook.coverUrl,
                      mediaType: 'book',
                    })
                  }
                  className="w-full max-w-[300px] mx-auto lg:max-w-none p-3.5 rounded-2xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6]/60 transition-colors cursor-pointer flex flex-col items-center gap-2"
                >
                  <div className="w-full flex items-center justify-between text-sm">
                    <span className="font-medium text-[#9aa6b8]">Grade</span>
                    <Badge tone={bookGrade?.overallScore !== undefined ? 'accent' : 'neutral'}>
                      {bookGrade?.overallScore !== undefined ? `${bookGrade.overallScore} / 10` : 'Rate'}
                    </Badge>
                  </div>
                  <HexagonRadarPlot
                    categories={GRADE_CATEGORIES.book}
                    scores={bookGrade?.categories || {}}
                    size={162}
                  />
                </button>
              </div>

              {/* Right Column: Editorial Meta + AI Readiness + Collapsible Synopsis + Chapters */}
              <div className="lg:col-span-8 space-y-5 min-w-0">
                {editingBookMeta ? (
                  <div className="p-4 rounded-2xl bg-[#0d1016] border border-white/[0.1] space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <TextField
                        label="Title"
                        value={bookMetaDraft.title}
                        onChange={(e) => setBookMetaDraft((p) => ({ ...p, title: e.target.value }))}
                      />
                      <TextField
                        label="Author"
                        value={bookMetaDraft.author}
                        onChange={(e) => setBookMetaDraft((p) => ({ ...p, author: e.target.value }))}
                      />
                      <TextField
                        label="Narrator"
                        value={bookMetaDraft.narrator}
                        onChange={(e) => setBookMetaDraft((p) => ({ ...p, narrator: e.target.value }))}
                      />
                      <TextField
                        label="Year"
                        value={bookMetaDraft.publishedYear}
                        onChange={(e) =>
                          setBookMetaDraft((p) => ({ ...p, publishedYear: e.target.value }))
                        }
                      />
                      <TextField
                        label="Genre"
                        value={bookMetaDraft.genre}
                        onChange={(e) => setBookMetaDraft((p) => ({ ...p, genre: e.target.value }))}
                        className="sm:col-span-2"
                      />
                    </div>
                    <textarea
                      rows={4}
                      value={bookMetaDraft.synopsis}
                      onChange={(e) => setBookMetaDraft((p) => ({ ...p, synopsis: e.target.value }))}
                      placeholder="Synopsis"
                      className="w-full p-3 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base text-white focus:border-[#14b8a6] focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <IconButton icon={<X />} title="Cancel" onClick={() => setEditingBookMeta(false)} />
                      <IconButton
                        icon={<Check />}
                        title="Save metadata"
                        variant="primary"
                        loading={bookActionBusy === 'meta'}
                        onClick={async () => {
                          await handleStudioAction(
                            'meta',
                            {
                              action: 'edit_book_metadata',
                              bookKey: selectedBook.bookKey,
                              ...bookMetaDraft,
                            },
                            'Metadata saved'
                          );
                          setEditingBookMeta(false);
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Author & Metadata Pills */}
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setAuthorDialogName(selectedBook.author)}
                        className="text-xl font-semibold text-[#5eead4] hover:underline cursor-pointer text-left"
                      >
                        {selectedBook.author}
                      </button>
                      <div className="flex flex-wrap items-center gap-2">
                        {selectedBook.releaseYear && (
                          <Badge tone="neutral">{selectedBook.releaseYear}</Badge>
                        )}
                        {selectedBook.genre && <Badge tone="neutral">{selectedBook.genre}</Badge>}
                        {showNarrator && (
                          <Badge tone="neutral" title="Narrator">
                            <span className="inline-flex items-center gap-1">
                              <Mic className="w-3.5 h-3.5" />
                              {selectedBook.narrator}
                            </span>
                          </Badge>
                        )}
                        <Badge tone="neutral">{selectedBook.chapters.length} ch</Badge>
                        {totalDurSec > 0 && (
                          <Badge tone="neutral">{formatDurationHuman(totalDurSec)}</Badge>
                        )}
                        {isBookQueued && <Badge dot tone="accent">Queued</Badge>}
                      </div>
                    </div>

                    {/* AI Readiness Strip (Flat Hairline-Divided Bar) */}
                    <div className="grid grid-cols-3 divide-x divide-white/[0.06] rounded-xl bg-[#0d1016] border border-white/[0.07] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => {
                          setBookModalTab('ai');
                          setBookAiSubTab('text');
                        }}
                        className="px-3.5 py-2.5 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <div className="text-xs text-[#7b879c]">Text</div>
                        <div className="text-base font-semibold tabular-nums text-white mt-0.5">
                          {readyTextCount}/{selectedBook.chapters.length}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBookModalTab('ai');
                          setBookAiSubTab('scenes');
                        }}
                        className="px-3.5 py-2.5 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <div className="text-xs text-[#7b879c]">Scenes</div>
                        <div className="text-base font-semibold tabular-nums text-white mt-0.5">
                          {readyScenesCount}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBookModalTab('ai');
                          setBookAiSubTab('art');
                        }}
                        className="px-3.5 py-2.5 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <div className="text-xs text-[#7b879c]">Art</div>
                        <div className="text-base font-semibold tabular-nums text-[#5eead4] mt-0.5">
                          {readyArtCount}
                        </div>
                      </button>
                    </div>

                    {/* Collapsible Clean Synopsis */}
                    {cleanSynopsis && (
                      <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2">
                        <p
                          className={cn(
                            'text-base text-[#cbd4e1] leading-relaxed whitespace-pre-line',
                            !bookSynopsisExpanded && 'line-clamp-4'
                          )}
                        >
                          {cleanSynopsis}
                        </p>
                        {cleanSynopsis.length > 260 && (
                          <button
                            type="button"
                            onClick={() => setBookSynopsisExpanded((e) => !e)}
                            className="inline-flex items-center gap-1 text-sm font-medium text-[#5eead4] hover:text-white cursor-pointer"
                          >
                            {bookSynopsisExpanded ? (
                              <>
                                <ChevronUp className="w-4 h-4" />
                                <span>Less</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-4 h-4" />
                                <span>More</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Cover Gallery */}
                {Array.isArray(bookEnrichment?.availableCovers) &&
                  bookEnrichment.availableCovers.length > 0 && (
                    <div className="space-y-2">
                      <span className="text-sm font-semibold text-[#9aa6b8]">Covers</span>
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {bookEnrichment.availableCovers.map((cov: any) => (
                          <button
                            key={cov.url}
                            type="button"
                            title={`Use ${cov.label}`}
                            onClick={() =>
                              void handleStudioAction(
                                'cover-pick',
                                {
                                  action: 'edit_book_metadata',
                                  bookKey: selectedBook.bookKey,
                                  customCoverUrl: cov.url,
                                  useCustomCover: true,
                                },
                                'Cover updated'
                              )
                            }
                            className="w-14 h-20 rounded-lg overflow-hidden border border-white/[0.1] hover:border-[#14b8a6] shrink-0 cursor-pointer"
                          >
                            <MediaThumb
                              src={proxyImageUrl(cov.url)}
                              alt={cov.label}
                              fallback={<BookOpen />}
                              className="w-full h-full"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Chapters List (immediately visible without scrolling past a wall of text) */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-semibold text-white">Chapters</span>
                      <Badge tone="neutral">{selectedBook.chapters.length}</Badge>
                    </div>
                    {selectedBook.chapters.length > 12 && (
                      <SearchBar
                        value={bookChapterSearch}
                        onChange={setBookChapterSearch}
                        placeholder="Filter"
                        className="w-48"
                      />
                    )}
                  </div>

                  <div className="rounded-xl bg-[#0d1016] border border-white/[0.07] divide-y divide-white/[0.05] max-h-[420px] overflow-y-auto">
                    {visibleBookChapters.map(({ ch, idx }) => {
                      const sm = resolveChapterStudioMeta(selectedBook, ch, idx);
                      const hasTranscript = Boolean(sm?.synced_lyrics);
                      const artCount = (sm?.images || []).filter(
                        (i: any) => i.url && !String(i.url).endsWith('.svg')
                      ).length;
                      return (
                        <div
                          key={ch.id || idx}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-white/[0.02] transition-colors"
                        >
                          <div
                            onClick={() => handlePlayBook(selectedBook, idx)}
                            className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                          >
                            <span className="w-7 text-sm font-mono tabular-nums text-[#657185] text-right shrink-0">
                              {idx + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-base font-medium text-white truncate">
                                {ch.title || ch.name}
                              </div>
                              <div className="flex items-center gap-2 text-xs text-[#7f8ba0] mt-0.5 tabular-nums">
                                {ch.durationMs && <span>{formatDurationHuman(ch.durationMs / 1000)}</span>}
                                {hasTranscript && <Badge tone="ok">Text</Badge>}
                                {artCount > 0 && <Badge tone="accent">{artCount} Art</Badge>}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <IconButton
                              icon={<FileText />}
                              title="Transcript"
                              size="sm"
                              variant={hasTranscript ? 'active' : 'ghost'}
                              onClick={() =>
                                setTranscriptModalBook({ book: selectedBook, chapterIdx: idx })
                              }
                            />
                            <IconButton
                              icon={<ImageIcon />}
                              title="Scene curator"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setBookModalTab('ai');
                                setBookAiSubTab('scenes');
                              }}
                            />
                            <IconButton
                              icon={<Volume2 />}
                              title="Voice studio"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setBookModalTab('ai');
                                setBookAiSubTab('voice');
                              }}
                            />
                            <IconButton
                              icon={<Play />}
                              title={`Play chapter ${idx + 1}`}
                              size="sm"
                              variant="primary"
                              onClick={() => handlePlayBook(selectedBook, idx)}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Audiobook Detail: AI Tab (Text / Scenes / Art / Voice) */}
        {selectedBook && bookModalTab === 'ai' && (
          <div className="space-y-5">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {(['text', 'scenes', 'art', 'voice'] as const).map((sub) => (
                <TextButton
                  key={sub}
                  size="sm"
                  active={bookAiSubTab === sub}
                  onClick={() => setBookAiSubTab(sub)}
                >
                  {sub === 'text' ? 'Text' : sub === 'scenes' ? 'Scenes' : sub === 'art' ? 'Art' : 'Voice'}
                </TextButton>
              ))}
            </div>

            {/* AI Subtab: TEXT (Whisper Speech-to-Text — zero manual typing!) */}
            {bookAiSubTab === 'text' && (
              <div className="space-y-2.5">
                {selectedBook.chapters.map((ch, idx) => {
                  const sm = resolveChapterStudioMeta(selectedBook, ch, idx);
                  const chapterKey = sm?.chapter_key || ch.ratingKey || `${selectedBook.bookKey}::ch${idx + 1}`;
                  const status = sm?.transcription_status || 'idle';
                  const hasLines = Boolean(sm?.synced_lyrics);
                  return (
                    <div
                      key={chapterKey}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-semibold text-white truncate">
                            {idx + 1}. {ch.title || ch.name}
                          </span>
                          <Badge
                            tone={
                              status === 'completed'
                                ? 'ok'
                                : status === 'processing'
                                ? 'info'
                                : status === 'failed'
                                ? 'danger'
                                : 'neutral'
                            }
                          >
                            {status}
                          </Badge>
                        </div>
                        {status === 'processing' && (
                          <ProgressBar percent={Number(sm?.transcription_progress || 10)} height="sm" />
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {hasLines && (
                          <IconButton
                            icon={<FileText />}
                            title="View synced transcript"
                            size="sm"
                            onClick={() =>
                              setTranscriptModalBook({ book: selectedBook, chapterIdx: idx })
                            }
                          />
                        )}
                        <TextButton
                          size="sm"
                          variant={hasLines ? 'default' : 'primary'}
                          disabled={bookActionBusy === `tx-${chapterKey}`}
                          onClick={() =>
                            void handleStudioAction(
                              `tx-${chapterKey}`,
                              {
                                action: 'run_chapter_task',
                                bookKey: selectedBook.bookKey,
                                bookTitle: selectedBook.title,
                                author: selectedBook.author,
                                chapterKey,
                                chapterTitle: ch.title || ch.name,
                                chapterIndex: idx + 1,
                                filePath: ch.path,
                                taskType: 'transcribe',
                                forceRestart: hasLines,
                                runInBackground: true,
                              },
                              'Transcription queued'
                            )
                          }
                        >
                          {hasLines ? 'Redo' : 'Transcribe'}
                        </TextButton>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* AI Subtab: SCENES */}
            {bookAiSubTab === 'scenes' && (
              <div className="space-y-4">
                {selectedBook.chapters.map((ch, idx) => {
                  const sm = resolveChapterStudioMeta(selectedBook, ch, idx);
                  const chapterKey = sm?.chapter_key || ch.ratingKey || `${selectedBook.bookKey}::ch${idx + 1}`;
                  const scenes: any[] = Array.isArray(sm?.images) ? sm.images : [];
                  return (
                    <Card key={chapterKey} padding="sm" className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-base font-semibold text-white truncate">
                            {idx + 1}. {ch.title || ch.name}
                          </span>
                          <Badge tone="neutral">{scenes.length}</Badge>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <IconButton
                            icon={<Sparkles />}
                            title="Detect scenes with LLM"
                            size="sm"
                            loading={bookActionBusy === `sc-${chapterKey}`}
                            onClick={() =>
                              void handleStudioAction(
                                `sc-${chapterKey}`,
                                {
                                  action: 'run_chapter_task',
                                  bookKey: selectedBook.bookKey,
                                  bookTitle: selectedBook.title,
                                  author: selectedBook.author,
                                  chapterKey,
                                  chapterTitle: ch.title || ch.name,
                                  chapterIndex: idx + 1,
                                  filePath: ch.path,
                                  taskType: 'detect_scenes',
                                  runInBackground: true,
                                },
                                'Scene detection started'
                              )
                            }
                          />
                          <IconButton
                            icon={<ImageIcon />}
                            title="Paint detected scenes"
                            size="sm"
                            variant="primary"
                            disabled={scenes.length === 0}
                            loading={bookActionBusy === `pt-${chapterKey}`}
                            onClick={() =>
                              void handleStudioAction(
                                `pt-${chapterKey}`,
                                {
                                  action: 'run_chapter_task',
                                  bookKey: selectedBook.bookKey,
                                  bookTitle: selectedBook.title,
                                  author: selectedBook.author,
                                  chapterKey,
                                  chapterIndex: idx + 1,
                                  taskType: 'paint_scenes',
                                  runInBackground: true,
                                },
                                'Painting scenes'
                              )
                            }
                          />
                        </div>
                      </div>
                      {scenes.length > 0 && (
                        <div className="space-y-2">
                          {scenes.map((sc: any, si: number) => (
                            <div
                              key={sc.id || si}
                              className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <Badge tone="accent">
                                    {formatClock(sc.startSec)} – {formatClock(sc.endSec)}
                                  </Badge>
                                  <span className="text-sm font-semibold text-white truncate">
                                    {sc.sceneTitle || sc.title || `Scene ${si + 1}`}
                                  </span>
                                </div>
                                {sc.prompt && (
                                  <p className="text-sm text-[#7f8ba0] line-clamp-2 mt-1">{sc.prompt}</p>
                                )}
                              </div>
                              <IconButton
                                icon={<RotateCw />}
                                title="Regenerate scene image"
                                size="sm"
                                loading={bookActionBusy === `regen-${sc.id}`}
                                onClick={() =>
                                  void handleStudioAction(
                                    `regen-${sc.id}`,
                                    {
                                      action: 'regenerate_single_scene',
                                      bookKey: selectedBook.bookKey,
                                      bookTitle: selectedBook.title,
                                      author: selectedBook.author,
                                      chapterKey,
                                      imageId: sc.id,
                                      sceneIndex: si,
                                    },
                                    'Scene regenerated'
                                  )
                                }
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}

            {/* AI Subtab: ART (Consistent curate_images delete payload!) */}
            {bookAiSubTab === 'art' && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <span className="text-sm font-semibold text-[#aeb8c9]">Style</span>
                  <div className="flex flex-wrap gap-2">
                    {UNIFIED_ART_STYLES.map((style) => (
                      <TextButton
                        key={style}
                        size="sm"
                        active={(selectedBook.studioMeta?.art_style || 'Auto') === style}
                        onClick={() =>
                          void handleStudioAction(
                            `style-${style}`,
                            {
                              action: 'update_book_settings',
                              bookKey: selectedBook.bookKey,
                              artStyle: style,
                            },
                            `Style: ${style}`
                          )
                        }
                      >
                        {style}
                      </TextButton>
                    ))}
                  </div>
                </div>

                {(() => {
                  const painted: Array<{ img: any; chapterKey: string; chTitle: string }> = [];
                  selectedBook.chapters.forEach((ch, idx) => {
                    const sm = resolveChapterStudioMeta(selectedBook, ch, idx);
                    const ck = sm?.chapter_key || ch.ratingKey || `${selectedBook.bookKey}::ch${idx + 1}`;
                    for (const img of sm?.images || []) {
                      if (img.url && !String(img.url).endsWith('.svg')) {
                        painted.push({ img, chapterKey: ck, chTitle: ch.title || `Ch ${idx + 1}` });
                      }
                    }
                  });
                  if (painted.length === 0) return <EmptyState icon={<ImageIcon />} title="Art" />;
                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                      {painted.map(({ img, chapterKey, chTitle }) => (
                        <div
                          key={img.id || img.url}
                          className="rounded-2xl bg-[#0d1016] border border-white/[0.07] overflow-hidden flex flex-col"
                        >
                          <MediaThumb
                            src={img.url}
                            alt={img.sceneTitle || chTitle}
                            fallback={<ImageIcon />}
                            className="w-full aspect-video"
                          />
                          <div className="p-3 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-white truncate">
                                {img.sceneTitle || chTitle}
                              </div>
                              <div className="text-sm text-[#7f8ba0] tabular-nums">
                                {formatClock(img.startSec)} – {formatClock(img.endSec)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <IconButton
                                icon={<Check />}
                                title={img.kept === false ? 'Keep image' : 'Kept'}
                                size="sm"
                                variant={img.kept === false ? 'default' : 'active'}
                                onClick={() =>
                                  void handleStudioAction('curate-keep', {
                                    action: 'curate_images',
                                    chapterKey,
                                    imageId: img.id,
                                    subAction: 'keep',
                                  })
                                }
                              />
                              <IconButton
                                icon={<BookOpen />}
                                title="Set as book cover"
                                size="sm"
                                onClick={() =>
                                  void handleStudioAction(
                                    'set-cover',
                                    {
                                      action: 'edit_book_metadata',
                                      bookKey: selectedBook.bookKey,
                                      customCoverUrl: img.url,
                                      useCustomCover: true,
                                    },
                                    'Cover updated'
                                  )
                                }
                              />
                              <IconButton
                                icon={<Trash2 />}
                                title="Delete image"
                                size="sm"
                                variant="danger"
                                onClick={() =>
                                  void handleStudioAction(
                                    `del-img-${img.id}`,
                                    {
                                      action: 'curate_images',
                                      chapterKey,
                                      imageId: img.id,
                                      subAction: 'delete',
                                    },
                                    'Image deleted'
                                  )
                                }
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* AI Subtab: VOICE */}
            {bookAiSubTab === 'voice' && (
              <div className="space-y-5">
                <AudiobookVoicePicker
                  enabled={voiceDraft.enabled}
                  onToggleEnabled={(en) => setVoiceDraft((p) => ({ ...p, enabled: en }))}
                  selectedStyles={voiceDraft.styles}
                  onToggleStyle={(id) =>
                    setVoiceDraft((p) => ({
                      ...p,
                      styles: p.styles.includes(id)
                        ? p.styles.filter((x) => x !== id)
                        : [...p.styles, id],
                    }))
                  }
                  selectedPersons={voiceDraft.persons}
                  onTogglePerson={(id) =>
                    setVoiceDraft((p) => ({
                      ...p,
                      persons: p.persons.includes(id)
                        ? p.persons.filter((x) => x !== id)
                        : [...p.persons, id],
                    }))
                  }
                  saving={bookActionBusy === 'voice-save'}
                  onSave={() =>
                    void handleStudioAction(
                      'voice-save',
                      {
                        action: 'update_book_settings',
                        bookKey: selectedBook.bookKey,
                        enhanceAudioEnabled: voiceDraft.enabled,
                        activePersonas: voiceDraft.styles,
                        activeTimbres: voiceDraft.persons,
                        voicePreset: voiceDraft.persons[0] || 'original',
                      },
                      'Voice settings saved'
                    )
                  }
                />

                <div className="space-y-2">
                  {selectedBook.chapters.map((ch, idx) => {
                    const sm = resolveChapterStudioMeta(selectedBook, ch, idx);
                    const chapterKey = sm?.chapter_key || ch.ratingKey || `${selectedBook.bookKey}::ch${idx + 1}`;
                    const voices: Record<string, string> = sm?.processed_voices || {};
                    return (
                      <div
                        key={chapterKey}
                        className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-base font-semibold text-white truncate">
                            {idx + 1}. {ch.title || ch.name}
                          </span>
                          <IconButton
                            icon={<Volume2 />}
                            title="Enhance chapter voice"
                            size="sm"
                            variant="primary"
                            loading={bookActionBusy === `enh-${chapterKey}`}
                            onClick={() =>
                              void handleStudioAction(
                                `enh-${chapterKey}`,
                                {
                                  action: 'run_chapter_task',
                                  bookKey: selectedBook.bookKey,
                                  bookTitle: selectedBook.title,
                                  author: selectedBook.author,
                                  chapterKey,
                                  chapterIndex: idx + 1,
                                  filePath: ch.path,
                                  taskType: 'enhance',
                                  voicePreset: voiceDraft.persons[0] || 'studio_clarity',
                                  runInBackground: true,
                                },
                                'Voice processing queued'
                              )
                            }
                          />
                        </div>
                        {Object.keys(voices).length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {Object.entries(voices).map(([presetKey, filePath]) => (
                              <div key={presetKey} className="inline-flex items-center gap-1">
                                <TextButton
                                  size="sm"
                                  active={sm?.voice_preset === presetKey}
                                  onClick={() =>
                                    void handleStudioAction(
                                      `setv-${presetKey}`,
                                      {
                                        action: 'set_active_voice',
                                        bookKey: selectedBook.bookKey,
                                        chapterKey,
                                        voicePreset: presetKey,
                                        filePath,
                                      },
                                      `Voice: ${presetKey}`
                                    )
                                  }
                                >
                                  {presetKey}
                                </TextButton>
                                <IconButton
                                  icon={<Trash2 />}
                                  title={`Delete ${presetKey}`}
                                  size="sm"
                                  variant="danger"
                                  onClick={() =>
                                    void handleStudioAction('delv', {
                                      action: 'delete_voice_alternative',
                                      bookKey: selectedBook.bookKey,
                                      chapterKey,
                                      presetKey,
                                    })
                                  }
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ═══════════════════════════════════════════════════════════
          LIGHTBOX: IMMICH PHOTOS & VIDEOS
         ═══════════════════════════════════════════════════════════ */}
      {lightboxState && activeLightboxItem && (
        <div
          className="fixed inset-0 z-[340] bg-black/94 backdrop-blur-md flex flex-col"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightboxState(null);
          }}
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.07] bg-[#0d1016] shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-base sm:text-lg font-semibold text-white truncate">
                {activeLightboxItem.title}
              </span>
              <Badge tone="neutral">
                {lightboxState.index + 1} / {lightboxState.items.length}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <IconButton
                icon={<Info />}
                title="Toggle metadata & device sync sidebar"
                size="sm"
                active={lightboxMetaOpen}
                onClick={() => setLightboxMetaOpen((v) => !v)}
              />
              <a
                href={activeLightboxItem.streamUrl}
                download={activeLightboxItem.name || activeLightboxItem.title}
                title="Download original"
                className="inline-flex items-center justify-center h-10 w-10 rounded-lg bg-[#1b212b] border border-white/[0.1] text-[#dce3ee] hover:text-white"
              >
                <Download className="w-5 h-5" />
              </a>
              <IconButton
                icon={<X />}
                title="Close lightbox (Esc)"
                size="sm"
                variant="ghost"
                onClick={() => setLightboxState(null)}
              />
            </div>
          </div>

          <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
            <div className="relative flex-1 flex items-center justify-center p-4 overflow-hidden">
              {lightboxState.items.length > 1 && (
                <>
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 z-10">
                    <IconButton
                      icon={<ChevronLeft />}
                      title="Previous (Left Arrow)"
                      onClick={() =>
                        setLightboxState((prev) =>
                          prev
                            ? { ...prev, index: (prev.index - 1 + prev.items.length) % prev.items.length }
                            : null
                        )
                      }
                    />
                  </div>
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 z-10">
                    <IconButton
                      icon={<ChevronRight />}
                      title="Next (Right Arrow)"
                      onClick={() =>
                        setLightboxState((prev) =>
                          prev ? { ...prev, index: (prev.index + 1) % prev.items.length } : null
                        )
                      }
                    />
                  </div>
                </>
              )}

              {activeLightboxItem.category === 'video' ? (
                <video
                  key={activeLightboxItem.id}
                  src={activeLightboxItem.streamUrl}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-full max-w-full rounded-xl"
                />
              ) : (
                <img
                  src={activeLightboxItem.streamUrl || activeLightboxItem.posterUrl}
                  alt={activeLightboxItem.title}
                  className="max-h-full max-w-full object-contain rounded-xl"
                />
              )}
            </div>

            {lightboxMetaOpen && (
              <aside className="w-full lg:w-[360px] border-t lg:border-t-0 lg:border-l border-white/[0.07] bg-[#11141a] p-4 space-y-4 overflow-y-auto shrink-0 max-h-[38dvh] lg:max-h-none">
                <div className="space-y-2 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                  <div className="text-base font-semibold text-white break-all">
                    {activeLightboxItem.name || activeLightboxItem.title}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeLightboxItem.extension && (
                      <Badge tone="accent">{activeLightboxItem.extension}</Badge>
                    )}
                    {activeLightboxItem.width && activeLightboxItem.height && (
                      <Badge tone="neutral">
                        {activeLightboxItem.width} × {activeLightboxItem.height}
                      </Badge>
                    )}
                    {activeLightboxItem.sizeBytes > 0 && (
                      <Badge tone="neutral">{formatBytes(activeLightboxItem.sizeBytes)}</Badge>
                    )}
                  </div>
                  {(activeLightboxItem.city || activeLightboxItem.country) && (
                    <div className="flex items-center gap-1.5 text-sm text-[#cbd4e1] pt-1">
                      <MapPin className="w-4 h-4 text-[#14b8a6]" />
                      <span>
                        {[activeLightboxItem.city, activeLightboxItem.country].filter(Boolean).join(', ')}
                      </span>
                    </div>
                  )}
                  {(activeLightboxItem.dateTimeOriginal || activeLightboxItem.addedAt) && (
                    <div className="text-sm text-[#7f8ba0] tabular-nums">
                      {new Date(
                        activeLightboxItem.dateTimeOriginal || activeLightboxItem.addedAt
                      ).toLocaleString()}
                    </div>
                  )}
                </div>

                <ConnectedDevicesToggle
                  media={{
                    id: activeLightboxItem.id,
                    title: activeLightboxItem.name || activeLightboxItem.title,
                    category: activeLightboxItem.category || 'photo',
                    streamUrl: activeLightboxItem.streamUrl,
                    sizeBytes: activeLightboxItem.sizeBytes,
                    provenance: 'Immich',
                  }}
                />
              </aside>
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════
          SHARED DIALOGS & OVERLAYS
         ═══════════════════════════════════════════════════════════ */}
      {detailsMedia && (
        <MediaDetailsModal
          item={detailsMedia}
          onClose={() => setDetailsMedia(null)}
        />
      )}

      {personModalId !== null && (
        <PersonDetailsModal
          personId={personModalId}
          onClose={() => setPersonModalId(null)}
          onSelectMedia={(media) => {
            setPersonModalId(null);
            setDetailsMedia(media);
          }}
        />
      )}

      {playingVideoState && (
        <VideoPlayerOverlay
          video={playingVideoState.video}
          episodes={playingVideoState.episodes}
          onClose={() => setPlayingVideoState(null)}
          onSelectEpisode={(ep) =>
            setPlayingVideoState((prev) => (prev ? { ...prev, video: ep } : null))
          }
        />
      )}

      {gradingTarget && (
        <MediaGradingDialog
          open={Boolean(gradingTarget)}
          onClose={() => setGradingTarget(null)}
          itemKey={gradingTarget.itemKey}
          title={gradingTarget.title}
          subtitle={gradingTarget.subtitle}
          posterUrl={gradingTarget.posterUrl}
          mediaType={gradingTarget.mediaType}
          initialRating={ratingsMap[gradingTarget.itemKey] || null}
          onSaveRating={handleSaveRating}
          onDeleteRating={handleDeleteRating}
        />
      )}

      <AuthorDetailsDialog
        open={Boolean(authorDialogName)}
        authorName={authorDialogName}
        onClose={() => setAuthorDialogName(null)}
        allBooks={allBooks}
        onSelectBook={(b) => {
          setBookModalTab('book');
          setSelectedBookKey(b.bookKey);
        }}
      />

      {transcriptModalBook && (
        <AudiobookTranscriptDialog
          open={Boolean(transcriptModalBook)}
          onClose={() => setTranscriptModalBook(null)}
          bookTitle={transcriptModalBook.book.title}
          bookAuthor={transcriptModalBook.book.author}
          bookCoverUrl={transcriptModalBook.book.coverUrl}
          initialChapterIndex={transcriptModalBook.chapterIdx}
          chapters={transcriptModalBook.book.chapters.map((ch, idx) => {
            const sm = resolveChapterStudioMeta(transcriptModalBook.book, ch, idx);
            return {
              index: idx,
              title: ch.title || ch.name || `Chapter ${idx + 1}`,
              syncedLyrics: parseLrcToLines(sm?.synced_lyrics),
              durationSec: ch.durationMs ? ch.durationMs / 1000 : undefined,
            };
          })}
        />
      )}

      <UnifiedCleanerDialog
        open={cleanerOpen}
        bookKey={selectedBook?.bookKey}
        bookTitle={selectedBook?.title}
        onClose={() => setCleanerOpen(false)}
        onSuccess={() => void fetchAudiobookStudio()}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteTarget)}
        onClose={() => setConfirmDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete"
        message={confirmDeleteTarget?.title}
        variant="danger"
        confirmTitle="Delete permanently"
        loading={deletingBusy}
      />
    </div>
  );
}
