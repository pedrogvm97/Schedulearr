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
} from 'lucide-react';
import { toast } from 'sonner';
import { Modal, IconButton, TextButton, Select, Badge, MediaThumb } from '@/ui/primitives';
import { formatBytes, proxyImageUrl, safeDate } from '@/ui/utils/format';
import { twColorToHex } from '@/lib/instanceColor';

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
  const isSeries = useMemo(() => {
    const t = String(item?.type || item?.mediaType || '').toLowerCase();
    return t === 'series' || t === 'tv' || t === 'show' || Boolean(item?.tvdbId && !item?.tmdbId && t !== 'movie');
  }, [item]);

  const title = item?.title || item?.seriesTitle || item?.cleanTitle || item?.name || 'Media';

  const [tmdbKey, setTmdbKey] = useState(propTmdbKey || '');
  const [liveStatus, setLiveStatus] = useState<any>(propLibStatus || null);
  const [details, setDetails] = useState<any>(null);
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
  const [confirmDeleteEpId, setConfirmDeleteEpId] = useState<number | null>(null);

  const status = liveStatus || propLibStatus || null;
  const primaryInst = status?.instances?.[0] || (item?.instanceId ? { instanceId: item.instanceId, internalId: item.id } : null);
  const effectiveInstId = primaryInst?.instanceId || item?.instanceId;
  const effectiveInternalId = primaryInst?.internalId || primaryInst?.id || item?.id;
  const inLibrary = Boolean(status?.exists || item?.instanceId);

  // Reset per-item state cleanly
  useEffect(() => {
    setLiveStatus(propLibStatus || null);
    setDetails(null);
    setCredits([]);
    setDirectors([]);
    setRecs([]);
    setProvidersData(null);
    setSelectedCountry('');
    setStreamData(null);
    setStreamModalOpen(false);
    setStreamSourceIdx(0);
    setStreamSeason(1);
    setStreamEpisode(1);
    setEpisodes([]);
    setConfirmDeleteEpId(null);
  }, [item, propLibStatus]);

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

  const refreshStatus = useCallback(async () => {
    if (!item) return;
    const params = new URLSearchParams({
      type: isSeries ? 'series' : 'movie',
      title,
    });
    if (item.tmdbId) params.set('tmdbId', String(item.tmdbId));
    if (item.tvdbId) params.set('tvdbId', String(item.tvdbId));
    if (item.path) params.set('path', String(item.path));
    try {
      const r = await fetch(`/api/media/status?${params.toString()}`);
      if (r.ok) setLiveStatus(await r.json());
    } catch {}
  }, [item, isSeries, title]);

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
        const curProf = primaryInst?.qualityProfileId || item?.qualityProfileId;
        if (curProf) setSelectedProfileId(String(curProf));
        else if (arr[0]) setSelectedProfileId(String(arr[0].id));
      })
      .catch(() => {});
  }, [effectiveInstId, inLibrary, primaryInst?.qualityProfileId, item?.qualityProfileId]);

  // Fetch TMDB details, credits, recommendations
  useEffect(() => {
    if (!item || !tmdbKey) return;
    const tmdbType = isSeries ? 'tv' : 'movie';
    let cancelled = false;

    const loadTmdb = async () => {
      let resolvedId = item.tmdbId ? Number(item.tmdbId) : null;
      if (!resolvedId && item.tvdbId) {
        const fRes = await fetch(
          `https://api.themoviedb.org/3/find/${item.tvdbId}?api_key=${tmdbKey}&external_source=tvdb_id`
        ).then((r) => (r.ok ? r.json() : null));
        resolvedId = fRes?.tv_results?.[0]?.id || fRes?.movie_results?.[0]?.id || null;
      }
      if (!resolvedId && title) {
        const q = encodeURIComponent(title);
        const yr = item.year ? `&${isSeries ? 'first_air_date_year' : 'year'}=${item.year}` : '';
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
        setDirectors((cred.crew || []).filter((c: any) => c.job === 'Director'));
      }
      if (rec) setRecs((rec.results || []).slice(0, 6));
    };

    void loadTmdb();
    return () => {
      cancelled = true;
    };
  }, [item, tmdbKey, isSeries, title]);

  // Providers (only depends on resolved tmdbId/imdbId, not season/episode)
  const resolvedTmdbId = details?.id || item?.tmdbId;
  const resolvedImdbId = details?.external_ids?.imdb_id || item?.imdbId;

  useEffect(() => {
    if (!resolvedTmdbId && !resolvedImdbId) return;
    const params = new URLSearchParams({ type: isSeries ? 'tv' : 'movie' });
    if (resolvedTmdbId) params.set('tmdbId', String(resolvedTmdbId));
    if (resolvedImdbId) params.set('imdbId', String(resolvedImdbId));
    fetch(`/api/media/providers?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setProvidersData(d);
        const countries = Object.keys(d.regions || d.results || {});
        if (countries.length > 0) {
          const pref = (d.shortlist || []).find((c: string) => countries.includes(c));
          setSelectedCountry(pref || countries[0]);
        }
      })
      .catch(() => {});
  }, [resolvedTmdbId, resolvedImdbId, isSeries]);

  // Web stream resolver
  useEffect(() => {
    if (!resolvedTmdbId && !resolvedImdbId) return;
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
      .then((d) => setStreamData(d))
      .catch(() => setStreamData(null))
      .finally(() => setStreamLoading(false));
  }, [resolvedTmdbId, resolvedImdbId, isSeries, streamSeason, streamEpisode]);

  // Plex Watch History
  useEffect(() => {
    if (propWatchHistory && propWatchHistory.length > 0) {
      setLocalHistory(propWatchHistory);
      return;
    }
    fetch('/api/plex/history?limit=300')
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => setLocalHistory(d.history || []))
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
    const normTitle = title.trim().toLowerCase();
    if (!normTitle) return [];
    return localHistory
      .filter((h) => {
        const ht = String(h.seriesTitle || h.title || '').trim().toLowerCase();
        return ht === normTitle;
      })
      .slice(0, 15);
  }, [localHistory, title]);

  const seasonNumbers = useMemo(
    () => Array.from(new Set<number>(episodes.map((e) => Number(e.seasonNumber ?? 0)))).sort((a, b) => a - b),
    [episodes]
  );

  const visibleEpisodes = useMemo(
    () => episodes.filter((e) => Number(e.seasonNumber ?? 0) === selectedSeason).sort((a, b) => (a.episodeNumber || 0) - (b.episodeNumber || 0)),
    [episodes, selectedSeason]
  );

  if (!item) return null;

  const posterRaw =
    (details?.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : '') ||
    item.poster ||
    item.remotePoster ||
    item.posterUrl ||
    '';
  const backdropRaw = details?.backdrop_path ? `https://image.tmdb.org/t/p/w1280${details.backdrop_path}` : '';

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
    const filePath = !isSeries ? status?.filePath || status?.movieFile?.path || item.movieFile?.path || item.path : null;
    if (!filePath) {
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
          videoPath: filePath,
          mediaTitle: title,
          mediaType: 'movie',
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

  const regionMap = providersData?.regions || providersData?.results || {};
  const countryCodes = Object.keys(regionMap);
  const activeRegion = selectedCountry ? regionMap[selectedCountry] : null;
  const streamSources: Array<{ name: string; url: string }> = streamData?.sources || [];

  return (
    <>
      <Modal open={Boolean(item)} onClose={onClose} title={title} size="full" zIndexClass="z-[300]">
        <div className="space-y-6">
          {backdropRaw && (
            <div className="relative h-44 sm:h-56 rounded-2xl overflow-hidden border border-white/[0.07]">
              <img src={proxyImageUrl(backdropRaw)} alt={title} className="w-full h-full object-cover opacity-55" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#13171e] via-[#13171e]/40 to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-2xl sm:text-3xl font-semibold text-white">{title}</div>
                  {details?.tagline && <div className="text-sm text-[#cbd4e1] mt-0.5">{details.tagline}</div>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {(details?.release_date || details?.first_air_date || item.year) && (
                    <Badge tone="neutral">
                      {String(details?.release_date || details?.first_air_date || item.year).slice(0, 4)}
                    </Badge>
                  )}
                  {(details?.vote_average || item.rating) && (
                    <Badge tone="accent">{Number(details?.vote_average || item.rating).toFixed(1)}</Badge>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Sidebar */}
            <div className="lg:col-span-4 space-y-4">
              <MediaThumb
                src={proxyImageUrl(posterRaw)}
                alt={title}
                fallback={isSeries ? <Tv /> : <Film />}
                className="w-full max-w-[280px] aspect-[2/3] rounded-2xl mx-auto lg:mx-0 border border-white/[0.07]"
              />

              {/* Library Controls */}
              <div className="p-4 rounded-2xl bg-[#0d1016] border border-white/[0.07] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge tone={status?.hasFile ? 'ok' : status?.isDownloading ? 'info' : inLibrary ? 'warn' : 'neutral'}>
                    {status?.statusLabel || (status?.hasFile ? 'Ready' : inLibrary ? 'Monitored' : 'Catalog')}
                  </Badge>
                  {(status?.sizeOnDisk || item.sizeOnDisk) > 0 && (
                    <Badge tone="neutral">{formatBytes(status?.sizeOnDisk || item.sizeOnDisk)}</Badge>
                  )}
                </div>

                {status?.instances && status.instances.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {status.instances.map((inst: any, i: number) => (
                      <span
                        key={inst.instanceId || i}
                        className="px-2.5 py-1 rounded-lg text-sm font-semibold text-white"
                        style={{ backgroundColor: `${twColorToHex(inst.color)}33`, border: `1px solid ${twColorToHex(inst.color)}88` }}
                      >
                        {inst.instanceName || inst.name}
                      </span>
                    ))}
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
                        <IconButton icon={<Search />} title="Interactive release search" onClick={() => onInteractiveSearch(item)} />
                      )}
                      {onQuickSearch && (
                        <IconButton icon={<PlayCircle />} title="Auto search" onClick={() => onQuickSearch(item)} />
                      )}
                      {!isSeries && (status?.filePath || item.movieFile?.path) && (
                        <IconButton
                          icon={<Subtitles />}
                          title="Generate AI Whisper subtitles"
                          loading={subBusy}
                          onClick={() => void handleGenerateSubtitles()}
                        />
                      )}
                      {onTransfer && (
                        <IconButton icon={<ArrowLeftRight />} title="Transfer or copy to another instance" onClick={() => onTransfer(item)} />
                      )}
                      {onDelete && (
                        <IconButton icon={<Trash2 />} title="Delete media" variant="danger" onClick={() => onDelete(item)} />
                      )}
                    </>
                  ) : (
                    onAdd && (
                      <IconButton icon={<Plus />} title="Add to library" variant="primary" onClick={() => onAdd(item)} />
                    )
                  )}

                  {streamSources.length > 0 && (
                    <IconButton
                      icon={<Globe />}
                      title="Watch web stream"
                      variant="active"
                      loading={streamLoading}
                      onClick={() => setStreamModalOpen(true)}
                    />
                  )}
                </div>
              </div>

              {/* Streaming Availability */}
              {countryCodes.length > 0 && (
                <div className="p-4 rounded-2xl bg-[#0d1016] border border-white/[0.07] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-base font-semibold text-white">Streaming</span>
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
                        className="h-9 px-3"
                      >
                        {cc}
                      </TextButton>
                    ))}
                  </div>
                  {activeRegion?.flatrate && activeRegion.flatrate.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {activeRegion.flatrate.map((p: any) => (
                        <img
                          key={p.provider_id}
                          src={`https://image.tmdb.org/t/p/w92${p.logo_path}`}
                          alt={p.provider_name}
                          title={p.provider_name}
                          className="w-11 h-11 rounded-xl border border-white/[0.1]"
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="text-sm text-[#7f8ba0]">â€”</div>
                  )}
                </div>
              )}

              {/* Genres & Directors */}
              {(details?.genres?.length > 0 || directors.length > 0) && (
                <div className="p-4 rounded-2xl bg-[#0d1016] border border-white/[0.07] space-y-3">
                  {details?.genres?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {details.genres.map((g: any) => (
                        <Badge key={g.id} tone="neutral">{g.name}</Badge>
                      ))}
                    </div>
                  )}
                  {directors.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {directors.map((d: any) => (
                        <TextButton
                          key={d.id}
                          size="sm"
                          onClick={() => onSelectPerson?.(d.id)}
                          title={`View ${d.name}`}
                        >
                          {d.name}
                        </TextButton>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Content */}
            <div className="lg:col-span-8 space-y-6">
              {(details?.overview || item.overview) && (
                <div className="p-4 rounded-2xl bg-[#0d1016] border border-white/[0.07] text-base text-[#cbd4e1] leading-relaxed">
                  {details?.overview || item.overview}
                </div>
              )}

              {/* Movie File Specs */}
              {!isSeries && inLibrary && (status?.filePath || status?.movieFile) && (
                <div className="p-4 rounded-2xl bg-[#0d1016] border border-white/[0.07] grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  {status.filePath && (
                    <div className="sm:col-span-2 font-mono text-[#aeb8c9] break-all">{status.filePath}</div>
                  )}
                  {status.videoCodec && <div><span className="text-[#7f8ba0]">Video: </span>{status.videoCodec}</div>}
                  {status.audioCodec && <div><span className="text-[#7f8ba0]">Audio: </span>{status.audioCodec}</div>}
                </div>
              )}

              {/* Episodes Accordion for In-Library Series */}
              {isSeries && inLibrary && (
                <div className="rounded-2xl bg-[#0d1016] border border-white/[0.07] overflow-hidden">
                  <div className="flex items-center justify-between p-4 border-b border-white/[0.07]">
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-semibold text-white">Episodes</span>
                      <Badge tone="accent">{episodes.length}</Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <IconButton icon={<PlayCircle />} title={`Auto search Season ${selectedSeason}`} size="sm" onClick={() => void handleSeasonAutoSearch()} />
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
                        {seasonNumbers.map((sn) => (
                          <TextButton key={sn} size="sm" active={selectedSeason === sn} onClick={() => setSelectedSeason(sn)}>
                            {sn === 0 ? 'Specials' : `S${sn}`}
                          </TextButton>
                        ))}
                      </div>
                      {episodesLoading ? (
                        <div className="flex justify-center py-6">
                          <Loader2 className="w-6 h-6 animate-spin text-[#14b8a6]" />
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                          {visibleEpisodes.map((ep) => (
                            <div
                              key={ep.id}
                              className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#11141a] border border-white/[0.07]"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <Badge tone={ep.hasFile ? 'ok' : 'neutral'}>
                                    S{String(ep.seasonNumber).padStart(2, '0')}E{String(ep.episodeNumber).padStart(2, '0')}
                                  </Badge>
                                  <span className="text-base font-medium text-white truncate">{ep.title}</span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {ep.hasFile && (
                                  <IconButton
                                    icon={<Play />}
                                    title="Play in Theater"
                                    size="sm"
                                    variant="primary"
                                    onClick={() => {
                                      const q = encodeURIComponent(`${title} S${String(ep.seasonNumber).padStart(2, '0')}E${String(ep.episodeNumber).padStart(2, '0')}`);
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
                          ))}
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {matchedHistory.map((h, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                        <span className="text-sm font-semibold text-white truncate">{h.user}</span>
                        <span className="text-sm text-[#7f8ba0] truncate">
                          {safeDate(h.date || h.viewedAt)?.toLocaleDateString() || ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Top Cast */}
              {credits.length > 0 && (
                <div className="space-y-3">
                  <div className="text-lg font-semibold text-white">Cast</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                    {credits.map((c: any) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onSelectPerson?.(c.id)}
                        className="text-left rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden transition-colors cursor-pointer"
                      >
                        <MediaThumb
                          src={c.profile_path ? proxyImageUrl(`https://image.tmdb.org/t/p/w185${c.profile_path}`) : ''}
                          alt={c.name}
                          fallback={<User />}
                          className="w-full aspect-[2/3]"
                        />
                        <div className="p-2">
                          <div className="text-sm font-semibold text-white truncate">{c.name}</div>
                          <div className="text-sm text-[#7f8ba0] truncate">{c.character}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Recommendations */}
              {recs.length > 0 && (
                <div className="space-y-3">
                  <div className="text-lg font-semibold text-white">Similar</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                    {recs.map((r: any) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() =>
                          onSelectRecommended?.({
                            ...r,
                            title: r.title || r.name,
                            tmdbId: r.id,
                            type: isSeries ? 'series' : 'movie',
                            poster: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : undefined,
                          })
                        }
                        className="text-left rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden transition-colors cursor-pointer"
                      >
                        <MediaThumb
                          src={r.poster_path ? proxyImageUrl(`https://image.tmdb.org/t/p/w342${r.poster_path}`) : ''}
                          alt={r.title || r.name}
                          fallback={<Film />}
                          className="w-full aspect-[2/3]"
                        />
                        <div className="p-2 text-sm font-semibold text-white line-clamp-2">{r.title || r.name}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </Modal>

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
          className="flex-1 w-full min-h-[60dvh] bg-black border-0"
        />
      </Modal>
    </>
  );
}
