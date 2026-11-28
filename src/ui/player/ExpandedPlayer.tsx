'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  ChevronDown,
  X,
  Maximize2,
  Minimize2,
  Disc,
  BookOpen,
  Subtitles,
  Sliders,
  Cast,
  Download,
  Terminal,
  Wrench,
  ListMusic,
  Mic2,
  Search,
  Info,
  Star,
  Sparkles,
  Settings,
  Image as ImageIcon,
  LayoutGrid,
  Columns3,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  FolderOpen,
  Pencil,
  Gauge,
  Guitar,
  Radio,
} from 'lucide-react';
import { toast } from 'sonner';
import { usePlayer, usePlayerProgress } from './PlayerContext';
import { IconButton, TextButton, IconTabs, SearchBar, Badge, MediaThumb, Select } from '@/ui/primitives';
import { FretboardDiagram, SingPitchHero } from './FretboardAndPitch';
import { detectChordFromAnalyser, simplifyChord, transposeChord } from './audioDsp';
import { formatClock } from '@/ui/utils/format';
import { getStoredSubtitleAppearance, subtitleAppearanceClasses } from '@/ui/utils/subtitles';
import type { MediaItem } from './types';

export function ExpandedPlayer() {
  const {
    playingAudio,
    isPlaying,
    isAudiobook,
    queue,
    queueIndex,
    isShuffle,
    repeatMode,
    volume,
    isMuted,
    playbackSpeed,
    animationMode,
    isExpandedOpen,
    audiobookSubtitlesEnabled,
    isCasting,
    trackRatings,
    audiobookChapterMeta,
    allBookSceneImages,
    syncedLyrics,
    plainLyrics,
    lyricsLoading,
    chordsData,
    playlists,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    skipSeconds,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeatMode,
    cyclePlaybackSpeed,
    setAnimationMode,
    addToQueue,
    removeFromQueue,
    clearQueue,
    closePlayer,
    closeExpandedPlayer,
    setAudiobookSubtitlesEnabled,
    rateTrack,
    refreshAudiobookStudio,
    refreshLyrics,
    refreshPlaylists,
    openArtistDetails,
    openAlbumDetails,
    openDiagnostics,
    openCastPicker,
    openVoiceMenu,
    openFixMatch,
    openLyricsEditor,
    openDownloadTrack,
    openAudiobookSettings,
    openAudiobookExport,
    playTrack,
    playAlbum,
    getAnalyserNode,
  } = usePlayer();

  const { currentTime, duration } = usePlayerProgress();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [mobilePane, setMobilePane] = useState<'deck' | 'studio'>('deck');

  // Music side panel tabs
  const [musicTab, setMusicTab] = useState<'karaoke' | 'queue' | 'search' | 'info'>('karaoke');
  const [karaokeTab, setKaraokeTab] = useState<'lyrics' | 'guitar' | 'bass' | 'sing'>('lyrics');
  const [queueSub, setQueueSub] = useState<'queue' | 'playlists'>('queue');
  const [transpose, setTranspose] = useState(0);
  const [chordLevel, setChordLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [liveChord, setLiveChord] = useState<string | null>(null);

  // Playlists state
  const [newPlName, setNewPlName] = useState('');
  const [openPlId, setOpenPlId] = useState<string | null>(null);
  const [plFilter, setPlFilter] = useState('');
  const [plRecs, setPlRecs] = useState<MediaItem[]>([]);

  // Music Search tab
  const [searchQ, setSearchQ] = useState('');
  const [searchSrc, setSearchSrc] = useState<'all' | 'library' | 'youtube'>('all');
  const [libHits, setLibHits] = useState<MediaItem[]>([]);
  const [ytHits, setYtHits] = useState<MediaItem[]>([]);
  const [searching, setSearching] = useState(false);

  // Audiobook stage states
  const [bookStage, setBookStage] = useState<'storyboard' | 'live_art' | 'gallery'>('storyboard');
  const [textMode, setTextMode] = useState<'live' | 'full'>('live');
  const [manualSceneIdx, setManualSceneIdx] = useState<number | null>(null);
  const [galleryChapterFilter, setGalleryChapterFilter] = useState('all');
  const [photoBookIdx, setPhotoBookIdx] = useState<number | null>(null);
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [subStyle, setSubStyle] = useState(() => getStoredSubtitleAppearance());
  const [runningTask, setRunningTask] = useState(false);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onSub = () => setSubStyle(getStoredSubtitleAppearance());
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('schedulearr-subtitles-changed', onSub);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      window.removeEventListener('schedulearr-subtitles-changed', onSub);
    };
  }, []);

  // Auto-hide controls in Cinema mode while playing
  const bumpControls = () => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (cinemaMode && isPlaying) {
      hideTimerRef.current = setTimeout(() => setControlsVisible(false), 3500);
    }
  };

  useEffect(() => {
    if (!cinemaMode || !isPlaying) {
      setControlsVisible(true);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    }
  }, [cinemaMode, isPlaying]);

  // Isolated chord detector ONLY while Guitar or Bass tab is active
  useEffect(() => {
    if (!isExpandedOpen || isAudiobook || musicTab !== 'karaoke' || (karaokeTab !== 'guitar' && karaokeTab !== 'bass') || !isPlaying) {
      return;
    }
    const id = setInterval(() => {
      const node = getAnalyserNode();
      if (node) {
        const ch = detectChordFromAnalyser(node);
        if (ch) setLiveChord(ch);
      }
    }, 220);
    return () => clearInterval(id);
  }, [isExpandedOpen, isAudiobook, musicTab, karaokeTab, isPlaying, getAnalyserNode]);

  // Debounced music search
  useEffect(() => {
    if (!isExpandedOpen || musicTab !== 'search' || !searchQ.trim()) {
      setLibHits([]);
      setYtHits([]);
      return;
    }
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const q = encodeURIComponent(searchQ.trim());
        const [gRes, yRes] = await Promise.all([
          fetch(`/api/search/global?q=${q}`).then((r) => (r.ok ? r.json() : ({} as any))),
          fetch(`/api/theater/music/online?q=${q}`).then((r) => (r.ok ? r.json() : ({} as any))),
        ]);
        const libList: MediaItem[] = (gRes.music || gRes.tracks || []).map((x: any, i: number) => ({
          ...x,
          id: x.id || x.path || `lib-${i}`,
        }));
        const ytList: MediaItem[] = (yRes.results || []).map((x: any, i: number) => ({
          id: x.id || x.ytId || `yt-${i}`,
          title: x.title || x.trackName || 'Track',
          artist: x.artist || '',
          album: x.album || '',
          posterUrl: x.posterUrl || x.artworkUrl100 || '',
          ytId: x.ytId || x.videoId,
          streamUrl: x.streamUrl,
          durationMs: x.durationMs,
          isOnline: true,
        }));
        setLibHits(libList);
        setYtHits(ytList);
      } catch {} finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [searchQ, isExpandedOpen, musicTab]);

  // Playlist recommendations when opening a playlist
  const openPlaylist = useMemo(() => playlists.find((p) => p.id === openPlId) || null, [playlists, openPlId]);
  useEffect(() => {
    if (!openPlaylist || openPlaylist.tracks.length === 0) {
      setPlRecs([]);
      return;
    }
    fetch('/api/theater/music/playlists/recommendations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tracks: openPlaylist.tracks.slice(0, 15) }),
    })
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => setPlRecs(d.recommendations || []))
      .catch(() => setPlRecs([]));
  }, [openPlaylist]);

  // Escape key closes lightbox or minimizes player
  useEffect(() => {
    if (!isExpandedOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (photoBookIdx !== null) {
        if (e.key === 'Escape') setPhotoBookIdx(null);
        else if (e.key === 'ArrowLeft') setPhotoBookIdx((i) => (i !== null && i > 0 ? i - 1 : i));
        else if (e.key === 'ArrowRight')
          setPhotoBookIdx((i) => (i !== null && i < allBookSceneImages.length - 1 ? i + 1 : i));
        return;
      }
      if (e.key === 'Escape') closeExpandedPlayer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isExpandedOpen, photoBookIdx, allBookSceneImages.length, closeExpandedPlayer]);

  if (!isExpandedOpen || !playingAudio) return null;

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      containerRef.current?.requestFullscreen?.().catch(() => {});
    }
  };

  const cover = playingAudio.useCustomCover && playingAudio.customCoverUrl
    ? playingAudio.customCoverUrl
    : playingAudio.posterUrl;

  const activeLyricIdx = syncedLyrics.reduce((acc, l, idx) => (l.timeSec <= currentTime ? idx : acc), -1);
  const activeLyricText = activeLyricIdx >= 0 ? syncedLyrics[activeLyricIdx]?.text : '';

  const chapterScenes = useMemo(() => {
    const raw = audiobookChapterMeta?.images || [];
    return raw.filter((img: any) => img.url && !String(img.url).endsWith('.svg'));
  }, [audiobookChapterMeta]);

  const syncedSceneIdx = useMemo(() => {
    if (chapterScenes.length === 0) return 0;
    const byRange = chapterScenes.findIndex(
      (s: any) => s.startSec !== undefined && s.endSec !== undefined && currentTime >= s.startSec && currentTime <= s.endSec
    );
    if (byRange >= 0) return byRange;
    if (duration > 0) {
      return Math.min(chapterScenes.length - 1, Math.floor((currentTime / duration) * chapterScenes.length));
    }
    return 0;
  }, [chapterScenes, currentTime, duration]);

  const activeSceneIdx = manualSceneIdx !== null && manualSceneIdx < chapterScenes.length ? manualSceneIdx : syncedSceneIdx;
  const activeScene = chapterScenes[activeSceneIdx] || null;

  const activeChordRaw = useMemo(() => {
    if (chordsData.length > 0) {
      const hit = chordsData.reduce((acc, c) => (c.timeSec <= currentTime ? c : acc), chordsData[0]);
      if (hit?.chord) return hit.chord;
    }
    return liveChord || 'C';
  }, [chordsData, currentTime, liveChord]);

  const displayChord = simplifyChord(transposeChord(activeChordRaw, transpose), chordLevel);
  const subCls = subtitleAppearanceClasses(subStyle);

  const trackKey = playingAudio.id || playingAudio.path || playingAudio.title;
  const rating = trackRatings[trackKey] || 0;

  const triggerChapterAi = async (taskType: 'transcribe' | 'illustrate') => {
    if (!playingAudio.bookKey || !playingAudio.chapterKey) return;
    setRunningTask(true);
    try {
      const res = await fetch('/api/theater/audiobooks/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'run_chapter_task',
          bookKey: playingAudio.bookKey,
          bookTitle: playingAudio.bookTitle || playingAudio.album || playingAudio.title,
          author: playingAudio.artist || '',
          chapterKey: playingAudio.chapterKey,
          chapterIndex: playingAudio.chapterIndex ?? queueIndex,
          chapterTitle: playingAudio.title,
          filePath: playingAudio.path || '',
          durationSec: duration || playingAudio.durationSec || 0,
          taskType,
          runInBackground: true,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success(taskType === 'transcribe' ? 'Transcription queued' : 'Illustration queued');
      void refreshAudiobookStudio();
    } catch {
      toast.error('Failed to trigger task');
    } finally {
      setRunningTask(false);
    }
  };

  const handleCreatePlaylist = async () => {
    if (!newPlName.trim()) return;
    const res = await fetch('/api/theater/music/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'create', name: newPlName.trim(), tracks: [playingAudio] }),
    });
    if (res.ok) {
      setNewPlName('');
      toast.success('Playlist created');
      void refreshPlaylists();
      window.dispatchEvent(new Event('schedulearr:playlists-updated'));
    }
  };

  const handleAddCurrentToPlaylist = async (playlistId: string) => {
    const res = await fetch('/api/theater/music/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add_track', playlistId, track: playingAudio }),
    });
    if (res.ok) {
      toast.success('Added');
      void refreshPlaylists();
      window.dispatchEvent(new Event('schedulearr:playlists-updated'));
    }
  };

  const handleDeletePlaylist = async (id: string) => {
    const res = await fetch(`/api/theater/music/playlists?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      if (openPlId === id) setOpenPlId(null);
      toast.success('Playlist deleted');
      void refreshPlaylists();
      window.dispatchEvent(new Event('schedulearr:playlists-updated'));
    }
  };

  const handlePatchPlaylist = async (playlistId: string, body: Record<string, any>) => {
    const res = await fetch('/api/theater/music/playlists', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playlistId, ...body }),
    });
    if (res.ok) {
      void refreshPlaylists();
      window.dispatchEvent(new Event('schedulearr:playlists-updated'));
    }
  };

  const seekSlider = (
    <div className="space-y-1.5 w-full">
      <input
        type="range"
        min={0}
        max={Math.max(1, duration)}
        step={0.5}
        value={Math.min(currentTime, duration || 1)}
        onChange={(e) => seekTo(Number(e.target.value))}
        aria-label="Seek"
        className="w-full accent-[#14b8a6] cursor-pointer"
      />
      <div className="flex justify-between text-sm font-mono tabular-nums text-[#aeb8c9]">
        <span>{formatClock(currentTime)}</span>
        <span>{formatClock(duration)}</span>
      </div>
    </div>
  );

  const transportBar = (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {!isAudiobook && (
        <IconButton icon={<Shuffle />} title="Shuffle" size="sm" active={isShuffle} onClick={toggleShuffle} />
      )}
      <IconButton icon={<RotateCcw />} title="Back 15 seconds" size="sm" onClick={() => skipSeconds(-15)} />
      <IconButton icon={<SkipBack />} title="Previous" size="sm" onClick={prevTrack} />
      <IconButton
        icon={isPlaying ? <Pause /> : <Play />}
        title={isPlaying ? 'Pause' : 'Play'}
        variant="primary"
        size="lg"
        onClick={togglePlayPause}
      />
      <IconButton icon={<SkipForward />} title="Next" size="sm" onClick={nextTrack} />
      <IconButton icon={<RotateCw />} title="Forward 30 seconds" size="sm" onClick={() => skipSeconds(30)} />
      {!isAudiobook && (
        <IconButton
          icon={repeatMode === 'one' ? <Repeat1 /> : <Repeat />}
          title={`Repeat: ${repeatMode}`}
          size="sm"
          active={repeatMode !== 'off'}
          onClick={cycleRepeatMode}
        />
      )}
      <IconButton
        icon={<Gauge />}
        title={`Playback speed: ${playbackSpeed}x`}
        badge={`${playbackSpeed}x`}
        size="sm"
        onClick={cyclePlaybackSpeed}
      />
    </div>
  );

  const filteredGallery = allBookSceneImages.filter(
    (img) => galleryChapterFilter === 'all' || String(img.chapterIndex) === galleryChapterFilter
  );

  return (
    <div
      ref={containerRef}
      onMouseMove={bumpControls}
      className="fixed inset-0 z-[275] bg-[#0b0d10] flex flex-col overflow-hidden"
    >
      {/* Top Bar */}
      <header
        className={`flex items-center justify-between gap-2 px-4 sm:px-6 h-16 border-b border-white/[0.07] bg-[#0d1016]/95 shrink-0 transition-opacity duration-300 ${
          cinemaMode && !controlsVisible ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Badge tone="accent">{isAudiobook ? 'Book' : 'Music'}</Badge>
          <span className="text-lg font-semibold text-white truncate">{playingAudio.bookTitle || playingAudio.title}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isAudiobook && (
            <IconButton
              icon={<Subtitles />}
              title={audiobookSubtitlesEnabled ? 'Hide live subtitles' : 'Show live subtitles'}
              size="sm"
              active={audiobookSubtitlesEnabled}
              onClick={() => setAudiobookSubtitlesEnabled(!audiobookSubtitlesEnabled)}
            />
          )}
          <IconButton
            icon={cinemaMode ? <Columns3 /> : <ImageIcon />}
            title={cinemaMode ? 'Exit cinema mode' : 'Cinema mode'}
            size="sm"
            active={cinemaMode}
            onClick={() => setCinemaMode((c) => !c)}
          />
          <IconButton
            icon={isFullscreen ? <Minimize2 /> : <Maximize2 />}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            size="sm"
            onClick={toggleFullscreen}
          />
          <IconButton icon={<ChevronDown />} title="Minimize player" size="sm" onClick={closeExpandedPlayer} />
          <IconButton icon={<X />} title="Stop and close player" size="sm" variant="danger" onClick={closePlayer} />
        </div>
      </header>

      {/* Mobile Pane Toggle */}
      {!cinemaMode && (
        <div className="lg:hidden flex items-center justify-center gap-2 p-2 border-b border-white/[0.07] bg-[#0d1016]">
          <TextButton size="sm" active={mobilePane === 'deck'} onClick={() => setMobilePane('deck')}>
            Deck
          </TextButton>
          <TextButton size="sm" active={mobilePane === 'studio'} onClick={() => setMobilePane('studio')}>
            {isAudiobook ? 'Stage' : 'Studio'}
          </TextButton>
        </div>
      )}

      {/* CINEMA MODE */}
      {cinemaMode ? (
        <div className="relative flex-1 flex flex-col items-center justify-center p-6 overflow-hidden">
          {isAudiobook ? (
            <>
              <img
                src={activeScene?.url || cover || '/icon.png'}
                alt={activeScene?.sceneTitle || playingAudio.title}
                className="max-h-[75dvh] max-w-full object-contain rounded-2xl border border-white/[0.07]"
              />
              {chapterScenes.length > 1 && controlsVisible && (
                <>
                  <div className="absolute left-4 top-1/2 -translate-y-1/2">
                    <IconButton
                      icon={<ChevronLeft />}
                      title="Previous scene"
                      onClick={() => setManualSceneIdx(Math.max(0, activeSceneIdx - 1))}
                    />
                  </div>
                  <div className="absolute right-4 top-1/2 -translate-y-1/2">
                    <IconButton
                      icon={<ChevronRight />}
                      title="Next scene"
                      onClick={() => setManualSceneIdx(Math.min(chapterScenes.length - 1, activeSceneIdx + 1))}
                    />
                  </div>
                </>
              )}
              {audiobookSubtitlesEnabled && activeLyricText && (
                <div
                  className={`absolute left-1/2 -translate-x-1/2 max-w-3xl px-5 py-2.5 rounded-xl text-center ${
                    subStyle.position === 'top' ? 'top-6' : 'bottom-36'
                  } ${subCls.bg} ${subCls.textSize} ${subCls.weight} ${subCls.color}`}
                >
                  {activeLyricText}
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center gap-6">
              <div className={`w-64 h-64 sm:w-80 sm:h-80 rounded-full border-4 border-white/[0.07] overflow-hidden shadow-2xl ${isPlaying ? 'animate-spin-slow' : ''}`}>
                <MediaThumb src={cover} alt={playingAudio.title} fallback={<Disc />} className="w-full h-full" />
              </div>
              <div className="text-center space-y-1">
                <div className="text-2xl font-semibold text-white">{playingAudio.title}</div>
                <div className="text-base text-[#aeb8c9]">{playingAudio.artist}</div>
              </div>
            </div>
          )}

          <div
            className={`absolute bottom-4 left-4 right-4 max-w-2xl mx-auto p-4 rounded-2xl bg-[#0d1016]/90 border border-white/[0.07] backdrop-blur-md space-y-3 transition-opacity duration-300 ${
              controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            {seekSlider}
            {transportBar}
          </div>
        </div>
      ) : isAudiobook ? (
        /* AUDIOBOOK STUDIO SPLIT */
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
          {/* Left: Book Deck & Chapters */}
          <div
            className={`lg:col-span-4 border-r border-white/[0.07] p-4 sm:p-5 overflow-y-auto space-y-5 ${
              mobilePane === 'studio' ? 'hidden lg:block' : 'block'
            }`}
          >
            <div className="flex items-start gap-4">
              <MediaThumb src={cover} alt={playingAudio.title} fallback={<BookOpen />} className="w-24 h-32 rounded-xl shrink-0" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="text-xl font-semibold text-white line-clamp-2">{playingAudio.bookTitle || playingAudio.title}</div>
                {playingAudio.artist && <div className="text-base text-[#aeb8c9] truncate">{playingAudio.artist}</div>}
                <div className="text-sm text-[#14b8a6] truncate">{playingAudio.title}</div>
              </div>
            </div>

            {seekSlider}
            {transportBar}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                <IconButton icon={<Sliders />} title="Voice presets" size="sm" onClick={openVoiceMenu} />
                <IconButton icon={<Settings />} title="Audiobook settings" size="sm" onClick={openAudiobookSettings} />
                <IconButton icon={<Download />} title="Export audiobook" size="sm" onClick={openAudiobookExport} />
                <IconButton icon={<Sparkles />} title="Paint scenes for chapter" size="sm" loading={runningTask} onClick={() => void triggerChapterAi('illustrate')} />
                {playingAudio.bookKey && (
                  <Link
                    href={`/discover?tab=audiobooks&bookKey=${encodeURIComponent(playingAudio.bookKey)}`}
                    onClick={closeExpandedPlayer}
                    title="Open in Audiobook Studio"
                    className="inline-flex items-center justify-center h-10 w-10 rounded-lg bg-[#1b212b] border border-white/[0.1] text-[#dce3ee] hover:text-white"
                  >
                    <Wrench className="w-5 h-5" />
                  </Link>
                )}
              </div>
              <div className="flex items-center gap-2">
                <IconButton icon={isMuted ? <VolumeX /> : <Volume2 />} title="Mute" size="sm" variant="ghost" onClick={toggleMute} />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  aria-label="Volume"
                  className="w-24 accent-[#14b8a6]"
                />
              </div>
            </div>

            {/* Chapters */}
            <div className="space-y-2 pt-2 border-t border-white/[0.07]">
              <div className="flex items-center justify-between">
                <span className="text-base font-semibold text-white">Chapters</span>
                <Badge tone="neutral">{queue.length}</Badge>
              </div>
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {queue.map((ch, idx) => (
                  <button
                    key={ch.id || idx}
                    type="button"
                    onClick={() => playTrack(ch, queue, idx)}
                    className={`w-full flex items-center justify-between gap-2 p-3 rounded-xl border text-left cursor-pointer ${
                      idx === queueIndex
                        ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-white'
                        : 'bg-[#11141a] border-white/[0.07] text-[#cbd4e1] hover:border-white/[0.15]'
                    }`}
                  >
                    <span className="text-sm font-medium truncate">{idx + 1}. {ch.title}</span>
                    {ch.durationMs && <span className="text-sm font-mono text-[#7f8ba0] shrink-0">{formatClock(ch.durationMs / 1000)}</span>}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Stage + Transcript */}
          <div
            className={`lg:col-span-8 p-4 sm:p-5 flex flex-col gap-4 min-h-0 overflow-y-auto ${
              mobilePane === 'deck' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <IconTabs
                activeId={bookStage}
                onChange={(id) => {
                  setBookStage(id as any);
                  setManualSceneIdx(null);
                }}
                items={[
                  { id: 'storyboard', icon: <Columns3 />, title: 'Storyboard carousel' },
                  { id: 'live_art', icon: <ImageIcon />, title: 'Live scene artwork' },
                  { id: 'gallery', icon: <LayoutGrid />, title: 'Photo book gallery', badge: allBookSceneImages.length },
                ]}
              />
              {manualSceneIdx !== null && (
                <TextButton size="sm" variant="active" onClick={() => setManualSceneIdx(null)}>
                  Live
                </TextButton>
              )}
            </div>

            {bookStage === 'gallery' ? (
              <div className="space-y-3">
                <Select
                  value={galleryChapterFilter}
                  onChange={setGalleryChapterFilter}
                  options={[
                    { value: 'all', label: `All (${allBookSceneImages.length})` },
                    ...Array.from(new Set(allBookSceneImages.map((x) => x.chapterIndex))).map((ci) => ({
                      value: String(ci),
                      label: `Ch ${Number(ci) + 1}`,
                    })),
                  ]}
                  className="w-44"
                />
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {filteredGallery.map((img, i) => (
                    <button
                      key={img.id || i}
                      type="button"
                      onClick={() => setPhotoBookIdx(allBookSceneImages.indexOf(img))}
                      className="rounded-xl overflow-hidden border border-white/[0.07] hover:border-[#14b8a6] bg-[#11141a] text-left cursor-pointer"
                    >
                      <img src={img.url} alt={img.sceneTitle || ''} className="w-full aspect-video object-cover" />
                      {img.sceneTitle && <div className="p-2 text-sm text-white truncate">{img.sceneTitle}</div>}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="relative rounded-2xl bg-[#11141a] border border-white/[0.07] p-4 flex flex-col items-center justify-center min-h-[280px] sm:min-h-[360px]">
                <img
                  src={activeScene?.url || cover || '/icon.png'}
                  alt={activeScene?.sceneTitle || playingAudio.title}
                  onClick={() => {
                    if (activeScene?.url) {
                      const idx = allBookSceneImages.findIndex((x) => x.url === activeScene.url);
                      if (idx >= 0) setPhotoBookIdx(idx);
                    }
                  }}
                  className="max-h-[340px] rounded-xl object-contain cursor-pointer"
                />
                {audiobookSubtitlesEnabled && activeLyricText && (
                  <div className={`mt-3 px-4 py-2 rounded-xl text-center max-w-2xl ${subCls.bg} ${subCls.textSize} ${subCls.weight} ${subCls.color}`}>
                    {activeLyricText}
                  </div>
                )}
                {chapterScenes.length > 1 && (
                  <div className="flex items-center gap-2 mt-3">
                    <IconButton icon={<ChevronLeft />} title="Previous scene" size="sm" onClick={() => setManualSceneIdx(Math.max(0, activeSceneIdx - 1))} />
                    <Badge tone="neutral">{activeSceneIdx + 1} / {chapterScenes.length}</Badge>
                    <IconButton icon={<ChevronRight />} title="Next scene" size="sm" onClick={() => setManualSceneIdx(Math.min(chapterScenes.length - 1, activeSceneIdx + 1))} />
                  </div>
                )}
              </div>
            )}

            {/* Transcript Panel */}
            <div className="p-4 rounded-2xl bg-[#11141a] border border-white/[0.07] space-y-3 flex-1 min-h-[200px]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold text-white">Text</span>
                  <TextButton size="sm" active={textMode === 'live'} onClick={() => setTextMode('live')}>Live</TextButton>
                  <TextButton size="sm" active={textMode === 'full'} onClick={() => setTextMode('full')}>Full</TextButton>
                </div>
                <IconButton
                  icon={<Mic2 />}
                  title="Transcribe chapter with Whisper"
                  size="sm"
                  loading={runningTask}
                  onClick={() => void triggerChapterAi('transcribe')}
                />
              </div>

              {syncedLyrics.length === 0 ? (
                <div className="py-8 text-center text-sm text-[#7f8ba0]">0 lines</div>
              ) : textMode === 'live' ? (
                <div className="py-4 text-center space-y-2">
                  <div className="text-xl font-semibold text-white">{activeLyricText || syncedLyrics[0]?.text}</div>
                  {activeLyricIdx >= 0 && syncedLyrics[activeLyricIdx + 1] && (
                    <div className="text-base text-[#7f8ba0]">{syncedLyrics[activeLyricIdx + 1].text}</div>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                  {syncedLyrics.map((line, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => seekTo(line.timeSec)}
                      className={`w-full text-left px-3 py-1.5 rounded-lg flex items-baseline gap-3 cursor-pointer ${
                        i === activeLyricIdx ? 'bg-[#14b8a6]/18 text-white font-semibold' : 'text-[#aeb8c9] hover:bg-[#1b212b]'
                      }`}
                    >
                      <span className="text-sm font-mono text-[#7f8ba0] shrink-0">{formatClock(line.timeSec)}</span>
                      <span className="text-base">{line.text}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* MUSIC STUDIO SPLIT */
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
          {/* Left: Music Deck */}
          <div
            className={`lg:col-span-5 border-r border-white/[0.07] p-5 flex flex-col items-center justify-between gap-4 overflow-y-auto ${
              mobilePane === 'studio' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <div className="flex items-center gap-1.5">
              {(['art', 'turntable', 'disc'] as const).map((m) => (
                <TextButton key={m} size="sm" active={animationMode === m} onClick={() => setAnimationMode(m)}>
                  {m === 'art' ? 'Art' : m === 'turntable' ? 'Vinyl' : 'Disc'}
                </TextButton>
              ))}
            </div>

            <div className="flex flex-col items-center gap-4 w-full max-w-md">
              <div
                className={`relative overflow-hidden border border-white/[0.1] shadow-2xl ${
                  animationMode === 'art'
                    ? 'w-56 h-56 sm:w-72 sm:h-72 rounded-2xl'
                    : `w-56 h-56 sm:w-72 sm:h-72 rounded-full ${isPlaying ? 'animate-spin-slow' : ''}`
                }`}
              >
                <MediaThumb src={cover} alt={playingAudio.title} fallback={<Disc />} className="w-full h-full" />
                {animationMode !== 'art' && (
                  <div className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-[#0b0d10] border-4 border-white/[0.1]" />
                )}
              </div>

              <div className="text-center space-y-1 w-full">
                <div className="text-2xl font-semibold text-white truncate">{playingAudio.title}</div>
                <div className="flex items-center justify-center gap-2 text-base text-[#aeb8c9]">
                  {playingAudio.artist && (
                    <button type="button" onClick={() => openArtistDetails(playingAudio.artist)} className="hover:text-[#14b8a6] cursor-pointer truncate">
                      {playingAudio.artist}
                    </button>
                  )}
                  {playingAudio.album && (
                    <button
                      type="button"
                      onClick={() => openAlbumDetails(playingAudio.album, playingAudio.artist, playingAudio.albumId)}
                      className="text-[#7f8ba0] hover:text-white cursor-pointer truncate"
                    >
                      · {playingAudio.album}
                    </button>
                  )}
                </div>
                {/* 5-star rating */}
                <div className="flex items-center justify-center gap-1 pt-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      title={`Rate ${s} stars`}
                      onClick={() => rateTrack(trackKey, s === rating ? 0 : s)}
                      className="p-1 cursor-pointer"
                    >
                      <Star className={`w-5 h-5 ${s <= rating ? 'fill-[#f59e0b] text-[#f59e0b]' : 'text-[#343f52]'}`} />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="w-full max-w-md space-y-3">
              {seekSlider}
              {transportBar}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
                <div className="flex items-center gap-1.5">
                  <IconButton icon={<Download />} title="Download track" size="sm" onClick={() => openDownloadTrack(playingAudio)} />
                  <IconButton icon={<Sliders />} title="Voice DSP presets" size="sm" onClick={openVoiceMenu} />
                  <IconButton icon={<Cast />} title="Cast or audio output" size="sm" active={isCasting} onClick={openCastPicker} />
                  <IconButton icon={<Wrench />} title="Fix track metadata match" size="sm" onClick={openFixMatch} />
                  <IconButton icon={<Terminal />} title="Audio telemetry logs" size="sm" onClick={openDiagnostics} />
                </div>
                <div className="flex items-center gap-2">
                  <IconButton icon={isMuted ? <VolumeX /> : <Volume2 />} title="Mute" size="sm" variant="ghost" onClick={toggleMute} />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    aria-label="Volume"
                    className="w-24 accent-[#14b8a6]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right: Music Studio Panel */}
          <div
            className={`lg:col-span-7 p-4 sm:p-5 flex flex-col gap-4 min-h-0 overflow-hidden ${
              mobilePane === 'deck' ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <IconTabs
              activeId={musicTab}
              onChange={(id) => setMusicTab(id as any)}
              items={[
                { id: 'karaoke', icon: <Mic2 />, title: 'Karaoke, chords & vocal pitch' },
                { id: 'queue', icon: <ListMusic />, title: 'Queue & playlists', badge: queue.length },
                { id: 'search', icon: <Search />, title: 'Search library & online' },
                { id: 'info', icon: <Info />, title: 'Track, album & artist info' },
              ]}
            />

            <div className="flex-1 overflow-y-auto pr-1 space-y-4">
              {musicTab === 'karaoke' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-1.5">
                      <TextButton size="sm" active={karaokeTab === 'lyrics'} onClick={() => setKaraokeTab('lyrics')}>Lyrics</TextButton>
                      <TextButton size="sm" active={karaokeTab === 'guitar'} onClick={() => setKaraokeTab('guitar')}>Guitar</TextButton>
                      <TextButton size="sm" active={karaokeTab === 'bass'} onClick={() => setKaraokeTab('bass')}>Bass</TextButton>
                      <TextButton size="sm" active={karaokeTab === 'sing'} onClick={() => setKaraokeTab('sing')}>Pitch</TextButton>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <IconButton icon={<Mic2 />} title="Transcribe lyrics with Whisper" size="sm" loading={lyricsLoading} onClick={() => void refreshLyrics(true)} />
                      <IconButton icon={<Pencil />} title="Edit or search LRCLib lyrics" size="sm" onClick={openLyricsEditor} />
                    </div>
                  </div>

                  {(karaokeTab === 'guitar' || karaokeTab === 'bass') && (
                    <div className="flex flex-wrap items-center gap-4 p-4 rounded-2xl bg-[#11141a] border border-white/[0.07]">
                      <FretboardDiagram chord={displayChord} instrument={karaokeTab} />
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <Guitar className="w-5 h-5 text-[#14b8a6]" />
                          <span className="text-2xl font-semibold text-white">{displayChord}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <TextButton size="sm" onClick={() => setTranspose((t) => t - 1)}>-1</TextButton>
                          <Badge tone="neutral">{transpose >= 0 ? `+${transpose}` : transpose} st</Badge>
                          <TextButton size="sm" onClick={() => setTranspose((t) => t + 1)}>+1</TextButton>
                        </div>
                        <div className="flex gap-1.5">
                          {(['beginner', 'intermediate', 'advanced'] as const).map((lvl) => (
                            <TextButton key={lvl} size="sm" active={chordLevel === lvl} onClick={() => setChordLevel(lvl)}>
                              {lvl === 'beginner' ? 'Easy' : lvl === 'intermediate' ? 'Mid' : 'Pro'}
                            </TextButton>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {karaokeTab === 'sing' ? (
                    <SingPitchHero syncedLyrics={syncedLyrics} currentTime={currentTime} />
                  ) : syncedLyrics.length > 0 ? (
                    <div className="space-y-1.5">
                      {syncedLyrics.map((line, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => seekTo(line.timeSec)}
                          className={`w-full text-left px-3.5 py-2 rounded-xl transition-colors cursor-pointer ${
                            i === activeLyricIdx
                              ? 'bg-[#14b8a6]/18 text-white text-xl font-semibold'
                              : 'text-[#aeb8c9] hover:bg-[#11141a] text-base'
                          }`}
                        >
                          {line.text}
                        </button>
                      ))}
                    </div>
                  ) : plainLyrics ? (
                    <pre className="p-4 rounded-xl bg-[#11141a] border border-white/[0.07] text-base text-[#cbd4e1] whitespace-pre-wrap font-sans leading-relaxed">
                      {plainLyrics}
                    </pre>
                  ) : (
                    <div className="py-12 text-center text-base text-[#7f8ba0]">No lyrics</div>
                  )}
                </div>
              )}

              {musicTab === 'queue' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex gap-2">
                      <TextButton size="sm" active={queueSub === 'queue'} onClick={() => setQueueSub('queue')}>
                        Queue ({queue.length})
                      </TextButton>
                      <TextButton size="sm" active={queueSub === 'playlists'} onClick={() => setQueueSub('playlists')}>
                        Playlists ({playlists.length})
                      </TextButton>
                    </div>
                    {queueSub === 'queue' && queue.length > 1 && (
                      <IconButton icon={<Trash2 />} title="Clear queue" size="sm" variant="danger" onClick={clearQueue} />
                    )}
                  </div>

                  {queueSub === 'queue' ? (
                    <div className="space-y-1.5">
                      {queue.map((t, idx) => (
                        <div
                          key={`${t.id}-${idx}`}
                          className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border ${
                            idx === queueIndex ? 'bg-[#14b8a6]/16 border-[#14b8a6]/50' : 'bg-[#11141a] border-white/[0.07]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => playTrack(t, queue, idx)}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <MediaThumb src={t.posterUrl} alt={t.title} fallback={<Disc />} className="w-10 h-10 rounded-lg shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="text-base font-medium text-white truncate">{t.title}</div>
                              <div className="text-sm text-[#7f8ba0] truncate">{t.artist}</div>
                            </div>
                          </button>
                          <IconButton icon={<X />} title="Remove" size="sm" variant="ghost" onClick={() => removeFromQueue(idx)} />
                        </div>
                      ))}
                    </div>
                  ) : openPlaylist ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <IconButton icon={<ChevronLeft />} title="Back to playlists" size="sm" onClick={() => setOpenPlId(null)} />
                          <span className="text-lg font-semibold text-white">{openPlaylist.name}</span>
                        </div>
                        <div className="flex gap-1.5">
                          <IconButton icon={<Play />} title="Play playlist" size="sm" variant="primary" onClick={() => playAlbum(openPlaylist.tracks, 0)} />
                          <IconButton icon={<Plus />} title="Add current song" size="sm" onClick={() => void handleAddCurrentToPlaylist(openPlaylist.id)} />
                        </div>
                      </div>
                      <SearchBar value={plFilter} onChange={setPlFilter} placeholder="Filter" />
                      <div className="space-y-1.5">
                        {openPlaylist.tracks
                          .filter((t) => !plFilter.trim() || t.title.toLowerCase().includes(plFilter.toLowerCase()))
                          .map((t, i) => (
                            <div key={i} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#11141a] border border-white/[0.07]">
                              <button type="button" onClick={() => playTrack(t, openPlaylist.tracks, i)} className="text-left min-w-0 flex-1 cursor-pointer">
                                <div className="text-base font-medium text-white truncate">{t.title}</div>
                                <div className="text-sm text-[#7f8ba0] truncate">{t.artist}</div>
                              </button>
                              <div className="flex gap-1">
                                <IconButton icon={<ArrowUp />} title="Move up" size="sm" disabled={i === 0} onClick={() => void handlePatchPlaylist(openPlaylist.id, { action: 'reorder', fromIndex: i, toIndex: i - 1 })} />
                                <IconButton icon={<ArrowDown />} title="Move down" size="sm" disabled={i === openPlaylist.tracks.length - 1} onClick={() => void handlePatchPlaylist(openPlaylist.id, { action: 'reorder', fromIndex: i, toIndex: i + 1 })} />
                                <IconButton icon={<Trash2 />} title="Remove" size="sm" variant="danger" onClick={() => void handlePatchPlaylist(openPlaylist.id, { action: 'remove', index: i, trackId: t.id })} />
                              </div>
                            </div>
                          ))}
                      </div>
                      {plRecs.length > 0 && (
                        <div className="space-y-2 pt-3 border-t border-white/[0.07]">
                          <div className="text-base font-semibold text-white">Suggested</div>
                          {plRecs.slice(0, 6).map((r, i) => (
                            <div key={i} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-white truncate">{r.title}</div>
                                <div className="text-sm text-[#7f8ba0] truncate">{r.artist}</div>
                              </div>
                              <IconButton
                                icon={<Plus />}
                                title="Add recommended song"
                                size="sm"
                                variant="primary"
                                onClick={async () => {
                                  await fetch('/api/theater/music/playlists', {
                                    method: 'PUT',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ playlistId: openPlaylist.id, track: r }),
                                  });
                                  void refreshPlaylists();
                                  toast.success('Added');
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex gap-2">
                        <input
                          value={newPlName}
                          onChange={(e) => setNewPlName(e.target.value)}
                          placeholder="New playlist"
                          className="flex-1 h-11 px-3.5 rounded-xl bg-[#11141a] border border-white/[0.1] text-base text-white"
                        />
                        <IconButton icon={<Plus />} title="Create playlist" variant="primary" onClick={() => void handleCreatePlaylist()} />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {playlists.map((pl) => (
                          <div key={pl.id} className="flex items-center justify-between gap-2 p-3.5 rounded-xl bg-[#11141a] border border-white/[0.07]">
                            <button type="button" onClick={() => setOpenPlId(pl.id)} className="text-left min-w-0 flex-1 cursor-pointer">
                              <div className="text-base font-semibold text-white truncate">{pl.name}</div>
                              <div className="text-sm text-[#7f8ba0]">{pl.tracks.length} tracks</div>
                            </button>
                            <div className="flex gap-1">
                              <IconButton icon={<Play />} title="Play playlist" size="sm" variant="primary" onClick={() => playAlbum(pl.tracks, 0)} />
                              <IconButton icon={<Plus />} title="Add current song" size="sm" onClick={() => void handleAddCurrentToPlaylist(pl.id)} />
                              <IconButton icon={<Trash2 />} title="Delete playlist" size="sm" variant="danger" onClick={() => void handleDeletePlaylist(pl.id)} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {musicTab === 'search' && (
                <div className="space-y-3">
                  <SearchBar value={searchQ} onChange={setSearchQ} placeholder="Search music" />
                  <div className="flex gap-1.5">
                    {(['all', 'library', 'youtube'] as const).map((s) => (
                      <TextButton key={s} size="sm" active={searchSrc === s} onClick={() => setSearchSrc(s)}>
                        {s === 'all' ? 'All' : s === 'library' ? 'Library' : 'Online'}
                      </TextButton>
                    ))}
                  </div>
                  <div className="space-y-1.5">
                    {(searchSrc === 'youtube' ? ytHits : searchSrc === 'library' ? libHits : [...libHits, ...ytHits]).map((t, i) => (
                      <div key={t.id || i} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#11141a] border border-white/[0.07]">
                        <button type="button" onClick={() => playTrack(t)} className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer">
                          <MediaThumb src={t.posterUrl} alt={t.title} fallback={<Radio />} className="w-10 h-10 rounded-lg shrink-0" />
                          <div className="min-w-0">
                            <div className="text-base font-medium text-white truncate">{t.title}</div>
                            <div className="text-sm text-[#7f8ba0] truncate">{t.artist}</div>
                          </div>
                        </button>
                        <div className="flex gap-1">
                          <IconButton icon={<Plus />} title="Add to queue" size="sm" onClick={() => addToQueue(t)} />
                          <IconButton icon={<Download />} title="Download" size="sm" onClick={() => openDownloadTrack(t)} />
                        </div>
                      </div>
                    ))}
                    {!searching && searchQ.trim() && libHits.length === 0 && ytHits.length === 0 && (
                      <div className="py-8 text-center text-sm text-[#7f8ba0]">0 results</div>
                    )}
                  </div>
                </div>
              )}

              {musicTab === 'info' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-[#11141a] border border-white/[0.07] space-y-3">
                    <div className="text-lg font-semibold text-white">{playingAudio.title}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                      {playingAudio.artist && (
                        <button type="button" onClick={() => openArtistDetails(playingAudio.artist)} className="text-left text-[#14b8a6] hover:underline cursor-pointer">
                          Artist: {playingAudio.artist}
                        </button>
                      )}
                      {playingAudio.album && (
                        <button type="button" onClick={() => openAlbumDetails(playingAudio.album, playingAudio.artist, playingAudio.albumId)} className="text-left text-[#14b8a6] hover:underline cursor-pointer">
                          Album: {playingAudio.album}
                        </button>
                      )}
                      {playingAudio.extension && <div className="text-[#aeb8c9]">Format: {playingAudio.extension}</div>}
                      {playingAudio.source && <div className="text-[#aeb8c9]">Source: {playingAudio.source}</div>}
                    </div>
                    {playingAudio.path && (
                      <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0b0d10] border border-white/[0.07]">
                        <span className="text-sm font-mono text-[#aeb8c9] truncate">{playingAudio.path}</span>
                        <IconButton
                          icon={<FolderOpen />}
                          title="Reveal file on server"
                          size="sm"
                          onClick={async () => {
                            await fetch('/api/system/open-file', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ path: playingAudio.path, action: 'reveal' }),
                            });
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Photo Book Lightbox */}
      {photoBookIdx !== null && allBookSceneImages[photoBookIdx] && (
        <div
          className="fixed inset-0 z-[400] bg-black/95 flex flex-col items-center justify-center p-4 gap-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPhotoBookIdx(null);
          }}
        >
          <div className="w-full max-w-5xl flex items-center justify-between">
            <Badge tone="accent">{photoBookIdx + 1} / {allBookSceneImages.length}</Badge>
            <div className="flex gap-2">
              {allBookSceneImages[photoBookIdx].startSec !== undefined && (
                <IconButton
                  icon={<Play />}
                  title="Jump audio to this scene"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    seekTo(allBookSceneImages[photoBookIdx].startSec);
                    setPhotoBookIdx(null);
                  }}
                />
              )}
              <IconButton icon={<X />} title="Close" size="sm" onClick={() => setPhotoBookIdx(null)} />
            </div>
          </div>
          <div className="relative flex items-center justify-center w-full max-w-5xl flex-1 min-h-0">
            <IconButton
              icon={<ChevronLeft />}
              title="Previous"
              disabled={photoBookIdx === 0}
              onClick={() => setPhotoBookIdx((i) => (i !== null && i > 0 ? i - 1 : i))}
              className="mr-3"
            />
            <img
              src={allBookSceneImages[photoBookIdx].url}
              alt={allBookSceneImages[photoBookIdx].sceneTitle || ''}
              className="max-h-[72dvh] max-w-full rounded-2xl object-contain"
            />
            <IconButton
              icon={<ChevronRight />}
              title="Next"
              disabled={photoBookIdx >= allBookSceneImages.length - 1}
              onClick={() => setPhotoBookIdx((i) => (i !== null && i < allBookSceneImages.length - 1 ? i + 1 : i))}
              className="ml-3"
            />
          </div>
          {allBookSceneImages[photoBookIdx].prompt && (
            <div className="max-w-3xl text-center text-sm text-[#aeb8c9] line-clamp-2">
              {allBookSceneImages[photoBookIdx].prompt}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
