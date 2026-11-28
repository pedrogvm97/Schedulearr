'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import { toast } from 'sonner';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Maximize2,
  Minimize2,
  X,
  Subtitles,
  ListVideo,
  Cast,
  ExternalLink,
  Activity,
  SlidersHorizontal,
  Search,
  Sparkles,
  Copy,
  Download,
  RefreshCw,
  AlertTriangle,
  Check,
  Trash2,
  HardDriveDownload,
  Gauge,
} from 'lucide-react';
import {
  IconButton,
  TextButton,
  Modal,
  Select,
  SearchBar,
  Badge,
  ProgressBar,
  MediaThumb,
} from '@/ui/primitives';
import { cn, copyToClipboard, formatClock, formatBytes } from '@/ui/utils/format';
import {
  getStoredSubtitleAppearance,
  subtitleAppearanceClasses,
  type SubtitleAppearance,
} from '@/ui/utils/subtitles';

export type VideoStreamMode = 'transcode' | 'direct' | 'universal';
export type VideoQualityPreset = 'auto' | '1080p-high' | '720p' | '480p';

interface SubtitleTrackItem {
  id: string;
  title: string;
  language: string;
  source: string;
  vttUrl: string;
  remoteUrl?: string;
}

interface NerdLog {
  id: string;
  time: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

interface LiveMetrics {
  currentTime: number;
  duration: number;
  bufferedAhead: number;
  resolution: string;
  droppedFrames: number;
  totalFrames: number;
  readyState: number;
  networkState: number;
  playbackRate: number;
}

const SESSION_ID = 'schedulearr-theater-video';
const SPEED_OPTIONS = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

const ONLINE_SUB_LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'pt', label: 'Portuguese' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'it', label: 'Italian' },
  { value: 'nl', label: 'Dutch' },
  { value: 'pl', label: 'Polish' },
  { value: 'ru', label: 'Russian' },
  { value: 'ja', label: 'Japanese' },
  { value: 'ko', label: 'Korean' },
  { value: 'zh', label: 'Chinese' },
  { value: 'ar', label: 'Arabic' },
  { value: 'sv', label: 'Swedish' },
  { value: 'all', label: 'All' },
];

const WHISPER_LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'pt', label: 'Portuguese' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'it', label: 'Italian' },
  { value: 'nl', label: 'Dutch' },
  { value: 'ja', label: 'Japanese' },
  { value: 'ko', label: 'Korean' },
  { value: 'zh', label: 'Chinese' },
];

const CODEC_COMPAT_CHECKS: Array<{ label: string; mime: string }> = [
  { label: 'H.264 (AVC)', mime: 'video/mp4; codecs="avc1.42E01E, mp4a.40.2"' },
  { label: 'H.265 (HEVC)', mime: 'video/mp4; codecs="hev1.1.6.L93.B0"' },
  { label: 'VP9', mime: 'video/webm; codecs="vp9"' },
  { label: 'AV1', mime: 'video/mp4; codecs="av01.0.04M.08"' },
  { label: 'MKV', mime: 'video/x-matroska' },
  { label: 'AAC', mime: 'audio/mp4; codecs="mp4a.40.2"' },
  { label: 'Opus', mime: 'audio/ogg; codecs="opus"' },
  { label: 'AC-3', mime: 'audio/mp4; codecs="ac-3"' },
];

function extractStreamParams(video: any): {
  baseUrl: string;
  isInternalStream: boolean;
  isHls: boolean;
  plexPart: string;
  instanceId: string;
  videoPath: string;
} {
  const rawUrl: string =
    video?.streamUrl ||
    (video?.path ? `/api/theater/stream?path=${encodeURIComponent(video.path)}` : '');
  const lower = rawUrl.toLowerCase();
  const isHls = Boolean(video?.isHls || lower.includes('.m3u8') || lower.endsWith('.ts'));
  const isInternalStream = rawUrl.startsWith('/api/theater/stream');

  let plexPart = video?.plexPart || '';
  let instanceId = video?.instanceId || '';
  let videoPath = video?.path || '';

  if (isInternalStream && typeof window !== 'undefined') {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      plexPart = plexPart || parsed.searchParams.get('plexPart') || '';
      instanceId = instanceId || parsed.searchParams.get('instanceId') || '';
      videoPath = videoPath || parsed.searchParams.get('path') || parsed.searchParams.get('localPath') || '';
    } catch {}
  }

  return { baseUrl: rawUrl, isInternalStream, isHls, plexPart, instanceId, videoPath };
}

function buildStreamUrlForMode(
  video: any,
  mode: VideoStreamMode,
  quality: VideoQualityPreset,
  seekOffsetSec: number
): string {
  const { baseUrl, isInternalStream, isHls } = extractStreamParams(video);
  if (!baseUrl) return '';
  if (!isInternalStream || isHls) return baseUrl;

  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    const url = new URL(baseUrl, origin);
    url.searchParams.delete('transcode');
    url.searchParams.delete('quality');
    url.searchParams.delete('ss');

    if (mode === 'transcode') {
      url.searchParams.set('transcode', 'audio');
      if (seekOffsetSec > 0) url.searchParams.set('ss', String(Math.floor(seekOffsetSec)));
    } else if (mode === 'universal') {
      url.searchParams.set('transcode', 'universal');
      url.searchParams.set('quality', quality);
      if (seekOffsetSec > 0) url.searchParams.set('ss', String(Math.floor(seekOffsetSec)));
    }
    return `${url.pathname}${url.search}`;
  } catch {
    return baseUrl;
  }
}

