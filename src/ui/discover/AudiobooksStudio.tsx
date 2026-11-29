'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Layers,
  FileEdit,
  Sparkles,
  Settings,
  Pause,
  Play,
  RefreshCw,
  FileText,
  Film,
  Image as ImageIcon,
  Palette,
  Volume2,
  Plus,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  ChevronsUp,
  Check,
  X,
  Save,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  ListOrdered,
  RotateCcw,
  User,
  MapPin,
  Square,
  Shuffle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { BookVisualPortfolio } from '@/lib/audiobookStudioShared';
import {
  IconButton,
  TextButton,
  Modal,
  ConfirmDialog,
  Switch,
  Select,
  NumberField,
  TextField,
  SearchBar,
  IconTabs,
  Card,
  Badge,
  ProgressBar,
  EmptyState,
  MediaThumb,
} from '@/ui/primitives';
import {
  UnifiedCleanerDialog,
  AudiobookVoicePicker,
  AudiobookArtbookDialog,
  AudiobookLightboxDialog,
  AudiobookTranscriptDialog,
  AuthorDetailsDialog,
  UNIFIED_ART_STYLES,
} from '@/ui/shared';
import type { LightboxImageItem } from '@/ui/shared';
import { formatClock, formatDurationHuman, proxyImageUrl } from '@/ui/utils/format';
import { parseBookMeta, canonicalizeAuthor, inferBookGenre } from '@/ui/utils/bookMeta';

export type AudiobooksSubTab = 'books' | 'collections' | 'renamer' | 'ai' | 'queue_settings';

interface ParsedLine {
  timeSec: number;
  text: string;
}

interface BookChapterTrack {
  chapterKey: string;
  index: number;
  title: string;
  filePath: string;
  durationSec: number;
  streamUrl?: string;
}

interface MergedBook {
  bookKey: string;
  title: string;
  rawTitle: string;
  author: string;
  translator: string | null;
  narrator: string | null;
  genre: string;
  releaseYear: string;
  coverUrl: string;
  originalCoverUrl: string;
  customCoverUrl: string;
  useCustomCover: boolean;
  summary: string;
  authorBio: string;
  folder: string;
  libraryId: string;
  inferredCollection: string | null;
  bookNumber: number | null;
  chapters: BookChapterTrack[];
  totalDurationSec: number;
  dbBook: any | null;
  queueEnabled: boolean;
  queuePriority: number;
  transcribeEnabled: boolean;
  sceningEnabled: boolean;
  illustrateEnabled: boolean;
  enhanceAudioEnabled: boolean;
  artStyle: string;
  artFocus: string;
  imagesPerChapter: number;
  customPrompt: string;
  voicePreset: string;
  enhancePreset: string;
  activePersonas: string[];
  activeTimbres: string[];
  transcribedCount: number;
  scenedCount: number;
  illustratedCount: number;
  enhancedCount: number;
}

interface MergedCollection {
  id: string;
  name: string;
  author: string;
  description?: string;
  bookKeys: string[];
  source: 'manual' | 'ai' | 'inferred';
}

const VOICE_MASTERING_OPTIONS = [
  { value: 'clear_voice', label: 'Clear Voice' },
  { value: 'warm_bass', label: 'Warm Bass' },
  { value: 'deep_pitch', label: 'Deep Pitch' },
  { value: 'crisp_treble', label: 'Crisp Treble' },
  { value: 'bright_pitch', label: 'Bright Pitch' },
  { value: 'night_compress', label: 'Night Compress' },
  { value: 'original', label: 'Original' },
];

const ART_FOCUS_OPTIONS = [
  { value: 'auto-choice', label: 'Auto' },
  { value: 'characters', label: 'Characters' },
  { value: 'ambient', label: 'Ambient' },
  { value: 'theme', label: 'Theme' },
  { value: 'landscapes', label: 'Landscapes' },
];

const RENAME_TEMPLATES = [
  { value: '{Author} - {Title} ({Year}) [{AudioVersion}]', label: 'Author - Title (Year) [Version]' },
  { value: '{Author} - {Collection} #{BookNum} - {Title} ({Year})', label: 'Author - Series #N - Title (Year)' },
  { value: '{Title} - {Author} ({Year})', label: 'Title - Author (Year)' },
  { value: '{Collection} - {BookNum} - {Title}', label: 'Series - N - Title' },
];

function parseSyncedLyrics(raw: unknown): ParsedLine[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((item: any) => ({
        timeSec: Number(item?.timeSec ?? item?.time ?? 0) || 0,
        text: String(item?.text ?? '').trim(),
      }))
      .filter((l) => l.text.length > 0);
  }
  const str = String(raw).trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) return parseSyncedLyrics(parsed);
    } catch {
      // Fall through to LRC line parser
    }
  }
  const lines: ParsedLine[] = [];
  for (const rawLine of str.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const m = trimmed.match(/^\[(?:(\d+):)?(\d{1,2}):(\d{2}(?:\.\d+)?)\]\s*(.*)$/);
    if (m) {
      const hrs = m[1] ? parseInt(m[1], 10) : 0;
      const mins = parseInt(m[2], 10);
      const secs = parseFloat(m[3]);
      const text = (m[4] || '').trim();
      if (text) lines.push({ timeSec: hrs * 3600 + mins * 60 + secs, text });
    } else {
      lines.push({ timeSec: 0, text: trimmed });
    }
  }
  return lines;
}

function serializeSyncedLyrics(lines: ParsedLine[]): string {
  return lines
    .map((l) => {
      const sec = Math.max(0, Number(l.timeSec) || 0);
      const mins = Math.floor(sec / 60);
      const rem = sec - mins * 60;
      const secStr = rem < 10 ? `0${rem.toFixed(2)}` : rem.toFixed(2);
      return `[${String(mins).padStart(2, '0')}:${secStr}] ${l.text}`;
    })
    .join('\n');
}

function enhancedAudioUrl(rawPath?: string | null): string {
  if (!rawPath) return '';
  if (rawPath.startsWith('/api/') || rawPath.startsWith('http://') || rawPath.startsWith('https://')) {
    return rawPath;
  }
  const base = rawPath.split(/[\\/]/).filter(Boolean).pop() || rawPath;
  return `/api/theater/audiobooks/art?audio=${encodeURIComponent(base)}`;
}

