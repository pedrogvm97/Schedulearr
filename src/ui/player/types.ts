export interface MediaItem {
  id: string;
  name?: string;
  title: string;
  path?: string;
  relativePath?: string;
  sizeBytes?: number;
  modifiedAt?: string;
  extension?: string;
  streamUrl?: string;
  posterUrl?: string;
  isPlex?: boolean;
  ratingKey?: string;
  instanceId?: string;
  year?: number | string;
  durationMs?: number;
  durationSec?: number;
  summary?: string;
  genre?: string;
  artist?: string;
  album?: string;
  albumId?: string | number;
  trackNumber?: number;
  discNumber?: number;
  parentIndex?: number;
  index?: number;
  isSeries?: boolean;
  showName?: string;
  isOnline?: boolean;
  ytId?: string;
  source?: string;
  downloadUrl?: string;
  videoUrl?: string;
  isAudiobook?: boolean;
  bookKey?: string;
  chapterKey?: string;
  bookTitle?: string;
  chapterIndex?: number;
  chaptersCount?: number;
  narrator?: string;
  customCoverUrl?: string;
  useCustomCover?: boolean;
}

export interface SyncedLine {
  timeSec: number;
  text: string;
  endSec?: number;
}

export interface ChordBeat {
  timeSec: number;
  chord: string;
  durationSec?: number;
}

export interface NerdLogEntry {
  id: string;
  time: string;
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
  detail?: string;
}

export interface UserPlaylist {
  id: string;
  name: string;
  tracks: MediaItem[];
  createdAt?: string;
  updatedAt?: string;
}

export type AnimationMode = 'art' | 'turntable' | 'disc';
export type RepeatMode = 'off' | 'all' | 'one';

export interface PlayerProgressValue {
  currentTime: number;
  duration: number;
  buffered: number;
}

export interface PlayerContextValue {
  playingAudio: MediaItem | null;
  isPlaying: boolean;
  isBuffering: boolean;
  isAudiobook: boolean;
  queue: MediaItem[];
  queueIndex: number;
  isShuffle: boolean;
  repeatMode: RepeatMode;
  volume: number;
  isMuted: boolean;
  playbackSpeed: number;
  animationMode: AnimationMode;
  isExpandedOpen: boolean;
  activeVoicePreset: string;
  activePersonas: string[];
  audiobookSubtitlesEnabled: boolean;
  isCasting: boolean;
  castDeviceName: string | null;
  trackRatings: Record<string, number>;
  audiobookStudioData: any;
  audiobookChapterMeta: any;
  allBookSceneImages: any[];
  syncedLyrics: SyncedLine[];
  plainLyrics: string;
  lyricsLoading: boolean;
  chordsData: ChordBeat[];
  chordsLoading: boolean;
  playlists: UserPlaylist[];
  nerdLogs: NerdLogEntry[];
  audioError: string | null;
  audioRef: React.RefObject<HTMLAudioElement | null>;

  playTrack: (track: MediaItem, queue?: MediaItem[], index?: number) => void;
  playAlbum: (tracks: MediaItem[], startIndex?: number) => void;
  togglePlayPause: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (timeSec: number) => void;
  skipSeconds: (deltaSec: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeatMode: () => void;
  setPlaybackSpeed: (speed: number) => void;
  cyclePlaybackSpeed: () => void;
  setAnimationMode: (mode: AnimationMode) => void;
  addToQueue: (track: MediaItem) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  closePlayer: () => void;
  openExpandedPlayer: () => void;
  closeExpandedPlayer: () => void;
  setAudiobookSubtitlesEnabled: (enabled: boolean) => void;
  rateTrack: (trackKey: string, stars: number) => void;
  applyVoicePreset: (presetId: string) => void;
  toggleVoicePersona: (personaId: string) => void;
  switchProcessedVoice: (presetKey: string, audioPath?: string) => void;
  refreshAudiobookStudio: () => Promise<void>;
  refreshLyrics: (forceTranscribe?: boolean) => Promise<void>;
  saveCustomLyrics: (lrc: string) => Promise<boolean>;
  refreshPlaylists: () => Promise<void>;
  forceServerTranscode: () => void;
  retryPlayback: () => void;
  clearNerdLogs: () => void;

  // Modal triggers
  openArtistDetails: (artistName?: string) => void;
  openAlbumDetails: (albumName?: string, artistName?: string, albumId?: string | number) => void;
  openDiagnostics: () => void;
  openCastPicker: () => void;
  openVoiceMenu: () => void;
  openFixMatch: () => void;
  openLyricsEditor: () => void;
  openDownloadTrack: (track: MediaItem | null) => void;
  openDownloadAlbum: (tracks: MediaItem[], albumName?: string, artistName?: string) => void;
  openAudiobookSettings: () => void;
  openAudiobookExport: () => void;
  getAnalyserNode: () => AnalyserNode | null;
}
