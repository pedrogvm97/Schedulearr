'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Film,
  Tv,
  Search,
  Play,
  PlayCircle,
  Subtitles,
  ArrowLeftRight,
  ArrowLeft,
  Trash2,
  Plus,
  Globe,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  User,
  Loader2,
  Clock,
  Check,
  X,
  Star,
  Calendar,
  HardDrive,
  Folder,
  Video,
  Volume2,
  Layers,
  Clapperboard,
  Building2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Modal, IconButton, TextButton, Select, Badge, MediaThumb } from '@/ui/primitives';
import { formatBytes, proxyImageUrl, safeDate } from '@/ui/utils/format';
import { twColorToHex } from '@/lib/instanceColor';
import { PersonDetailsModal } from './PersonDetailsModal';

export interface MediaDetailsProps {
  item: any;
  tmdbApiKey?: string;
  libStatus?: any;
  watchHistory?: any[];
  onClose: () => void;
  onSelectRecommended?: (media: any) => void;
  onSelectPerson?: (personId: number) => void;
  onAdd?: (item: any) => void;
  onDelete?: (item: any) => void;
  onTransfer?: (item: any) => void;
  onInteractiveSearch?: (item: any) => void;
  onQuickSearch?: (item: any) => void;
}

const COUNTRY_FLAGS: Record<string, string> = {
  PT: '🇵🇹',
  ES: '🇪🇸',
  FR: '🇫🇷',
  US: '🇺🇸',
  GB: '🇬🇧',
  DE: '🇩🇪',
  IT: '🇮🇹',
  BR: '🇧🇷',
  CA: '🇨🇦',
  AU: '🇦🇺',
  NL: '🇳🇱',
  SE: '🇸🇪',
  NO: '🇳🇴',
  DK: '🇩🇰',
  FI: '🇫🇮',
  IE: '🇮🇪',
  CH: '🇨🇭',
  AT: '🇦🇹',
  BE: '🇧🇪',
  PL: '🇵🇱',
  JP: '🇯🇵',
  KR: '🇰🇷',
  MX: '🇲🇽',
  AR: '🇦🇷',
};

function safeImg(src?: string | null): string {
  if (!src) return '';
  if (src.startsWith('/api/') || src.startsWith('data:') || src.startsWith('blob:')) return src;
  return proxyImageUrl(src);
}

function getHistUserName(h: any): string {
  if (!h) return 'Viewer';
  if (typeof h.user === 'string') return h.user || 'Viewer';
  if (h.user && typeof h.user === 'object') return String(h.user.name || 'Viewer');
  return String(h.userName || 'Viewer');
}

function getHistUserThumb(h: any): string {
  if (h?.user && typeof h.user === 'object' && h.user.thumb) return safeImg(h.user.thumb);
  if (h?.userThumb) return safeImg(h.userThumb);
  return '';
}

function getHistPlatform(h: any): string {
  if (typeof h?.player === 'string') return h.player;
  if (h?.player && typeof h.player === 'object') return String(h.player.platform || h.player.title || '');
  return String(h?.platform || '');
}