export function VideoPlayerOverlay({
  video,
  episodes,
  onClose,
  onSelectEpisode,
}: {
  video: any;
  episodes?: any[];
  onClose: () => void;
  onSelectEpisode?: (ep: any) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stallTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDirectSeekRef = useRef<number | null>(null);
  const baseCueTimesRef = useRef<WeakMap<TextTrackCue, { start: number; end: number }>>(new WeakMap());
  const timeRef = useRef<{ current: number; duration: number }>({ current: 0, duration: 0 });
  const closedSessionRef = useRef(false);

  // Persisted Stream Mode & Quality
  const [streamMode, setStreamModeState] = useState<VideoStreamMode>(() => {
    if (typeof window === 'undefined') return 'transcode';
    const saved = window.localStorage.getItem('schedulearr_video_mode');
    if (saved === 'direct' || saved === 'universal' || saved === 'transcode') return saved;
    return 'transcode';
  });

  const [videoQuality, setVideoQualityState] = useState<VideoQualityPreset>(() => {
    if (typeof window === 'undefined') return 'auto';
    const saved = window.localStorage.getItem('schedulearr_video_quality');
    if (saved === 'auto' || saved === '1080p-high' || saved === '720p' || saved === '480p') return saved;
    return 'auto';
  });

  // Playback state
  const [isMinimized, setIsMinimized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(() =>
    video?.durationMs ? video.durationMs / 1000 : video?.durationSec || 0
  );
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(0.95);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [seekOffsetSec, setSeekOffsetSec] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Error & Stall recovery
  const [stalled, setStalled] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // Controls visibility
  const [controlsVisible, setControlsVisible] = useState(true);

  // Drawers & Modals
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [showSubDrawer, setShowSubDrawer] = useState(false);
  const [showOnlineSubModal, setShowOnlineSubModal] = useState(false);
  const [showEpisodesDrawer, setShowEpisodesDrawer] = useState(false);
  const [showVlcModal, setShowVlcModal] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);

  // Subtitles state
  const [localSubs, setLocalSubs] = useState<SubtitleTrackItem[]>([]);
  const [onlineSubs, setOnlineSubs] = useState<SubtitleTrackItem[]>([]);
  const [activeSub, setActiveSub] = useState<SubtitleTrackItem | null>(null);
  const [subOffset, setSubOffset] = useState(0);
  const [activeCueLines, setActiveCueLines] = useState<string[]>([]);
  const [subAppearance, setSubAppearance] = useState<SubtitleAppearance>(() =>
    getStoredSubtitleAppearance()
  );
  const [subSearchQuery, setSubSearchQuery] = useState(() => video?.title || video?.name || '');
  const [subSearchLang, setSubSearchLang] = useState('en');
  const [subSearching, setSubSearching] = useState(false);
  const [whisperLang, setWhisperLang] = useState('en');
  const [whisperBusy, setWhisperBusy] = useState(false);

  // Cast & LAN IP state
  const [lanOrigin, setLanOrigin] = useState('');
  const [isCasting, setIsCasting] = useState(false);

  // Diagnostics & Nerd Logs
  const [diagnostics, setDiagnostics] = useState<any>(null);
  const [nerdLogs, setNerdLogs] = useState<NerdLog[]>([]);
  const [liveMetrics, setLiveMetrics] = useState<LiveMetrics>({
    currentTime: 0,
    duration: 0,
    bufferedAhead: 0,
    resolution: '—',
    droppedFrames: 0,
    totalFrames: 0,
    readyState: 0,
    networkState: 0,
    playbackRate: 1,
  });

  const pushLog = useCallback((level: NerdLog['level'], message: string) => {
    setNerdLogs((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: new Date().toLocaleTimeString(),
        level,
        message,
      },
      ...prev.slice(0, 99),
    ]);
  }, []);

  const streamMeta = useMemo(() => extractStreamParams(video), [video]);
  const effectiveStreamUrl = useMemo(
    () => buildStreamUrlForMode(video, streamMode, videoQuality, seekOffsetSec),
    [video, streamMode, videoQuality, seekOffsetSec]
  );

  // Episode navigation helpers
  const episodeIndex = useMemo(() => {
    if (!episodes || episodes.length === 0 || !video) return -1;
    return episodes.findIndex(
      (ep) =>
        (ep.id && ep.id === video.id) ||
        (ep.streamUrl && ep.streamUrl === video.streamUrl) ||
        (ep.path && ep.path === video.path)
    );
  }, [episodes, video]);

  const prevEpisode = episodeIndex > 0 && episodes ? episodes[episodeIndex - 1] : null;
  const nextEpisode =
    episodeIndex >= 0 && episodes && episodeIndex < episodes.length - 1
      ? episodes[episodeIndex + 1]
      : null;

  // Reset per-video state when switching episode / video
  useEffect(() => {
    setSeekOffsetSec(0);
    setCurrentTime(0);
    setBufferedEnd(0);
    setDuration(video?.durationMs ? video.durationMs / 1000 : video?.durationSec || 0);
    setStalled(false);
    setPlaybackError(null);
    setActiveSub(null);
    setActiveCueLines([]);
    setSubOffset(0);
    setSubSearchQuery(video?.seriesTitle ? `${video.seriesTitle} ${video.title || ''}`.trim() : video?.title || video?.name || '');
    pendingDirectSeekRef.current = null;
  }, [video?.id, video?.streamUrl, video?.path]);

  // Persist mode / quality helpers (state ONLY — no direct video.src write!)
  const changeStreamMode = useCallback(
    (nextMode: VideoStreamMode) => {
      const currentPos = Math.floor(timeRef.current.current || 0);
      setStreamModeState(nextMode);
      try {
        window.localStorage.setItem('schedulearr_video_mode', nextMode);
      } catch {}
      setStalled(false);
      setPlaybackError(null);
      if (nextMode === 'direct') {
        pendingDirectSeekRef.current = currentPos > 2 ? currentPos : null;
        setSeekOffsetSec(0);
      } else {
        pendingDirectSeekRef.current = null;
        setSeekOffsetSec(currentPos > 2 ? currentPos : 0);
      }
      pushLog('info', `Stream mode -> ${nextMode}`);
    },
    [pushLog]
  );

  const changeVideoQuality = useCallback(
    (nextQuality: VideoQualityPreset) => {
      const currentPos = Math.floor(timeRef.current.current || 0);
      setVideoQualityState(nextQuality);
      try {
        window.localStorage.setItem('schedulearr_video_quality', nextQuality);
      } catch {}
      setStalled(false);
      setPlaybackError(null);
      if (streamMode === 'universal') {
        setSeekOffsetSec(currentPos > 2 ? currentPos : 0);
      }
      pushLog('info', `Quality -> ${nextQuality}`);
    },
    [streamMode, pushLog]
  );

  // Listen to subtitle appearance setting changes
  useEffect(() => {
    const sync = () => setSubAppearance(getStoredSubtitleAppearance());
    window.addEventListener('schedulearr-subtitles-changed', sync);
    return () => window.removeEventListener('schedulearr-subtitles-changed', sync);
  }, []);

  // Resolve LAN Origin for Cast & VLC
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const origin = window.location.origin;
    setLanOrigin(origin);
    if (/localhost|127\.0\.0\.1/.test(origin)) {
      fetch('/api/system/self')
        .then((r) => (r.ok ? r.json() : ({} as any)))
        .then((d) => {
          if (d?.lanIp) {
            const port = window.location.port ? `:${window.location.port}` : '';
            setLanOrigin(`${window.location.protocol}//${d.lanIp}${port}`);
          }
        })
        .catch(() => {});
    }
  }, []);

  // End session cleanly (called on Close AND on unmount)
  const endSession = useCallback(() => {
    if (closedSessionRef.current) return;
    closedSessionRef.current = true;
    fetch(`/api/theater/session?sessionId=${encodeURIComponent(SESSION_ID)}`, {
      method: 'DELETE',
      keepalive: true,
    }).catch(() => {});
  }, []);

  useEffect(() => {
    closedSessionRef.current = false;
    return () => {
      endSession();
    };
  }, [endSession]);

  const handleClose = useCallback(() => {
    if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    const el = videoRef.current;
    if (el) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    endSession();
    onClose();
  }, [endSession, onClose]);

  // SINGLE Source Effect (Fixes double-stream fetch!)
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !effectiveStreamUrl) return;

    setIsBuffering(true);
    setStalled(false);
    setPlaybackError(null);

    if (stallTimerRef.current) {
      clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    pushLog('info', `Load [${streamMode}/${videoQuality}]: ${effectiveStreamUrl}`);

    const startWatchdog = () => {
      if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
      stallTimerRef.current = setTimeout(() => {
        const v = videoRef.current;
        if (v && !v.ended && (v.readyState < 3 || (v.currentTime === 0 && v.paused))) {
          setStalled(true);
          setIsBuffering(false);
          pushLog('warn', '4.5s stall watchdog triggered');
        }
      }, 4500);
    };

    if (streamMeta.isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 30,
      });
      hlsRef.current = hls;
      hls.loadSource(effectiveStreamUrl);
      hls.attachMedia(el);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        el.play().catch(() => {});
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          pushLog('error', `HLS fatal: ${data.type} (${data.details})`);
          setPlaybackError(`Stream error (${data.details || data.type})`);
          setIsBuffering(false);
        }
      });
      startWatchdog();
    } else {
      el.src = effectiveStreamUrl;
      el.load();
      el.play().catch(() => {});
      startWatchdog();
    }

    return () => {
      if (stallTimerRef.current) {
        clearTimeout(stallTimerRef.current);
        stallTimerRef.current = null;
      }
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [effectiveStreamUrl, reloadNonce, streamMeta.isHls, streamMode, videoQuality, pushLog]);

  // Apply volume, mute, playbackRate reactively
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = isMuted ? 0 : volume;
    el.muted = isMuted;
  }, [volume, isMuted]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.playbackRate = playbackSpeed;
  }, [playbackSpeed]);

  // Auto-load local subtitles for video
  useEffect(() => {
    if (!streamMeta.videoPath) {
      setLocalSubs([]);
      return;
    }
    const controller = new AbortController();
    fetch(
      `/api/theater/subtitles?videoPath=${encodeURIComponent(streamMeta.videoPath)}&lang=all`,
      { signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => {
        const list: SubtitleTrackItem[] = Array.isArray(d?.local) ? d.local : [];
        setLocalSubs(list);
      })
      .catch(() => setLocalSubs([]));
    return () => controller.abort();
  }, [streamMeta.videoPath]);

  // Fetch file diagnostics once per video
  useEffect(() => {
    const params = new URLSearchParams();
    if (streamMeta.videoPath) params.set('videoPath', streamMeta.videoPath);
    if (streamMeta.plexPart) params.set('plexPart', streamMeta.plexPart);
    if (streamMeta.instanceId) params.set('instanceId', streamMeta.instanceId);
    if (!params.toString()) return;

    fetch(`/api/theater/diagnostics?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => setDiagnostics(d || null))
      .catch(() => setDiagnostics(null));
  }, [streamMeta.videoPath, streamMeta.plexPart, streamMeta.instanceId]);

  // Poll live playback metrics ONLY while Stats for Nerds modal is open
  useEffect(() => {
    if (!showStatsModal) return;
    const sample = () => {
      const el = videoRef.current;
      if (!el) return;
      let bufAhead = 0;
      try {
        for (let i = 0; i < el.buffered.length; i++) {
          if (el.buffered.start(i) <= el.currentTime && el.buffered.end(i) >= el.currentTime) {
            bufAhead = Math.max(0, el.buffered.end(i) - el.currentTime);
          }
        }
      } catch {}
      const qual = typeof el.getVideoPlaybackQuality === 'function' ? el.getVideoPlaybackQuality() : null;
      setLiveMetrics({
        currentTime: seekOffsetSec + (el.currentTime || 0),
        duration: timeRef.current.duration,
        bufferedAhead: bufAhead,
        resolution: el.videoWidth > 0 ? `${el.videoWidth} × ${el.videoHeight}` : '—',
        droppedFrames: qual?.droppedVideoFrames ?? 0,
        totalFrames: qual?.totalVideoFrames ?? 0,
        readyState: el.readyState,
        networkState: el.networkState,
        playbackRate: el.playbackRate,
      });
    };
    sample();
    const id = setInterval(sample, 1000);
    return () => clearInterval(id);
  }, [showStatsModal, seekOffsetSec]);

  // Session heartbeat every 5s ONLY while playing
  useEffect(() => {
    if (!isPlaying || !video) return;
    const sendBeat = () => {
      const cur = timeRef.current.current;
      const dur = timeRef.current.duration;
      fetch('/api/theater/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: SESSION_ID,
          mediaId: video.id || video.path || video.title,
          title: video.seriesTitle
            ? `${video.seriesTitle} — ${video.title}`
            : video.title || video.name || 'Video',
          mediaType: video.seriesTitle || episodes?.length ? 'episode' : 'movie',
          poster: video.posterUrl,
          deviceName: 'Web Video Player',
          platform: 'Web',
          state: 'playing',
          progressPercent: dur > 0 ? Math.min(100, Math.round((cur / dur) * 100)) : 0,
          viewOffsetMs: Math.floor(cur * 1000),
          durationMs: Math.floor(dur * 1000),
          transcodeDecision:
            streamMode === 'direct'
              ? 'Direct Play'
              : streamMode === 'transcode'
              ? 'Direct Video + AAC'
              : `Transcode H.264 (${videoQuality})`,
        }),
      }).catch(() => {});
    };
    sendBeat();
    const id = setInterval(sendBeat, 5000);
    return () => clearInterval(id);
  }, [isPlaying, video, episodes?.length, streamMode, videoQuality]);

  // Fullscreen sync
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Subtitle Cue Shifting & Active Cue Extraction
  const applyCueOffset = useCallback(() => {
    const el = videoRef.current;
    if (!el || !el.textTracks || el.textTracks.length === 0) return;
    const track = el.textTracks[0];
    if (!track) return;
    track.mode = 'hidden';
    const cues = track.cues;
    if (!cues) return;

    for (let i = 0; i < cues.length; i++) {
      const cue = cues[i];
      let base = baseCueTimesRef.current.get(cue);
      if (!base) {
        base = { start: cue.startTime, end: cue.endTime };
        baseCueTimesRef.current.set(cue, base);
      }
      const nextStart = Math.max(0, base.start + subOffset - seekOffsetSec);
      const nextEnd = Math.max(nextStart + 0.05, base.end + subOffset - seekOffsetSec);
      try {
        cue.startTime = nextStart;
        cue.endTime = nextEnd;
      } catch {}
    }

    const active = track.activeCues;
    if (active && active.length > 0) {
      const lines: string[] = [];
      for (let i = 0; i < active.length; i++) {
        const text = (active[i] as any)?.text;
        if (text) lines.push(String(text).replace(/<[^>]+>/g, ''));
      }
      setActiveCueLines(lines);
    } else {
      setActiveCueLines([]);
    }
  }, [subOffset, seekOffsetSec]);

  useEffect(() => {
    if (!activeSub) {
      setActiveCueLines([]);
      return;
    }
    const el = videoRef.current;
    if (!el) return;

    const bindTrack = () => {
      const track = el.textTracks?.[0];
      if (!track) return;
      track.mode = 'hidden';
      applyCueOffset();

      const onCueChange = () => {
        const active = track.activeCues;
        if (active && active.length > 0) {
          const lines: string[] = [];
          for (let i = 0; i < active.length; i++) {
            const text = (active[i] as any)?.text;
            if (text) lines.push(String(text).replace(/<[^>]+>/g, ''));
          }
          setActiveCueLines(lines);
        } else {
          setActiveCueLines([]);
        }
      };
      track.addEventListener('cuechange', onCueChange);
      return () => track.removeEventListener('cuechange', onCueChange);
    };

    const cleanup = bindTrack();
    const retry = setTimeout(applyCueOffset, 350);
    return () => {
      cleanup?.();
      clearTimeout(retry);
    };
  }, [activeSub, applyCueOffset]);

  // Controls auto-hide (3.5s mouse idle while playing)
  const bumpControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    const anyPanelOpen =
      showModeMenu ||
      showSubDrawer ||
      showOnlineSubModal ||
      showEpisodesDrawer ||
      showVlcModal ||
      showStatsModal ||
      stalled ||
      Boolean(playbackError);
    if (isPlaying && !anyPanelOpen && !isMinimized) {
      hideTimerRef.current = setTimeout(() => {
        setControlsVisible(false);
      }, 3500);
    }
  }, [
    isPlaying,
    isMinimized,
    showModeMenu,
    showSubDrawer,
    showOnlineSubModal,
    showEpisodesDrawer,
    showVlcModal,
    showStatsModal,
    stalled,
    playbackError,
  ]);

  useEffect(() => {
    bumpControls();
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [bumpControls]);

  // Playback Controls
  const togglePlayPause = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, []);

  const seekTo = useCallback(
    (targetSec: number) => {
      const el = videoRef.current;
      if (!el) return;
      const maxDur = timeRef.current.duration || (Number.isFinite(el.duration) ? el.duration : targetSec);
      const clamped = Math.max(0, maxDur > 0 ? Math.min(maxDur, targetSec) : targetSec);

      if (streamMode === 'direct' || streamMeta.isHls) {
        el.currentTime = clamped;
        setCurrentTime(clamped);
        timeRef.current.current = clamped;
        return;
      }

      // Check if target is already within current seekable window
      const localTarget = clamped - seekOffsetSec;
      let canNativeSeek = false;
      try {
        for (let i = 0; i < el.seekable.length; i++) {
          if (localTarget >= el.seekable.start(i) && localTarget <= el.seekable.end(i)) {
            canNativeSeek = true;
            break;
          }
        }
      } catch {}

      if (canNativeSeek && localTarget >= 0) {
        el.currentTime = localTarget;
        setCurrentTime(clamped);
        timeRef.current.current = clamped;
      } else {
        setSeekOffsetSec(Math.floor(clamped));
        setCurrentTime(clamped);
        timeRef.current.current = clamped;
      }
    },
    [streamMode, streamMeta.isHls, seekOffsetSec]
  );

  const skipBy = useCallback(
    (delta: number) => {
      seekTo((timeRef.current.current || 0) + delta);
    },
    [seekTo]
  );

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (containerRef.current?.requestFullscreen) {
      setIsMinimized(false);
      containerRef.current.requestFullscreen().catch(() => {});
    }
  }, []);

  const cycleSpeed = useCallback(() => {
    const idx = SPEED_OPTIONS.indexOf(playbackSpeed);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackSpeed(next);
  }, [playbackSpeed]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (isMinimized) return;

      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlayPause();
        bumpControls();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        skipBy(-10);
        bumpControls();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        skipBy(10);
        bumpControls();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setIsMuted((m) => !m);
        bumpControls();
      } else if (e.key === 'Escape') {
        if (showOnlineSubModal) setShowOnlineSubModal(false);
        else if (showVlcModal) setShowVlcModal(false);
        else if (showStatsModal) setShowStatsModal(false);
        else if (showSubDrawer) setShowSubDrawer(false);
        else if (showEpisodesDrawer) setShowEpisodesDrawer(false);
        else if (showModeMenu) setShowModeMenu(false);
        else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isMinimized,
    togglePlayPause,
    skipBy,
    toggleFullscreen,
    bumpControls,
    showOnlineSubModal,
    showVlcModal,
    showStatsModal,
    showSubDrawer,
    showEpisodesDrawer,
    showModeMenu,
    handleClose,
  ]);

  // 4-Tier Cast Implementation
  const handleCast = useCallback(async () => {
    const el = videoRef.current as any;
    const w = window as any;

    let resolvedOrigin = lanOrigin || window.location.origin;
    if (/localhost|127\.0\.0\.1/.test(resolvedOrigin)) {
      try {
        const selfRes = await fetch('/api/system/self').then((r) => (r.ok ? r.json() : ({} as any)));
        if (selfRes?.lanIp) {
          const port = window.location.port ? `:${window.location.port}` : '';
          resolvedOrigin = `${window.location.protocol}//${selfRes.lanIp}${port}`;
          setLanOrigin(resolvedOrigin);
        }
      } catch {}
    }

    const castStreamUrl = `${resolvedOrigin}${buildStreamUrlForMode(video, 'universal', '1080p-high', 0)}`;

    // Tier 1: Google Cast SDK
    if (w.cast?.framework?.CastContext && w.chrome?.cast?.media) {
      try {
        const ctx = w.cast.framework.CastContext.getInstance();
        ctx.setOptions({
          receiverApplicationId: w.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
        });
        await ctx.requestSession();
        const session = ctx.getCurrentSession();
        if (session) {
          const mediaInfo = new w.chrome.cast.media.MediaInfo(castStreamUrl, 'video/mp4');
          mediaInfo.metadata = new w.chrome.cast.media.MovieMediaMetadata();
          mediaInfo.metadata.title = video?.title || 'Video';
          if (video?.posterUrl) {
            const posterAbs = video.posterUrl.startsWith('http')
              ? video.posterUrl
              : `${resolvedOrigin}${video.posterUrl}`;
            mediaInfo.metadata.images = [new w.chrome.cast.Image(posterAbs)];
          }
          if (activeSub?.vttUrl) {
            const track = new w.chrome.cast.media.Track(1, w.chrome.cast.media.TrackType.TEXT);
            track.trackContentId = `${resolvedOrigin}${activeSub.vttUrl}`;
            track.trackContentType = 'text/vtt';
            track.subtype = w.chrome.cast.media.TextTrackType.SUBTITLES;
            track.name = activeSub.language || 'Subtitles';
            mediaInfo.tracks = [track];
          }
          const req = new w.chrome.cast.media.LoadRequest(mediaInfo);
          req.currentTime = timeRef.current.current;
          if (activeSub?.vttUrl) req.activeTrackIds = [1];
          await session.loadMedia(req);
          el?.pause();
          setIsCasting(true);
          toast.success(`Casting to ${session.getCastDevice()?.friendlyName || 'TV'}`);
          pushLog('info', `Google Cast started -> ${castStreamUrl}`);
          return;
        }
      } catch (e: any) {
        pushLog('warn', `Google Cast cancelled: ${e?.message || e}`);
      }
    }

    // Tier 2: W3C Remote Playback API
    if (el?.remote?.prompt) {
      try {
        await el.remote.prompt();
        setIsCasting(true);
        pushLog('info', 'Remote Playback prompt opened');
        return;
      } catch {}
    }

    // Tier 3: Safari AirPlay
    if (typeof el?.webkitShowPlaybackTargetPicker === 'function') {
      el.webkitShowPlaybackTargetPicker();
      pushLog('info', 'AirPlay target picker opened');
      return;
    }

    // Tier 4: Presentation API
    if (typeof w.PresentationRequest === 'function') {
      try {
        const req = new w.PresentationRequest([castStreamUrl]);
        await req.start();
        setIsCasting(true);
        pushLog('info', 'Presentation API cast started');
        return;
      } catch {}
    }

    toast.info('No Cast receiver available — try VLC');
  }, [lanOrigin, video, activeSub, pushLog]);

  // Online Subtitle Search
  const handleSearchOnlineSubs = useCallback(async () => {
    const q = subSearchQuery.trim();
    if (!q) return;
    setSubSearching(true);
    try {
      const res = await fetch(
        `/api/theater/subtitles?query=${encodeURIComponent(q)}&lang=${encodeURIComponent(subSearchLang)}`
      );
      const data = await res.json().catch(() => ({} as any));
      setOnlineSubs(Array.isArray(data?.online) ? data.online : []);
      if (!data?.online?.length) toast.info('No subtitles found');
    } catch {
      setOnlineSubs([]);
      toast.error('Subtitle search failed');
    } finally {
      setSubSearching(false);
    }
  }, [subSearchQuery, subSearchLang]);

  // Whisper CPU Auto-Transcribe
  const handleWhisperTranscribe = useCallback(async () => {
    if (!streamMeta.videoPath) {
      toast.warning('Local file required for Whisper');
      return;
    }
    setWhisperBusy(true);
    toast.info('Whisper transcribing...');
    try {
      const res = await fetch('/api/theater/subtitles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'auto_transcribe',
          videoPath: streamMeta.videoPath,
          targetLang: whisperLang,
        }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || !data?.subtitle) {
        throw new Error(data?.error || 'Transcription failed');
      }
      const created: SubtitleTrackItem = data.subtitle;
      setLocalSubs((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      setActiveSub(created);
      setSubOffset(0);
      toast.success('Subtitles ready');
    } catch (e: any) {
      toast.error(e?.message || 'Whisper failed');
    } finally {
      setWhisperBusy(false);
    }
  }, [streamMeta.videoPath, whisperLang]);

  // Save remote subtitle alongside video
  const handleSaveOnlineSub = useCallback(
    async (sub: SubtitleTrackItem) => {
      if (!streamMeta.videoPath) return;
      try {
        const parsed = new URL(sub.vttUrl, window.location.origin);
        const remoteSubUrl = parsed.searchParams.get('remoteSubUrl') || sub.remoteUrl || '';
        const res = await fetch('/api/theater/subtitles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'save_to_media',
            videoPath: streamMeta.videoPath,
            remoteSubUrl,
            langCode: subSearchLang === 'all' ? 'en' : subSearchLang,
          }),
        });
        const data = await res.json().catch(() => ({} as any));
        if (data?.success) toast.success('Subtitle saved');
        else toast.error(data?.error || 'Save failed');
      } catch {
        toast.error('Save failed');
      }
    },
    [streamMeta.videoPath, subSearchLang]
  );

  // VLC URLs
  const vlcLinks = useMemo(() => {
    const origin = lanOrigin || (typeof window !== 'undefined' ? window.location.origin : '');
    const directRel = buildStreamUrlForMode(video, 'direct', 'auto', 0);
    const transRel = buildStreamUrlForMode(video, 'transcode', 'auto', 0);
    const directAbs = directRel.startsWith('http') ? directRel : `${origin}${directRel}`;
    const transAbs = transRel.startsWith('http') ? transRel : `${origin}${transRel}`;

    const m3uParams = new URLSearchParams({
      m3u: 'true',
      origin,
      title: video?.title || video?.name || 'Video',
      transcode: streamMode === 'direct' ? 'direct' : 'audio',
    });
    if (streamMeta.plexPart) {
      m3uParams.set('plexPart', streamMeta.plexPart);
      if (streamMeta.instanceId) m3uParams.set('instanceId', streamMeta.instanceId);
    } else if (streamMeta.videoPath) {
      m3uParams.set('path', streamMeta.videoPath);
    }
    const m3uUrl = `/api/theater/stream?${m3uParams.toString()}`;
    return { directAbs, transAbs, m3uUrl };
  }, [lanOrigin, video, streamMode, streamMeta]);

  // Browser codec compatibility matrix
  const compatMatrix = useMemo(() => {
    if (typeof document === 'undefined') return [];
    const probe = document.createElement('video');
    return CODEC_COMPAT_CHECKS.map((item) => {
      const support = probe.canPlayType(item.mime);
      return {
        ...item,
        support: support === 'probably' ? 'Yes' : support === 'maybe' ? 'Maybe' : 'No',
        tone: (support === 'probably' ? 'ok' : support === 'maybe' ? 'warn' : 'danger') as
          | 'ok'
          | 'warn'
          | 'danger',
      };
    });
  }, []);

  const handleCopyDebugReport = useCallback(async () => {
    const report = {
      title: video?.title,
      streamMode,
      videoQuality,
      effectiveStreamUrl,
      liveMetrics,
      diagnostics,
      compatMatrix,
      recentLogs: nerdLogs.slice(0, 30),
    };
    if (await copyToClipboard(JSON.stringify(report, null, 2))) {
      toast.success('Report copied');
    }
  }, [video?.title, streamMode, videoQuality, effectiveStreamUrl, liveMetrics, diagnostics, compatMatrix, nerdLogs]);

  const displayTitle = video?.title || video?.name || 'Video';
  const epTag =
    video?.seasonNumber !== undefined && video?.episodeNumber !== undefined
      ? `S${String(video.seasonNumber).padStart(2, '0')}E${String(video.episodeNumber).padStart(2, '0')}`
      : null;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;
  const subCls = subtitleAppearanceClasses(subAppearance);

  return (
    <>
      <div
        ref={containerRef}
        onMouseMove={bumpControls}
        onTouchStart={bumpControls}
        className={cn(
          'fixed z-[260] bg-[#0b0d10] select-none transition-all duration-200',
          isMinimized
            ? 'bottom-20 sm:bottom-5 right-3 sm:right-5 w-[310px] sm:w-[400px] aspect-video rounded-2xl overflow-hidden border border-white/[0.1] shadow-2xl'
            : 'inset-0 flex flex-col'
        )}
      >
        {/* Single Persistent Video Element */}
        <div className="relative flex-1 w-full h-full bg-black overflow-hidden flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            crossOrigin="anonymous"
            onClick={() => {
              if (!isMinimized) {
                togglePlayPause();
                bumpControls();
              }
            }}
            onDoubleClick={() => {
              if (!isMinimized) toggleFullscreen();
            }}
            onPlay={() => {
              setIsPlaying(true);
              setIsBuffering(false);
              setStalled(false);
              if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
            }}
            onPause={() => setIsPlaying(false)}
            onWaiting={() => setIsBuffering(true)}
            onCanPlay={() => {
              setIsBuffering(false);
              setStalled(false);
              if (stallTimerRef.current) clearTimeout(stallTimerRef.current);
            }}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              const rawDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
              const metaDur = video?.durationMs ? video.durationMs / 1000 : video?.durationSec || 0;
              const resolvedDur =
                streamMode === 'direct'
                  ? rawDur || metaDur
                  : Math.max(metaDur, seekOffsetSec + rawDur);
              if (resolvedDur > 0) {
                setDuration(resolvedDur);
                timeRef.current.duration = resolvedDur;
              }
              if (pendingDirectSeekRef.current && streamMode === 'direct') {
                el.currentTime = pendingDirectSeekRef.current;
                pendingDirectSeekRef.current = null;
              }
              applyCueOffset();
              pushLog('info', `Metadata ready (${el.videoWidth}x${el.videoHeight}, ${formatClock(resolvedDur)})`);
            }}
            onDurationChange={(e) => {
              const el = e.currentTarget;
              const rawDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
              const metaDur = video?.durationMs ? video.durationMs / 1000 : video?.durationSec || 0;
              const resolvedDur =
                streamMode === 'direct'
                  ? rawDur || metaDur
                  : Math.max(metaDur, seekOffsetSec + rawDur);
              if (resolvedDur > 0) {
                setDuration(resolvedDur);
                timeRef.current.duration = resolvedDur;
              }
            }}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              const actual = seekOffsetSec + (el.currentTime || 0);
              timeRef.current.current = actual;
              setCurrentTime(actual);
              if (el.currentTime > 0 && stallTimerRef.current) {
                clearTimeout(stallTimerRef.current);
                stallTimerRef.current = null;
                setStalled(false);
              }
              try {
                if (el.buffered.length > 0) {
                  setBufferedEnd(seekOffsetSec + el.buffered.end(el.buffered.length - 1));
                }
              } catch {}
            }}
            onError={() => {
              const el = videoRef.current;
              const code = el?.error?.code;
              const msg = el?.error?.message || `Media error ${code || ''}`.trim();
              setPlaybackError(msg);
              setIsBuffering(false);
              setIsPlaying(false);
              pushLog('error', msg);
            }}
            onEnded={() => {
              setIsPlaying(false);
              if (nextEpisode && onSelectEpisode) {
                onSelectEpisode(nextEpisode);
              }
            }}
            className="w-full h-full object-contain"
          >
            {activeSub && (
              <track
                key={activeSub.id}
                kind="subtitles"
                src={activeSub.vttUrl}
                label={activeSub.language}
                default
                onLoad={applyCueOffset}
              />
            )}
          </video>

          {/* Styled Active Subtitle Overlay (respects getStoredSubtitleAppearance) */}
          {!isMinimized && activeCueLines.length > 0 && (
            <div
              className={cn(
                'pointer-events-none absolute inset-x-4 sm:inset-x-16 flex justify-center z-20 transition-all',
                subAppearance.position === 'top'
                  ? 'top-20'
                  : controlsVisible
                  ? 'bottom-28 sm:bottom-32'
                  : 'bottom-8 sm:bottom-12'
              )}
            >
              <div
                className={cn(
                  'max-w-4xl px-4 py-2 rounded-xl text-center leading-snug whitespace-pre-line',
                  subCls.bg,
                  subCls.textSize,
                  subCls.weight,
                  subCls.color
                )}
              >
                {activeCueLines.join('\n')}
              </div>
            </div>
          )}

          {/* Buffering Spinner */}
          {isBuffering && !stalled && !playbackError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
              <div className="w-14 h-14 rounded-full border-4 border-white/[0.07] border-t-[#14b8a6] animate-spin" />
            </div>
          )}

          {/* 4.5s Stall Watchdog / Error Recovery Overlay */}
          {!isMinimized && (stalled || playbackError) && (
            <div className="absolute inset-0 z-30 bg-[#0b0d10]/85 backdrop-blur-md flex items-center justify-center p-4">
              <div className="w-full max-w-lg rounded-2xl bg-[#11141a] border border-white/[0.1] p-6 space-y-5 shadow-2xl">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[#f59e0b]/15 border border-[#f59e0b]/40 flex items-center justify-center text-[#fcd34d] shrink-0">
                      <AlertTriangle className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-lg font-semibold text-white truncate">
                        {playbackError ? 'Playback Error' : 'Stream Stalled'}
                      </div>
                      <div className="text-sm text-[#aeb8c9] truncate">
                        {playbackError || `${streamMode} (${videoQuality})`}
                      </div>
                    </div>
                  </div>
                  <IconButton icon={<X />} title="Dismiss" size="sm" variant="ghost" onClick={() => { setStalled(false); setPlaybackError(null); }} />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <TextButton
                    variant={streamMode === 'transcode' ? 'active' : 'primary'}
                    onClick={() => changeStreamMode('transcode')}
                    title="Direct Video + AAC Audio"
                  >
                    Direct + AAC
                  </TextButton>
                  <TextButton
                    variant={streamMode === 'universal' ? 'active' : 'default'}
                    onClick={() => changeStreamMode('universal')}
                    title="Universal Server H.264"
                  >
                    H.264
                  </TextButton>
                  <TextButton
                    variant={streamMode === 'direct' ? 'active' : 'default'}
                    onClick={() => changeStreamMode('direct')}
                    title="Raw Direct Stream"
                  >
                    Direct
                  </TextButton>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.07]">
                  <IconButton
                    icon={<RefreshCw />}
                    title="Retry current stream"
                    onClick={() => {
                      setStalled(false);
                      setPlaybackError(null);
                      setReloadNonce((n) => n + 1);
                    }}
                  />
                  <IconButton
                    icon={<ExternalLink />}
                    title="Open in VLC"
                    onClick={() => setShowVlcModal(true)}
                  />
                  <IconButton
                    icon={<Activity />}
                    title="Stats for Nerds"
                    onClick={() => setShowStatsModal(true)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Minimized Floating Mini-Player Controls */}
          {isMinimized && (
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/70 opacity-100 sm:opacity-0 hover:opacity-100 transition-opacity flex flex-col justify-between p-2.5 z-30">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white truncate">{displayTitle}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <IconButton
                    icon={<Maximize2 />}
                    title="Expand video player"
                    size="sm"
                    onClick={() => setIsMinimized(false)}
                  />
                  <IconButton
                    icon={<X />}
                    title="Close video player"
                    size="sm"
                    variant="danger"
                    onClick={handleClose}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <IconButton
                      icon={isPlaying ? <Pause /> : <Play />}
                      title={isPlaying ? 'Pause' : 'Play'}
                      size="sm"
                      variant="primary"
                      onClick={togglePlayPause}
                    />
                    <IconButton
                      icon={isMuted ? <VolumeX /> : <Volume2 />}
                      title={isMuted ? 'Unmute' : 'Mute'}
                      size="sm"
                      onClick={() => setIsMuted((m) => !m)}
                    />
                  </div>
                  <span className="text-sm font-mono tabular-nums text-[#dce3ee]">
                    {formatClock(currentTime)}
                  </span>
                </div>
                <ProgressBar percent={progressPct} height="sm" />
              </div>
            </div>
          )}

          {/* Fullscreen Theater Controls Overlay */}
          {!isMinimized && (
            <>
              {/* Top Controls Bar */}
              <div
                className={cn(
                  'absolute top-0 inset-x-0 z-25 bg-gradient-to-b from-[#0b0d10]/95 via-[#0b0d10]/70 to-transparent px-3 sm:px-6 pt-3 sm:pt-4 pb-8 flex items-center justify-between gap-3 transition-opacity duration-200',
                  controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {epTag && <Badge tone="accent">{epTag}</Badge>}
                  <h2 className="text-lg sm:text-xl font-semibold text-white truncate">
                    {displayTitle}
                  </h2>
                  <Badge tone="neutral" className="hidden md:inline-flex">
                    {streamMode === 'transcode'
                      ? 'AAC'
                      : streamMode === 'universal'
                      ? `H.264 ${videoQuality}`
                      : 'Direct'}
                  </Badge>
                  {isCasting && <Badge tone="info">Cast</Badge>}
                </div>

                <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                  <IconButton
                    icon={<SlidersHorizontal />}
                    title="Stream Mode & Quality"
                    size="sm"
                    active={showModeMenu}
                    onClick={() => {
                      setShowModeMenu((v) => !v);
                      setShowSubDrawer(false);
                      setShowEpisodesDrawer(false);
                    }}
                  />
                  <IconButton
                    icon={<Subtitles />}
                    title="Subtitles"
                    size="sm"
                    active={showSubDrawer || Boolean(activeSub)}
                    onClick={() => {
                      setShowSubDrawer((v) => !v);
                      setShowModeMenu(false);
                      setShowEpisodesDrawer(false);
                    }}
                  />
                  {episodes && episodes.length > 0 && (
                    <IconButton
                      icon={<ListVideo />}
                      title="Episodes"
                      size="sm"
                      active={showEpisodesDrawer}
                      badge={episodes.length}
                      onClick={() => {
                        setShowEpisodesDrawer((v) => !v);
                        setShowModeMenu(false);
                        setShowSubDrawer(false);
                      }}
                    />
                  )}
                  <IconButton
                    icon={<Cast />}
                    title="Cast to TV / AirPlay"
                    size="sm"
                    active={isCasting}
                    onClick={() => void handleCast()}
                  />
                  <IconButton
                    icon={<ExternalLink />}
                    title="Open in VLC"
                    size="sm"
                    onClick={() => setShowVlcModal(true)}
                  />
                  <IconButton
                    icon={<Activity />}
                    title="Stats for Nerds"
                    size="sm"
                    onClick={() => setShowStatsModal(true)}
                  />
                  <IconButton
                    icon={<Minimize2 />}
                    title="Minimize to mini-player"
                    size="sm"
                    onClick={() => {
                      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
                      setShowModeMenu(false);
                      setShowSubDrawer(false);
                      setShowEpisodesDrawer(false);
                      setIsMinimized(true);
                    }}
                  />
                  <IconButton
                    icon={<X />}
                    title="Close player"
                    size="sm"
                    variant="danger"
                    onClick={handleClose}
                  />
                </div>
              </div>

              {/* Stream Mode & Quality Floating Menu */}
              {showModeMenu && (
                <div className="absolute top-16 right-4 sm:right-6 z-35 w-72 rounded-2xl bg-[#11141a] border border-white/[0.1] p-4 space-y-4 shadow-2xl">
                  <div className="flex items-center justify-between">
                    <span className="text-base font-semibold text-white">Stream</span>
                    <IconButton icon={<X />} title="Close menu" size="sm" variant="ghost" onClick={() => setShowModeMenu(false)} />
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    <TextButton
                      active={streamMode === 'transcode'}
                      onClick={() => changeStreamMode('transcode')}
                      title="Lossless video passthrough with AAC audio"
                    >
                      Direct + AAC
                    </TextButton>
                    <TextButton
                      active={streamMode === 'direct'}
                      onClick={() => changeStreamMode('direct')}
                      title="Raw untouched stream"
                    >
                      Direct
                    </TextButton>
                    <TextButton
                      active={streamMode === 'universal'}
                      onClick={() => changeStreamMode('universal')}
                      title="Server FFmpeg H.264 + AAC transcode"
                    >
                      Universal H.264
                    </TextButton>
                  </div>

                  {streamMode === 'universal' && (
                    <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                      <span className="text-sm font-semibold text-[#aeb8c9]">Quality</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['auto', '1080p-high', '720p', '480p'] as VideoQualityPreset[]).map((q) => (
                          <TextButton
                            key={q}
                            size="sm"
                            active={videoQuality === q}
                            onClick={() => changeVideoQuality(q)}
                          >
                            {q === '1080p-high' ? '1080p' : q === 'auto' ? 'Auto' : q}
                          </TextButton>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Subtitles Right Drawer */}
              {showSubDrawer && (
                <aside className="absolute top-16 bottom-24 right-3 sm:right-6 z-35 w-[calc(100vw-24px)] sm:w-96 rounded-2xl bg-[#11141a] border border-white/[0.1] flex flex-col overflow-hidden shadow-2xl">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.07] bg-[#0d1016]">
                    <span className="text-base font-semibold text-white">Subtitles</span>
                    <div className="flex items-center gap-1.5">
                      <IconButton
                        icon={<Search />}
                        title="Search subtitles online"
                        size="sm"
                        onClick={() => setShowOnlineSubModal(true)}
                      />
                      <IconButton
                        icon={<X />}
                        title="Close subtitles"
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowSubDrawer(false)}
                      />
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    {/* Track Selection */}
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSub(null);
                          setActiveCueLines([]);
                        }}
                        className={cn(
                          'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-base font-medium cursor-pointer transition-colors',
                          !activeSub
                            ? 'bg-[#14b8a6]/16 border-[#14b8a6]/50 text-[#5eead4]'
                            : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1] hover:border-white/[0.15]'
                        )}
                      >
                        <span>Off</span>
                        {!activeSub && <Check className="w-5 h-5" />}
                      </button>

                      {localSubs.map((sub) => {
                        const selected = activeSub?.id === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => {
                              setActiveSub(sub);
                              setSubOffset(0);
                            }}
                            className={cn(
                              'w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left cursor-pointer transition-colors',
                              selected
                                ? 'bg-[#14b8a6]/16 border-[#14b8a6]/50 text-white'
                                : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1] hover:border-white/[0.15]'
                            )}
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-semibold truncate">{sub.title}</div>
                              <div className="text-sm text-[#7f8ba0]">{sub.language} · {sub.source}</div>
                            </div>
                            {selected && <Check className="w-5 h-5 text-[#14b8a6] shrink-0" />}
                          </button>
                        );
                      })}
                    </div>

                    {/* Working Subtitle Sync Offset */}
                    {activeSub && (
                      <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-[#aeb8c9]">Sync</span>
                          <Badge tone={subOffset === 0 ? 'neutral' : 'accent'}>
                            {subOffset >= 0 ? `+${subOffset.toFixed(2)}s` : `${subOffset.toFixed(2)}s`}
                          </Badge>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5">
                          <TextButton size="sm" className="px-1.5" onClick={() => setSubOffset((o) => Number((o - 1.0).toFixed(2)))}>
                            -1s
                          </TextButton>
                          <TextButton size="sm" className="px-1.5" onClick={() => setSubOffset((o) => Number((o - 0.25).toFixed(2)))}>
                            -0.25
                          </TextButton>
                          <TextButton size="sm" className="px-1.5" active={subOffset === 0} onClick={() => setSubOffset(0)}>
                            0s
                          </TextButton>
                          <TextButton size="sm" className="px-1.5" onClick={() => setSubOffset((o) => Number((o + 0.25).toFixed(2)))}>
                            +0.25
                          </TextButton>
                          <TextButton size="sm" className="px-1.5" onClick={() => setSubOffset((o) => Number((o + 1.0).toFixed(2)))}>
                            +1s
                          </TextButton>
                        </div>
                      </div>
                    )}

                    {/* Whisper Local CPU Auto-Transcribe */}
                    <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-3">
                      <span className="text-sm font-semibold text-[#aeb8c9] block">Whisper AI</span>
                      <div className="flex items-center gap-2">
                        <Select
                          value={whisperLang}
                          onChange={setWhisperLang}
                          options={WHISPER_LANGUAGES}
                          title="Whisper transcription language"
                          className="flex-1"
                        />
                        <IconButton
                          icon={<Sparkles />}
                          title="Generate subtitles locally with Whisper CPU"
                          variant="primary"
                          loading={whisperBusy}
                          disabled={!streamMeta.videoPath}
                          onClick={() => void handleWhisperTranscribe()}
                        />
                      </div>
                    </div>
                  </div>
                </aside>
              )}

              {/* Episodes Right Drawer */}
              {showEpisodesDrawer && episodes && episodes.length > 0 && (
                <aside className="absolute top-16 bottom-24 right-3 sm:right-6 z-35 w-[calc(100vw-24px)] sm:w-96 rounded-2xl bg-[#11141a] border border-white/[0.1] flex flex-col overflow-hidden shadow-2xl">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.07] bg-[#0d1016]">
                    <span className="text-base font-semibold text-white">Episodes</span>
                    <IconButton
                      icon={<X />}
                      title="Close episodes"
                      size="sm"
                      variant="ghost"
                      onClick={() => setShowEpisodesDrawer(false)}
                    />
                  </div>
                  <div className="flex-1 overflow-y-auto p-3 space-y-2">
                    {episodes.map((ep, i) => {
                      const active = i === episodeIndex;
                      const code =
                        ep.seasonNumber !== undefined && ep.episodeNumber !== undefined
                          ? `S${String(ep.seasonNumber).padStart(2, '0')}E${String(ep.episodeNumber).padStart(2, '0')}`
                          : `#${i + 1}`;
                      return (
                        <button
                          key={ep.id || i}
                          type="button"
                          onClick={() => {
                            onSelectEpisode?.(ep);
                            setShowEpisodesDrawer(false);
                          }}
                          className={cn(
                            'w-full flex items-center gap-3 p-2.5 rounded-xl border text-left cursor-pointer transition-colors',
                            active
                              ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-white'
                              : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1] hover:border-white/[0.15]'
                          )}
                        >
                          <MediaThumb
                            src={ep.posterUrl}
                            alt={ep.title || code}
                            fallback={<Play />}
                            className="w-20 h-12 rounded-lg shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-mono font-semibold text-[#14b8a6]">{code}</span>
                              <span className="text-sm font-semibold text-white truncate">
                                {ep.title || ep.name}
                              </span>
                            </div>
                            {ep.durationMs && (
                              <div className="text-sm text-[#7f8ba0] tabular-nums">
                                {formatClock(ep.durationMs / 1000)}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </aside>
              )}

              {/* Bottom Controls Bar */}
              <div
                className={cn(
                  'absolute bottom-0 inset-x-0 z-25 bg-gradient-to-t from-[#0b0d10]/96 via-[#0b0d10]/80 to-transparent px-3 sm:px-6 pt-10 pb-4 sm:pb-5 space-y-3 transition-opacity duration-200',
                  controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                )}
              >
                {/* Seekable Progress + Buffered Bar */}
                <div
                  className="group relative h-5 flex items-center cursor-pointer"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    if (duration > 0) seekTo(ratio * duration);
                  }}
                >
                  <div className="w-full h-2 group-hover:h-2.5 rounded-full bg-[#232a36] overflow-hidden relative transition-all">
                    <div
                      className="absolute inset-y-0 left-0 bg-[#3c4960]"
                      style={{ width: `${bufferedPct}%` }}
                    />
                    <div
                      className="absolute inset-y-0 left-0 bg-[#14b8a6]"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div
                    className="w-4 h-4 rounded-full bg-white border-2 border-[#14b8a6] absolute -translate-x-1/2 pointer-events-none"
                    style={{ left: `${progressPct}%` }}
                  />
                </div>

                {/* Transport & Right Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <IconButton
                      icon={isPlaying ? <Pause /> : <Play />}
                      title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                      variant="primary"
                      onClick={togglePlayPause}
                    />
                    <IconButton
                      icon={<RotateCcw />}
                      title="Rewind 10 seconds (Left Arrow)"
                      size="sm"
                      onClick={() => skipBy(-10)}
                    />
                    <IconButton
                      icon={<RotateCw />}
                      title="Forward 10 seconds (Right Arrow)"
                      size="sm"
                      onClick={() => skipBy(10)}
                    />
                    {episodes && episodes.length > 0 && (
                      <>
                        <IconButton
                          icon={<SkipBack />}
                          title="Previous episode"
                          size="sm"
                          disabled={!prevEpisode}
                          onClick={() => prevEpisode && onSelectEpisode?.(prevEpisode)}
                        />
                        <IconButton
                          icon={<SkipForward />}
                          title="Next episode"
                          size="sm"
                          disabled={!nextEpisode}
                          onClick={() => nextEpisode && onSelectEpisode?.(nextEpisode)}
                        />
                      </>
                    )}

                    <div className="hidden sm:flex items-center gap-2 pl-1">
                      <IconButton
                        icon={isMuted || volume === 0 ? <VolumeX /> : <Volume2 />}
                        title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
                        size="sm"
                        variant="ghost"
                        onClick={() => setIsMuted((m) => !m)}
                      />
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={isMuted ? 0 : volume}
                        title="Volume"
                        aria-label="Volume"
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setVolume(v);
                          setIsMuted(v === 0);
                        }}
                        className="w-24 accent-[#14b8a6] cursor-pointer"
                      />
                    </div>

                    <span className="text-sm sm:text-base font-mono tabular-nums text-[#dce3ee] pl-2">
                      {formatClock(currentTime)} / {formatClock(duration)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <TextButton
                      size="sm"
                      onClick={cycleSpeed}
                      title="Cycle playback speed"
                    >
                      {playbackSpeed.toFixed(playbackSpeed % 1 === 0 ? 1 : 2)}x
                    </TextButton>
                    <IconButton
                      icon={isFullscreen ? <Minimize /> : <Maximize />}
                      title={isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
                      size="sm"
                      onClick={toggleFullscreen}
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Online Subtitle Search Modal */}
      <Modal
        open={showOnlineSubModal}
        onClose={() => setShowOnlineSubModal(false)}
        title="Subtitles"
        size="lg"
        zIndexClass="z-[320]"
      >
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <SearchBar
              value={subSearchQuery}
              onChange={setSubSearchQuery}
              onSubmit={() => void handleSearchOnlineSubs()}
              placeholder="Title"
              title="Subtitle search query"
              className="flex-1"
            />
            <Select
              value={subSearchLang}
              onChange={setSubSearchLang}
              options={ONLINE_SUB_LANGUAGES}
              title="Subtitle language"
              className="sm:w-44"
            />
            <IconButton
              icon={<Search />}
              title="Search online subtitles"
              variant="primary"
              loading={subSearching}
              onClick={() => void handleSearchOnlineSubs()}
            />
          </div>

          <div className="space-y-2 max-h-[55dvh] overflow-y-auto">
            {onlineSubs.map((sub) => (
              <div
                key={sub.id}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]"
              >
                <div className="min-w-0">
                  <div className="text-base font-semibold text-white truncate">{sub.title}</div>
                  <div className="flex items-center gap-2 mt-1">
                    <Badge tone="accent">{sub.language}</Badge>
                    <Badge tone="neutral">{sub.source}</Badge>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {streamMeta.videoPath && (
                    <IconButton
                      icon={<HardDriveDownload />}
                      title="Save alongside video"
                      size="sm"
                      onClick={() => void handleSaveOnlineSub(sub)}
                    />
                  )}
                  <IconButton
                    icon={<Check />}
                    title="Use subtitle track"
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      setLocalSubs((prev) => [sub, ...prev.filter((x) => x.id !== sub.id)]);
                      setActiveSub(sub);
                      setSubOffset(0);
                      setShowOnlineSubModal(false);
                      toast.success('Subtitle loaded');
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {/* VLC External Player Modal */}
      <Modal
        open={showVlcModal}
        onClose={() => setShowVlcModal(false)}
        title="VLC"
        size="md"
        zIndexClass="z-[320]"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={vlcLinks.m3uUrl}
              download
              title="Download M3U playlist for VLC"
              className="inline-flex items-center justify-center h-11 px-4 rounded-xl bg-[#14b8a6] text-[#071312] font-semibold text-base hover:bg-[#2dd4bf] transition-colors"
            >
              M3U
            </a>
            <a
              href={`vlc://${vlcLinks.directAbs.replace(/^https?:\/\//, '')}`}
              title="Launch VLC protocol directly"
              className="inline-flex items-center justify-center h-11 px-4 rounded-xl bg-[#1b212b] border border-white/[0.1] text-white font-semibold text-base hover:border-[#14b8a6] transition-colors"
            >
              VLC
            </a>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[#aeb8c9]">Direct</span>
              <IconButton
                icon={<Copy />}
                title="Copy direct stream URL"
                size="sm"
                onClick={async () => {
                  if (await copyToClipboard(vlcLinks.directAbs)) toast.success('Copied');
                }}
              />
            </div>
            <div className="p-3 rounded-xl bg-[#0b0d10] border border-white/[0.07] text-sm font-mono text-[#cbd4e1] break-all">
              {vlcLinks.directAbs}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[#aeb8c9]">Transcode</span>
              <IconButton
                icon={<Copy />}
                title="Copy transcoded stream URL"
                size="sm"
                onClick={async () => {
                  if (await copyToClipboard(vlcLinks.transAbs)) toast.success('Copied');
                }}
              />
            </div>
            <div className="p-3 rounded-xl bg-[#0b0d10] border border-white/[0.07] text-sm font-mono text-[#cbd4e1] break-all">
              {vlcLinks.transAbs}
            </div>
          </div>
        </div>
      </Modal>

      {/* Stats for Nerds Modal */}
      <Modal
        open={showStatsModal}
        onClose={() => setShowStatsModal(false)}
        title="Stats"
        size="xl"
        zIndexClass="z-[320]"
        headerLeft={<Gauge className="w-6 h-6 text-[#14b8a6]" />}
        headerRight={
          <div className="flex items-center gap-1.5">
            <IconButton
              icon={<Copy />}
              title="Copy debug report"
              size="sm"
              onClick={() => void handleCopyDebugReport()}
            />
            <IconButton
              icon={<Trash2 />}
              title="Clear logs"
              size="sm"
              onClick={() => setNerdLogs([])}
            />
          </div>
        }
      >
        <div className="space-y-5">
          {/* Live Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
              <div className="text-sm text-[#7f8ba0]">Resolution</div>
              <div className="text-base font-semibold text-white mt-1 tabular-nums">
                {liveMetrics.resolution}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
              <div className="text-sm text-[#7f8ba0]">Buffer</div>
              <div className="text-base font-semibold text-[#14b8a6] mt-1 tabular-nums">
                {liveMetrics.bufferedAhead.toFixed(1)}s
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
              <div className="text-sm text-[#7f8ba0]">Frames</div>
              <div className="text-base font-semibold text-white mt-1 tabular-nums">
                {liveMetrics.droppedFrames} / {liveMetrics.totalFrames}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
              <div className="text-sm text-[#7f8ba0]">Mode</div>
              <div className="text-base font-semibold text-white mt-1">
                {streamMode} ({videoQuality})
              </div>
            </div>
          </div>

          {/* Source File Probe */}
          {diagnostics?.original && (
            <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <div className="text-sm text-[#7f8ba0]">Video</div>
                <div className="text-sm font-semibold text-white">{diagnostics.original.videoCodec}</div>
              </div>
              <div>
                <div className="text-sm text-[#7f8ba0]">Source</div>
                <div className="text-sm font-semibold text-white">{diagnostics.original.resolution}</div>
              </div>
              <div>
                <div className="text-sm text-[#7f8ba0]">Bitrate</div>
                <div className="text-sm font-semibold text-white">{diagnostics.original.videoBitrate}</div>
              </div>
              <div>
                <div className="text-sm text-[#7f8ba0]">Audio</div>
                <div className="text-sm font-semibold text-white">{diagnostics.original.audioCodec}</div>
              </div>
              <div>
                <div className="text-sm text-[#7f8ba0]">Channels</div>
                <div className="text-sm font-semibold text-white">{diagnostics.original.audioChannels}</div>
              </div>
              <div>
                <div className="text-sm text-[#7f8ba0]">Container</div>
                <div className="text-sm font-semibold text-white">
                  {diagnostics.original.container}
                  {video?.sizeBytes ? ` · ${formatBytes(video.sizeBytes)}` : ''}
                </div>
              </div>
            </div>
          )}

          {/* Browser Codec Compatibility Matrix */}
          <div className="space-y-2">
            <span className="text-sm font-semibold text-[#aeb8c9]">Codecs</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {compatMatrix.map((c) => (
                <div
                  key={c.label}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                >
                  <span className="text-sm font-medium text-[#e5ebf3]">{c.label}</span>
                  <Badge tone={c.tone}>{c.support}</Badge>
                </div>
              ))}
            </div>
          </div>

          {/* Live Logs */}
          <div className="space-y-2">
            <span className="text-sm font-semibold text-[#aeb8c9]">Logs</span>
            <div className="max-h-48 overflow-y-auto p-3 rounded-xl bg-[#0b0d10] border border-white/[0.07] font-mono text-sm space-y-1">
              {nerdLogs.length === 0 ? (
                <div className="text-[#7f8ba0]">—</div>
              ) : (
                nerdLogs.map((log) => (
                  <div
                    key={log.id}
                    className={cn(
                      'break-all',
                      log.level === 'error'
                        ? 'text-[#fca5a5]'
                        : log.level === 'warn'
                        ? 'text-[#fcd34d]'
                        : 'text-[#cbd4e1]'
                    )}
                  >
                    [{log.time}] {log.message}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