function normalizeMatchKey(s?: string | null): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function AudiobooksStudio({
  controlledSubTab,
  onControlledSubTabChange,
}: {
  controlledSubTab?: AudiobooksSubTab;
  onControlledSubTabChange?: (tab: AudiobooksSubTab) => void;
}) {
  const [internalTab, setInternalTab] = useState<AudiobooksSubTab>('books');
  const activeTab = controlledSubTab ?? internalTab;

  const setActiveTab = useCallback(
    (next: AudiobooksSubTab) => {
      if (onControlledSubTabChange) onControlledSubTabChange(next);
      else setInternalTab(next);
    },
    [onControlledSubTabChange]
  );

  // Library & Studio Data
  const [libraries, setLibraries] = useState<any[]>([]);
  const [libraryItems, setLibraryItems] = useState<any[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(true);
  const [rescanning, setRescanning] = useState(false);

  const [studioConfig, setStudioConfig] = useState<any>({});
  const [studioStatus, setStudioStatus] = useState<any>(null);
  const [studioBooks, setStudioBooks] = useState<any[]>([]);
  const [studioChapters, setStudioChapters] = useState<any[]>([]);
  const [collectionsState, setCollectionsState] = useState<any>({
    collections: [],
    explodedCollectionIds: [],
    ungroupedBookKeys: [],
    bookMetadata: {},
  });

  // Tab 1 (Books) filters
  const [genreFilter, setGenreFilter] = useState('All');
  const [authorFilter, setAuthorFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'title' | 'author' | 'year' | 'duration'>('title');
  const [bookSearch, setBookSearch] = useState('');

  // Tab 2 (Collections) state
  const [colSearch, setColSearch] = useState('');
  const [organizingCols, setOrganizingCols] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderId, setBuilderId] = useState<string | null>(null);
  const [builderName, setBuilderName] = useState('');
  const [builderAuthor, setBuilderAuthor] = useState('');
  const [builderDesc, setBuilderDesc] = useState('');
  const [builderBookKeys, setBuilderBookKeys] = useState<string[]>([]);
  const [builderSearch, setBuilderSearch] = useState('');
  const [savingCol, setSavingCol] = useState(false);
  const [confirmExplodeCol, setConfirmExplodeCol] = useState<MergedCollection | null>(null);

  // Tab 3 (Renamer) state
  const [renameBookKey, setRenameBookKey] = useState<string>('all');
  const [renameTemplate, setRenameTemplate] = useState<string>(RENAME_TEMPLATES[0].value);
  const [renamePreviews, setRenamePreviews] = useState<any[]>([]);
  const [renameLoading, setRenameLoading] = useState(false);
  const [renaming, setRenaming] = useState(false);

  // Book & AI Studio Modal state
  const [openBookKey, setOpenBookKey] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<'book' | 'ai'>('book');
  const [aiSubTab, setAiSubTab] = useState<'transcription' | 'scening' | 'illustration' | 'voice'>('transcription');

  // Deep-link initial bookKey
  const pendingDeepLinkBookKeyRef = useRef<string | null>(null);

  // Book Tab metadata & covers
  const [availableCovers, setAvailableCovers] = useState<Array<{ url: string; label: string; source: string }>>([]);
  const [coversLoading, setCoversLoading] = useState(false);
  const [generatingCover, setGeneratingCover] = useState(false);
  const [metaDraft, setMetaDraft] = useState({
    title: '',
    author: '',
    year: '',
    genre: '',
    narrator: '',
    coverUrl: '',
    synopsis: '',
    authorBio: '',
  });
  const [savingMeta, setSavingMeta] = useState(false);

  // AI Tab states
  const [visualNotesDraft, setVisualNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [runningChapterTaskKey, setRunningChapterTaskKey] = useState<string | null>(null);
  const [expandedChapters, setExpandedChapters] = useState<Record<string, boolean>>({});
  const [promptDrafts, setPromptDrafts] = useState<Record<string, string>>({});
  const [savingPromptId, setSavingPromptId] = useState<string | null>(null);
  const [portfolio, setPortfolio] = useState<BookVisualPortfolio | null>(null);
  const [portfolioBusy, setPortfolioBusy] = useState(false);
  const [paintingPortfolioId, setPaintingPortfolioId] = useState<string | null>(null);

  // Voice alternative preview audio (cleanly disposed on modal close / unmount)
  const voicePreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [previewingVoiceKey, setPreviewingVoiceKey] = useState<string | null>(null);

  // Shared dialogs
  const [authorDialogName, setAuthorDialogName] = useState<string | null>(null);
  const [cleanerTarget, setCleanerTarget] = useState<{ open: boolean; bookKey: string | null; bookTitle: string | null }>({
    open: false,
    bookKey: null,
    bookTitle: null,
  });
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [artbookOpen, setArtbookOpen] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<LightboxImageItem | null>(null);
  const [confirmReset, setConfirmReset] = useState<{
    title: string;
    bookKey: string;
    chapterKey?: string;
    target: 'transcriptions' | 'art' | 'voices' | 'all';
  } | null>(null);

  // Read ?subTab= and ?bookKey= on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const st = sp.get('subTab');
    if (st === 'books' || st === 'collections' || st === 'renamer' || st === 'ai' || st === 'queue_settings') {
      setActiveTab(st);
    }
    const bk = sp.get('bookKey');
    if (bk) {
      pendingDeepLinkBookKeyRef.current = bk;
    }
  }, [setActiveTab]);

  // Dispose preview audio helper
  const stopVoicePreview = useCallback(() => {
    if (voicePreviewAudioRef.current) {
      voicePreviewAudioRef.current.pause();
      voicePreviewAudioRef.current.removeAttribute('src');
      voicePreviewAudioRef.current.load();
    }
    setPreviewingVoiceKey(null);
  }, []);

  useEffect(() => {
    return () => {
      stopVoicePreview();
    };
  }, [stopVoicePreview]);

  useEffect(() => {
    if (!openBookKey) {
      stopVoicePreview();
    }
  }, [openBookKey, stopVoicePreview]);

  // Fetch audiobook libraries & items
  const loadLibrariesAndItems = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRescanning(true);
    else setLoadingLibrary(true);
    try {
      const libRes = await fetch('/api/theater/libraries');
      const libData = libRes.ok ? await libRes.json().catch(() => ([] as any)) : ([] as any);
      const allLibs: any[] = Array.isArray(libData) ? libData : libData.libraries || [];
      const abLibs = allLibs.filter((l) => {
        const t = String(l.type || '').toLowerCase();
        return t === 'audiobooks' || t === 'audiobook';
      });
      setLibraries(abLibs);

      if (abLibs.length === 0) {
        setLibraryItems([]);
        return;
      }

      const itemResponses = await Promise.all(
        abLibs.map((lib) =>
          fetch(
            `/api/theater/items?libraryId=${encodeURIComponent(lib.id)}${forceRefresh ? '&refresh=true' : ''}`
          )
            .then((r) => (r.ok ? r.json().catch(() => ({} as any)) : ({} as any)))
            .then((d) => {
              const arr = Array.isArray(d) ? d : d.items || [];
              return arr.map((it: any) => ({ ...it, _libraryId: lib.id }));
            })
            .catch(() => ([] as any))
        )
      );
      setLibraryItems(itemResponses.flat());
    } catch {
      toast.error('Failed to load audiobook libraries');
    } finally {
      setLoadingLibrary(false);
      setRescanning(false);
    }
  }, []);

  const loadStudio = useCallback(async (targetBookKey?: string | null) => {
    try {
      const url = targetBookKey
        ? `/api/theater/audiobooks/studio?bookKey=${encodeURIComponent(targetBookKey)}`
        : '/api/theater/audiobooks/studio';
      const res = await fetch(url);
      const data = res.ok ? await res.json().catch(() => ({} as any)) : ({} as any);
      if (!data || data.success === false) return;
      if (data.config) setStudioConfig(data.config);
      if (data.status) setStudioStatus(data.status);
      if (Array.isArray(data.books)) setStudioBooks(data.books);
      if (Array.isArray(data.chapters)) {
        if (targetBookKey) {
          setStudioChapters((prev) => {
            const others = prev.filter((c) => c.book_key !== targetBookKey);
            return [...others, ...data.chapters];
          });
        } else {
          setStudioChapters(data.chapters);
        }
      }
      if (data.collectionsState) setCollectionsState(data.collectionsState);
      if (targetBookKey && data.portfolio !== undefined) {
        setPortfolio(data.portfolio || null);
      }
    } catch {
      // Transient polling errors are ignored
    }
  }, []);

  useEffect(() => {
    void loadLibrariesAndItems(false);
    void loadStudio(null);

    const onUpdated = () => {
      void loadLibrariesAndItems(false);
      void loadStudio(openBookKey);
    };
    window.addEventListener('theater-libraries-updated', onUpdated);
    return () => window.removeEventListener('theater-libraries-updated', onUpdated);
  }, [loadLibrariesAndItems, loadStudio, openBookKey]);

  // Adaptive polling: 3s when worker active or modal open, 10s idle, paused when hidden
  const fastPoll = Boolean(studioStatus?.isRunning || openBookKey || runningChapterTaskKey);
  useEffect(() => {
    const intervalMs = fastPoll ? 3000 : 10000;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void loadStudio(openBookKey);
    }, intervalMs);

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void loadStudio(openBookKey);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [fastPoll, openBookKey, loadStudio]);

  // Helper to resolve chapter metadata from studioChapters (also attaches parsed syncedLyrics for AudiobookArtbookDialog)
  const resolveChapterMeta = useCallback(
    (bookKey: string, track: any, index: number) => {
      const chKey = track?.chapterKey || track?.ratingKey || track?.id || `${bookKey}::ch${index + 1}`;
      const match =
        studioChapters.find((c) => c.chapter_key === chKey) ||
        studioChapters.find(
          (c) => c.book_key === bookKey && Number(c.chapter_index) === index + 1
        ) ||
        null;
      if (!match) return null;
      return {
        ...match,
        syncedLyrics: parseSyncedLyrics(match.synced_lyrics),
      };
    },
    [studioChapters]
  );

  // Group library tracks + DB books into immutable MergedBook objects (NEVER mutating track objects)
  const mergedBooks = useMemo<MergedBook[]>(() => {
    const dbBookByKey = new Map<string, any>();
    const dbBookByNorm = new Map<string, any>();
    for (const b of studioBooks) {
      if (b.book_key) dbBookByKey.set(b.book_key, b);
      const nk = `${normalizeMatchKey(b.canonical_author || b.author)}::${normalizeMatchKey(b.title)}`;
      dbBookByNorm.set(nk, b);
    }

    const colBookMeta: Record<string, any> = collectionsState?.bookMetadata || {};

    interface RawGroup {
      groupKey: string;
      rawTitle: string;
      rawAuthor: string;
      folder: string;
      libraryId: string;
      poster: string;
      tracks: BookChapterTrack[];
    }

    const groups = new Map<string, RawGroup>();

    for (const item of libraryItems) {
      const itemPath = String(item.path || item.filePath || '');
      const folder = String(item.folder || (itemPath ? itemPath.replace(/[\\/][^\\/]+$/, '') : ''));
      const rawAlbum = String(item.album || item.bookTitle || item.title || item.name || 'Untitled');
      const rawArtist = String(item.artist || item.author || 'Unknown');

      const parsed = parseBookMeta(rawAlbum, folder, itemPath);
      const canon = canonicalizeAuthor(rawArtist);
      const groupKey = `${canon.author.toLowerCase()} - ${parsed.cleanTitle.toLowerCase()}`;

      const rawDur = Number(item.duration ?? item.durationSec ?? item.durationMs ?? 0);
      const durSec = rawDur > 0 ? Math.round(rawDur > 10000 ? rawDur / 1000 : rawDur) : 0;

      const trackObj: BookChapterTrack = {
        chapterKey: String(item.ratingKey || item.id || `${groupKey}::${itemPath || item.title}`),
        index: Number(item.chapterNumber ?? item.trackNumber ?? item.index ?? 0),
        title: String(item.title || item.name || 'Chapter'),
        filePath: itemPath,
        durationSec: durSec,
        streamUrl: item.streamUrl,
      };

      const existing = groups.get(groupKey);
      if (existing) {
        existing.tracks.push(trackObj);
        if (!existing.poster && (item.posterUrl || item.thumb)) {
          existing.poster = item.posterUrl || item.thumb;
        }
      } else {
        groups.set(groupKey, {
          groupKey,
          rawTitle: rawAlbum,
          rawAuthor: rawArtist,
          folder,
          libraryId: String(item._libraryId || item.libraryId || ''),
          poster: String(item.posterUrl || item.thumb || ''),
          tracks: [trackObj],
        });
      }
    }

    const usedDbKeys = new Set<string>();
    const result: MergedBook[] = [];

    const buildMergedBook = (
      bookKey: string,
      rawTitle: string,
      rawAuthor: string,
      folder: string,
      libraryId: string,
      poster: string,
      tracks: BookChapterTrack[],
      dbBook: any | null
    ): MergedBook => {
      const parsed = parseBookMeta(rawTitle, folder, tracks[0]?.filePath);
      const canon = canonicalizeAuthor(dbBook?.canonical_author || dbBook?.author || rawAuthor);
      const enrich = colBookMeta[bookKey] || {};

      const sortedTracks = [...tracks]
        .sort((a, b) => {
          if (a.index && b.index && a.index !== b.index) return a.index - b.index;
          return a.title.localeCompare(b.title, undefined, { numeric: true });
        })
        .map((t, idx) => ({ ...t, index: idx + 1 }));

      const cleanTitle = dbBook?.title || enrich.cleanTitle || parsed.cleanTitle;
      const cleanAuthor = dbBook?.canonical_author || dbBook?.author || canon.author;
      const inferredCol = enrich.collectionName || parsed.collection || null;
      const genre =
        dbBook?.genre && dbBook.genre !== 'Audiobook'
          ? dbBook.genre
          : inferBookGenre(cleanTitle, cleanAuthor, inferredCol);
      const releaseYear = String(
        dbBook?.published_year || enrich.releaseYear || parsed.releaseYear || ''
      );

      const originalCover = dbBook?.thumb || dbBook?.poster_url || poster || '';
      const customCover = dbBook?.custom_cover_url || '';
      const useCustom = Boolean(dbBook?.use_custom_cover && customCover);
      const effectiveCover = useCustom ? customCover : originalCover || customCover;

      const totalDurationSec =
        sortedTracks.reduce((acc, t) => acc + (t.durationSec || 0), 0) ||
        Number(dbBook?.total_duration_sec || 0);

      let transcribedCount = 0;
      let scenedCount = 0;
      let illustratedCount = 0;
      let enhancedCount = 0;

      sortedTracks.forEach((t, idx) => {
        const ch = resolveChapterMeta(bookKey, t, idx);
        if (!ch) return;
        if (
          ch.transcription_status === 'completed' ||
          (ch.synced_lyrics && String(ch.synced_lyrics).trim().length > 20)
        ) {
          transcribedCount++;
        }
        const imgs = Array.isArray(ch.images) ? ch.images : [];
        if (imgs.length > 0) scenedCount++;
        if (imgs.some((im: any) => im.url && !String(im.url).endsWith('.svg'))) {
          illustratedCount++;
        }
        if (ch.audio_enhance_status === 'completed' || ch.enhanced_audio_path) {
          enhancedCount++;
        }
      });

      if (sortedTracks.length === 0 && dbBook) {
        transcribedCount = Number(dbBook.transcribed_chapters || 0);
        scenedCount = Number(dbBook.scened_chapters || 0);
        illustratedCount = Number(dbBook.illustrated_chapters || 0);
        enhancedCount = Number(dbBook.enhanced_chapters || 0);
      }

      const activePersonas = Array.isArray(dbBook?.active_personas)
        ? dbBook.active_personas
        : ['original'];
      const activeTimbres = Array.isArray(dbBook?.active_timbres)
        ? dbBook.active_timbres
        : ['warm'];

      return {
        bookKey,
        title: cleanTitle,
        rawTitle,
        author: cleanAuthor,
        translator: dbBook?.translator || canon.translator,
        narrator: dbBook?.narrator || canon.narrator,
        genre,
        releaseYear,
        coverUrl: effectiveCover,
        originalCoverUrl: originalCover,
        customCoverUrl: customCover,
        useCustomCover: useCustom,
        summary: enrich.synopsis || dbBook?.summary || parsed.summary || '',
        authorBio: enrich.authorBio || '',
        folder,
        libraryId,
        inferredCollection: inferredCol,
        bookNumber: enrich.bookNumber ?? parsed.bookNumber ?? null,
        chapters: sortedTracks,
        totalDurationSec,
        dbBook,
        queueEnabled: Boolean(dbBook?.queue_enabled),
        queuePriority: Number(dbBook?.queue_priority ?? 9999),
        transcribeEnabled: dbBook?.transcribe_enabled !== false,
        sceningEnabled: dbBook?.scening_enabled !== false,
        illustrateEnabled: dbBook?.illustrate_enabled !== false,
        enhanceAudioEnabled: Boolean(dbBook?.enhance_audio_enabled),
        artStyle: dbBook?.art_style || 'Auto',
        artFocus: dbBook?.art_focus || 'auto-choice',
        imagesPerChapter: Number(dbBook?.images_per_chapter || 3),
        customPrompt: dbBook?.custom_prompt || '',
        voicePreset: dbBook?.voice_preset || 'clear_voice',
        enhancePreset: dbBook?.enhance_preset || dbBook?.voice_preset || 'clear_voice',
        activePersonas,
        activeTimbres,
        transcribedCount,
        scenedCount,
        illustratedCount,
        enhancedCount,
      };
    };

    for (const grp of groups.values()) {
      const parsed = parseBookMeta(grp.rawTitle, grp.folder, grp.tracks[0]?.filePath);
      const canon = canonicalizeAuthor(grp.rawAuthor);
      const normKey = `${normalizeMatchKey(canon.author)}::${normalizeMatchKey(parsed.cleanTitle)}`;
      const dbMatch = dbBookByKey.get(grp.groupKey) || dbBookByNorm.get(normKey) || null;
      const finalBookKey = dbMatch?.book_key || grp.groupKey;
      if (dbMatch?.book_key) usedDbKeys.add(dbMatch.book_key);
      result.push(
        buildMergedBook(
          finalBookKey,
          grp.rawTitle,
          grp.rawAuthor,
          grp.folder,
          grp.libraryId,
          grp.poster,
          grp.tracks,
          dbMatch
        )
      );
    }

    // Include DB-only books whose library items haven't been scanned yet
    for (const dbB of studioBooks) {
      if (!dbB.book_key || usedDbKeys.has(dbB.book_key)) continue;
      const dbChs: BookChapterTrack[] = studioChapters
        .filter((c) => c.book_key === dbB.book_key)
        .map((c, idx) => ({
          chapterKey: c.chapter_key,
          index: Number(c.chapter_index || idx + 1),
          title: c.title || `Chapter ${idx + 1}`,
          filePath: c.file_path || '',
          durationSec: Number(c.duration_sec || 0),
        }));
      result.push(
        buildMergedBook(
          dbB.book_key,
          dbB.title || 'Untitled',
          dbB.canonical_author || dbB.author || 'Unknown',
          '',
          dbB.library_id || '',
          dbB.thumb || dbB.poster_url || '',
          dbChs,
          dbB
        )
      );
    }

    return result;
  }, [libraryItems, studioBooks, studioChapters, collectionsState, resolveChapterMeta]);

  // Apply ?bookKey= deep link once books load
  useEffect(() => {
    const target = pendingDeepLinkBookKeyRef.current;
    if (!target || mergedBooks.length === 0) return;
    const found = mergedBooks.find(
      (b) => b.bookKey === target || normalizeMatchKey(b.bookKey) === normalizeMatchKey(target)
    );
    if (found) {
      setOpenBookKey(found.bookKey);
      pendingDeepLinkBookKeyRef.current = null;
    }
  }, [mergedBooks]);

  const currentBook = useMemo(
    () => (openBookKey ? mergedBooks.find((b) => b.bookKey === openBookKey) || null : null),
    [mergedBooks, openBookKey]
  );

  // Derived filter options for Tab 1
  const availableGenres = useMemo(() => {
    const set = new Set<string>();
    mergedBooks.forEach((b) => {
      if (b.genre) set.add(b.genre);
    });
    return ['All', ...Array.from(set).sort()];
  }, [mergedBooks]);

  const availableAuthors = useMemo(() => {
    const set = new Set<string>();
    mergedBooks.forEach((b) => {
      if (b.author) set.add(b.author);
    });
    return ['All', ...Array.from(set).sort()];
  }, [mergedBooks]);

  const filteredBooks = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    return [...mergedBooks]
      .filter((b) => {
        if (genreFilter !== 'All' && b.genre !== genreFilter) return false;
        if (authorFilter !== 'All' && b.author !== authorFilter) return false;
        if (
          q &&
          !b.title.toLowerCase().includes(q) &&
          !b.author.toLowerCase().includes(q) &&
          !b.genre.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'author') return a.author.localeCompare(b.author) || a.title.localeCompare(b.title);
        if (sortBy === 'year') return (parseInt(b.releaseYear, 10) || 0) - (parseInt(a.releaseYear, 10) || 0);
        if (sortBy === 'duration') return b.totalDurationSec - a.totalDurationSec;
        return a.title.localeCompare(b.title);
      });
  }, [mergedBooks, genreFilter, authorFilter, bookSearch, sortBy]);

  // Merged DB + inferred collections for Tab 2
  const mergedCollections = useMemo<MergedCollection[]>(() => {
    const dbCols: any[] = Array.isArray(collectionsState?.collections) ? collectionsState.collections : [];
    const exploded = new Set<string>(collectionsState?.explodedCollectionIds || []);
    const ungrouped = new Set<string>(collectionsState?.ungroupedBookKeys || []);
    const validKeys = new Set(mergedBooks.map((b) => b.bookKey));
    const claimed = new Set<string>();

    const out: MergedCollection[] = [];

    for (const c of dbCols) {
      if (exploded.has(c.id)) continue;
      const keys = (c.bookKeys || []).filter((k: string) => validKeys.has(k));
      if (keys.length === 0) continue;
      keys.forEach((k: string) => claimed.add(k));
      out.push({
        id: c.id,
        name: c.name,
        author: c.author || 'Various',
        description: c.description,
        bookKeys: keys,
        source: c.source === 'ai' ? 'ai' : 'manual',
      });
    }

    if (studioConfig.autoGroupSeriesEnabled !== false) {
      const inferredMap = new Map<string, MergedBook[]>();
      for (const b of mergedBooks) {
        if (claimed.has(b.bookKey) || ungrouped.has(b.bookKey)) continue;
        if (!b.inferredCollection) continue;
        const id = `inferred_${normalizeMatchKey(b.inferredCollection).replace(/\s+/g, '_')}`;
        if (exploded.has(id)) continue;
        const list = inferredMap.get(b.inferredCollection) || [];
        list.push(b);
        inferredMap.set(b.inferredCollection, list);
      }

      for (const [colName, list] of inferredMap.entries()) {
        if (list.length < 2) continue;
        const sorted = [...list].sort((a, b) => (a.bookNumber ?? 999) - (b.bookNumber ?? 999));
        out.push({
          id: `inferred_${normalizeMatchKey(colName).replace(/\s+/g, '_')}`,
          name: colName,
          author: sorted[0]?.author || 'Various',
          bookKeys: sorted.map((x) => x.bookKey),
          source: 'inferred',
        });
      }
    }

    const q = colSearch.trim().toLowerCase();
    if (!q) return out;
    return out.filter(
      (c) => c.name.toLowerCase().includes(q) || c.author.toLowerCase().includes(q)
    );
  }, [collectionsState, mergedBooks, studioConfig.autoGroupSeriesEnabled, colSearch]);

  // Sorted priority queue books for Tab 4
  const priorityQueueBooks = useMemo(() => {
    return [...mergedBooks].sort((a, b) => {
      if (a.queueEnabled !== b.queueEnabled) return a.queueEnabled ? -1 : 1;
      if (a.queuePriority !== b.queuePriority) return a.queuePriority - b.queuePriority;
      return a.title.localeCompare(b.title);
    });
  }, [mergedBooks]);

  // Helper to post to studio API
  const postStudio = useCallback(
    async (payload: Record<string, any>, silent = false) => {
      const res = await fetch('/api/theater/audiobooks/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || data.success === false) {
        if (!silent) toast.error(data.error || 'Request failed');
        throw new Error(data.error || 'Request failed');
      }
      if (data.config) setStudioConfig(data.config);
      if (data.status) setStudioStatus(data.status);
      if (Array.isArray(data.books)) setStudioBooks(data.books);
      if (data.collectionsState) setCollectionsState(data.collectionsState);
      if (Array.isArray(data.chapters) && payload.bookKey) {
        setStudioChapters((prev) => {
          const others = prev.filter((c) => c.book_key !== payload.bookKey);
          return [...others, ...data.chapters];
        });
      }
      if (data.portfolio !== undefined) {
        setPortfolio(data.portfolio || null);
      }
      return data;
    },
    []
  );

  // Ensure a book and its chapters exist in DB before running studio mutations
  const ensureBookSynced = useCallback(
    async (book: MergedBook) => {
      if (book.dbBook && book.dbBook.total_chapters >= book.chapters.length) return;
      await postStudio(
        {
          action: 'sync_book',
          bookKey: book.bookKey,
          title: book.title,
          author: book.author,
          thumb: book.originalCoverUrl || book.coverUrl,
          libraryId: book.libraryId,
          genre: book.genre,
          publishedYear: book.releaseYear,
          tracks: book.chapters.map((ch) => ({
            chapterKey: ch.chapterKey,
            index: ch.index,
            title: ch.title,
            filePath: ch.filePath,
            durationSec: ch.durationSec,
          })),
        },
        true
      );
    },
    [postStudio]
  );

  // Open Book/AI Modal
  const openBookModal = useCallback(
    (book: MergedBook, mode: 'book' | 'ai') => {
      setOpenBookKey(book.bookKey);
      setModalMode(mode);
      setMetaDraft({
        title: book.title,
        author: book.author,
        year: book.releaseYear,
        genre: book.genre,
        narrator: book.narrator || '',
        coverUrl: book.originalCoverUrl || book.coverUrl,
        synopsis: book.summary,
        authorBio: book.authorBio,
      });
      setVisualNotesDraft(book.customPrompt || '');
      setPortfolio(null);
      setExpandedChapters({});
      void loadStudio(book.bookKey);
    },
    [loadStudio]
  );

  // Fetch available covers & metadata enrichment when modal opens in Book mode
  const loadBookCovers = useCallback(async (book: MergedBook) => {
    setCoversLoading(true);
    try {
      const qs = new URLSearchParams({
        title: book.title,
        author: book.author,
        bookKey: book.bookKey,
      });
      const res = await fetch(`/api/theater/audiobooks?${qs.toString()}`);
      const data = res.ok ? await res.json().catch(() => ({} as any)) : ({} as any);
      const covers = Array.isArray(data.book?.availableCovers) ? data.book.availableCovers : [];
      setAvailableCovers(covers);
      if (data.book) {
        setMetaDraft((prev) => ({
          title: prev.title || data.book.title || '',
          author: prev.author || data.book.author || '',
          year: prev.year || data.book.releaseYear || '',
          genre: prev.genre || data.book.genre || '',
          narrator: prev.narrator || (data.book.narrator !== 'Narrator not specified' ? data.book.narrator : ''),
          coverUrl: prev.coverUrl || data.book.coverUrl || '',
          synopsis: prev.synopsis || (data.book.description && !data.book.description.startsWith('No synopsis') ? data.book.description : ''),
          authorBio: prev.authorBio || (data.book.authorBio && !data.book.authorBio.startsWith('No writer') ? data.book.authorBio : ''),
        }));
      }
    } catch {
      setAvailableCovers([]);
    } finally {
      setCoversLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!currentBook) return;
    setVisualNotesDraft(currentBook.customPrompt || '');
    void loadBookCovers(currentBook);
  }, [currentBook?.bookKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tab 3 (Renamer) auto-preview on selection/template change
  const buildRenamePayload = useCallback(
    (targetKey: string) => {
      const targetBooks =
        targetKey === 'all' ? mergedBooks : mergedBooks.filter((b) => b.bookKey === targetKey);
      const items: any[] = [];
      for (const b of targetBooks) {
        for (const ch of b.chapters) {
          if (!ch.filePath) continue;
          items.push({
            bookKey: b.bookKey,
            title: b.rawTitle,
            cleanTitle: b.title,
            author: b.author,
            releaseYear: b.releaseYear,
            collectionName: b.inferredCollection || undefined,
            bookNumber: b.bookNumber ?? undefined,
            chapterKey: ch.chapterKey,
            chapterIndex: ch.index,
            chapterTitle: ch.title,
            totalChapters: b.chapters.length,
            filePath: ch.filePath,
          });
        }
      }
      return items;
    },
    [mergedBooks]
  );

  useEffect(() => {
    if (activeTab !== 'renamer' || mergedBooks.length === 0) return;
    const items = buildRenamePayload(renameBookKey);
    if (items.length === 0) {
      setRenamePreviews([]);
      return;
    }
    let cancelled = false;
    setRenameLoading(true);
    fetch('/api/theater/audiobooks/studio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'preview_rename_books',
        books: items,
        template: renameTemplate,
      }),
    })
      .then((r) => (r.ok ? r.json().catch(() => ({} as any)) : ({} as any)))
      .then((d) => {
        if (!cancelled) setRenamePreviews(Array.isArray(d.previews) ? d.previews : []);
      })
      .catch(() => {
        if (!cancelled) setRenamePreviews([]);
      })
      .finally(() => {
        if (!cancelled) setRenameLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, renameBookKey, renameTemplate, mergedBooks, buildRenamePayload]);

  const handleApplyRename = async () => {
    const items = buildRenamePayload(renameBookKey);
    if (items.length === 0) return;
    setRenaming(true);
    try {
      const res = await postStudio({
        action: 'execute_rename_books',
        books: items,
        template: renameTemplate,
      });
      toast.success(`Renamed ${res.renamedCount ?? 0} files`);
      await loadLibrariesAndItems(true);
    } catch {
      // handled by postStudio
    } finally {
      setRenaming(false);
    }
  };

  // Collections actions
  const handleAutoGroupSeries = async () => {
    setOrganizingCols(true);
    try {
      const payloadBooks = mergedBooks.map((b) => ({
        bookKey: b.bookKey,
        title: b.rawTitle || b.title,
        author: b.author,
        folder: b.folder,
        path: b.chapters[0]?.filePath,
      }));
      const res = await postStudio({
        action: 'ai_organize_collections',
        books: payloadBooks,
      });
      toast.success(`Grouped ${res.collectionsCreated ?? 0} series`);
    } catch {
      // handled
    } finally {
      setOrganizingCols(false);
    }
  };

  const openSeriesBuilder = (col?: MergedCollection) => {
    if (col) {
      setBuilderId(col.id.startsWith('inferred_') ? null : col.id);
      setBuilderName(col.name);
      setBuilderAuthor(col.author);
      setBuilderDesc(col.description || '');
      setBuilderBookKeys([...col.bookKeys]);
    } else {
      setBuilderId(null);
      setBuilderName('');
      setBuilderAuthor('');
      setBuilderDesc('');
      setBuilderBookKeys([]);
    }
    setBuilderSearch('');
    setBuilderOpen(true);
  };

  const handleSaveSeriesBuilder = async () => {
    if (!builderName.trim() || builderBookKeys.length === 0) {
      toast.warning('Name and at least 1 book required');
      return;
    }
    setSavingCol(true);
    try {
      await postStudio({
        action: 'save_collection',
        id: builderId || undefined,
        name: builderName.trim(),
        author: builderAuthor.trim() || 'Various',
        description: builderDesc.trim() || undefined,
        bookKeys: builderBookKeys,
      });
      toast.success('Series saved');
      setBuilderOpen(false);
    } catch {
      // handled
    } finally {
      setSavingCol(false);
    }
  };

  const handleReorderCollectionBook = async (col: MergedCollection, idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= col.bookKeys.length) return;
    const nextKeys = [...col.bookKeys];
    const [moved] = nextKeys.splice(idx, 1);
    nextKeys.splice(nextIdx, 0, moved);
    try {
      await postStudio({
        action: 'save_collection',
        id: col.id.startsWith('inferred_') ? undefined : col.id,
        name: col.name,
        author: col.author,
        description: col.description,
        bookKeys: nextKeys,
      });
    } catch {
      // handled
    }
  };

  // Queue actions
  const handleReorderQueue = async (bookKey: string, dir: -1 | 1) => {
    const keys = priorityQueueBooks.map((b) => b.bookKey);
    const idx = keys.indexOf(bookKey);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= keys.length) return;
    const [moved] = keys.splice(idx, 1);
    keys.splice(nextIdx, 0, moved);
    try {
      await postStudio({ action: 'reorder_queue', orderedBookKeys: keys });
    } catch {
      // handled
    }
  };

  // Tab 5 strictly cascading stage toggles:
  // transcribeEnabled -> sceningEnabled -> (imagingEnabled & voiceEnabled)
  const handleCascadeStageToggle = async (
    stage: 'transcribeEnabled' | 'sceningEnabled' | 'imagingEnabled' | 'voiceEnabled',
    nextVal: boolean
  ) => {
    const curTranscribe = studioConfig.transcribeEnabled !== false;
    const curScening = studioConfig.sceningEnabled !== false;
    const curImaging = studioConfig.imagingEnabled !== false;
    const curVoice = studioConfig.voiceEnabled !== false;

    let transcribeEnabled = curTranscribe;
    let sceningEnabled = curScening;
    let imagingEnabled = curImaging;
    let voiceEnabled = curVoice;

    if (stage === 'transcribeEnabled') {
      transcribeEnabled = nextVal;
      if (!nextVal) {
        sceningEnabled = false;
        imagingEnabled = false;
        voiceEnabled = false;
      }
    } else if (stage === 'sceningEnabled') {
      sceningEnabled = nextVal;
      if (nextVal) {
        transcribeEnabled = true;
      } else {
        imagingEnabled = false;
        voiceEnabled = false;
      }
    } else if (stage === 'imagingEnabled') {
      imagingEnabled = nextVal;
      if (nextVal) {
        transcribeEnabled = true;
        sceningEnabled = true;
      }
    } else if (stage === 'voiceEnabled') {
      voiceEnabled = nextVal;
      if (nextVal) {
        transcribeEnabled = true;
        sceningEnabled = true;
      }
    }

    try {
      await postStudio({
        action: 'save_config',
        config: {
          transcribeEnabled,
          sceningEnabled,
          imagingEnabled,
          voiceEnabled,
        },
      });
    } catch {
      // handled
    }
  };

  // Run chapter task helper
  const runChapterTask = async (
    book: MergedBook,
    taskType: 'transcribe' | 'detect_scenes' | 'paint_scenes' | 'enhance',
    opts?: {
      chapter?: BookChapterTrack;
      allChapters?: boolean;
      forceRestart?: boolean;
      voicePreset?: string;
    }
  ) => {
    const ch = opts?.chapter || book.chapters[0];
    if (!ch) {
      toast.warning('No chapters found');
      return;
    }
    const taskKey = `${taskType}:${opts?.allChapters ? 'all' : ch.chapterKey}`;
    setRunningChapterTaskKey(taskKey);
    try {
      await ensureBookSynced(book);
      await postStudio({
        action: 'run_chapter_task',
        bookKey: book.bookKey,
        chapterKey: ch.chapterKey,
        chapterIndex: ch.index,
        chapterTitle: ch.title,
        filePath: ch.filePath,
        durationSec: ch.durationSec,
        title: book.title,
        author: book.author,
        taskType,
        allChapters: Boolean(opts?.allChapters),
        forceRestart: Boolean(opts?.forceRestart),
        voicePreset: opts?.voicePreset || book.enhancePreset || book.voicePreset,
        runInBackground: true,
      });
      toast.success('Started');
      void loadStudio(book.bookKey);
    } catch {
      // handled by postStudio
    } finally {
      setRunningChapterTaskKey(null);
    }
  };

  // All painted scene images across currentBook for Showcase Gallery & Lightbox navigation
  const bookShowcaseImages = useMemo<LightboxImageItem[]>(() => {
    if (!currentBook) return [];
    const list: LightboxImageItem[] = [];
    currentBook.chapters.forEach((ch, idx) => {
      const meta = resolveChapterMeta(currentBook.bookKey, ch, idx);
      const imgs = (meta?.images || []).filter(
        (im: any) => im.url && !String(im.url).endsWith('.svg')
      );
      for (const im of imgs) {
        list.push({
          url: im.url,
          title: im.sceneTitle || im.title || `Scene ${(im.sceneIndex ?? 0) + 1}`,
          chapterTitle: ch.title,
          prompt: im.prompt,
          startSec: im.startSec,
          endSec: im.endSec,
          characters: im.characters,
          transitionReason: im.transitionReason,
          chapterKey: meta?.chapter_key || ch.chapterKey,
          imageId: im.id,
        });
      }
    });
    return list;
  }, [currentBook, resolveChapterMeta]);

  const openLightboxAt = (index: number) => {
    const target = bookShowcaseImages[index];
    if (!target) return;
    setLightboxItem({
      ...target,
      allImages: bookShowcaseImages,
      currentIndex: index,
    });
  };

  const navigateLightbox = useCallback(
    (dir: 'prev' | 'next') => {
      setLightboxItem((cur) => {
        if (!cur || !cur.allImages || cur.allImages.length <= 1) return cur;
        const total = cur.allImages.length;
        const curIdx = cur.currentIndex ?? 0;
        const nextIdx = dir === 'next' ? (curIdx + 1) % total : (curIdx - 1 + total) % total;
        const next = cur.allImages[nextIdx];
        return { ...next, allImages: cur.allImages, currentIndex: nextIdx };
      });
    },
    []
  );

  // Transcript dialog chapters data for currentBook
  const transcriptChaptersData = useMemo(() => {
    if (!currentBook) return [];
    return currentBook.chapters.map((ch, idx) => {
      const meta = resolveChapterMeta(currentBook.bookKey, ch, idx);
      return {
        index: idx,
        title: ch.title,
        syncedLyrics: meta?.syncedLyrics || [],
        durationSec: ch.durationSec,
      };
    });
  }, [currentBook, resolveChapterMeta]);

  // Toggle voice alternative preview
  const toggleVoicePreview = (key: string, filePath: string) => {
    const url = enhancedAudioUrl(filePath);
    if (!url) return;
    if (!voicePreviewAudioRef.current) {
      voicePreviewAudioRef.current = new Audio();
      voicePreviewAudioRef.current.onended = () => setPreviewingVoiceKey(null);
    }
    const el = voicePreviewAudioRef.current;
    if (previewingVoiceKey === key && !el.paused) {
      stopVoicePreview();
    } else {
      el.src = url;
      el.play().catch(() => toast.error('Preview failed'));
      setPreviewingVoiceKey(key);
    }
  };

  const isPaused = Boolean(studioConfig?.aiPaused);
  const queuedCount = mergedBooks.filter((b) => b.queueEnabled).length;
  const masterAiEnabled = studioConfig?.aiFeaturesEnabled !== false;
  const stageTranscribe = studioConfig?.transcribeEnabled !== false;
  const stageScening = stageTranscribe && studioConfig?.sceningEnabled !== false;
  const stageImaging = stageScening && studioConfig?.imagingEnabled !== false;
  const stageVoice = stageScening && studioConfig?.voiceEnabled !== false;

  return (
    <div className="space-y-5">
      {/* Studio Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <IconTabs
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as AudiobooksSubTab)}
          items={[
            { id: 'books', icon: <BookOpen />, title: 'Books', badge: mergedBooks.length || undefined },
            { id: 'collections', icon: <Layers />, title: 'Series', badge: mergedCollections.length || undefined },
            { id: 'renamer', icon: <FileEdit />, title: 'Renamer' },
            { id: 'ai', icon: <Sparkles />, title: 'AI Queue', badge: queuedCount || undefined },
            { id: 'queue_settings', icon: <Settings />, title: 'Studio Settings' },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            tone={studioStatus?.isRunning ? 'accent' : isPaused ? 'warn' : 'neutral'}
            title={studioStatus?.lastLog || (studioStatus?.isRunning ? 'Worker active' : isPaused ? 'AI paused' : 'Worker idle')}
          >
            {studioStatus?.isRunning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{Math.round(studioStatus.progress || 0)}%</span>
              </>
            ) : isPaused ? (
              'Paused'
            ) : (
              'Idle'
            )}
          </Badge>

          <IconButton
            icon={isPaused ? <Play /> : <Pause />}
            title={isPaused ? 'Resume AI worker' : 'Pause AI worker'}
            variant={isPaused ? 'warning' : 'default'}
            onClick={() => void postStudio({ action: 'set_ai_paused', paused: !isPaused })}
          />

          <IconButton
            icon={<RefreshCw />}
            title="Rescan audiobook libraries"
            loading={rescanning}
            onClick={() => {
              void loadLibrariesAndItems(true);
              void loadStudio(openBookKey);
            }}
          />
        </div>
      </div>

      {/* ── TAB 1: BOOKS ── */}
      {activeTab === 'books' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <SearchBar
              value={bookSearch}
              onChange={setBookSearch}
              placeholder="Search"
              title="Search audiobooks by title, author, or genre"
              className="lg:col-span-4"
            />
            <Select
              value={genreFilter}
              onChange={setGenreFilter}
              title="Filter by genre"
              options={availableGenres.map((g) => ({ value: g, label: g }))}
              className="lg:col-span-3"
            />
            <Select
              value={authorFilter}
              onChange={setAuthorFilter}
              title="Filter by author"
              options={availableAuthors.map((a) => ({ value: a, label: a }))}
              className="lg:col-span-3"
            />
            <Select
              value={sortBy}
              onChange={(v) => setSortBy(v as any)}
              title="Sort books"
              options={[
                { value: 'title', label: 'Title' },
                { value: 'author', label: 'Author' },
                { value: 'year', label: 'Year' },
                { value: 'duration', label: 'Duration' },
              ]}
              className="lg:col-span-2"
            />
          </div>

          {loadingLibrary && mergedBooks.length === 0 ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
            </div>
          ) : filteredBooks.length === 0 ? (
            <EmptyState icon={<BookOpen />} title={libraries.length === 0 ? 'Libraries' : 'Books'} />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredBooks.map((book) => {
                const totalCh = Math.max(1, book.chapters.length || book.dbBook?.total_chapters || 0);
                return (
                  <Card key={book.bookKey} padding="sm" className="flex flex-col gap-3 hover:border-white/[0.15] transition-colors">
                    <button
                      type="button"
                      onClick={() => openBookModal(book, 'book')}
                      className="w-full aspect-[3/4] rounded-xl overflow-hidden bg-[#0d1016] border border-white/[0.07] cursor-pointer text-left"
                      title={book.title}
                    >
                      <MediaThumb
                        src={book.coverUrl ? proxyImageUrl(book.coverUrl) : ''}
                        alt={book.title}
                        fallback={<BookOpen />}
                        className="w-full h-full hover:scale-[1.02] transition-transform duration-300"
                      />
                    </button>

                    <div className="flex-1 flex flex-col gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => openBookModal(book, 'book')}
                        className="text-left text-lg font-semibold text-white line-clamp-2 hover:text-[#5eead4] transition-colors cursor-pointer leading-snug"
                      >
                        {book.title}
                      </button>

                      <button
                        type="button"
                        onClick={() => setAuthorDialogName(book.author)}
                        className="text-left text-base font-medium text-[#14b8a6] hover:underline truncate cursor-pointer"
                        title={`View author ${book.author}`}
                      >
                        {book.author}
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {book.releaseYear && <Badge tone="neutral">{book.releaseYear}</Badge>}
                        <Badge tone="neutral">{book.genre}</Badge>
                        <Badge tone="neutral">{book.chapters.length} ch</Badge>
                        {book.totalDurationSec > 0 && (
                          <Badge tone="neutral">{formatDurationHuman(book.totalDurationSec)}</Badge>
                        )}
                      </div>

                      {/* 3 AI Progress Badges */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Badge
                          tone={book.transcribedCount >= totalCh && book.transcribedCount > 0 ? 'ok' : book.transcribedCount > 0 ? 'accent' : 'neutral'}
                          title={`Transcripts: ${book.transcribedCount} / ${book.chapters.length}`}
                        >
                          <FileText className="w-4 h-4" />
                          <span>{book.transcribedCount}/{book.chapters.length}</span>
                        </Badge>
                        <Badge
                          tone={book.scenedCount >= totalCh && book.scenedCount > 0 ? 'ok' : book.scenedCount > 0 ? 'accent' : 'neutral'}
                          title={`Scenes: ${book.scenedCount} / ${book.chapters.length}`}
                        >
                          <Film className="w-4 h-4" />
                          <span>{book.scenedCount}/{book.chapters.length}</span>
                        </Badge>
                        <Badge
                          tone={book.illustratedCount >= totalCh && book.illustratedCount > 0 ? 'ok' : book.illustratedCount > 0 ? 'accent' : 'neutral'}
                          title={`Artwork: ${book.illustratedCount} / ${book.chapters.length}`}
                        >
                          <ImageIcon className="w-4 h-4" />
                          <span>{book.illustratedCount}/{book.chapters.length}</span>
                        </Badge>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.07]">
                      <IconButton
                        icon={<BookOpen />}
                        title="Open Book Details"
                        size="sm"
                        onClick={() => openBookModal(book, 'book')}
                      />
                      <IconButton
                        icon={<Sparkles />}
                        title="Open AI Studio"
                        size="sm"
                        variant={book.queueEnabled ? 'active' : 'primary'}
                        onClick={() => openBookModal(book, 'ai')}
                      />
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 2: COLLECTIONS / SERIES ── */}
      {activeTab === 'collections' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SearchBar
              value={colSearch}
              onChange={setColSearch}
              placeholder="Search"
              title="Search series"
              className="flex-1 min-w-[220px]"
            />
            <div className="flex items-center gap-2">
              <IconButton
                icon={<Sparkles />}
                title="Auto-group books into series"
                loading={organizingCols}
                onClick={() => void handleAutoGroupSeries()}
              />
              <IconButton
                icon={<Plus />}
                title="Create new series"
                variant="primary"
                onClick={() => openSeriesBuilder()}
              />
            </div>
          </div>

          {mergedCollections.length === 0 ? (
            <EmptyState
              icon={<Layers />}
              title="Series"
              action={
                <IconButton
                  icon={<Plus />}
                  title="Create new series"
                  variant="primary"
                  onClick={() => openSeriesBuilder()}
                />
              }
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {mergedCollections.map((col) => {
                const colBooks = col.bookKeys
                  .map((k) => mergedBooks.find((b) => b.bookKey === k))
                  .filter(Boolean) as MergedBook[];
                return (
                  <Card key={col.id} className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="grid grid-cols-2 gap-1 w-16 h-16 rounded-xl overflow-hidden bg-[#0d1016] border border-white/[0.07] shrink-0">
                          {colBooks.slice(0, 4).map((b) => (
                            <MediaThumb
                              key={b.bookKey}
                              src={b.coverUrl ? proxyImageUrl(b.coverUrl) : ''}
                              alt={b.title}
                              fallback={<BookOpen className="w-4 h-4" />}
                              className="w-full h-full"
                            />
                          ))}
                        </div>
                        <div className="min-w-0">
                          <div className="text-lg font-semibold text-white truncate">{col.name}</div>
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            <span className="text-sm text-[#14b8a6] truncate">{col.author}</span>
                            <Badge tone="neutral">{colBooks.length}</Badge>
                            {col.source === 'inferred' && <Badge tone="info">Auto</Badge>}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <IconButton
                          icon={<Pencil />}
                          title="Edit series"
                          size="sm"
                          onClick={() => openSeriesBuilder(col)}
                        />
                        <IconButton
                          icon={<Trash2 />}
                          title="Ungroup series"
                          size="sm"
                          variant="danger"
                          onClick={() => setConfirmExplodeCol(col)}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      {colBooks.map((b, idx) => (
                        <div
                          key={b.bookKey}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <Badge tone="neutral">#{idx + 1}</Badge>
                            <button
                              type="button"
                              onClick={() => openBookModal(b, 'book')}
                              className="text-base font-medium text-white hover:text-[#5eead4] truncate text-left cursor-pointer"
                            >
                              {b.title}
                            </button>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <IconButton
                              icon={<ArrowUp />}
                              title="Move book up"
                              size="sm"
                              disabled={idx === 0}
                              onClick={() => void handleReorderCollectionBook(col, idx, -1)}
                            />
                            <IconButton
                              icon={<ArrowDown />}
                              title="Move book down"
                              size="sm"
                              disabled={idx === colBooks.length - 1}
                              onClick={() => void handleReorderCollectionBook(col, idx, 1)}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 3: RENAMER ── */}
      {activeTab === 'renamer' && (
        <div className="space-y-4">
          <Card className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <Select
                label="Book"
                value={renameBookKey}
                onChange={setRenameBookKey}
                options={[
                  { value: 'all', label: `All (${mergedBooks.length})` },
                  ...mergedBooks.map((b) => ({ value: b.bookKey, label: `${b.title} — ${b.author}` })),
                ]}
                className="md:col-span-5"
              />
              <Select
                label="Template"
                value={renameTemplate}
                onChange={setRenameTemplate}
                options={RENAME_TEMPLATES}
                className="md:col-span-5"
              />
              <div className="md:col-span-2 flex justify-end">
                <IconButton
                  icon={<Check />}
                  title="Apply rename on disk"
                  variant="primary"
                  loading={renaming}
                  disabled={!renamePreviews.some((p) => p.willChange && p.existsOnDisk)}
                  onClick={() => void handleApplyRename()}
                />
              </div>
            </div>

            {renameLoading ? (
              <div className="flex justify-center py-10">
                <Loader2 className="w-7 h-7 animate-spin text-[#14b8a6]" />
              </div>
            ) : renamePreviews.length === 0 ? (
              <EmptyState icon={<FileEdit />} title="Files" />
            ) : (
              <div className="space-y-2 max-h-[60dvh] overflow-y-auto pr-1">
                {renamePreviews.map((p, idx) => (
                  <div
                    key={`${p.oldPath}-${idx}`}
                    className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1 font-mono text-sm">
                      <div className="text-[#aeb8c9] break-all">{p.oldFileName}</div>
                      <div className={p.willChange ? 'text-[#5eead4] break-all font-semibold' : 'text-[#7f8ba0] break-all'}>
                        → {p.newFileName}
                      </div>
                    </div>
                    <Badge
                      tone={
                        !p.existsOnDisk ? 'warn' : p.willChange ? 'accent' : 'ok'
                      }
                    >
                      {!p.existsOnDisk ? 'Remote' : p.willChange ? 'Rename' : 'Match'}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ── TAB 4: AI PRIORITY QUEUE ── */}
      {activeTab === 'ai' && (
        <div className="space-y-4">
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-base font-semibold text-white">Worker</span>
              <Switch
                checked={Boolean(studioConfig?.enabled)}
                onChange={(v) => void postStudio({ action: 'save_config', config: { enabled: v } })}
                title="Toggle automatic background AI worker"
              />
              <Badge tone="neutral">{queuedCount} Queued</Badge>
            </div>
            <div className="flex items-center gap-2">
              <IconButton
                icon={<Play />}
                title="Run AI queue now"
                variant="primary"
                onClick={() =>
                  void postStudio({ action: 'run_queue_now' }).then(() => toast.success('Queue started'))
                }
              />
            </div>
          </Card>

          {studioStatus?.isRunning && (
            <Card className="space-y-2.5 border-[#14b8a6]/45">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Loader2 className="w-5 h-5 animate-spin text-[#14b8a6] shrink-0" />
                  <span className="text-base font-semibold text-white truncate">
                    {studioStatus.activeBookTitle || 'Processing'}
                  </span>
                </div>
                <Badge tone="accent">
                  {studioStatus.activeTask || 'Running'} · {Math.round(studioStatus.progress || 0)}%
                </Badge>
              </div>
              <ProgressBar percent={studioStatus.progress || 0} tone="accent" />
              {studioStatus.lastLog && (
                <div className="text-sm text-[#aeb8c9] truncate">{studioStatus.lastLog}</div>
              )}
            </Card>
          )}

          {priorityQueueBooks.length === 0 ? (
            <EmptyState icon={<Sparkles />} title="Queue" />
          ) : (
            <div className="space-y-3">
              {priorityQueueBooks.map((book, idx) => {
                const denom = Math.max(1, book.chapters.length || book.dbBook?.total_chapters || 1);
                const tPct = Math.round((book.transcribedCount / denom) * 100);
                const sPct = Math.round((book.scenedCount / denom) * 100);
                const iPct = Math.round((book.illustratedCount / denom) * 100);

                return (
                  <Card key={book.bookKey} padding="sm" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => openBookModal(book, 'ai')}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <Badge tone={book.queueEnabled ? 'accent' : 'neutral'}>#{idx + 1}</Badge>
                        <MediaThumb
                          src={book.coverUrl ? proxyImageUrl(book.coverUrl) : ''}
                          alt={book.title}
                          fallback={<BookOpen />}
                          className="w-12 h-16 rounded-lg shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-base sm:text-lg font-semibold text-white group-hover:text-[#5eead4] truncate">
                            {book.title}
                          </div>
                          <div className="text-sm text-[#aeb8c9] truncate">{book.author}</div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Switch
                          checked={book.queueEnabled}
                          onChange={async (v) => {
                            await ensureBookSynced(book);
                            await postStudio({
                              action: 'update_book_settings',
                              bookKey: book.bookKey,
                              queueEnabled: v,
                            });
                          }}
                          title="Include book in AI queue"
                        />
                        <IconButton
                          icon={<ChevronsUp />}
                          title="Move to #1 priority"
                          size="sm"
                          disabled={idx === 0}
                          onClick={async () => {
                            await ensureBookSynced(book);
                            await postStudio({ action: 'prioritize_first', bookKey: book.bookKey });
                          }}
                        />
                        <IconButton
                          icon={<ArrowUp />}
                          title="Move up in queue"
                          size="sm"
                          disabled={idx === 0}
                          onClick={() => void handleReorderQueue(book.bookKey, -1)}
                        />
                        <IconButton
                          icon={<ArrowDown />}
                          title="Move down in queue"
                          size="sm"
                          disabled={idx === priorityQueueBooks.length - 1}
                          onClick={() => void handleReorderQueue(book.bookKey, 1)}
                        />
                        <IconButton
                          icon={<Sparkles />}
                          title="Open AI Studio"
                          size="sm"
                          variant="active"
                          onClick={() => openBookModal(book, 'ai')}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-sm text-[#aeb8c9]">
                          <span>Text</span>
                          <span className="tabular-nums">{tPct}%</span>
                        </div>
                        <ProgressBar percent={tPct} tone={tPct >= 100 ? 'ok' : 'accent'} height="sm" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-sm text-[#aeb8c9]">
                          <span>Scenes</span>
                          <span className="tabular-nums">{sPct}%</span>
                        </div>
                        <ProgressBar percent={sPct} tone={sPct >= 100 ? 'ok' : 'info'} height="sm" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-sm text-[#aeb8c9]">
                          <span>Art</span>
                          <span className="tabular-nums">{iPct}%</span>
                        </div>
                        <ProgressBar percent={iPct} tone={iPct >= 100 ? 'ok' : 'warn'} height="sm" />
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── TAB 5: UNIFIED STUDIO SETTINGS ── */}
      {activeTab === 'queue_settings' && (
        <div className="space-y-4">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-lg font-semibold text-white">AI</span>
                <Switch
                  checked={masterAiEnabled}
                  onChange={(v) =>
                    void postStudio({ action: 'save_config', config: { aiFeaturesEnabled: v } })
                  }
                  title="Master switch for Audiobook Studio AI features"
                />
                <span className="h-5 w-px bg-white/[0.08] mx-1" />
                <Shuffle className="w-5 h-5 text-[#14b8a6]" />
                <span className="text-base font-medium text-white">Auto-Random</span>
                <Switch
                  checked={Boolean(studioConfig?.autoQueueRandomBooks)}
                  disabled={!masterAiEnabled}
                  onChange={(v) =>
                    void postStudio({ action: 'save_config', config: { autoQueueRandomBooks: v } })
                  }
                  title="Automatically add a random incomplete book to the queue whenever the current item finishes"
                />
              </div>

              <div className="flex items-center gap-2">
                <IconButton
                  icon={<Trash2 />}
                  title="Clean generated AI assets"
                  variant="danger"
                  onClick={() =>
                    setCleanerTarget({ open: true, bookKey: null, bookTitle: null })
                  }
                />
                <Link
                  href="/settings?subtopic=ai"
                  title="Configure AI providers and API keys"
                  aria-label="Configure AI providers and API keys"
                  className="inline-flex items-center justify-center h-11 min-w-11 px-3 rounded-xl bg-[#1b212b] border border-white/[0.1] text-[#dce3ee] hover:bg-[#232b38] hover:text-white transition-colors"
                >
                  <Settings className="w-[22px] h-[22px]" />
                </Link>
              </div>
            </div>

            {/* 4 Strictly Cascading Stage Switches */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  key: 'transcribeEnabled' as const,
                  label: 'Transcribe',
                  checked: stageTranscribe,
                  disabled: !masterAiEnabled,
                  title: 'Stage 1: Speech-to-Text transcription',
                },
                {
                  key: 'sceningEnabled' as const,
                  label: 'Scening',
                  checked: stageScening,
                  disabled: !masterAiEnabled,
                  title: 'Stage 2: LLM scene detection (requires Transcribe)',
                },
                {
                  key: 'imagingEnabled' as const,
                  label: 'Imaging',
                  checked: stageImaging,
                  disabled: !masterAiEnabled,
                  title: 'Stage 3: Scene artwork painting (requires Scening)',
                },
                {
                  key: 'voiceEnabled' as const,
                  label: 'Voice',
                  checked: stageVoice,
                  disabled: !masterAiEnabled,
                  title: 'Stage 4: Voice enhancement & narration (requires Scening)',
                },
              ].map((st) => (
                <div
                  key={st.key}
                  className="flex items-center justify-between gap-3 p-4 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                >
                  <span className="text-base font-semibold text-white">{st.label}</span>
                  <Switch
                    checked={st.checked}
                    disabled={st.disabled}
                    onChange={(v) => void handleCascadeStageToggle(st.key, v)}
                    title={st.title}
                  />
                </div>
              ))}
            </div>
          </Card>

          {/* 3 Provider Toggles */}
          <Card className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                key: 'openLibraryProvider',
                label: 'OpenLibrary',
                checked: studioConfig?.openLibraryProvider !== false,
                title: 'Use OpenLibrary for covers, publication years, and bios',
              },
              {
                key: 'itunesAudiobookProvider',
                label: 'iTunes',
                checked: studioConfig?.itunesAudiobookProvider !== false,
                title: 'Use iTunes Audiobooks for covers and narrator metadata',
              },
              {
                key: 'autoGroupSeriesEnabled',
                label: 'Series',
                checked: studioConfig?.autoGroupSeriesEnabled !== false,
                title: 'Automatically infer and group book series',
              },
            ].map((prov) => (
              <div
                key={prov.key}
                className="flex items-center justify-between gap-3 p-4 rounded-xl bg-[#0d1016] border border-white/[0.07]"
              >
                <span className="text-base font-semibold text-white">{prov.label}</span>
                <Switch
                  checked={prov.checked}
                  onChange={(v) =>
                    void postStudio({ action: 'save_config', config: { [prov.key]: v } })
                  }
                  title={prov.title}
                />
              </div>
            ))}
          </Card>
        </div>
      )}

      {/* ── BOOK & AI STUDIO MODAL ── */}
      {currentBook && (
        <Modal
          open={Boolean(currentBook)}
          onClose={() => setOpenBookKey(null)}
          size="full"
          zIndexClass="z-[300]"
          headerLeft={
            <div className="flex items-center gap-3 min-w-0">
              <MediaThumb
                src={currentBook.coverUrl ? proxyImageUrl(currentBook.coverUrl) : ''}
                alt={currentBook.title}
                fallback={<BookOpen />}
                className="w-11 h-14 rounded-lg shrink-0"
              />
              <div className="min-w-0">
                <div className="text-lg sm:text-xl font-semibold text-white truncate">
                  {currentBook.title}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm text-[#aeb8c9]">
                  <span className="text-[#14b8a6] truncate">{currentBook.author}</span>
                  {currentBook.releaseYear && <span>· {currentBook.releaseYear}</span>}
                  <span>· {currentBook.genre}</span>
                </div>
              </div>
            </div>
          }
          headerRight={
            <IconTabs
              activeId={modalMode}
              onChange={(id) => setModalMode(id as 'book' | 'ai')}
              items={[
                { id: 'book', icon: <BookOpen />, title: 'Book Details & Metadata' },
                { id: 'ai', icon: <Sparkles />, title: 'AI Studio' },
              ]}
            />
          }
        >
          {/* ── MODAL TAB 1: BOOK ── */}
          {modalMode === 'book' && (
            <div className="space-y-6">
              {/* Available Covers Gallery */}
              <Card className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-lg font-semibold text-white">Covers</span>
                  <div className="flex items-center gap-2">
                    <IconButton
                      icon={<RefreshCw />}
                      title="Refresh cover lookup"
                      size="sm"
                      loading={coversLoading}
                      onClick={() => void loadBookCovers(currentBook)}
                    />
                    <IconButton
                      icon={<Sparkles />}
                      title="Generate AI cover art"
                      size="sm"
                      variant="primary"
                      loading={generatingCover}
                      onClick={async () => {
                        setGeneratingCover(true);
                        try {
                          await ensureBookSynced(currentBook);
                          await postStudio({
                            action: 'generate_book_cover',
                            bookKey: currentBook.bookKey,
                            title: currentBook.title,
                            author: currentBook.author,
                            activateImmediately: true,
                          });
                          toast.success('AI cover generated');
                          void loadBookCovers(currentBook);
                        } catch {
                          // handled
                        } finally {
                          setGeneratingCover(false);
                        }
                      }}
                    />
                  </div>
                </div>

                {availableCovers.length > 0 && (
                  <div className="flex gap-3 overflow-x-auto pb-2">
                    {availableCovers.map((c, idx) => {
                      const selected = metaDraft.coverUrl === c.url;
                      return (
                        <button
                          key={`${c.url}-${idx}`}
                          type="button"
                          title={c.label}
                          onClick={async () => {
                            setMetaDraft((p) => ({ ...p, coverUrl: c.url }));
                            await postStudio({
                              action: 'edit_book_metadata',
                              bookKey: currentBook.bookKey,
                              coverUrl: c.url,
                              useCustomCover: c.source === 'ai',
                            });
                            toast.success('Cover updated');
                          }}
                          className={`w-28 shrink-0 rounded-xl overflow-hidden border transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#14b8a6] ring-2 ring-[#14b8a6]/40'
                              : 'border-white/[0.07] hover:border-white/[0.16]'
                          }`}
                        >
                          <MediaThumb
                            src={proxyImageUrl(c.url)}
                            alt={c.label}
                            fallback={<BookOpen />}
                            className="w-full aspect-[3/4]"
                          />
                          <div className="p-1.5 text-sm text-[#cbd4e1] truncate bg-[#0d1016]">
                            {c.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </Card>

              {/* Metadata Editor */}
              <Card className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-lg font-semibold text-white">Metadata</span>
                  <IconButton
                    icon={<Save />}
                    title="Save book metadata"
                    variant="primary"
                    loading={savingMeta}
                    onClick={async () => {
                      setSavingMeta(true);
                      try {
                        await postStudio({
                          action: 'edit_book_metadata',
                          bookKey: currentBook.bookKey,
                          title: metaDraft.title,
                          author: metaDraft.author,
                          publishedYear: metaDraft.year,
                          genre: metaDraft.genre,
                          narrator: metaDraft.narrator,
                          coverUrl: metaDraft.coverUrl,
                          synopsis: metaDraft.synopsis,
                          authorBio: metaDraft.authorBio,
                        });
                        toast.success('Saved');
                      } catch {
                        // handled
                      } finally {
                        setSavingMeta(false);
                      }
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <TextField
                    label="Title"
                    value={metaDraft.title}
                    onChange={(e) => setMetaDraft((p) => ({ ...p, title: e.target.value }))}
                  />
                  <TextField
                    label="Author"
                    value={metaDraft.author}
                    onChange={(e) => setMetaDraft((p) => ({ ...p, author: e.target.value }))}
                  />
                  <TextField
                    label="Year"
                    value={metaDraft.year}
                    onChange={(e) => setMetaDraft((p) => ({ ...p, year: e.target.value }))}
                  />
                  <TextField
                    label="Genre"
                    value={metaDraft.genre}
                    onChange={(e) => setMetaDraft((p) => ({ ...p, genre: e.target.value }))}
                  />
                  <TextField
                    label="Narrator"
                    value={metaDraft.narrator}
                    onChange={(e) => setMetaDraft((p) => ({ ...p, narrator: e.target.value }))}
                  />
                  <TextField
                    label="Cover URL"
                    value={metaDraft.coverUrl}
                    onChange={(e) => setMetaDraft((p) => ({ ...p, coverUrl: e.target.value }))}
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <span className="text-sm font-medium text-[#aeb8c9]">Synopsis</span>
                    <textarea
                      rows={4}
                      value={metaDraft.synopsis}
                      onChange={(e) => setMetaDraft((p) => ({ ...p, synopsis: e.target.value }))}
                      className="w-full p-3 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base text-white focus:border-[#14b8a6] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-sm font-medium text-[#aeb8c9]">Author Bio</span>
                    <textarea
                      rows={4}
                      value={metaDraft.authorBio}
                      onChange={(e) => setMetaDraft((p) => ({ ...p, authorBio: e.target.value }))}
                      className="w-full p-3 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base text-white focus:border-[#14b8a6] focus:outline-none"
                    />
                  </div>
                </div>
              </Card>

              {/* Chapters List */}
              <Card className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-lg font-semibold text-white">Chapters</span>
                  <Badge tone="accent">{currentBook.chapters.length}</Badge>
                </div>
                <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                  {currentBook.chapters.map((ch, idx) => {
                    const meta = resolveChapterMeta(currentBook.bookKey, ch, idx);
                    const hasTx = Boolean(meta?.syncedLyrics?.length);
                    const hasArt = Boolean((meta?.images || []).some((im: any) => im.url && !String(im.url).endsWith('.svg')));
                    const hasVoice = Boolean(meta?.enhanced_audio_path);
                    return (
                      <div
                        key={ch.chapterKey}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <Badge tone="neutral">#{ch.index}</Badge>
                          <div className="min-w-0">
                            <div className="text-base font-medium text-white truncate">{ch.title}</div>
                            {ch.durationSec > 0 && (
                              <div className="text-sm text-[#7f8ba0] tabular-nums">
                                {formatClock(ch.durationSec)}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge tone={hasTx ? 'ok' : 'neutral'}>Text</Badge>
                          <Badge tone={hasArt ? 'ok' : 'neutral'}>Art</Badge>
                          <Badge tone={hasVoice ? 'ok' : 'neutral'}>Voice</Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            </div>
          )}

          {/* ── MODAL TAB 2: AI STUDIO ── */}
          {modalMode === 'ai' && (
            <div className="space-y-5">
              {/* Per-Book AI Controls & Visual Notes */}
              <Card className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    {[
                      {
                        label: 'Transcribe',
                        checked: currentBook.transcribeEnabled,
                        patch: (v: boolean) => ({ transcribeEnabled: v }),
                      },
                      {
                        label: 'Scening',
                        checked: currentBook.sceningEnabled,
                        patch: (v: boolean) => ({ sceningEnabled: v }),
                      },
                      {
                        label: 'Art',
                        checked: currentBook.illustrateEnabled,
                        patch: (v: boolean) => ({ illustrateEnabled: v }),
                      },
                    ].map((sw) => (
                      <div key={sw.label} className="flex items-center gap-2.5">
                        <span className="text-base font-medium text-[#cbd4e1]">{sw.label}</span>
                        <Switch
                          checked={sw.checked}
                          onChange={async (v) => {
                            await ensureBookSynced(currentBook);
                            await postStudio({
                              action: 'update_book_settings',
                              bookKey: currentBook.bookKey,
                              ...sw.patch(v),
                            });
                          }}
                          title={`Toggle ${sw.label} for this book`}
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <IconButton
                      icon={<ChevronsUp />}
                      title="Prioritize book #1 in AI queue"
                      size="sm"
                      onClick={async () => {
                        await ensureBookSynced(currentBook);
                        await postStudio({ action: 'prioritize_first', bookKey: currentBook.bookKey });
                        toast.success('Prioritized #1');
                      }}
                    />
                    <IconButton
                      icon={<ListOrdered />}
                      title={currentBook.queueEnabled ? 'Remove book from AI queue' : 'Add book to AI queue'}
                      size="sm"
                      active={currentBook.queueEnabled}
                      onClick={async () => {
                        await ensureBookSynced(currentBook);
                        await postStudio({
                          action: 'update_book_settings',
                          bookKey: currentBook.bookKey,
                          queueEnabled: !currentBook.queueEnabled,
                        });
                      }}
                    />
                    <IconButton
                      icon={<Trash2 />}
                      title="Clean generated AI assets for this book"
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        setCleanerTarget({
                          open: true,
                          bookKey: currentBook.bookKey,
                          bookTitle: currentBook.title,
                        })
                      }
                    />
                  </div>
                </div>

                <div className="flex gap-2 items-end">
                  <TextField
                    label="Notes"
                    value={visualNotesDraft}
                    onChange={(e) => setVisualNotesDraft(e.target.value)}
                    placeholder="Visual style notes"
                    className="flex-1"
                  />
                  <IconButton
                    icon={<Save />}
                    title="Save visual notes"
                    variant="primary"
                    loading={savingNotes}
                    onClick={async () => {
                      setSavingNotes(true);
                      try {
                        await ensureBookSynced(currentBook);
                        await postStudio({
                          action: 'update_book_settings',
                          bookKey: currentBook.bookKey,
                          customPrompt: visualNotesDraft,
                        });
                        toast.success('Saved');
                      } catch {
                        // handled
                      } finally {
                        setSavingNotes(false);
                      }
                    }}
                  />
                </div>
              </Card>

              {/* 4 AI Subtabs */}
              <IconTabs
                activeId={aiSubTab}
                onChange={(id) => {
                  stopVoicePreview();
                  setAiSubTab(id as any);
                }}
                items={[
                  { id: 'transcription', icon: <FileText />, title: 'Transcription' },
                  { id: 'scening', icon: <Film />, title: 'Scening' },
                  { id: 'illustration', icon: <Palette />, title: 'Illustration' },
                  { id: 'voice', icon: <Volume2 />, title: 'Voice' },
                ]}
              />

              {/* ── AI SUBTAB 1: TRANSCRIPTION ── */}
              {aiSubTab === 'transcription' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone="accent">
                      {currentBook.transcribedCount} / {currentBook.chapters.length}
                    </Badge>
                    <div className="flex items-center gap-2">
                      <IconButton
                        icon={<BookOpen />}
                        title="Open full book transcript"
                        onClick={() => setTranscriptOpen(true)}
                      />
                      <IconButton
                        icon={<Play />}
                        title="Transcribe all chapters"
                        variant="primary"
                        loading={runningChapterTaskKey === 'transcribe:all'}
                        onClick={() => void runChapterTask(currentBook, 'transcribe', { allChapters: true })}
                      />
                      <IconButton
                        icon={<Trash2 />}
                        title="Delete all transcripts for this book"
                        variant="danger"
                        onClick={() =>
                          setConfirmReset({
                            title: 'Delete Transcripts',
                            bookKey: currentBook.bookKey,
                            target: 'transcriptions',
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {currentBook.chapters.map((ch, idx) => {
                      const meta = resolveChapterMeta(currentBook.bookKey, ch, idx);
                      const chKey = meta?.chapter_key || ch.chapterKey;
                      const lines: ParsedLine[] = meta?.syncedLyrics || [];
                      const isProcessing =
                        meta?.transcription_status === 'processing' ||
                        runningChapterTaskKey === `transcribe:${ch.chapterKey}`;
                      const isExpanded = Boolean(expandedChapters[`tx:${chKey}`]);

                      return (
                        <Card key={chKey} padding="sm" className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <Badge tone={lines.length > 0 ? 'ok' : isProcessing ? 'accent' : 'neutral'}>
                                #{ch.index}
                              </Badge>
                              <span className="text-base font-semibold text-white truncate">{ch.title}</span>
                              <Badge tone="neutral">{lines.length}</Badge>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <IconButton
                                icon={lines.length > 0 ? <RotateCcw /> : <Play />}
                                title={lines.length > 0 ? 'Redo chapter transcription' : 'Transcribe chapter'}
                                size="sm"
                                variant={lines.length > 0 ? 'default' : 'primary'}
                                loading={isProcessing}
                                onClick={() =>
                                  void runChapterTask(currentBook, 'transcribe', {
                                    chapter: ch,
                                    forceRestart: lines.length > 0,
                                  })
                                }
                              />
                              <IconButton
                                icon={<Trash2 />}
                                title="Delete chapter transcript"
                                size="sm"
                                variant="danger"
                                disabled={lines.length === 0}
                                onClick={() =>
                                  setConfirmReset({
                                    title: 'Delete Transcript',
                                    bookKey: currentBook.bookKey,
                                    chapterKey: chKey,
                                    target: 'transcriptions',
                                  })
                                }
                              />
                              <IconButton
                                icon={isExpanded ? <ChevronUp /> : <ChevronDown />}
                                title={isExpanded ? 'Collapse lines' : 'Expand lines'}
                                size="sm"
                                onClick={() =>
                                  setExpandedChapters((p) => ({ ...p, [`tx:${chKey}`]: !p[`tx:${chKey}`] }))
                                }
                              />
                            </div>
                          </div>

                          {isProcessing && (
                            <ProgressBar percent={meta?.transcription_progress || 10} tone="accent" height="sm" />
                          )}

                          {isExpanded && (
                            <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1 pt-2 border-t border-white/[0.07]">
                              {lines.length === 0 ? (
                                <div className="text-sm text-[#7f8ba0] py-2">0 lines</div>
                              ) : (
                                lines.slice(0, 150).map((line, lIdx) => (
                                  <div
                                    key={lIdx}
                                    className="flex items-start justify-between gap-2 p-2 rounded-lg bg-[#0d1016] border border-white/[0.07]"
                                  >
                                    <div className="flex items-baseline gap-2.5 min-w-0 flex-1 text-base text-[#e5ebf3]">
                                      <span className="text-sm font-mono text-[#7f8ba0] tabular-nums shrink-0">
                                        {formatClock(line.timeSec)}
                                      </span>
                                      <span className="break-words">{line.text}</span>
                                    </div>
                                    <IconButton
                                      icon={<X />}
                                      title="Delete transcript line"
                                      size="sm"
                                      variant="ghost"
                                      onClick={async () => {
                                        const nextLines = lines.filter((_, i) => i !== lIdx);
                                        await postStudio({
                                          action: 'update_chapter_transcript',
                                          bookKey: currentBook.bookKey,
                                          chapterKey: chKey,
                                          chapterTitle: ch.title,
                                          chapterIndex: ch.index,
                                          filePath: ch.filePath,
                                          durationSec: ch.durationSec,
                                          syncedLyrics: serializeSyncedLyrics(nextLines),
                                        });
                                      }}
                                    />
                                  </div>
                                ))
                              )}
                              {lines.length > 150 && (
                                <div className="pt-2 flex justify-center">
                                  <TextButton size="sm" onClick={() => setTranscriptOpen(true)}>
                                    All ({lines.length})
                                  </TextButton>
                                </div>
                              )}
                            </div>
                          )}
                        </Card>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ── AI SUBTAB 2: SCENING ── */}
              {aiSubTab === 'scening' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="flex flex-wrap items-end gap-3">
                      <Select
                        label="Focus"
                        value={currentBook.artFocus}
                        onChange={async (v) => {
                          await ensureBookSynced(currentBook);
                          await postStudio({
                            action: 'update_book_settings',
                            bookKey: currentBook.bookKey,
                            artFocus: v,
                          });
                        }}
                        options={ART_FOCUS_OPTIONS}
                        className="w-44"
                      />
                      <NumberField
                        label="Scenes"
                        value={currentBook.imagesPerChapter}
                        min={1}
                        max={8}
                        onCommit={async (n) => {
                          await ensureBookSynced(currentBook);
                          await postStudio({
                            action: 'update_book_settings',
                            bookKey: currentBook.bookKey,
                            imagesPerChapter: n,
                          });
                        }}
                        className="w-28"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <IconButton
                        icon={<Sparkles />}
                        title="Detect scenes for all chapters"
                        variant="primary"
                        loading={runningChapterTaskKey === 'detect_scenes:all'}
                        onClick={() => void runChapterTask(currentBook, 'detect_scenes', { allChapters: true })}
                      />
                      <IconButton
                        icon={<Trash2 />}
                        title="Clean detected scenes"
                        variant="danger"
                        onClick={() =>
                          setCleanerTarget({
                            open: true,
                            bookKey: currentBook.bookKey,
                            bookTitle: currentBook.title,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {currentBook.chapters.map((ch, idx) => {
                      const meta = resolveChapterMeta(currentBook.bookKey, ch, idx);
                      const chKey = meta?.chapter_key || ch.chapterKey;
                      const scenes: any[] = Array.isArray(meta?.images) ? meta.images : [];
                      // CRITICAL FIX: ONLY disable while runningChapterTaskKey or illustration_status === 'processing', NEVER when 'scenes_detected'!
                      const isDetectBusy =
                        runningChapterTaskKey === `detect_scenes:${ch.chapterKey}` ||
                        meta?.illustration_status === 'processing';
                      const isExpanded = Boolean(expandedChapters[`sc:${chKey}`]);

                      return (
                        <Card key={chKey} padding="sm" className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <Badge tone={scenes.length > 0 ? 'ok' : isDetectBusy ? 'accent' : 'neutral'}>
                                #{ch.index}
                              </Badge>
                              <span className="text-base font-semibold text-white truncate">{ch.title}</span>
                              <Badge tone="neutral">{scenes.length}</Badge>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <IconButton
                                icon={<Sparkles />}
                                title={scenes.length > 0 ? 'Re-detect chapter scenes' : 'Detect chapter scenes'}
                                size="sm"
                                variant={scenes.length > 0 ? 'default' : 'primary'}
                                loading={isDetectBusy}
                                disabled={isDetectBusy}
                                onClick={() =>
                                  void runChapterTask(currentBook, 'detect_scenes', {
                                    chapter: ch,
                                    forceRestart: scenes.length > 0,
                                  })
                                }
                              />
                              <IconButton
                                icon={isExpanded ? <ChevronUp /> : <ChevronDown />}
                                title={isExpanded ? 'Collapse scenes' : 'Expand scenes'}
                                size="sm"
                                onClick={() =>
                                  setExpandedChapters((p) => ({ ...p, [`sc:${chKey}`]: !p[`sc:${chKey}`] }))
                                }
                              />
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="space-y-3 pt-2 border-t border-white/[0.07]">
                              {scenes.length === 0 ? (
                                <div className="text-sm text-[#7f8ba0] py-2">0 scenes</div>
                              ) : (
                                scenes.map((sc: any, sIdx: number) => {
                                  const draftVal = promptDrafts[sc.id] ?? sc.prompt ?? '';
                                  return (
                                    <div
                                      key={sc.id || sIdx}
                                      className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <span className="text-base font-semibold text-white truncate">
                                            {sc.sceneTitle || `Scene ${sIdx + 1}`}
                                          </span>
                                          {(sc.startSec !== undefined || sc.endSec !== undefined) && (
                                            <Badge tone="accent">
                                              {formatClock(sc.startSec)} – {formatClock(sc.endSec)}
                                            </Badge>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                          <IconButton
                                            icon={<Save />}
                                            title="Save prompt and regenerate scene"
                                            size="sm"
                                            variant="primary"
                                            loading={savingPromptId === sc.id}
                                            onClick={async () => {
                                              setSavingPromptId(sc.id);
                                              try {
                                                await postStudio({
                                                  action: 'regenerate_single_scene',
                                                  bookKey: currentBook.bookKey,
                                                  bookTitle: currentBook.title,
                                                  author: currentBook.author,
                                                  chapterKey: chKey,
                                                  chapterTitle: ch.title,
                                                  chapterIndex: ch.index,
                                                  filePath: ch.filePath,
                                                  durationSec: ch.durationSec,
                                                  imageId: sc.id,
                                                  sceneIndex: sc.sceneIndex ?? sIdx,
                                                  customPrompt: draftVal,
                                                  sceneTitle: sc.sceneTitle,
                                                  startSec: sc.startSec,
                                                  endSec: sc.endSec,
                                                });
                                                toast.success('Scene updated');
                                              } catch {
                                                // handled
                                              } finally {
                                                setSavingPromptId(null);
                                              }
                                            }}
                                          />
                                          <IconButton
                                            icon={<Trash2 />}
                                            title="Delete scene"
                                            size="sm"
                                            variant="danger"
                                            onClick={() =>
                                              void postStudio({
                                                action: 'curate_images',
                                                bookKey: currentBook.bookKey,
                                                chapterKey: chKey,
                                                deleteImageId: sc.id,
                                              })
                                            }
                                          />
                                        </div>
                                      </div>

                                      <textarea
                                        rows={3}
                                        value={draftVal}
                                        onChange={(e) =>
                                          setPromptDrafts((p) => ({ ...p, [sc.id]: e.target.value }))
                                        }
                                        className="w-full p-3 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-sm text-[#e5ebf3] focus:border-[#14b8a6] focus:outline-none"
                                      />
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </Card>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ── AI SUBTAB 3: ILLUSTRATION ── */}
              {aiSubTab === 'illustration' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <Select
                      label="Style"
                      value={currentBook.artStyle}
                      onChange={async (v) => {
                        await ensureBookSynced(currentBook);
                        await postStudio({
                          action: 'update_book_settings',
                          bookKey: currentBook.bookKey,
                          artStyle: v,
                        });
                      }}
                      options={UNIFIED_ART_STYLES.map((s) => ({ value: s, label: s }))}
                      className="w-64"
                    />

                    <div className="flex items-center gap-2">
                      <IconButton
                        icon={<Palette />}
                        title="Paint all detected scenes"
                        variant="primary"
                        loading={runningChapterTaskKey === 'paint_scenes:all'}
                        onClick={() => void runChapterTask(currentBook, 'paint_scenes', { allChapters: true })}
                      />
                      <IconButton
                        icon={<Download />}
                        title="Export Artbook (HTML / PDF)"
                        onClick={() => setArtbookOpen(true)}
                      />
                      <IconButton
                        icon={<Trash2 />}
                        title="Delete generated images"
                        variant="danger"
                        onClick={() =>
                          setCleanerTarget({
                            open: true,
                            bookKey: currentBook.bookKey,
                            bookTitle: currentBook.title,
                          })
                        }
                      />
                    </div>
                  </div>

                  {/* Cover Card */}
                  <Card className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <MediaThumb
                        src={currentBook.coverUrl ? proxyImageUrl(currentBook.coverUrl) : ''}
                        alt={currentBook.title}
                        fallback={<BookOpen />}
                        className="w-20 h-28 rounded-xl shrink-0"
                      />
                      <div className="space-y-2">
                        <div className="text-lg font-semibold text-white">Cover</div>
                        <Badge tone={currentBook.useCustomCover ? 'accent' : 'neutral'}>
                          {currentBook.useCustomCover ? 'AI' : 'Original'}
                        </Badge>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <IconButton
                        icon={<Sparkles />}
                        title="Generate AI cover art"
                        variant="primary"
                        loading={generatingCover}
                        onClick={async () => {
                          setGeneratingCover(true);
                          try {
                            await ensureBookSynced(currentBook);
                            await postStudio({
                              action: 'generate_book_cover',
                              bookKey: currentBook.bookKey,
                              title: currentBook.title,
                              author: currentBook.author,
                              activateImmediately: true,
                            });
                            toast.success('AI cover generated');
                          } catch {
                            // handled
                          } finally {
                            setGeneratingCover(false);
                          }
                        }}
                      />
                      <Switch
                        checked={currentBook.useCustomCover}
                        disabled={!currentBook.customCoverUrl}
                        onChange={async (v) => {
                          await postStudio({
                            action: 'toggle_custom_cover',
                            bookKey: currentBook.bookKey,
                            useCustomCover: v,
                          });
                        }}
                        title="Switch between Original and AI Cover"
                      />
                    </div>
                  </Card>

                  {/* Cast & Lore Bible */}
                  <Card className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-lg font-semibold text-white">Lore</span>
                      <IconButton
                        icon={<Sparkles />}
                        title="Generate Cast & Lore Bible"
                        variant="primary"
                        loading={portfolioBusy}
                        onClick={async () => {
                          setPortfolioBusy(true);
                          try {
                            await ensureBookSynced(currentBook);
                            await postStudio({
                              action: 'generate_book_portfolio',
                              bookKey: currentBook.bookKey,
                            });
                            toast.success('Lore generated');
                          } catch {
                            // handled
                          } finally {
                            setPortfolioBusy(false);
                          }
                        }}
                      />
                    </div>

                    {portfolio && (
                      <div className="space-y-5">
                        {Array.isArray(portfolio.characters) && portfolio.characters.length > 0 && (
                          <div className="space-y-2.5">
                            <div className="text-base font-semibold text-[#aeb8c9]">Cast</div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                              {portfolio.characters.map((char) => (
                                <div
                                  key={char.id}
                                  className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-3 min-w-0">
                                      <MediaThumb
                                        src={char.imageUrl ? proxyImageUrl(char.imageUrl) : ''}
                                        alt={char.name}
                                        fallback={<User />}
                                        className="w-16 h-16 rounded-xl shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <div className="text-base font-semibold text-white truncate">
                                          {char.name}
                                        </div>
                                        {char.role && (
                                          <div className="text-sm text-[#14b8a6] truncate">{char.role}</div>
                                        )}
                                      </div>
                                    </div>
                                    <IconButton
                                      icon={<Palette />}
                                      title={`Paint ${char.name}`}
                                      size="sm"
                                      loading={paintingPortfolioId === char.id}
                                      onClick={async () => {
                                        setPaintingPortfolioId(char.id);
                                        try {
                                          await postStudio({
                                            action: 'paint_portfolio_item',
                                            bookKey: currentBook.bookKey,
                                            itemId: char.id,
                                            itemType: 'character',
                                            customPrompt: char.imagePrompt,
                                          });
                                          toast.success('Portrait painted');
                                        } catch {
                                          // handled
                                        } finally {
                                          setPaintingPortfolioId(null);
                                        }
                                      }}
                                    />
                                  </div>
                                  {char.appearance && (
                                    <div className="text-sm text-[#cbd4e1] leading-relaxed">
                                      {char.appearance}
                                    </div>
                                  )}
                                  {char.imagePrompt && (
                                    <div className="text-sm text-[#7f8ba0] line-clamp-2" title={char.imagePrompt}>
                                      {char.imagePrompt}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {Array.isArray(portfolio.locations) && portfolio.locations.length > 0 && (
                          <div className="space-y-2.5">
                            <div className="text-base font-semibold text-[#aeb8c9]">Locations</div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                              {portfolio.locations.map((loc) => (
                                <div
                                  key={loc.id}
                                  className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-3 min-w-0">
                                      <MediaThumb
                                        src={loc.imageUrl ? proxyImageUrl(loc.imageUrl) : ''}
                                        alt={loc.name}
                                        fallback={<MapPin />}
                                        className="w-16 h-16 rounded-xl shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <div className="text-base font-semibold text-white truncate">
                                          {loc.name}
                                        </div>
                                        {loc.era && (
                                          <div className="text-sm text-[#14b8a6] truncate">{loc.era}</div>
                                        )}
                                      </div>
                                    </div>
                                    <IconButton
                                      icon={<Palette />}
                                      title={`Paint ${loc.name}`}
                                      size="sm"
                                      loading={paintingPortfolioId === loc.id}
                                      onClick={async () => {
                                        setPaintingPortfolioId(loc.id);
                                        try {
                                          await postStudio({
                                            action: 'paint_portfolio_item',
                                            bookKey: currentBook.bookKey,
                                            itemId: loc.id,
                                            itemType: 'location',
                                            customPrompt: loc.imagePrompt,
                                          });
                                          toast.success('Location painted');
                                        } catch {
                                          // handled
                                        } finally {
                                          setPaintingPortfolioId(null);
                                        }
                                      }}
                                    />
                                  </div>
                                  {loc.visualDescription && (
                                    <div className="text-sm text-[#cbd4e1] leading-relaxed">
                                      {loc.visualDescription}
                                    </div>
                                  )}
                                  {loc.imagePrompt && (
                                    <div className="text-sm text-[#7f8ba0] line-clamp-2" title={loc.imagePrompt}>
                                      {loc.imagePrompt}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </Card>

                  {/* Showcase Gallery */}
                  {bookShowcaseImages.length > 0 && (
                    <Card className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-lg font-semibold text-white">Gallery</span>
                        <Badge tone="accent">{bookShowcaseImages.length}</Badge>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                        {bookShowcaseImages.map((img, idx) => (
                          <button
                            key={`${img.imageId || img.url}-${idx}`}
                            type="button"
                            onClick={() => openLightboxAt(idx)}
                            className="group rounded-xl overflow-hidden bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6]/65 transition-colors cursor-pointer text-left"
                          >
                            <MediaThumb
                              src={img.url}
                              alt={img.title}
                              fallback={<ImageIcon />}
                              className="w-full aspect-video group-hover:scale-[1.03] transition-transform"
                            />
                            <div className="p-2 text-sm font-medium text-white truncate">
                              {img.title}
                            </div>
                          </button>
                        ))}
                      </div>
                    </Card>
                  )}

                  {/* Per-Chapter Scene Painting Cards */}
                  <div className="space-y-3">
                    {currentBook.chapters.map((ch, idx) => {
                      const meta = resolveChapterMeta(currentBook.bookKey, ch, idx);
                      const chKey = meta?.chapter_key || ch.chapterKey;
                      const scenes: any[] = Array.isArray(meta?.images) ? meta.images : [];
                      const isPainting =
                        runningChapterTaskKey === `paint_scenes:${ch.chapterKey}` ||
                        meta?.illustration_status === 'processing';

                      return (
                        <Card key={chKey} padding="sm" className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <Badge tone="neutral">#{ch.index}</Badge>
                              <span className="text-base font-semibold text-white truncate">{ch.title}</span>
                              <Badge tone="neutral">{scenes.length}</Badge>
                            </div>
                            <IconButton
                              icon={<Palette />}
                              title="Paint chapter scenes"
                              size="sm"
                              variant="primary"
                              loading={isPainting}
                              disabled={scenes.length === 0 || isPainting}
                              onClick={() => void runChapterTask(currentBook, 'paint_scenes', { chapter: ch })}
                            />
                          </div>

                          {scenes.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                              {scenes.map((sc: any, sIdx: number) => {
                                const hasRaster = Boolean(sc.url && !String(sc.url).endsWith('.svg'));
                                const showcaseIdx = hasRaster
                                  ? bookShowcaseImages.findIndex((x) => x.imageId === sc.id && x.chapterKey === chKey)
                                  : -1;
                                return (
                                  <div
                                    key={sc.id || sIdx}
                                    className="rounded-xl overflow-hidden bg-[#0d1016] border border-white/[0.07] flex flex-col"
                                  >
                                    {hasRaster ? (
                                      <button
                                        type="button"
                                        onClick={() => showcaseIdx >= 0 && openLightboxAt(showcaseIdx)}
                                        className="w-full aspect-video cursor-pointer overflow-hidden"
                                      >
                                        <MediaThumb
                                          src={sc.url}
                                          alt={sc.sceneTitle || `Scene ${sIdx + 1}`}
                                          fallback={<ImageIcon />}
                                          className="w-full h-full"
                                        />
                                      </button>
                                    ) : (
                                      <div className="w-full aspect-video bg-[#11141a] flex items-center justify-center text-[#7f8ba0]">
                                        <ImageIcon className="w-8 h-8" />
                                      </div>
                                    )}
                                    <div className="p-3 flex items-center justify-between gap-2">
                                      <div className="text-sm font-semibold text-white truncate">
                                        {sc.sceneTitle || `Scene ${sIdx + 1}`}
                                      </div>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <IconButton
                                          icon={<Palette />}
                                          title="Paint or repaint scene"
                                          size="sm"
                                          loading={savingPromptId === sc.id}
                                          onClick={async () => {
                                            setSavingPromptId(sc.id);
                                            try {
                                              await postStudio({
                                                action: 'regenerate_single_scene',
                                                bookKey: currentBook.bookKey,
                                                bookTitle: currentBook.title,
                                                author: currentBook.author,
                                                chapterKey: chKey,
                                                chapterTitle: ch.title,
                                                chapterIndex: ch.index,
                                                filePath: ch.filePath,
                                                durationSec: ch.durationSec,
                                                imageId: sc.id,
                                                sceneIndex: sc.sceneIndex ?? sIdx,
                                                customPrompt: sc.prompt,
                                                sceneTitle: sc.sceneTitle,
                                                startSec: sc.startSec,
                                                endSec: sc.endSec,
                                              });
                                              toast.success('Painted');
                                            } catch {
                                              // handled
                                            } finally {
                                              setSavingPromptId(null);
                                            }
                                          }}
                                        />
                                        <IconButton
                                          icon={<Trash2 />}
                                          title="Delete scene image"
                                          size="sm"
                                          variant="danger"
                                          onClick={() =>
                                            void postStudio({
                                              action: 'curate_images',
                                              bookKey: currentBook.bookKey,
                                              chapterKey: chKey,
                                              deleteImageId: sc.id,
                                            })
                                          }
                                        />
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </Card>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ── AI SUBTAB 4: VOICE ── */}
              {aiSubTab === 'voice' && (
                <div className="space-y-5">
                  {/* Per-book AudiobookVoicePicker (mutates BOOK settings via update_book_settings, NEVER global studioConfig) */}
                  <AudiobookVoicePicker
                    enabled={currentBook.enhanceAudioEnabled}
                    onToggleEnabled={async (en) => {
                      await ensureBookSynced(currentBook);
                      await postStudio({
                        action: 'update_book_settings',
                        bookKey: currentBook.bookKey,
                        enhanceAudioEnabled: en,
                      });
                    }}
                    selectedStyles={currentBook.activeTimbres}
                    onToggleStyle={async (styleId) => {
                      await ensureBookSynced(currentBook);
                      const cur = currentBook.activeTimbres;
                      const next = cur.includes(styleId)
                        ? cur.length > 1
                          ? cur.filter((x) => x !== styleId)
                          : cur
                        : [...cur, styleId];
                      await postStudio({
                        action: 'update_book_settings',
                        bookKey: currentBook.bookKey,
                        activeTimbres: next,
                      });
                    }}
                    selectedPersons={currentBook.activePersonas}
                    onTogglePerson={async (personId) => {
                      await ensureBookSynced(currentBook);
                      const cur = currentBook.activePersonas;
                      const next = cur.includes(personId)
                        ? cur.length > 1
                          ? cur.filter((x) => x !== personId)
                          : cur
                        : [...cur, personId];
                      await postStudio({
                        action: 'update_book_settings',
                        bookKey: currentBook.bookKey,
                        activePersonas: next,
                      });
                    }}
                  />

                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <Select
                      label="Mastering"
                      value={currentBook.enhancePreset}
                      onChange={async (v) => {
                        await ensureBookSynced(currentBook);
                        await postStudio({
                          action: 'update_book_settings',
                          bookKey: currentBook.bookKey,
                          enhancePreset: v,
                          voicePreset: v,
                        });
                      }}
                      options={VOICE_MASTERING_OPTIONS}
                      className="w-60"
                    />

                    <div className="flex items-center gap-2">
                      <IconButton
                        icon={<Volume2 />}
                        title="Generate enhanced voice for all chapters"
                        variant="primary"
                        loading={runningChapterTaskKey === 'enhance:all'}
                        onClick={() =>
                          void runChapterTask(currentBook, 'enhance', {
                            allChapters: true,
                            voicePreset: currentBook.enhancePreset,
                          })
                        }
                      />
                      <IconButton
                        icon={<Trash2 />}
                        title="Delete all enhanced voices for this book"
                        variant="danger"
                        onClick={() =>
                          setConfirmReset({
                            title: 'Delete Voices',
                            bookKey: currentBook.bookKey,
                            target: 'voices',
                          })
                        }
                      />
                    </div>
                  </div>

                  {/* Per-Chapter Voice Accordions */}
                  <div className="space-y-2.5">
                    {currentBook.chapters.map((ch, idx) => {
                      const meta = resolveChapterMeta(currentBook.bookKey, ch, idx);
                      const chKey = meta?.chapter_key || ch.chapterKey;
                      const processedVoices: Record<string, string> = meta?.processed_voices || {};
                      const voiceEntries = Object.entries(processedVoices);
                      const isProcessing =
                        meta?.audio_enhance_status === 'processing' ||
                        runningChapterTaskKey === `enhance:${ch.chapterKey}`;
                      const isExpanded = Boolean(expandedChapters[`vc:${chKey}`]);
                      const activeUrl = enhancedAudioUrl(meta?.enhanced_audio_path);

                      return (
                        <Card key={chKey} padding="sm" className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <Badge tone={activeUrl ? 'ok' : isProcessing ? 'accent' : 'neutral'}>
                                #{ch.index}
                              </Badge>
                              <span className="text-base font-semibold text-white truncate">{ch.title}</span>
                              {voiceEntries.length > 0 && (
                                <Badge tone="neutral">{voiceEntries.length}</Badge>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <IconButton
                                icon={activeUrl ? <RotateCcw /> : <Volume2 />}
                                title={activeUrl ? 'Regenerate chapter voice' : 'Generate chapter voice'}
                                size="sm"
                                variant={activeUrl ? 'default' : 'primary'}
                                loading={isProcessing}
                                onClick={() =>
                                  void runChapterTask(currentBook, 'enhance', {
                                    chapter: ch,
                                    voicePreset: currentBook.enhancePreset,
                                  })
                                }
                              />
                              <IconButton
                                icon={<Trash2 />}
                                title="Delete chapter voices"
                                size="sm"
                                variant="danger"
                                disabled={!activeUrl && voiceEntries.length === 0}
                                onClick={() =>
                                  setConfirmReset({
                                    title: 'Delete Chapter Voice',
                                    bookKey: currentBook.bookKey,
                                    chapterKey: chKey,
                                    target: 'voices',
                                  })
                                }
                              />
                              <IconButton
                                icon={isExpanded ? <ChevronUp /> : <ChevronDown />}
                                title={isExpanded ? 'Collapse voice tracks' : 'Expand voice tracks'}
                                size="sm"
                                onClick={() =>
                                  setExpandedChapters((p) => ({ ...p, [`vc:${chKey}`]: !p[`vc:${chKey}`] }))
                                }
                              />
                            </div>
                          </div>

                          {isProcessing && (
                            <ProgressBar percent={meta?.audio_enhance_progress || 15} tone="accent" height="sm" />
                          )}

                          {isExpanded && (
                            <div className="space-y-3 pt-2 border-t border-white/[0.07]">
                              {activeUrl && (
                                <audio controls src={activeUrl} className="w-full h-11" />
                              )}

                              {voiceEntries.length > 0 && (
                                <>
                                  <Select
                                    label="Active"
                                    value={meta?.voice_preset || voiceEntries[0][0]}
                                    onChange={(presetKey) => {
                                      const fp = processedVoices[presetKey];
                                      if (!fp) return;
                                      void postStudio({
                                        action: 'set_active_voice',
                                        bookKey: currentBook.bookKey,
                                        chapterKey: chKey,
                                        voicePreset: presetKey,
                                        filePath: fp,
                                      });
                                    }}
                                    options={voiceEntries.map(([k]) => ({ value: k, label: k }))}
                                  />

                                  <div className="space-y-2">
                                    {voiceEntries.map(([presetKey, fp]) => {
                                      const pvKey = `${chKey}::${presetKey}`;
                                      const isPlayingPrev = previewingVoiceKey === pvKey;
                                      const isActive = meta?.voice_preset === presetKey;
                                      return (
                                        <div
                                          key={presetKey}
                                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                                        >
                                          <div className="flex items-center gap-2 min-w-0">
                                            <span className="text-base font-medium text-white truncate">
                                              {presetKey}
                                            </span>
                                            {isActive && <Badge tone="ok">Active</Badge>}
                                          </div>
                                          <div className="flex items-center gap-1.5 shrink-0">
                                            <IconButton
                                              icon={isPlayingPrev ? <Square /> : <Play />}
                                              title={isPlayingPrev ? 'Stop preview' : 'Preview voice'}
                                              size="sm"
                                              active={isPlayingPrev}
                                              onClick={() => toggleVoicePreview(pvKey, fp)}
                                            />
                                            <IconButton
                                              icon={<Check />}
                                              title="Use this voice as active"
                                              size="sm"
                                              variant={isActive ? 'active' : 'primary'}
                                              disabled={isActive}
                                              onClick={() =>
                                                void postStudio({
                                                  action: 'set_active_voice',
                                                  bookKey: currentBook.bookKey,
                                                  chapterKey: chKey,
                                                  voicePreset: presetKey,
                                                  filePath: fp,
                                                })
                                              }
                                            />
                                            <IconButton
                                              icon={<Trash2 />}
                                              title="Delete voice alternative"
                                              size="sm"
                                              variant="danger"
                                              onClick={() => {
                                                if (isPlayingPrev) stopVoicePreview();
                                                void postStudio({
                                                  action: 'delete_voice_alternative',
                                                  bookKey: currentBook.bookKey,
                                                  chapterKey: chKey,
                                                  presetKey,
                                                });
                                              }}
                                            />
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </>
                              )}
                            </div>
                          )}
                        </Card>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </Modal>
      )}

      {/* ── VISUAL SERIES BUILDER MODAL ── */}
      <Modal
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        title="Series"
        size="lg"
        zIndexClass="z-[340]"
        footer={
          <>
            <IconButton icon={<X />} title="Cancel" onClick={() => setBuilderOpen(false)} />
            <IconButton
              icon={<Check />}
              title="Save series"
              variant="primary"
              loading={savingCol}
              disabled={!builderName.trim() || builderBookKeys.length === 0}
              onClick={() => void handleSaveSeriesBuilder()}
            />
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TextField
              label="Name"
              value={builderName}
              onChange={(e) => setBuilderName(e.target.value)}
              placeholder="Series name"
            />
            <TextField
              label="Author"
              value={builderAuthor}
              onChange={(e) => setBuilderAuthor(e.target.value)}
              placeholder="Author"
            />
          </div>
          <TextField
            label="Description"
            value={builderDesc}
            onChange={(e) => setBuilderDesc(e.target.value)}
            placeholder="Optional description"
          />

          {builderBookKeys.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#aeb8c9]">Order</span>
                <Badge tone="accent">{builderBookKeys.length}</Badge>
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {builderBookKeys.map((bk, idx) => {
                  const b = mergedBooks.find((x) => x.bookKey === bk);
                  return (
                    <div
                      key={bk}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Badge tone="neutral">#{idx + 1}</Badge>
                        <span className="text-base text-white truncate">{b?.title || bk}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <IconButton
                          icon={<ArrowUp />}
                          title="Move up"
                          size="sm"
                          disabled={idx === 0}
                          onClick={() => {
                            const next = [...builderBookKeys];
                            const [m] = next.splice(idx, 1);
                            next.splice(idx - 1, 0, m);
                            setBuilderBookKeys(next);
                          }}
                        />
                        <IconButton
                          icon={<ArrowDown />}
                          title="Move down"
                          size="sm"
                          disabled={idx === builderBookKeys.length - 1}
                          onClick={() => {
                            const next = [...builderBookKeys];
                            const [m] = next.splice(idx, 1);
                            next.splice(idx + 1, 0, m);
                            setBuilderBookKeys(next);
                          }}
                        />
                        <IconButton
                          icon={<X />}
                          title="Remove from series"
                          size="sm"
                          variant="danger"
                          onClick={() => setBuilderBookKeys((p) => p.filter((x) => x !== bk))}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <SearchBar
              value={builderSearch}
              onChange={setBuilderSearch}
              placeholder="Search"
              title="Filter books to add"
            />
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {mergedBooks
                .filter((b) => {
                  const q = builderSearch.trim().toLowerCase();
                  if (!q) return true;
                  return b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q);
                })
                .map((b) => {
                  const included = builderBookKeys.includes(b.bookKey);
                  return (
                    <button
                      key={b.bookKey}
                      type="button"
                      onClick={() =>
                        setBuilderBookKeys((prev) =>
                          prev.includes(b.bookKey)
                            ? prev.filter((x) => x !== b.bookKey)
                            : [...prev, b.bookKey]
                        )
                      }
                      className={`w-full flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                        included
                          ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-white'
                          : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1] hover:border-white/[0.15]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-base font-medium truncate">{b.title}</div>
                        <div className="text-sm text-[#7f8ba0] truncate">{b.author}</div>
                      </div>
                      {included && <Check className="w-5 h-5 text-[#14b8a6] shrink-0" />}
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      </Modal>

      {/* ── CONFIRM DIALOGS & SHARED DIALOGS ── */}
      <ConfirmDialog
        open={Boolean(confirmExplodeCol)}
        onClose={() => setConfirmExplodeCol(null)}
        title="Ungroup"
        message={confirmExplodeCol?.name}
        variant="danger"
        confirmTitle="Ungroup series"
        onConfirm={async () => {
          if (!confirmExplodeCol) return;
          await postStudio({
            action: 'explode_collection',
            collectionId: confirmExplodeCol.id,
            bookKeys: confirmExplodeCol.bookKeys,
          });
          setConfirmExplodeCol(null);
          toast.success('Ungrouped');
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmReset)}
        onClose={() => setConfirmReset(null)}
        title={confirmReset?.title || 'Delete'}
        variant="danger"
        confirmTitle="Confirm delete"
        onConfirm={async () => {
          if (!confirmReset) return;
          await postStudio({
            action: 'reset_and_redo',
            bookKey: confirmReset.bookKey,
            chapterKey: confirmReset.chapterKey,
            target: confirmReset.target,
            redoNow: false,
          });
          setConfirmReset(null);
          toast.success('Deleted');
        }}
      />

      <UnifiedCleanerDialog
        open={cleanerTarget.open}
        bookKey={cleanerTarget.bookKey}
        bookTitle={cleanerTarget.bookTitle}
        onClose={() => setCleanerTarget({ open: false, bookKey: null, bookTitle: null })}
        onSuccess={() => void loadStudio(openBookKey)}
      />

      <AuthorDetailsDialog
        authorName={authorDialogName}
        open={Boolean(authorDialogName)}
        onClose={() => setAuthorDialogName(null)}
        allBooks={mergedBooks}
        onSelectBook={(book) => openBookModal(book, 'book')}
      />

      {currentBook && (
        <>
          <AudiobookTranscriptDialog
            open={transcriptOpen}
            bookTitle={currentBook.title}
            bookAuthor={currentBook.author}
            bookCoverUrl={currentBook.coverUrl ? proxyImageUrl(currentBook.coverUrl) : undefined}
            chapters={transcriptChaptersData}
            initialChapterIndex={null}
            onClose={() => setTranscriptOpen(false)}
          />

          <AudiobookArtbookDialog
            open={artbookOpen}
            book={currentBook}
            portfolio={portfolio}
            chapters={currentBook.chapters}
            resolveChapterMeta={resolveChapterMeta}
            onClose={() => setArtbookOpen(false)}
          />
        </>
      )}

      <AudiobookLightboxDialog
        item={lightboxItem}
        onClose={() => setLightboxItem(null)}
        onNavigate={navigateLightbox}
        onSetCustomCover={
          currentBook
            ? async (url) => {
                await postStudio({
                  action: 'edit_book_metadata',
                  bookKey: currentBook.bookKey,
                  customCoverUrl: url,
                  useCustomCover: true,
                });
                toast.success('Cover updated');
              }
            : undefined
        }
        onDeleteImage={
          currentBook
            ? async (chapterKey, imageId) => {
                await postStudio({
                  action: 'curate_images',
                  bookKey: currentBook.bookKey,
                  chapterKey,
                  deleteImageId: imageId,
                });
                toast.success('Image deleted');
              }
            : undefined
        }
      />
    </div>
  );
}