export function MediaDetailsModal({
  item,
  tmdbApiKey: propTmdbKey,
  libStatus: propLibStatus,
  watchHistory: propWatchHistory,
  onClose,
  onSelectRecommended,
  onSelectPerson,
  onAdd,
  onDelete,
  onTransfer,
  onInteractiveSearch,
  onQuickSearch,
}: MediaDetailsProps) {
  // Built-in navigation stack & person modal so Cast / Directors / Similar work on EVERY page
  const [navStack, setNavStack] = useState<any[]>(() => (item ? [item] : []));
  const [internalPersonId, setInternalPersonId] = useState<number | null>(null);

  useEffect(() => {
    setNavStack(item ? [item] : []);
    setInternalPersonId(null);
  }, [item]);

  const currentItem = navStack[navStack.length - 1] || item;
  const isRootItem = navStack.length <= 1;

  const isSeries = useMemo(() => {
    const t = String(currentItem?.type || currentItem?.mediaType || '').toLowerCase();
    if (t === 'movie') return false;
    return (
      t === 'series' ||
      t === 'tv' ||
      t === 'show' ||
      t === 'episode' ||
      Boolean(currentItem?.tvdbId) ||
      Boolean(currentItem?.seasons) ||
      Boolean(currentItem?.seriesId) ||
      Boolean(currentItem?.episodeTitle)
    );
  }, [currentItem]);

  const [tmdbKey, setTmdbKey] = useState(propTmdbKey || '');
  const [liveStatus, setLiveStatus] = useState<any>(isRootItem ? propLibStatus || null : null);
  const [details, setDetails] = useState<any>(null);
  const [tmdbLoading, setTmdbLoading] = useState(false);
  const [credits, setCredits] = useState<any[]>([]);
  const [directors, setDirectors] = useState<any[]>([]);
  const [recs, setRecs] = useState<any[]>([]);
  const [providersData, setProvidersData] = useState<any>(null);
  const [selectedCountry, setSelectedCountry] = useState('');
  const [streamData, setStreamData] = useState<any>(null);
  const [streamLoading, setStreamLoading] = useState(false);
  const [streamModalOpen, setStreamModalOpen] = useState(false);
  const [streamSourceIdx, setStreamSourceIdx] = useState(0);
  const [streamSeason, setStreamSeason] = useState(1);
  const [streamEpisode, setStreamEpisode] = useState(1);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [localHistory, setLocalHistory] = useState<any[]>([]);
  const [subBusy, setSubBusy] = useState(false);

  // Episodes accordion
  const [episodesOpen, setEpisodesOpen] = useState(true);
  const [episodes, setEpisodes] = useState<any[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [expandedEpId, setExpandedEpId] = useState<number | null>(null);
  const [confirmDeleteEpId, setConfirmDeleteEpId] = useState<number | null>(null);

  const title =
    currentItem?.seriesTitle ||
    currentItem?.title ||
    details?.title ||
    details?.name ||
    currentItem?.cleanTitle ||
    currentItem?.name ||
    'Media';

  const status = liveStatus || (isRootItem ? propLibStatus : null) || null;
  const primaryInst =
    status?.instances?.[0] ||
    (currentItem?.instanceId
      ? {
          id: currentItem.instanceId,
          instanceId: currentItem.instanceId,
          name: currentItem.instanceName,
          internalId: currentItem.seriesId || currentItem.id,
          colorHex: currentItem.instanceColor,
        }
      : null);
  const effectiveInstId = primaryInst?.instanceId || primaryInst?.id || currentItem?.instanceId;
  const effectiveInternalId = primaryInst?.internalId || currentItem?.seriesId || currentItem?.id;
  const inLibrary = Boolean(status?.exists || status?.hasFile || status?.hasLocalFile || currentItem?.instanceId);

  // Reset per-item state cleanly whenever navigating within navStack
  useEffect(() => {
    setLiveStatus(isRootItem ? propLibStatus || null : null);
    setDetails(null);
    setCredits([]);
    setDirectors([]);
    setRecs([]);
    setProvidersData(null);
    setSelectedCountry('');
    setStreamData(null);
    setStreamModalOpen(false);
    setStreamSourceIdx(0);
    setStreamSeason(Number(currentItem?.seasonNumber) || 1);
    setStreamEpisode(Number(currentItem?.episodeNumber) || 1);
    setEpisodes([]);
    setExpandedEpId(null);
    setConfirmDeleteEpId(null);
  }, [currentItem, isRootItem, propLibStatus]);

  useEffect(() => {
    if (propTmdbKey) {
      setTmdbKey(propTmdbKey);
      return;
    }
    fetch('/api/settings')
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => setTmdbKey(d.tmdb_api_key || d.tmdbApiKey || ''))
      .catch(() => {});
  }, [propTmdbKey]);

  const resolvedTmdbFromItem = currentItem?.tmdbId || (currentItem?.isTmdb ? currentItem?.id : null);

  const refreshStatus = useCallback(async () => {
    if (!currentItem) return;
    const queryTitle = currentItem?.canonicalTitle || details?.title || details?.name || title;
    const params = new URLSearchParams({
      type: isSeries ? 'series' : 'movie',
      title: queryTitle,
    });
    const qTmdb = details?.id || resolvedTmdbFromItem;
    const qTvdb = details?.external_ids?.tvdb_id || currentItem?.tvdbId;
    if (qTmdb) params.set('tmdbId', String(qTmdb));
    if (qTvdb) params.set('tvdbId', String(qTvdb));
    if (currentItem.path) params.set('path', String(currentItem.path));
    try {
      const r = await fetch(`/api/media/status?${params.toString()}`);
      if (r.ok) {
        const data = await r.json();
        setLiveStatus((prev: any) => ({ ...(prev || {}), ...data }));
      }
    } catch {}
  }, [currentItem, details?.id, details?.title, details?.name, details?.external_ids?.tvdb_id, isSeries, resolvedTmdbFromItem, title]);

  useEffect(() => {
    void refreshStatus();
    const handler = () => void refreshStatus();
    window.addEventListener('media-library-updated', handler);
    window.addEventListener('theater-libraries-updated', handler);
    return () => {
      window.removeEventListener('media-library-updated', handler);
      window.removeEventListener('theater-libraries-updated', handler);
    };
  }, [refreshStatus]);

  // Fetch Quality Profiles if in library
  useEffect(() => {
    if (!effectiveInstId || !inLibrary) {
      setProfiles([]);
      return;
    }
    fetch(`/api/instances/profiles?instanceId=${encodeURIComponent(effectiveInstId)}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        const arr = Array.isArray(list) ? list : list.profiles || [];
        setProfiles(arr);
        const curProf = primaryInst?.qualityProfileId || status?.qualityProfileId || currentItem?.qualityProfileId;
        if (curProf) setSelectedProfileId(String(curProf));
        else if (arr[0]) setSelectedProfileId(String(arr[0].id));
      })
      .catch(() => {});
  }, [effectiveInstId, inLibrary, primaryInst?.qualityProfileId, status?.qualityProfileId, currentItem?.qualityProfileId]);

  // Fetch TMDB details, credits, recommendations
  useEffect(() => {
    if (!currentItem || !tmdbKey) {
      setTmdbLoading(false);
      return;
    }
    const tmdbType = isSeries ? 'tv' : 'movie';
    let cancelled = false;
    setTmdbLoading(true);

    const loadTmdb = async () => {
      try {
        let resolvedId = resolvedTmdbFromItem ? Number(resolvedTmdbFromItem) : null;
        if (!resolvedId && currentItem.tvdbId) {
          const fRes = await fetch(
            `https://api.themoviedb.org/3/find/${currentItem.tvdbId}?api_key=${tmdbKey}&external_source=tvdb_id`
          ).then((r) => (r.ok ? r.json() : null));
          resolvedId = fRes?.tv_results?.[0]?.id || fRes?.movie_results?.[0]?.id || null;
        }
        if (!resolvedId && title) {
          const cleanSearch = String(title).replace(/\s+S\d{1,2}E\d{1,3}.*/i, '').trim();
          const q = encodeURIComponent(cleanSearch);
          const rawYr = currentItem.year || (currentItem.releaseDate ? String(currentItem.releaseDate).slice(0, 4) : '');
          const yr = rawYr ? `&${isSeries ? 'first_air_date_year' : 'year'}=${rawYr}` : '';
          let sRes = await fetch(`https://api.themoviedb.org/3/search/${tmdbType}?api_key=${tmdbKey}&query=${q}${yr}`).then((r) =>
            r.ok ? r.json() : null
          );
          if (!sRes?.results?.length && yr) {
            sRes = await fetch(`https://api.themoviedb.org/3/search/${tmdbType}?api_key=${tmdbKey}&query=${q}`).then((r) =>
              r.ok ? r.json() : null
            );
          }
          resolvedId = sRes?.results?.[0]?.id || null;
        }
        if (!resolvedId || cancelled) return;

        const [det, cred, rec] = await Promise.all([
          fetch(`https://api.themoviedb.org/3/${tmdbType}/${resolvedId}?api_key=${tmdbKey}&append_to_response=videos,images,external_ids`).then((r) =>
            r.ok ? r.json() : null
          ),
          fetch(`https://api.themoviedb.org/3/${tmdbType}/${resolvedId}/credits?api_key=${tmdbKey}`).then((r) =>
            r.ok ? r.json() : null
          ),
          fetch(`https://api.themoviedb.org/3/${tmdbType}/${resolvedId}/recommendations?api_key=${tmdbKey}`).then((r) =>
            r.ok ? r.json() : null
          ),
        ]);
        if (cancelled) return;
        if (det) setDetails(det);
        if (cred) {
          setCredits((cred.cast || []).slice(0, 10));
          const dirs = (cred.crew || []).filter((c: any) => c.job === 'Director');
          setDirectors(dirs);
        }
        if (rec) setRecs((rec.results || []).slice(0, 6));
      } catch {
        // ignore transient TMDB lookup errors
      } finally {
        if (!cancelled) setTmdbLoading(false);
      }
    };

    void loadTmdb();
    return () => {
      cancelled = true;
    };
  }, [currentItem, tmdbKey, isSeries, title, resolvedTmdbFromItem]);

  // Resolved TMDB / IMDb IDs for providers & web stream
  const resolvedTmdbId = details?.id || resolvedTmdbFromItem;
  const resolvedImdbId =
    details?.external_ids?.imdb_id ||
    details?.imdb_id ||
    currentItem?.imdbId ||
    (currentItem?.id && String(currentItem.id).startsWith('tt') ? currentItem.id : null);

  // Streaming Availability (/api/media/providers)
  useEffect(() => {
    if (!resolvedTmdbId && !resolvedImdbId) return;
    let cancelled = false;
    const params = new URLSearchParams({ type: isSeries ? 'tv' : 'movie' });
    if (resolvedTmdbId) params.set('tmdbId', String(resolvedTmdbId));
    if (resolvedImdbId) params.set('imdbId', String(resolvedImdbId));
    fetch(`/api/media/providers?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return;
        const map = d.providers || d.regions || d.results || {};
        const sorted: string[] =
          Array.isArray(d.sortedCountries) && d.sortedCountries.length > 0
            ? d.sortedCountries
            : Object.keys(map);
        setProvidersData({
          providers: map,
          sortedCountries: sorted,
          shortlist: Array.isArray(d.shortlist) ? d.shortlist : [],
        });
        if (sorted.length > 0) {
          setSelectedCountry(sorted[0]);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [resolvedTmdbId, resolvedImdbId, isSeries]);

  // Web stream resolver
  useEffect(() => {
    if (!resolvedTmdbId && !resolvedImdbId) return;
    let cancelled = false;
    setStreamLoading(true);
    const params = new URLSearchParams({ type: isSeries ? 'tv' : 'movie' });
    if (resolvedTmdbId) params.set('tmdbId', String(resolvedTmdbId));
    if (resolvedImdbId) params.set('imdbId', String(resolvedImdbId));
    if (isSeries) {
      params.set('season', String(streamSeason));
      params.set('episode', String(streamEpisode));
    }
    fetch(`/api/media/stream-resolver?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setStreamData(d);
      })
      .catch(() => {
        if (!cancelled) setStreamData(null);
      })
      .finally(() => {
        if (!cancelled) setStreamLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [resolvedTmdbId, resolvedImdbId, isSeries, streamSeason, streamEpisode]);

  // Plex Watch History
  useEffect(() => {
    if (propWatchHistory && propWatchHistory.length > 0) {
      setLocalHistory(propWatchHistory);
      return;
    }
    fetch('/api/plex/history?limit=300')
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => setLocalHistory(Array.isArray(d.history) ? d.history : []))
      .catch(() => {});
  }, [propWatchHistory]);

  // Episodes fetch for in-library series
  const loadEpisodes = useCallback(async () => {
    if (!isSeries || !inLibrary || !effectiveInstId || !effectiveInternalId) return;
    setEpisodesLoading(true);
    try {
      const res = await fetch(
        `/api/sonarr/episodes?instanceId=${encodeURIComponent(effectiveInstId)}&seriesId=${encodeURIComponent(effectiveInternalId)}`
      );
      if (res.ok) {
        const list = await res.json();
        const arr = Array.isArray(list) ? list : list.episodes || [];
        setEpisodes(arr);
        const seasons = Array.from(new Set<number>(arr.map((e: any) => Number(e.seasonNumber ?? 0)))).sort((a, b) => a - b);
        const regular = seasons.find((s) => s > 0);
        if (regular !== undefined) setSelectedSeason(regular);
        else if (seasons.length > 0) setSelectedSeason(seasons[0]);
      }
    } catch {} finally {
      setEpisodesLoading(false);
    }
  }, [isSeries, inLibrary, effectiveInstId, effectiveInternalId]);

  useEffect(() => {
    void loadEpisodes();
  }, [loadEpisodes]);

  const matchedHistory = useMemo(() => {
    const normTitle = String(title || '').trim().toLowerCase();
    if (!normTitle) return [];
    return localHistory
      .filter((h) => {
        const ht = String(h?.seriesTitle || h?.title || '').trim().toLowerCase();
        return ht === normTitle;
      })
      .slice(0, 15);
  }, [localHistory, title]);

  const seasonNumbers = useMemo(
    () => Array.from(new Set<number>(episodes.map((e) => Number(e.seasonNumber ?? 0)))).sort((a, b) => a - b),
    [episodes]
  );

  const visibleEpisodes = useMemo(
    () =>
      episodes
        .filter((e) => Number(e.seasonNumber ?? 0) === selectedSeason)
        .sort((a, b) => (a.episodeNumber || 0) - (b.episodeNumber || 0)),
    [episodes, selectedSeason]
  );

  const mergedGenres = useMemo(() => {
    const raw = [
      ...(Array.isArray(details?.genres) ? details.genres : []),
      ...(Array.isArray(currentItem?.genres)
        ? currentItem.genres.map((g: any) => (typeof g === 'string' ? { name: g } : g))
        : []),
    ];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const g of raw) {
      const name = String(typeof g === 'string' ? g : g?.name || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
    return out;
  }, [details?.genres, currentItem?.genres]);

  const mergedStudios = useMemo(() => {
    const raw = [
      ...(Array.isArray(details?.networks) ? details.networks : []),
      ...(Array.isArray(details?.production_companies) ? details.production_companies : []),
      ...(Array.isArray(currentItem?.productionCompanies)
        ? currentItem.productionCompanies.map((c: any) => (typeof c === 'string' ? { name: c } : c))
        : []),
      ...(typeof currentItem?.network === 'string' ? [{ name: currentItem.network }] : []),
      ...(typeof currentItem?.studio === 'string' ? [{ name: currentItem.studio }] : []),
    ];
    const seen = new Set<string>();
    const out: Array<{ name: string; logoUrl?: string }> = [];
    for (const c of raw) {
      const name = String(typeof c === 'string' ? c : c?.name || '').trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        name,
        logoUrl:
          typeof c?.logo_path === 'string' && c.logo_path
            ? safeImg(`https://image.tmdb.org/t/p/w92${c.logo_path}`)
            : undefined,
      });
    }
    return out.slice(0, 10);
  }, [details?.networks, details?.production_companies, currentItem?.productionCompanies, currentItem?.network, currentItem?.studio]);

  if (!currentItem) return null;

  const posterRaw =
    (details?.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : '') ||
    currentItem.remotePoster ||
    currentItem.poster ||
    currentItem.posterUrl ||
    '';
  const backdropRaw = details?.backdrop_path ? `https://image.tmdb.org/t/p/w1280${details.backdrop_path}` : '';

  const resolvedRating =
    details?.vote_average ||
    currentItem.ratings?.value ||
    currentItem.ratings?.imdb?.value ||
    currentItem.ratings?.tmdb?.value ||
    currentItem.vote_average ||
    currentItem.rating ||
    (typeof currentItem.ratings === 'number' ? currentItem.ratings : null);

  const rawReleaseDate =
    details?.release_date ||
    details?.first_air_date ||
    currentItem.releaseDate ||
    currentItem.inCinemas ||
    currentItem.physicalRelease ||
    currentItem.firstAired ||
    currentItem.airDateUtc ||
    currentItem.airDate ||
    currentItem.year;
  const releaseYear = rawReleaseDate ? String(rawReleaseDate).slice(0, 4) : '';
  const runtimeMinutes = Number(details?.runtime || details?.episode_run_time?.[0] || currentItem?.runtime || 0);
  const diskSizeBytes =
    status?.sizeOnDisk ||
    currentItem?.statistics?.sizeOnDisk ||
    currentItem?.sizeOnDisk ||
    currentItem?.movieFile?.size ||
    currentItem?.sizeBytes ||
    0;

  const movieFile = status?.movieFile || currentItem?.movieFile || null;
  const movieMediaInfo = movieFile?.mediaInfo || null;
  const movieDiskPath = status?.filePath || movieFile?.path || movieFile?.relativePath || currentItem?.path || '';
  const movieVideoSpecs = [
    movieMediaInfo?.videoCodec || status?.videoCodec,
    movieMediaInfo?.resolution,
    movieMediaInfo?.videoDynamicRange,
  ]
    .filter(Boolean)
    .join(' · ');
  const movieAudioSpecs = [
    movieMediaInfo?.audioCodec || status?.audioCodec,
    movieMediaInfo?.audioChannels ? `${movieMediaInfo.audioChannels} ch` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const movieLangSpecs = [movieMediaInfo?.audioLanguages, movieMediaInfo?.subtitles].filter(Boolean).join(' · ');
  const movieQuality = movieFile?.quality?.quality?.name || '';
  const movieDateAdded = currentItem?.added || movieFile?.dateAdded || '';

  const pushMedia = (next: any) => {
    setNavStack((prev) => [...prev, next]);
  };

  const popMedia = () => {
    setNavStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const handleSelectPersonClick = (personId: number) => {
    if (!personId) return;
    if (onSelectPerson) {
      onSelectPerson(personId);
    } else {
      setInternalPersonId(personId);
    }
  };

  const handleSelectRecommendedClick = (next: any) => {
    if (onSelectRecommended) {
      onSelectRecommended(next);
    } else {
      pushMedia(next);
    }
  };

  const actionPayload = {
    ...currentItem,
    id: effectiveInternalId,
    instanceId: effectiveInstId,
    instanceName: primaryInst?.name || primaryInst?.instanceName || currentItem?.instanceName,
    qualityProfileId: primaryInst?.qualityProfileId || status?.qualityProfileId || currentItem?.qualityProfileId,
    type: isSeries ? 'series' : 'movie',
    title,
    tmdbId: resolvedTmdbId,
    poster: posterRaw,
  };

  const handleProfileChange = async (newProfId: string) => {
    if (!effectiveInstId || !effectiveInternalId) return;
    setSelectedProfileId(newProfId);
    try {
      const res = await fetch('/api/media/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceId: effectiveInstId,
          type: isSeries ? 'series' : 'movie',
          mediaId: Number(effectiveInternalId),
          profileId: Number(newProfId),
        }),
      });
      if (!res.ok) throw new Error();
      toast.success('Profile updated');
      void refreshStatus();
    } catch {
      toast.error('Profile update failed');
    }
  };

  const handleGenerateSubtitles = async () => {
    if (!movieDiskPath) {
      toast.warning('No video file path on disk');
      return;
    }
    setSubBusy(true);
    try {
      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'transcribe_now',
          videoPath: movieDiskPath,
          mediaTitle: title,
          mediaType: isSeries ? 'episode' : 'movie',
        }),
      });
      if (!res.ok) throw new Error();
      toast.success('Subtitle generation started');
    } catch {
      toast.error('Subtitle transcription failed');
    } finally {
      setSubBusy(false);
    }
  };

  const handleDeleteEpisodeFile = async (episodeFileId: number) => {
    if (!effectiveInstId) return;
    try {
      const res = await fetch(
        `/api/sonarr/file?episodeFileId=${encodeURIComponent(episodeFileId)}&instanceId=${encodeURIComponent(effectiveInstId)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) throw new Error();
      toast.success('Episode file deleted');
      setConfirmDeleteEpId(null);
      void loadEpisodes();
    } catch {
      toast.error('Failed to delete episode file');
    }
  };

  const handleSeasonAutoSearch = async () => {
    if (!effectiveInstId || !effectiveInternalId) return;
    try {
      const res = await fetch('/api/sonarr/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceId: effectiveInstId,
          name: 'SeasonSearch',
          seriesId: Number(effectiveInternalId),
          seasonNumber: selectedSeason,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success(`Season ${selectedSeason} search queued`);
    } catch {
      toast.error('Season search failed');
    }
  };

  const regionMap = providersData?.providers || {};
  const countryCodes: string[] = providersData?.sortedCountries || Object.keys(regionMap);
  const activeRegion = selectedCountry ? regionMap[selectedCountry] : null;
  const flatrateProviders: any[] = activeRegion?.flatrate || [];
  const freeProviders: any[] = activeRegion?.free || [];
  const rentBuyProviders: any[] = [...(activeRegion?.rent || []), ...(activeRegion?.buy || [])].filter(
    (p, idx, arr) => arr.findIndex((x) => (x.id || x.provider_id) === (p.id || p.provider_id)) === idx
  );
  const streamSources: Array<{ name: string; url: string }> = streamData?.sources || [];

  const prevTitle = navStack.length > 1 ? navStack[navStack.length - 2]?.title || navStack[navStack.length - 2]?.name || 'Previous' : '';
  const totalDownloadedEps = episodes.filter((e) => e.hasFile).length;

  return (
    <>
      <Modal
        open={Boolean(currentItem)}
        onClose={onClose}
        title={title}
        size="full"
        zIndexClass="z-[300]"
        headerLeft={
          navStack.length > 1 ? (
            <IconButton
              icon={<ArrowLeft />}
              title={`Back to ${prevTitle}`}
              size="sm"
              variant="ghost"
              onClick={popMedia}
            />
          ) : undefined
        }
      >
        <div className="space-y-6">
          {backdropRaw && (
            <div className="relative h-44 sm:h-56 rounded-2xl overflow-hidden border border-white/[0.07]">
              <img src={safeImg(backdropRaw)} alt={title} className="w-full h-full object-cover opacity-55" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#11141a] via-[#11141a]/40 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-2xl sm:text-3xl font-semibold text-white">{title}</div>
                  {currentItem?.episodeTitle && (
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <span className="text-base font-medium text-[#5eead4]">{currentItem.episodeTitle}</span>
                      {currentItem.seasonNumber !== undefined && currentItem.episodeNumber !== undefined && (
                        <Badge tone="info">
                          S{String(currentItem.seasonNumber).padStart(2, '0')}E{String(currentItem.episodeNumber).padStart(2, '0')}
                        </Badge>
                      )}
                    </div>
                  )}
                  {details?.tagline && <div className="text-sm text-[#cbd4e1] mt-0.5">{details.tagline}</div>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {releaseYear && <Badge tone="neutral">{releaseYear}</Badge>}
                  {resolvedRating && (
                    <Badge tone="accent">★ {Number(resolvedRating).toFixed(1)}</Badge>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Sidebar */}
            <div className="lg:col-span-4 space-y-4">
              <MediaThumb
                src={safeImg(posterRaw)}
                alt={title}
                fallback={isSeries ? <Tv /> : <Film />}
                className="w-full max-w-[280px] aspect-[2/3] rounded-2xl mx-auto lg:mx-0 border border-white/[0.07]"
              />

              {/* Library Controls */}
              <div className="p-4 rounded-2xl bg-[#0d1016] border border-white/[0.07] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge
                    dot
                    tone={
                      status?.hasFile || status?.hasLocalFile
                        ? 'ok'
                        : status?.isDownloading || status?.isSearching
                          ? 'info'
                          : inLibrary
                            ? 'warn'
                            : 'neutral'
                    }
                  >
                    {status?.statusLabel || (status?.hasFile ? 'Ready' : inLibrary ? 'Monitored' : 'Catalog')}
                  </Badge>
                  {diskSizeBytes > 0 && <Badge tone="neutral">{formatBytes(diskSizeBytes)}</Badge>}
                </div>

                {status?.instances && status.instances.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {status.instances.map((inst: any, i: number) => {
                      const hex = inst.colorHex || twColorToHex(inst.color);
                      return (
                        <span
                          key={inst.instanceId || inst.id || i}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-sm font-semibold text-white"
                          style={{ backgroundColor: `${hex}28`, border: `1px solid ${hex}77` }}
                        >
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: hex }} />
                          {inst.instanceName || inst.name}
                        </span>
                      );
                    })}
                  </div>
                )}

                {inLibrary && profiles.length > 0 && (
                  <Select
                    label="Profile"
                    value={selectedProfileId}
                    onChange={(v) => void handleProfileChange(v)}
                    options={profiles.map((p) => ({ value: String(p.id), label: p.name }))}
                  />
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {inLibrary ? (
                    <>
                      {onInteractiveSearch && (
                        <IconButton icon={<Search />} title="Interactive release search" onClick={() => onInteractiveSearch(actionPayload)} />
                      )}
                      {onQuickSearch && (
                        <IconButton icon={<PlayCircle />} title="Auto search" onClick={() => onQuickSearch(actionPayload)} />
                      )}
                      {!isSeries && movieDiskPath && (
                        <IconButton
                          icon={<Subtitles />}
                          title="Generate AI Whisper subtitles"
                          loading={subBusy}
                          onClick={() => void handleGenerateSubtitles()}
                        />
                      )}
                      {onTransfer && (
                        <IconButton icon={<ArrowLeftRight />} title="Transfer or copy to another instance" onClick={() => onTransfer(actionPayload)} />
                      )}
                      {onDelete && (
                        <IconButton icon={<Trash2 />} title="Delete media" variant="danger" onClick={() => onDelete(actionPayload)} />
                      )}
                    </>
                  ) : (
                    onAdd && (
                      <IconButton icon={<Plus />} title="Add to library" variant="primary" onClick={() => onAdd(actionPayload)} />
                    )
                  )}

                  {streamLoading ? (
                    <IconButton icon={<Loader2 className="animate-spin" />} title="Checking web stream availability" disabled />
                  ) : streamSources.length > 0 && streamData?.probeAvailable !== false ? (
                    <IconButton
                      icon={<Clapperboard />}
                      title={
                        streamData?.probeAvailable === true
                          ? 'Watch web stream (Verified)'
                          : 'Try web stream (Unverified)'
                      }
                      variant={streamData?.probeAvailable === true ? 'primary' : 'active'}
                      onClick={() => setStreamModalOpen(true)}
                    />
                  ) : null}
                </div>
              </div>

              {/* Metadata Summary Grid */}
              {(releaseYear || resolvedRating || runtimeMinutes > 0 || diskSizeBytes > 0) && (
                <div className="grid grid-cols-2 gap-2.5">
                  {releaseYear && (
                    <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-1">
                      <div className="flex items-center gap-1.5 text-sm text-[#7f8ba0]">
                        <Calendar className="w-4 h-4" />
                        <span>Year</span>
                      </div>
                      <div className="text-base font-semibold text-white tabular-nums">{releaseYear}</div>
                    </div>
                  )}
                  {resolvedRating && (
                    <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-1">
                      <div className="flex items-center gap-1.5 text-sm text-[#7f8ba0]">
                        <Star className="w-4 h-4 text-[#f59e0b]" />
                        <span>Rating</span>
                      </div>
                      <div className="text-base font-semibold text-[#f59e0b] tabular-nums">
                        {Number(resolvedRating).toFixed(1)}
                      </div>
                    </div>
                  )}
                  {runtimeMinutes > 0 && (
                    <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-1">
                      <div className="flex items-center gap-1.5 text-sm text-[#7f8ba0]">
                        <Clock className="w-4 h-4" />
                        <span>Runtime</span>
                      </div>
                      <div className="text-base font-semibold text-white tabular-nums">{runtimeMinutes}m</div>
                    </div>
                  )}
                  {diskSizeBytes > 0 && (
                    <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-1">
                      <div className="flex items-center gap-1.5 text-sm text-[#7f8ba0]">
                        <HardDrive className="w-4 h-4 text-[#14b8a6]" />
                        <span>Size</span>
                      </div>
                      <div className="text-base font-semibold text-[#14b8a6] tabular-nums">
                        {formatBytes(diskSizeBytes)}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Streaming Availability */}
              {countryCodes.length > 0 && (
                <div className="p-4 rounded-2xl bg-[#0d1016] border border-white/[0.07] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Globe className="w-5 h-5 text-[#14b8a6]" />
                      <span className="text-base font-semibold text-white">Streaming</span>
                    </div>
                    {activeRegion?.link && (
                      <a
                        href={activeRegion.link}
                        target="_blank"
                        rel="noreferrer"
                        title="Open JustWatch"
                        className="text-[#14b8a6] hover:text-[#2dd4bf]"
                      >
                        <ExternalLink className="w-5 h-5" />
                      </a>
                    )}
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {countryCodes.map((cc) => (
                      <TextButton
                        key={cc}
                        size="sm"
                        active={selectedCountry === cc}
                        onClick={() => setSelectedCountry(cc)}
                        className="h-9 px-3 shrink-0"
                      >
                        {COUNTRY_FLAGS[cc] ? `${COUNTRY_FLAGS[cc]} ${cc}` : cc}
                      </TextButton>
                    ))}
                  </div>
                  {flatrateProviders.length > 0 || freeProviders.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {[...flatrateProviders, ...freeProviders].map((p: any, idx: number) => {
                        const name = p.name || p.provider_name || 'Service';
                        const logo = p.logoUrl || (p.logo_path ? `https://image.tmdb.org/t/p/w92${p.logo_path}` : '');
                        return (
                          <div
                            key={`${p.id || p.provider_id || idx}`}
                            title={name}
                            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#11141a] border border-white/[0.08]"
                          >
                            {logo && (
                              <img src={safeImg(logo)} alt={name} className="w-6 h-6 rounded-md object-cover shrink-0" />
                            )}
                            <span className="text-sm font-medium text-white">{name}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-sm text-[#7f8ba0]">—</div>
                  )}
                  {rentBuyProviders.length > 0 && (
                    <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 text-sm">
                      <span className="text-[#7f8ba0] shrink-0">Rent / Buy</span>
                      <span className="text-[#cbd4e1] truncate">
                        {rentBuyProviders
                          .map((p: any) => p.name || p.provider_name)
                          .filter(Boolean)
                          .slice(0, 3)
                          .join(', ')}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Genres, Studios & Directors */}
              {(mergedGenres.length > 0 || mergedStudios.length > 0 || directors.length > 0) && (
                <div className="p-4 rounded-2xl bg-[#0d1016] border border-white/[0.07] space-y-4">
                  {mergedGenres.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-sm font-semibold text-[#9aa6b8]">Genres</div>
                      <div className="flex flex-wrap gap-1.5">
                        {mergedGenres.map((g) => (
                          <Badge key={g} tone="neutral">
                            {g}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {mergedStudios.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-[#9aa6b8]">
                        <Building2 className="w-4 h-4 text-[#14b8a6]" />
                        <span>Studios</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {mergedStudios.map((s) => (
                          <span
                            key={s.name}
                            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#11141a] border border-white/[0.08] text-sm font-medium text-[#dce3ee]"
                          >
                            {s.logoUrl && (
                              <img src={s.logoUrl} alt="" className="h-4 max-w-[56px] object-contain brightness-200" />
                            )}
                            <span>{s.name}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {directors.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-sm font-semibold text-[#9aa6b8]">Director</div>
                      <div className="flex flex-wrap gap-2">
                        {directors.map((d: any) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => handleSelectPersonClick(d.id)}
                            title={`Inspect ${d.name} filmography`}
                            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#11141a] border border-white/[0.1] hover:border-[#14b8a6]/60 text-sm font-semibold text-[#5eead4] hover:text-white transition-colors cursor-pointer"
                          >
                            <User className="w-4 h-4" />
                            <span>{d.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Content */}
            <div className="lg:col-span-8 space-y-6">
              {(details?.overview || currentItem?.overview) && (
                <div className="p-4 sm:p-5 rounded-2xl bg-[#0d1016] border border-white/[0.07] text-base text-[#cbd4e1] leading-relaxed">
                  {details?.overview || currentItem.overview}
                </div>
              )}

              {/* Movie File & Codec Specs */}
              {!isSeries && inLibrary && (movieDiskPath || movieFile || movieVideoSpecs || movieAudioSpecs) && (
                <div className="p-4 rounded-2xl bg-[#0d1016] border border-white/[0.07] space-y-3">
                  <div className="flex items-center gap-2 text-base font-semibold text-white">
                    <HardDrive className="w-5 h-5 text-[#14b8a6]" />
                    <span>File</span>
                  </div>
                  {movieDiskPath && (
                    <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#11141a] border border-white/[0.06] font-mono text-sm text-[#aeb8c9] break-all">
                      <Folder className="w-4 h-4 text-[#14b8a6] shrink-0 mt-0.5" />
                      <span>{movieDiskPath}</span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-sm">
                    {diskSizeBytes > 0 && (
                      <div className="p-3 rounded-xl bg-[#11141a] border border-white/[0.06] space-y-0.5">
                        <div className="text-[#7f8ba0] flex items-center gap-1.5">
                          <HardDrive className="w-3.5 h-3.5" />
                          <span>Size</span>
                        </div>
                        <div className="font-semibold text-[#14b8a6] tabular-nums">{formatBytes(diskSizeBytes)}</div>
                      </div>
                    )}
                    {movieQuality && (
                      <div className="p-3 rounded-xl bg-[#11141a] border border-white/[0.06] space-y-0.5">
                        <div className="text-[#7f8ba0] flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5" />
                          <span>Quality</span>
                        </div>
                        <div className="font-semibold text-white truncate">{movieQuality}</div>
                      </div>
                    )}
                    {movieVideoSpecs && (
                      <div className="p-3 rounded-xl bg-[#11141a] border border-white/[0.06] space-y-0.5">
                        <div className="text-[#7f8ba0] flex items-center gap-1.5">
                          <Video className="w-3.5 h-3.5" />
                          <span>Video</span>
                        </div>
                        <div className="font-semibold text-white truncate">{movieVideoSpecs}</div>
                      </div>
                    )}
                    {movieAudioSpecs && (
                      <div className="p-3 rounded-xl bg-[#11141a] border border-white/[0.06] space-y-0.5">
                        <div className="text-[#7f8ba0] flex items-center gap-1.5">
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Audio</span>
                        </div>
                        <div className="font-semibold text-white truncate">{movieAudioSpecs}</div>
                      </div>
                    )}
                    {movieLangSpecs && (
                      <div className="p-3 rounded-xl bg-[#11141a] border border-white/[0.06] space-y-0.5">
                        <div className="text-[#7f8ba0] flex items-center gap-1.5">
                          <Subtitles className="w-3.5 h-3.5" />
                          <span>Tracks</span>
                        </div>
                        <div className="font-semibold text-[#cbd4e1] truncate">{movieLangSpecs}</div>
                      </div>
                    )}
                    {movieDateAdded && (
                      <div className="p-3 rounded-xl bg-[#11141a] border border-white/[0.06] space-y-0.5">
                        <div className="text-[#7f8ba0] flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Added</span>
                        </div>
                        <div className="font-semibold text-[#cbd4e1] tabular-nums">
                          {safeDate(movieDateAdded)?.toLocaleDateString() || ''}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Episodes Accordion for In-Library Series */}
              {isSeries && inLibrary && (
                <div className="rounded-2xl bg-[#0d1016] border border-white/[0.07] overflow-hidden">
                  <div className="flex items-center justify-between p-4 border-b border-white/[0.07]">
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-semibold text-white">Episodes</span>
                      <Badge tone="accent">
                        {totalDownloadedEps}/{episodes.length}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <IconButton
                        icon={<PlayCircle />}
                        title={`Auto search Season ${selectedSeason}`}
                        size="sm"
                        onClick={() => void handleSeasonAutoSearch()}
                      />
                      <IconButton
                        icon={episodesOpen ? <ChevronUp /> : <ChevronDown />}
                        title={episodesOpen ? 'Collapse episodes' : 'Expand episodes'}
                        size="sm"
                        onClick={() => setEpisodesOpen((o) => !o)}
                      />
                    </div>
                  </div>
                  {episodesOpen && (
                    <div className="p-4 space-y-3">
                      <div className="flex gap-1.5 overflow-x-auto pb-1">
                        {seasonNumbers.map((sn) => {
                          const sEps = episodes.filter((e) => Number(e.seasonNumber ?? 0) === sn);
                          const sHave = sEps.filter((e) => e.hasFile).length;
                          const dotColor =
                            sHave === sEps.length && sEps.length > 0
                              ? 'bg-[#14b8a6]'
                              : sHave > 0
                                ? 'bg-[#f59e0b]'
                                : 'bg-[#4b5563]';
                          return (
                            <TextButton
                              key={sn}
                              size="sm"
                              active={selectedSeason === sn}
                              onClick={() => setSelectedSeason(sn)}
                              className="shrink-0 gap-1.5"
                            >
                              <span className={`w-2 h-2 rounded-full ${dotColor}`} />
                              <span>{sn === 0 ? 'Specials' : `S${sn}`}</span>
                              <span className="text-xs opacity-70 tabular-nums">
                                ({sHave}/{sEps.length})
                              </span>
                            </TextButton>
                          );
                        })}
                      </div>
                      {episodesLoading ? (
                        <div className="flex justify-center py-6">
                          <Loader2 className="w-6 h-6 animate-spin text-[#14b8a6]" />
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                          {visibleEpisodes.map((ep) => {
                            const isExpanded = expandedEpId === ep.id;
                            const epFile = ep.episodeFile;
                            const epMedia = epFile?.mediaInfo;
                            const epQuality = epFile?.quality?.quality?.name;
                            const epVideo = [epQuality, epMedia?.resolution, epMedia?.videoCodec, epMedia?.videoDynamicRange]
                              .filter(Boolean)
                              .join(' · ');
                            const epAudio = [
                              epMedia?.audioCodec,
                              epMedia?.audioChannels ? `${epMedia.audioChannels} ch` : null,
                              epMedia?.audioLanguages,
                            ]
                              .filter(Boolean)
                              .join(' · ');

                            return (
                              <div
                                key={ep.id}
                                className="rounded-xl bg-[#11141a] border border-white/[0.07] overflow-hidden"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 p-3">
                                  <button
                                    type="button"
                                    onClick={() => setExpandedEpId(isExpanded ? null : ep.id)}
                                    className="min-w-0 flex-1 flex items-center gap-2.5 text-left cursor-pointer"
                                  >
                                    <Badge tone={ep.hasFile ? 'ok' : 'neutral'}>
                                      S{String(ep.seasonNumber).padStart(2, '0')}E{String(ep.episodeNumber).padStart(2, '0')}
                                    </Badge>
                                    <div className="min-w-0 flex-1">
                                      <div className="text-base font-medium text-white truncate">
                                        {ep.title || `Episode ${ep.episodeNumber}`}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#7f8ba0] mt-0.5 tabular-nums">
                                        {(ep.airDate || ep.airDateUtc) && (
                                          <span>{ep.airDate || String(ep.airDateUtc).slice(0, 10)}</span>
                                        )}
                                        {ep.hasFile && epFile?.size > 0 && (
                                          <span className="text-[#14b8a6] font-medium">{formatBytes(epFile.size)}</span>
                                        )}
                                        {epQuality && <span>{epQuality}</span>}
                                      </div>
                                    </div>
                                    {isExpanded ? (
                                      <ChevronUp className="w-4 h-4 text-[#7f8ba0] shrink-0" />
                                    ) : (
                                      <ChevronDown className="w-4 h-4 text-[#7f8ba0] shrink-0" />
                                    )}
                                  </button>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {ep.hasFile && (
                                      <IconButton
                                        icon={<Play />}
                                        title="Play in Theater"
                                        size="sm"
                                        variant="primary"
                                        onClick={() => {
                                          const q = encodeURIComponent(
                                            `${title} S${String(ep.seasonNumber).padStart(2, '0')}E${String(ep.episodeNumber).padStart(2, '0')}`
                                          );
                                          window.location.href = `/theater?tab=show&search=${q}&autoplay=true`;
                                        }}
                                      />
                                    )}
                                    {onInteractiveSearch && (
                                      <IconButton
                                        icon={<Search />}
                                        title="Interactive episode search"
                                        size="sm"
                                        onClick={() => onInteractiveSearch({ ...ep, type: 'episode', instanceId: effectiveInstId })}
                                      />
                                    )}
                                    {onQuickSearch && (
                                      <IconButton
                                        icon={<PlayCircle />}
                                        title="Auto search episode"
                                        size="sm"
                                        onClick={() => onQuickSearch({ ...ep, type: 'episode', instanceId: effectiveInstId })}
                                      />
                                    )}
                                    {ep.hasFile && ep.episodeFileId && (
                                      confirmDeleteEpId === ep.episodeFileId ? (
                                        <>
                                          <IconButton
                                            icon={<Check />}
                                            title="Confirm delete episode file"
                                            size="sm"
                                            variant="danger"
                                            onClick={() => void handleDeleteEpisodeFile(ep.episodeFileId)}
                                          />
                                          <IconButton
                                            icon={<X />}
                                            title="Cancel"
                                            size="sm"
                                            onClick={() => setConfirmDeleteEpId(null)}
                                          />
                                        </>
                                      ) : (
                                        <IconButton
                                          icon={<Trash2 />}
                                          title="Delete episode file"
                                          size="sm"
                                          variant="danger"
                                          onClick={() => setConfirmDeleteEpId(ep.episodeFileId)}
                                        />
                                      )
                                    )}
                                  </div>
                                </div>

                                {isExpanded && (
                                  <div className="px-3.5 pb-3.5 pt-2.5 border-t border-white/[0.06] bg-[#0b0e14] space-y-2.5">
                                    {ep.overview && (
                                      <p className="text-sm text-[#cbd4e1] leading-relaxed">{ep.overview}</p>
                                    )}
                                    {ep.hasFile && epFile && (
                                      <div className="space-y-2 text-sm">
                                        {epFile.path && (
                                          <div className="font-mono text-xs text-[#9aa6b8] bg-[#11141a] p-2.5 rounded-lg border border-white/[0.05] break-all">
                                            {epFile.path}
                                          </div>
                                        )}
                                        <div className="flex flex-wrap gap-2">
                                          {epVideo && <Badge tone="neutral">{epVideo}</Badge>}
                                          {epAudio && <Badge tone="neutral">{epAudio}</Badge>}
                                          {epMedia?.subtitles && <Badge tone="neutral">Sub: {epMedia.subtitles}</Badge>}
                                          {epFile.dateAdded && (
                                            <Badge tone="neutral">
                                              {safeDate(epFile.dateAdded)?.toLocaleDateString() || ''}
                                            </Badge>
                                          )}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Plex Watch History */}
              {matchedHistory.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Clock className="w-5 h-5 text-[#14b8a6]" />
                    <span className="text-lg font-semibold text-white">History</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {matchedHistory.map((h, i) => {
                      const userName = getHistUserName(h);
                      const userThumb = getHistUserThumb(h);
                      const platform = getHistPlatform(h);
                      const dt = safeDate(h.date || h.viewedAt);
                      const isEp = h.mediaType === 'series' && h.seasonNumber !== undefined;
                      return (
                        <div
                          key={h.id || i}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-full overflow-hidden bg-[#181d27] border border-white/[0.08] flex items-center justify-center text-[#9aa6b8] shrink-0">
                              {userThumb ? (
                                <img src={userThumb} alt={userName} className="w-full h-full object-cover" />
                              ) : (
                                <User className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-semibold text-white truncate">{userName}</span>
                                {platform && <Badge tone="info">{platform}</Badge>}
                              </div>
                              {isEp && (
                                <div className="text-xs text-[#7f8ba0] truncate mt-0.5">
                                  S{String(h.seasonNumber).padStart(2, '0')}E{String(h.episodeNumber || 1).padStart(2, '0')}
                                  {h.title ? ` · ${h.title}` : ''}
                                </div>
                              )}
                            </div>
                          </div>
                          {dt && (
                            <div className="text-right shrink-0 tabular-nums">
                              <div className="text-sm text-[#cbd4e1]">{dt.toLocaleDateString()}</div>
                              <div className="text-xs text-[#7f8ba0]">
                                {dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Top Cast */}
              {(credits.length > 0 || tmdbLoading) && (
                <div className="space-y-3">
                  <div className="text-lg font-semibold text-white">Cast</div>
                  {credits.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                      {credits.map((c: any) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectPersonClick(c.id)}
                          title={`Inspect ${c.name} filmography`}
                          className="text-left rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden transition-colors cursor-pointer"
                        >
                          <MediaThumb
                            src={c.profile_path ? safeImg(`https://image.tmdb.org/t/p/w185${c.profile_path}`) : ''}
                            alt={c.name}
                            fallback={<User />}
                            className="w-full aspect-[2/3]"
                          />
                          <div className="p-2.5">
                            <div className="text-sm font-semibold text-white truncate">{c.name}</div>
                            <div className="text-sm text-[#7f8ba0] truncate">{c.character}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                      {[0, 1, 2, 3, 4].map((n) => (
                        <div key={n} className="aspect-[2/3] rounded-xl bg-[#0d1016] border border-white/[0.06] animate-pulse" />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Recommendations */}
              {recs.length > 0 && (
                <div className="space-y-3">
                  <div className="text-lg font-semibold text-white">Similar</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                    {recs.map((r: any) => {
                      const rYear = String(r.release_date || r.first_air_date || '').slice(0, 4);
                      const rRating = r.vote_average ? Number(r.vote_average).toFixed(1) : '';
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() =>
                            handleSelectRecommendedClick({
                              ...r,
                              id: r.id,
                              title: r.title || r.name,
                              tmdbId: r.id,
                              isTmdb: true,
                              type: r.media_type ? (r.media_type === 'tv' ? 'series' : 'movie') : isSeries ? 'series' : 'movie',
                              poster: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : undefined,
                            })
                          }
                          className="text-left rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden transition-colors cursor-pointer"
                        >
                          <MediaThumb
                            src={r.poster_path ? safeImg(`https://image.tmdb.org/t/p/w342${r.poster_path}`) : ''}
                            alt={r.title || r.name}
                            fallback={<Film />}
                            className="w-full aspect-[2/3]"
                          />
                          <div className="p-2.5 space-y-1">
                            <div className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                              {r.title || r.name}
                            </div>
                            {(rYear || rRating) && (
                              <div className="flex items-center gap-2 text-xs text-[#9aa6b8] tabular-nums">
                                {rYear && <span>{rYear}</span>}
                                {rRating && <span className="text-[#f59e0b]">★ {rRating}</span>}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* Built-in Person / Cast Filmography Modal */}
      {!onSelectPerson && (
        <PersonDetailsModal
          personId={internalPersonId}
          tmdbApiKey={tmdbKey}
          onClose={() => setInternalPersonId(null)}
          onSelectMedia={(next) => {
            setInternalPersonId(null);
            pushMedia(next);
          }}
        />
      )}

      {/* Embedded Web Stream Modal */}
      <Modal
        open={streamModalOpen && streamSources.length > 0}
        onClose={() => setStreamModalOpen(false)}
        title={title}
        size="full"
        zIndexClass="z-[380]"
        bodyClassName="p-0 flex flex-col"
        headerRight={
          streamSources[streamSourceIdx]?.url ? (
            <a
              href={streamSources[streamSourceIdx].url}
              target="_blank"
              rel="noreferrer"
              title="Open stream in new tab"
              className="inline-flex items-center justify-center h-10 w-10 rounded-lg bg-[#1b212b] border border-white/[0.1] text-[#dce3ee]"
            >
              <ExternalLink className="w-5 h-5" />
            </a>
          ) : undefined
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#0d1016] border-b border-white/[0.07]">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {streamSources.map((src, idx) => (
              <TextButton key={idx} size="sm" active={streamSourceIdx === idx} onClick={() => setStreamSourceIdx(idx)}>
                {src.name || `Server ${idx + 1}`}
              </TextButton>
            ))}
          </div>
          {isSeries && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-[#aeb8c9]">S</span>
              <input
                type="number"
                min={1}
                max={50}
                value={streamSeason}
                onChange={(e) => setStreamSeason(Math.max(1, Number(e.target.value) || 1))}
                className="w-16 h-9 px-2 rounded-lg bg-[#0b0d10] border border-white/[0.1] text-center text-white"
              />
              <span className="text-sm text-[#aeb8c9]">E</span>
              <input
                type="number"
                min={1}
                max={200}
                value={streamEpisode}
                onChange={(e) => setStreamEpisode(Math.max(1, Number(e.target.value) || 1))}
                className="w-16 h-9 px-2 rounded-lg bg-[#0b0d10] border border-white/[0.1] text-center text-white"
              />
            </div>
          )}
        </div>
        <iframe
          src={streamSources[streamSourceIdx]?.url || ''}
          allowFullScreen
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="origin"
          className="flex-1 w-full min-h-[60dvh] bg-black border-0"
        />
      </Modal>
    </>
  );
}
