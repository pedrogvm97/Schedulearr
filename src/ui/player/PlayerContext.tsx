'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { applyDspPresetToNodes, initAudioDsp, type DspNodes } from './audioDsp';
import { MiniPlayerBar } from './MiniPlayerBar';
import { ExpandedPlayer } from './ExpandedPlayer';
import {
  PlayerArtistModal,
  PlayerAlbumModal,
  PlayerFixMatchModal,
  PlayerLyricsEditorModal,
  PlayerCastModal,
  PlayerVoiceModal,
  PlayerNerdLogsModal,
} from './PlayerModals';
import {
  MusicDownloadDialog,
  AudiobookSettingsDialog,
  AudiobookExportDialog,
} from '@/ui/shared';
import { isFakeOrWikiTranscript } from '@/ui/utils/bookMeta';
import type {
  AnimationMode,
  ChordBeat,
  MediaItem,
  NerdLogEntry,
  PlayerContextValue,
  PlayerProgressValue,
  RepeatMode,
  SyncedLine,
  UserPlaylist,
} from './types';

const PlayerContext = createContext<PlayerContextValue | null>(null);
const PlayerProgressContext = createContext<PlayerProgressValue>({
  currentTime: 0,
  duration: 0,
  buffered: 0,
});

const SPEED_CYCLE = [1.0, 1.25, 1.5, 1.75, 2.0, 0.75];

