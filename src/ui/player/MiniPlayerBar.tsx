'use client';

import React, { useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  ListMusic,
  Cast,
  Sliders,
  Maximize2,
  X,
  Disc,
  BookOpen,
  Trash2,
} from 'lucide-react';
import { usePlayer, usePlayerProgress } from './PlayerContext';
import { IconButton, MediaThumb, Badge } from '@/ui/primitives';
import { formatClock } from '@/ui/utils/format';

export function MiniPlayerBar() {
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
    isExpandedOpen,
    isCasting,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeatMode,
    openExpandedPlayer,
    closePlayer,
    openArtistDetails,
    openAlbumDetails,
    openCastPicker,
    openVoiceMenu,
    playTrack,
    removeFromQueue,
    clearQueue,
  } = usePlayer();

  const { currentTime, duration } = usePlayerProgress();
  const [queueOpen, setQueueOpen] = useState(false);

  if (!playingAudio || isExpandedOpen) return null;

  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const cover = playingAudio.useCustomCover && playingAudio.customCoverUrl
    ? playingAudio.customCoverUrl
    : playingAudio.posterUrl;

  return (
    <>
      {queueOpen && (
        <div className="fixed right-3 bottom-[148px] sm:bottom-[92px] z-[190] w-[calc(100vw-24px)] sm:w-[400px] max-h-[55dvh] rounded-2xl bg-[#11141a] border border-white/[0.1] shadow-2xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.07] bg-[#0d1016]">
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold text-white">Queue</span>
              <Badge tone="accent">{queue.length}</Badge>
            </div>
            <div className="flex items-center gap-1.5">
              <IconButton icon={<Trash2 />} title="Clear queue" size="sm" variant="danger" onClick={clearQueue} />
              <IconButton icon={<X />} title="Close queue" size="sm" variant="ghost" onClick={() => setQueueOpen(false)} />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {queue.map((item, idx) => (
              <div
                key={`${item.id}-${idx}`}
                className={`flex items-center gap-2.5 p-2 rounded-xl transition-colors ${
                  idx === queueIndex ? 'bg-[#14b8a6]/16 border border-[#14b8a6]/45' : 'hover:bg-[#1b212b]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => playTrack(item, queue, idx)}
                  className="flex items-center gap-2.5 flex-1 min-w-0 text-left cursor-pointer"
                >
                  <MediaThumb
                    src={item.posterUrl}
                    alt={item.title}
                    fallback={isAudiobook ? <BookOpen /> : <Disc />}
                    className="w-10 h-10 rounded-lg shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white truncate">{item.title}</div>
                    {item.artist && <div className="text-sm text-[#7f8ba0] truncate">{item.artist}</div>}
                  </div>
                </button>
                <IconButton
                  icon={<X />}
                  title="Remove from queue"
                  size="sm"
                  variant="ghost"
                  onClick={() => removeFromQueue(idx)}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="fixed left-0 sm:left-[var(--nav-width,68px)] right-0 bottom-15 sm:bottom-0 z-[180] bg-[#0c0e12]/96 backdrop-blur-md border-t border-white/[0.08] transition-[left] duration-200">
        {/* Top thin seekbar */}
        <div
          className="h-1.5 w-full bg-[#1b212b] cursor-pointer group"
          onClick={(e) => {
            if (!duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            seekTo(ratio * duration);
          }}
        >
          <div className="h-full bg-[#14b8a6] transition-all" style={{ width: `${pct}%` }} />
        </div>

        <div className="px-3 sm:px-5 h-[74px] flex items-center justify-between gap-3">
          {/* Left: Track Info */}
          <div className="flex items-center gap-3 min-w-0 flex-1 max-w-[420px]">
            <button
              type="button"
              onClick={openExpandedPlayer}
              title="Open full player"
              className="shrink-0 cursor-pointer"
            >
              <MediaThumb
                src={cover}
                alt={playingAudio.title}
                fallback={isAudiobook ? <BookOpen /> : <Disc />}
                className="w-12 h-12 rounded-xl border border-white/[0.1]"
              />
            </button>
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={openExpandedPlayer}
                className="text-base font-semibold text-white truncate block text-left w-full hover:text-[#5eead4] cursor-pointer"
              >
                {playingAudio.title}
              </button>
              <div className="flex items-center gap-2 text-sm text-[#aeb8c9] truncate">
                {playingAudio.artist && (
                  <button
                    type="button"
                    onClick={() => openArtistDetails(playingAudio.artist)}
                    className="hover:text-white truncate cursor-pointer"
                  >
                    {playingAudio.artist}
                  </button>
                )}
                {playingAudio.album && !isAudiobook && (
                  <button
                    type="button"
                    onClick={() => openAlbumDetails(playingAudio.album, playingAudio.artist, playingAudio.albumId)}
                    className="hidden md:inline text-[#7f8ba0] hover:text-white truncate cursor-pointer"
                  >
                    · {playingAudio.album}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Center: Transport */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <IconButton
              icon={<Shuffle />}
              title="Toggle shuffle"
              size="sm"
              variant="ghost"
              active={isShuffle}
              onClick={toggleShuffle}
              className="hidden md:inline-flex"
            />
            <IconButton icon={<SkipBack />} title="Previous" size="sm" variant="ghost" onClick={prevTrack} />
            <IconButton
              icon={isPlaying ? <Pause /> : <Play />}
              title={isPlaying ? 'Pause' : 'Play'}
              variant="primary"
              onClick={togglePlayPause}
            />
            <IconButton icon={<SkipForward />} title="Next" size="sm" variant="ghost" onClick={nextTrack} />
            <IconButton
              icon={repeatMode === 'one' ? <Repeat1 /> : <Repeat />}
              title={`Repeat: ${repeatMode}`}
              size="sm"
              variant="ghost"
              active={repeatMode !== 'off'}
              onClick={cycleRepeatMode}
              className="hidden md:inline-flex"
            />
          </div>

          {/* Right: Time, Volume & Tools */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden lg:inline text-sm font-mono tabular-nums text-[#aeb8c9] mr-1">
              {formatClock(currentTime)} / {formatClock(duration)}
            </span>

            <div className="hidden xl:flex items-center gap-2 mr-1">
              <IconButton
                icon={isMuted || volume === 0 ? <VolumeX /> : <Volume2 />}
                title={isMuted ? 'Unmute' : 'Mute'}
                size="sm"
                variant="ghost"
                onClick={toggleMute}
              />
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={isMuted ? 0 : volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Volume"
                className="w-24 accent-[#14b8a6] cursor-pointer"
              />
            </div>

            <IconButton
              icon={<Sliders />}
              title="Voice profile & DSP enhancer"
              size="sm"
              variant="ghost"
              onClick={openVoiceMenu}
              className="hidden sm:inline-flex"
            />
            <IconButton
              icon={<Cast />}
              title="Cast or select audio output"
              size="sm"
              variant="ghost"
              active={isCasting}
              onClick={openCastPicker}
              className="hidden sm:inline-flex"
            />
            <IconButton
              icon={<ListMusic />}
              title="Playback queue"
              size="sm"
              variant="ghost"
              active={queueOpen}
              badge={queue.length > 1 ? queue.length : undefined}
              onClick={() => setQueueOpen((o) => !o)}
              className="hidden md:inline-flex"
            />
            <IconButton icon={<Maximize2 />} title="Expand player" size="sm" variant="ghost" onClick={openExpandedPlayer} />
            <IconButton icon={<X />} title="Stop and close player" size="sm" variant="ghost" onClick={closePlayer} />
          </div>
        </div>
      </div>
    </>
  );
}