function parseLrcText(raw: string): SyncedLine[] {
  const lines: SyncedLine[] = [];
  for (const row of String(raw || '').split(/\r?\n/)) {
    const match = row.match(/^\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/);
    if (match) {
      const m = parseInt(match[1], 10);
      const s = parseInt(match[2], 10);
      const ms = match[3] ? parseInt(match[3].padEnd(3, '0'), 10) : 0;
      const text = match[4].trim();
      if (text) lines.push({ timeSec: m * 60 + s + ms / 1000, text });
    }
  }
  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

function detectIsAudiobook(item: MediaItem | null, chapterMeta?: any): boolean {
  if (!item) return false;
  if (item.isAudiobook || item.bookKey || item.chapterKey || chapterMeta) return true;
  const ext = (item.extension || '').toLowerCase().replace(/^\./, '');
  if (['m4b', 'aax', 'aa'].includes(ext)) return true;
  if (/audiobook|spoken\s*word/i.test(`${item.path || ''} ${item.genre || ''} ${item.source || ''}`)) return true;
  if ((item.durationMs || 0) > 25 * 60 * 1000 || (item.durationSec || 0) > 1500) return true;
  return false;
}

function buildStreamUrl(track: MediaItem, forceTranscode = false): string {
  const suffix = forceTranscode ? '&transcode=audio' : '';
  if (track.streamUrl) {
    if (forceTranscode && !track.streamUrl.includes('transcode=')) {
      return `${track.streamUrl}${track.streamUrl.includes('?') ? '&' : '?'}transcode=audio`;
    }
    return track.streamUrl;
  }
  if (track.ytId) {
    return `/api/theater/music/stream?ytId=${encodeURIComponent(track.ytId)}&format=mp3${suffix}`;
  }
  if (track.path) {
    return `/api/theater/stream?path=${encodeURIComponent(track.path)}${suffix}`;
  }
  if (track.ratingKey) {
    return `/api/theater/stream?ratingKey=${encodeURIComponent(track.ratingKey)}&instanceId=${encodeURIComponent(track.instanceId || '')}&transcode=audio`;
  }
  const q = `${track.artist || ''} ${track.title || ''}`.trim();
  return `/api/theater/music/stream?q=${encodeURIComponent(q)}&format=mp3${suffix}`;
}

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const dspRef = useRef<DspNodes | null>(null);
  const stallTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressRef = useRef<PlayerProgressValue>({ currentTime: 0, duration: 0, buffered: 0 });
  const lastBookmarkSaveRef = useRef(0);
  const fallbackAttemptedRef = useRef(false);

  const [playingAudio, setPlayingAudio] = useState<MediaItem | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [progress, setProgress] = useState<PlayerProgressValue>({ currentTime: 0, duration: 0, buffered: 0 });
  const [queue, setQueue] = useState<MediaItem[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [volume, setVolumeState] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeedState] = useState(1.0);
  const [animationMode, setAnimationModeState] = useState<AnimationMode>('turntable');
  const [isExpandedOpen, setIsExpandedOpen] = useState(false);
  const [activeVoicePreset, setActiveVoicePreset] = useState('original');
  const [activePersonas, setActivePersonas] = useState<string[]>(['original']);
  const [audiobookSubtitlesEnabled, setAudiobookSubtitlesState] = useState(true);
  const [isCasting, setIsCasting] = useState(false);
  const [castDeviceName, setCastDeviceName] = useState<string | null>(null);
  const [trackRatings, setTrackRatings] = useState<Record<string, number>>({});

  // Data states
  const [audiobookStudioData, setAudiobookStudioData] = useState<any>(null);
  const [audiobookChapterMeta, setAudiobookChapterMeta] = useState<any>(null);
  const [allBookSceneImages, setAllBookSceneImages] = useState<any[]>([]);
  const [syncedLyrics, setSyncedLyrics] = useState<SyncedLine[]>([]);
  const [plainLyrics, setPlainLyrics] = useState('');
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [chordsData, setChordsData] = useState<ChordBeat[]>([]);
  const [chordsLoading, setChordsLoading] = useState(false);
  const [playlists, setPlaylists] = useState<UserPlaylist[]>([]);
  const [nerdLogs, setNerdLogs] = useState<NerdLogEntry[]>([]);
  const [audioError, setAudioError] = useState<string | null>(null);

  // Modal states
  const [artistModalName, setArtistModalName] = useState<string | null>(null);
  const [albumModalInfo, setAlbumModalInfo] = useState<{ albumName: string; artistName?: string; albumId?: string | number } | null>(null);
  const [nerdModalOpen, setNerdModalOpen] = useState(false);
  const [castModalOpen, setCastModalOpen] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [fixMatchOpen, setFixMatchOpen] = useState(false);
  const [lyricsEditorOpen, setLyricsEditorOpen] = useState(false);
  const [downloadModal, setDownloadModal] = useState<{
    open: boolean;
    track?: MediaItem | null;
    albumTracks?: MediaItem[];
    albumName?: string;
    artistName?: string;
  }>({ open: false });
  const [bookSettingsOpen, setBookSettingsOpen] = useState(false);
  const [bookExportOpen, setBookExportOpen] = useState(false);

  const isAudiobook = useMemo(
    () => detectIsAudiobook(playingAudio, audiobookChapterMeta),
    [playingAudio, audiobookChapterMeta]
  );

  const pushLog = useCallback((level: NerdLogEntry['level'], message: string, detail?: string) => {
    const entry: NerdLogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      time: new Date().toLocaleTimeString(),
      level,
      message,
      detail,
    };
    setNerdLogs((prev) => [entry, ...prev].slice(0, 150));
  }, []);

  // Hydrate persisted player preferences
  useEffect(() => {
    try {
      const anim = window.localStorage.getItem('schedulearr_player_animation_mode') as AnimationMode | null;
      if (anim && ['art', 'turntable', 'disc'].includes(anim)) setAnimationModeState(anim);
      const spd = Number(window.localStorage.getItem('schedulearr_audio_playback_speed'));
      if (Number.isFinite(spd) && spd >= 0.5 && spd <= 2.5) setPlaybackSpeedState(spd);
      const sub = window.localStorage.getItem('schedulearr_audiobook_subtitles_enabled');
      if (sub !== null) setAudiobookSubtitlesState(sub === 'true');
      const ratings = window.localStorage.getItem('schedulearr_track_ratings');
      if (ratings) setTrackRatings(JSON.parse(ratings));
    } catch {}
  }, []);

  const refreshPlaylists = useCallback(async () => {
    try {
      const r = await fetch('/api/theater/music/playlists');
      if (r.ok) {
        const d = await r.json();
        setPlaylists(Array.isArray(d) ? d : d.playlists || []);
      }
    } catch {}
  }, []);

  useEffect(() => {
    void refreshPlaylists();
    const handler = () => void refreshPlaylists();
    window.addEventListener('schedulearr:playlists-updated', handler);
    return () => window.removeEventListener('schedulearr:playlists-updated', handler);
  }, [refreshPlaylists]);

  const ensureDsp = useCallback(() => {
    if (!dspRef.current && audioRef.current) {
      dspRef.current = initAudioDsp(audioRef.current);
    }
    return dspRef.current;
  }, []);

  const playTrack = useCallback(
    (track: MediaItem, newQueue?: MediaItem[], index?: number) => {
      fallbackAttemptedRef.current = false;
      setAudioError(null);
      setIsBuffering(true);
      setPlayingAudio(track);
      if (newQueue && newQueue.length > 0) {
        setQueue(newQueue);
        setQueueIndex(index !== undefined ? index : Math.max(0, newQueue.findIndex((t) => t.id === track.id)));
      } else {
        setQueue((prev) => {
          const exists = prev.findIndex((t) => t.id === track.id);
          if (exists >= 0) {
            setQueueIndex(exists);
            return prev;
          }
          setQueueIndex(0);
          return [track];
        });
      }

      const url = buildStreamUrl(track, false);
      pushLog('info', `Load: ${track.title}`, url);

      const el = audioRef.current;
      if (el) {
        el.src = url;
        el.volume = isMuted ? 0 : volume;
        el.playbackRate = playbackSpeed;
        el.play()
          .then(() => {
            setIsPlaying(true);
            setIsBuffering(false);
            if (activeVoicePreset !== 'original') {
              const nodes = ensureDsp();
              applyDspPresetToNodes(nodes, el, activeVoicePreset, playbackSpeed);
            }
          })
          .catch((err) => {
            pushLog('warn', 'Autoplay pending user gesture', err?.message);
            setIsBuffering(false);
          });

        if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
        stallTimerRef.current = setTimeout(() => {
          if (el && el.currentTime === 0 && (el.paused || el.readyState < 2) && !fallbackAttemptedRef.current) {
            fallbackAttemptedRef.current = true;
            const retryUrl = buildStreamUrl(track, true);
            pushLog('warn', '8s stall watchdog -> transcode fallback', retryUrl);
            el.src = retryUrl;
            el.play().catch(() => {});
          }
        }, 8000);
      }

      // Background metadata enrichment for online music tracks
      if (!detectIsAudiobook(track) && (track.isOnline || track.ytId) && track.title) {
        fetch(`/api/theater/music/match?artist=${encodeURIComponent(track.artist || '')}&title=${encodeURIComponent(track.title)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            const m = d?.match || d;
            if (m && (m.album || m.posterUrl)) {
              setPlayingAudio((cur) =>
                cur && cur.id === track.id
                  ? {
                      ...cur,
                      album: cur.album || m.album,
                      albumId: cur.albumId || m.albumId,
                      year: cur.year || m.releaseYear,
                      genre: cur.genre || m.genre,
                      posterUrl: cur.posterUrl || m.posterUrl,
                    }
                  : cur
              );
            }
          })
          .catch(() => {});
      }
    },
    [isMuted, volume, playbackSpeed, activeVoicePreset, ensureDsp, pushLog]
  );

  const playAlbum = useCallback(
    (tracks: MediaItem[], startIndex = 0) => {
      if (!tracks || tracks.length === 0) return;
      const idx = Math.max(0, Math.min(tracks.length - 1, startIndex));
      playTrack(tracks[idx], tracks, idx);
    },
    [playTrack]
  );

  const nextTrack = useCallback(() => {
    if (queue.length === 0) return;
    if (repeatMode === 'one' && playingAudio) {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch(() => {});
      }
      return;
    }
    let nextIdx = queueIndex + 1;
    if (isShuffle && queue.length > 1) {
      nextIdx = Math.floor(Math.random() * queue.length);
      if (nextIdx === queueIndex) nextIdx = (queueIndex + 1) % queue.length;
    } else if (nextIdx >= queue.length) {
      if (repeatMode === 'all') nextIdx = 0;
      else {
        setIsPlaying(false);
        return;
      }
    }
    playTrack(queue[nextIdx], queue, nextIdx);
  }, [queue, queueIndex, isShuffle, repeatMode, playingAudio, playTrack]);

  const prevTrack = useCallback(() => {
    const el = audioRef.current;
    if (el && el.currentTime > 3) {
      el.currentTime = 0;
      return;
    }
    if (queue.length === 0) return;
    const prevIdx = queueIndex > 0 ? queueIndex - 1 : repeatMode === 'all' ? queue.length - 1 : 0;
    playTrack(queue[prevIdx], queue, prevIdx);
  }, [queue, queueIndex, repeatMode, playTrack]);

  const togglePlayPause = useCallback(() => {
    const el = audioRef.current;
    if (!el || !playingAudio) return;
    if (el.paused) {
      el.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      el.pause();
      setIsPlaying(false);
    }
  }, [playingAudio]);

  const seekTo = useCallback((timeSec: number) => {
    const el = audioRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(Number.isFinite(el.duration) ? el.duration : timeSec, timeSec));
    el.currentTime = clamped;
    progressRef.current = { ...progressRef.current, currentTime: clamped };
    setProgress(progressRef.current);
  }, []);

  const skipSeconds = useCallback((deltaSec: number) => {
    const el = audioRef.current;
    if (!el) return;
    seekTo(el.currentTime + deltaSec);
  }, [seekTo]);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    setIsMuted(clamped === 0);
    if (audioRef.current) audioRef.current.volume = clamped;
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (audioRef.current) audioRef.current.volume = next ? 0 : volume;
      return next;
    });
  }, [volume]);

  const setPlaybackSpeed = useCallback(
    (speed: number) => {
      setPlaybackSpeedState(speed);
      try {
        window.localStorage.setItem('schedulearr_audio_playback_speed', String(speed));
      } catch {}
      applyDspPresetToNodes(dspRef.current, audioRef.current, activeVoicePreset, speed);
    },
    [activeVoicePreset]
  );

  const cyclePlaybackSpeed = useCallback(() => {
    const idx = SPEED_CYCLE.indexOf(playbackSpeed);
    const next = SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
    setPlaybackSpeed(next);
  }, [playbackSpeed, setPlaybackSpeed]);

  const setAnimationMode = useCallback((mode: AnimationMode) => {
    setAnimationModeState(mode);
    try {
      window.localStorage.setItem('schedulearr_player_animation_mode', mode);
    } catch {}
  }, []);

  const setAudiobookSubtitlesEnabled = useCallback((enabled: boolean) => {
    setAudiobookSubtitlesState(enabled);
    try {
      window.localStorage.setItem('schedulearr_audiobook_subtitles_enabled', String(enabled));
    } catch {}
  }, []);

  const closePlayer = useCallback(() => {
    if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    setPlayingAudio(null);
    setIsPlaying(false);
    setIsExpandedOpen(false);
    setProgress({ currentTime: 0, duration: 0, buffered: 0 });
    fetch('/api/theater/session?sessionId=schedulearr-music-player', { method: 'DELETE' }).catch(() => {});
  }, []);

  const applyVoicePreset = useCallback(
    (presetId: string) => {
      setActiveVoicePreset(presetId);
      const nodes = ensureDsp();
      applyDspPresetToNodes(nodes, audioRef.current, presetId, playbackSpeed);
      pushLog('info', `Voice DSP: ${presetId}`);
    },
    [ensureDsp, playbackSpeed, pushLog]
  );

  const switchProcessedVoice = useCallback(
    (presetKey: string, audioPath?: string) => {
      if (!playingAudio || !audioRef.current) return;
      const pos = audioRef.current.currentTime;
      const wasPlaying = !audioRef.current.paused;
      setActiveVoicePreset(presetKey);
      const url =
        presetKey === 'original' || !audioPath
          ? buildStreamUrl(playingAudio, false)
          : `/api/theater/stream?path=${encodeURIComponent(audioPath)}`;
      audioRef.current.src = url;
      audioRef.current.currentTime = pos;
      if (wasPlaying) audioRef.current.play().catch(() => {});
      pushLog('info', `Switched voice track: ${presetKey}`, url);
    },
    [playingAudio, pushLog]
  );

  // Audiobook Studio metadata sync
  const refreshAudiobookStudio = useCallback(async () => {
    if (!playingAudio || !detectIsAudiobook(playingAudio)) {
      setAudiobookStudioData(null);
      setAudiobookChapterMeta(null);
      setAllBookSceneImages([]);
      return;
    }
    try {
      const params = new URLSearchParams();
      if (playingAudio.chapterKey) params.set('chapterKey', playingAudio.chapterKey);
      if (playingAudio.bookKey) params.set('bookKey', playingAudio.bookKey);
      const r = await fetch(`/api/theater/audiobooks/studio?${params.toString()}`);
      if (!r.ok) return;
      const d = await r.json();
      setAudiobookStudioData(d);
      const chapters = d.chapters || [];
      const curCh =
        chapters.find((c: any) => c.chapter_key === playingAudio.chapterKey) ||
        chapters[playingAudio.chapterIndex ?? queueIndex] ||
        null;
      setAudiobookChapterMeta(curCh);

      const allImgs: any[] = [];
      chapters.forEach((ch: any, ci: number) => {
        for (const img of ch.images || []) {
          if (img.url && !String(img.url).endsWith('.svg')) {
            allImgs.push({ ...img, chapterIndex: ci, chapterTitle: ch.chapter_title });
          }
        }
      });
      setAllBookSceneImages(allImgs);

      if (curCh?.syncedLyrics && Array.isArray(curCh.syncedLyrics) && curCh.syncedLyrics.length > 0) {
        const cleaned = curCh.syncedLyrics
          .map((l: any) => ({ timeSec: Number(l.timeSec ?? l.time ?? 0), text: String(l.text || '') }))
          .filter((l: SyncedLine) => l.text && !isFakeOrWikiTranscript(l.text));
        setSyncedLyrics(cleaned);
      }
    } catch {}
  }, [playingAudio, queueIndex]);

  useEffect(() => {
    void refreshAudiobookStudio();
  }, [refreshAudiobookStudio]);

  // Poll Audiobook Studio ONLY while expanded audiobook player is open
  useEffect(() => {
    if (!isExpandedOpen || !isAudiobook) return;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void refreshAudiobookStudio();
    }, 4000);
    return () => clearInterval(id);
  }, [isExpandedOpen, isAudiobook, refreshAudiobookStudio]);

  // Lyrics & Chords for music tracks
  const refreshLyrics = useCallback(
    async (forceTranscribe = false) => {
      if (!playingAudio || detectIsAudiobook(playingAudio)) return;
      setLyricsLoading(true);
      try {
        const params = new URLSearchParams();
        if (playingAudio.path) params.set('path', playingAudio.path);
        if (playingAudio.artist) params.set('artist', playingAudio.artist);
        if (playingAudio.title) params.set('title', playingAudio.title);
        if (playingAudio.album) params.set('album', playingAudio.album);
        if (forceTranscribe) params.set('action', 'transcribe');
        const r = await fetch(`/api/theater/music/lyrics?${params.toString()}`);
        if (r.ok) {
          const d = await r.json();
          if (Array.isArray(d.synced) && d.synced.length > 0) {
            setSyncedLyrics(d.synced.map((l: any) => ({ timeSec: Number(l.timeSec ?? l.time ?? 0), text: String(l.text || '') })));
          } else if (d.syncedLyrics) {
            setSyncedLyrics(parseLrcText(d.syncedLyrics));
          } else {
            setSyncedLyrics([]);
          }
          setPlainLyrics(d.plainLyrics || d.lyrics || '');
        }
      } catch {} finally {
        setLyricsLoading(false);
      }
    },
    [playingAudio]
  );

  useEffect(() => {
    if (!playingAudio || detectIsAudiobook(playingAudio)) return;
    setSyncedLyrics([]);
    setPlainLyrics('');
    setChordsData([]);
    void refreshLyrics(false);

    setChordsLoading(true);
    const params = new URLSearchParams({
      artist: playingAudio.artist || '',
      title: playingAudio.title || '',
    });
    fetch(`/api/theater/music/chords?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => {
        const arr = Array.isArray(d.chords) ? d.chords : [];
        setChordsData(arr.map((c: any) => ({ timeSec: Number(c.timeSec ?? c.time ?? 0), chord: String(c.chord || '') })));
      })
      .catch(() => setChordsData([]))
      .finally(() => setChordsLoading(false));
  }, [playingAudio?.id, refreshLyrics]);

  const saveCustomLyrics = useCallback(
    async (lrc: string): Promise<boolean> => {
      if (!playingAudio) return false;
      try {
        const r = await fetch('/api/theater/music/lyrics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: playingAudio.path,
            artist: playingAudio.artist,
            title: playingAudio.title,
            lrc,
          }),
        });
        if (!r.ok) throw new Error();
        const parsed = parseLrcText(lrc);
        setSyncedLyrics(parsed);
        setPlainLyrics(lrc);
        toast.success('Lyrics saved');
        return true;
      } catch {
        toast.error('Failed to save lyrics');
        return false;
      }
    },
    [playingAudio]
  );

  // Live session heartbeat using refs (never frozen at 0!)
  useEffect(() => {
    if (!playingAudio || !isPlaying) return;
    const sendBeat = () => {
      fetch('/api/theater/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: 'schedulearr-music-player',
          mediaTitle: playingAudio.bookTitle || playingAudio.title,
          mediaType: isAudiobook ? 'audiobook' : 'music',
          state: 'playing',
          currentTime: Math.floor(progressRef.current.currentTime),
          duration: Math.floor(progressRef.current.duration),
          posterUrl: playingAudio.posterUrl,
        }),
      }).catch(() => {});
    };
    sendBeat();
    const id = setInterval(sendBeat, 5000);
    return () => clearInterval(id);
  }, [playingAudio, isPlaying, isAudiobook]);

  const handleTriggerCast = useCallback(async () => {
    if (!playingAudio) return;
    const el = audioRef.current as any;
    const w = window as any;

    if (w.cast?.framework?.CastContext) {
      try {
        const castCtx = w.cast.framework.CastContext.getInstance();
        castCtx.setOptions({ receiverApplicationId: w.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID });
        await castCtx.requestSession();
        const session = castCtx.getCurrentSession();
        if (session) {
          let origin = window.location.origin;
          if (/localhost|127\.0\.0\.1/.test(origin)) {
            const selfRes = await fetch('/api/system/self').then((r) => (r.ok ? r.json() : null)).catch(() => null);
            if (selfRes?.lanUrl) origin = selfRes.lanUrl;
          }
          const mediaUrl = `${origin}${buildStreamUrl(playingAudio, true)}`;
          const mediaInfo = new w.chrome.cast.media.MediaInfo(mediaUrl, 'audio/mpeg');
          mediaInfo.metadata = new w.chrome.cast.media.MusicTrackMediaMetadata();
          mediaInfo.metadata.title = playingAudio.title;
          mediaInfo.metadata.artist = playingAudio.artist || '';
          const req = new w.chrome.cast.media.LoadRequest(mediaInfo);
          req.currentTime = progressRef.current.currentTime;
          await session.loadMedia(req);
          el?.pause();
          setIsCasting(true);
          setCastDeviceName(session.getCastDevice()?.friendlyName || 'Cast');
          toast.success('Casting started');
          return;
        }
      } catch {}
    }

    if (el?.remote?.prompt) {
      el.remote.prompt().catch(() => toast.info('No remote playback devices'));
    } else if (typeof el?.webkitShowPlaybackTargetPicker === 'function') {
      el.webkitShowPlaybackTargetPicker();
    } else {
      toast.info('Cast is not supported in this browser');
    }
  }, [playingAudio]);

  const value = useMemo<PlayerContextValue>(
    () => ({
      playingAudio,
      isPlaying,
      isBuffering,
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
      activeVoicePreset,
      activePersonas,
      audiobookSubtitlesEnabled,
      isCasting,
      castDeviceName,
      trackRatings,
      audiobookStudioData,
      audiobookChapterMeta,
      allBookSceneImages,
      syncedLyrics,
      plainLyrics,
      lyricsLoading,
      chordsData,
      chordsLoading,
      playlists,
      nerdLogs,
      audioError,
      audioRef,

      playTrack,
      playAlbum,
      togglePlayPause,
      nextTrack,
      prevTrack,
      seekTo,
      skipSeconds,
      setVolume,
      toggleMute,
      toggleShuffle: () => setIsShuffle((s) => !s),
      cycleRepeatMode: () => setRepeatMode((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
      setPlaybackSpeed,
      cyclePlaybackSpeed,
      setAnimationMode,
      addToQueue: (t) => {
        setQueue((prev) => [...prev, t]);
        toast.success(`Queued: ${t.title}`);
      },
      removeFromQueue: (idx) => setQueue((prev) => prev.filter((_, i) => i !== idx)),
      clearQueue: () => {
        if (playingAudio) {
          setQueue([playingAudio]);
          setQueueIndex(0);
        } else {
          setQueue([]);
        }
      },
      closePlayer,
      openExpandedPlayer: () => setIsExpandedOpen(true),
      closeExpandedPlayer: () => setIsExpandedOpen(false),
      setAudiobookSubtitlesEnabled,
      rateTrack: (key, stars) => {
        setTrackRatings((prev) => {
          const next = { ...prev, [key]: stars };
          try {
            window.localStorage.setItem('schedulearr_track_ratings', JSON.stringify(next));
          } catch {}
          return next;
        });
      },
      applyVoicePreset,
      toggleVoicePersona: (id) =>
        setActivePersonas((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])),
      switchProcessedVoice,
      refreshAudiobookStudio,
      refreshLyrics,
      saveCustomLyrics,
      refreshPlaylists,
      forceServerTranscode: () => {
        if (!playingAudio || !audioRef.current) return;
        const pos = audioRef.current.currentTime;
        const url = buildStreamUrl(playingAudio, true);
        audioRef.current.src = url;
        audioRef.current.currentTime = pos;
        audioRef.current.play().catch(() => {});
        pushLog('warn', 'Forced server transcode', url);
      },
      retryPlayback: () => {
        if (playingAudio) playTrack(playingAudio, queue, queueIndex);
      },
      clearNerdLogs: () => setNerdLogs([]),

      openArtistDetails: (name) => setArtistModalName(name || playingAudio?.artist || null),
      openAlbumDetails: (albumName, artistName, albumId) =>
        setAlbumModalInfo(
          albumName ? { albumName, artistName: artistName || playingAudio?.artist, albumId } : null
        ),
      openDiagnostics: () => setNerdModalOpen(true),
      openCastPicker: () => setCastModalOpen(true),
      openVoiceMenu: () => setVoiceModalOpen(true),
      openFixMatch: () => setFixMatchOpen(true),
      openLyricsEditor: () => setLyricsEditorOpen(true),
      openDownloadTrack: (track) => setDownloadModal({ open: true, track: track || playingAudio }),
      openDownloadAlbum: (albumTracks, albumName, artistName) =>
        setDownloadModal({ open: true, albumTracks, albumName, artistName }),
      openAudiobookSettings: () => setBookSettingsOpen(true),
      openAudiobookExport: () => setBookExportOpen(true),
      getAnalyserNode: () => dspRef.current?.analyser || null,
    }),
    [
      playingAudio, isPlaying, isBuffering, isAudiobook, queue, queueIndex, isShuffle, repeatMode,
      volume, isMuted, playbackSpeed, animationMode, isExpandedOpen, activeVoicePreset, activePersonas,
      audiobookSubtitlesEnabled, isCasting, castDeviceName, trackRatings, audiobookStudioData,
      audiobookChapterMeta, allBookSceneImages, syncedLyrics, plainLyrics, lyricsLoading, chordsData,
      chordsLoading, playlists, nerdLogs, audioError, playTrack, playAlbum, togglePlayPause, nextTrack,
      prevTrack, seekTo, skipSeconds, setVolume, toggleMute, setPlaybackSpeed, cyclePlaybackSpeed,
      setAnimationMode, closePlayer, setAudiobookSubtitlesEnabled, applyVoicePreset, switchProcessedVoice,
      refreshAudiobookStudio, refreshLyrics, saveCustomLyrics, refreshPlaylists, pushLog,
    ]
  );

  return (
    <PlayerContext.Provider value={value}>
      <PlayerProgressContext.Provider value={progress}>
        <audio
          ref={audioRef}
          preload="auto"
          crossOrigin="anonymous"
          onPlay={() => {
            setIsPlaying(true);
            setIsBuffering(false);
          }}
          onPause={() => setIsPlaying(false)}
          onWaiting={() => setIsBuffering(true)}
          onCanPlay={() => setIsBuffering(false)}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : (playingAudio?.durationMs ? playingAudio.durationMs / 1000 : 0);
            progressRef.current = { ...progressRef.current, duration: dur };
            setProgress(progressRef.current);

            // Auto-resume ONLY for long audio (> 10 minutes) or audiobooks
            if (playingAudio && (isAudiobook || dur > 600)) {
              const key = `schedulearr_pos_${playingAudio.id || playingAudio.path || playingAudio.title}`;
              try {
                const saved = Number(window.localStorage.getItem(key));
                if (Number.isFinite(saved) && saved > 10 && saved < dur - 15) {
                  el.currentTime = saved;
                }
              } catch {}
            }
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            const cur = el.currentTime || 0;
            const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : progressRef.current.duration;
            const buf = el.buffered.length > 0 ? el.buffered.end(el.buffered.length - 1) : 0;
            progressRef.current = { currentTime: cur, duration: dur, buffered: buf };
            setProgress(progressRef.current);

            if (playingAudio && (isAudiobook || dur > 600) && Date.now() - lastBookmarkSaveRef.current > 4000 && cur > 5) {
              lastBookmarkSaveRef.current = Date.now();
              try {
                window.localStorage.setItem(
                  `schedulearr_pos_${playingAudio.id || playingAudio.path || playingAudio.title}`,
                  String(Math.floor(cur))
                );
              } catch {}
            }
          }}
          onEnded={() => nextTrack()}
          onError={() => {
            if (!playingAudio) return;
            if (!fallbackAttemptedRef.current) {
              fallbackAttemptedRef.current = true;
              const retryUrl = buildStreamUrl(playingAudio, true);
              pushLog('warn', 'Audio error -> transcode fallback', retryUrl);
              if (audioRef.current) {
                audioRef.current.src = retryUrl;
                audioRef.current.play().catch(() => {});
              }
            } else {
              setAudioError('Playback failed');
              setIsPlaying(false);
              setIsBuffering(false);
              pushLog('error', 'Audio playback failed', audioRef.current?.currentSrc);
            }
          }}
        />

        {children}

        <MiniPlayerBar />
        <ExpandedPlayer />

        <PlayerArtistModal
          artistName={artistModalName}
          onClose={() => setArtistModalName(null)}
          onPlayTrack={playTrack}
          onPlayAlbum={playAlbum}
          onAddToQueue={value.addToQueue}
          onDownloadTrack={value.openDownloadTrack}
          onDownloadAlbum={value.openDownloadAlbum}
          onOpenAlbum={(alb, art, id) => {
            setArtistModalName(null);
            setAlbumModalInfo({ albumName: alb, artistName: art, albumId: id });
          }}
        />

        <PlayerAlbumModal
          albumInfo={albumModalInfo}
          onClose={() => setAlbumModalInfo(null)}
          onPlayTrack={playTrack}
          onPlayAlbum={playAlbum}
          onAddToQueue={value.addToQueue}
          onDownloadTrack={value.openDownloadTrack}
          onDownloadAlbum={value.openDownloadAlbum}
          onOpenArtist={(art) => {
            setAlbumModalInfo(null);
            setArtistModalName(art);
          }}
        />

        <PlayerFixMatchModal
          open={fixMatchOpen}
          track={playingAudio}
          onClose={() => setFixMatchOpen(false)}
          onApply={(patch) => setPlayingAudio((cur) => (cur ? { ...cur, ...patch } : cur))}
        />

        <PlayerLyricsEditorModal
          open={lyricsEditorOpen}
          track={playingAudio}
          initialLrc={plainLyrics}
          onClose={() => setLyricsEditorOpen(false)}
          onSave={saveCustomLyrics}
        />

        <PlayerCastModal
          open={castModalOpen}
          onClose={() => setCastModalOpen(false)}
          audioRef={audioRef}
          playingAudio={playingAudio}
          isCasting={isCasting}
          castDeviceName={castDeviceName}
          onTriggerCast={handleTriggerCast}
        />

        <PlayerVoiceModal
          open={voiceModalOpen}
          onClose={() => setVoiceModalOpen(false)}
          activePreset={activeVoicePreset}
          processedVoices={audiobookChapterMeta?.processed_voices}
          onSelectPreset={applyVoicePreset}
          onSwitchProcessed={switchProcessedVoice}
        />

        <PlayerNerdLogsModal
          open={nerdModalOpen}
          onClose={() => setNerdModalOpen(false)}
          playingAudio={playingAudio}
          audioRef={audioRef}
          logs={nerdLogs}
          audioError={audioError}
          onForceTranscode={value.forceServerTranscode}
          onRetry={value.retryPlayback}
          onClear={value.clearNerdLogs}
        />

        <MusicDownloadDialog
          open={downloadModal.open}
          track={downloadModal.track}
          albumTracks={downloadModal.albumTracks}
          albumName={downloadModal.albumName}
          artistName={downloadModal.artistName}
          onClose={() => setDownloadModal({ open: false })}
        />

        {playingAudio && (
          <>
            <AudiobookSettingsDialog
              open={bookSettingsOpen}
              onClose={() => setBookSettingsOpen(false)}
              bookKey={playingAudio.bookKey || playingAudio.id}
              bookTitle={playingAudio.bookTitle || playingAudio.title}
              selectedStyles={[activeVoicePreset]}
              onToggleStyle={(id) => applyVoicePreset(id)}
              selectedPersons={activePersonas}
              onTogglePerson={value.toggleVoicePersona}
            />
            <AudiobookExportDialog
              open={bookExportOpen}
              onClose={() => setBookExportOpen(false)}
              bookKey={playingAudio.bookKey || playingAudio.id}
              bookTitle={playingAudio.bookTitle || playingAudio.title}
            />
          </>
        )}
      </PlayerProgressContext.Provider>
    </PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used within PlayerProvider');
  return ctx;
}

export function usePlayerProgress(): PlayerProgressValue {
  return useContext(PlayerProgressContext);
}
