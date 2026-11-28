'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';
import { IconButton, Badge } from '@/ui/primitives';
import { detectPitchFromBuffer } from './audioDsp';
import type { SyncedLine } from './types';

const GUITAR_SHAPES: Record<string, number[]> = {
  C: [-1, 3, 2, 0, 1, 0],
  Cm: [-1, 3, 5, 5, 4, 3],
  D: [-1, -1, 0, 2, 3, 2],
  Dm: [-1, -1, 0, 2, 3, 1],
  E: [0, 2, 2, 1, 0, 0],
  Em: [0, 2, 2, 0, 0, 0],
  F: [1, 3, 3, 2, 1, 1],
  Fm: [1, 3, 3, 1, 1, 1],
  G: [3, 2, 0, 0, 0, 3],
  Gm: [3, 5, 5, 3, 3, 3],
  A: [-1, 0, 2, 2, 2, 0],
  Am: [-1, 0, 2, 2, 1, 0],
  B: [-1, 2, 4, 4, 4, 2],
  Bm: [-1, 2, 4, 4, 3, 2],
  'C#': [-1, 4, 6, 6, 6, 4],
  'C#m': [-1, 4, 6, 6, 5, 4],
  'D#': [-1, 6, 8, 8, 8, 6],
  'D#m': [-1, 6, 8, 8, 7, 6],
  'F#': [2, 4, 4, 3, 2, 2],
  'F#m': [2, 4, 4, 2, 2, 2],
  'G#': [4, 6, 6, 5, 4, 4],
  'G#m': [4, 6, 6, 4, 4, 4],
  'A#': [-1, 1, 3, 3, 3, 1],
  'A#m': [-1, 1, 3, 3, 2, 1],
};

const BASS_ROOT_FRET: Record<string, [number, number]> = {
  E: [0, 0], F: [0, 1], 'F#': [0, 2], G: [0, 3], 'G#': [0, 4],
  A: [1, 0], 'A#': [1, 1], B: [1, 2], C: [1, 3], 'C#': [1, 4],
  D: [2, 0], 'D#': [2, 1],
};

export function FretboardDiagram({
  chord,
  instrument = 'guitar',
}: {
  chord: string;
  instrument?: 'guitar' | 'bass';
}) {
  const baseMatch = chord.match(/^([A-G]#?)(m?)/);
  const root = baseMatch ? baseMatch[1] : 'C';
  const lookup = baseMatch ? `${baseMatch[1]}${baseMatch[2]}` : 'C';

  if (instrument === 'bass') {
    const [strIdx, fret] = BASS_ROOT_FRET[root] || [1, 3];
    const strings = ['E', 'A', 'D', 'G'];
    return (
      <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] inline-flex flex-col items-center gap-2">
        <div className="text-lg font-semibold text-[#14b8a6]">{chord || '—'}</div>
        <svg width="160" height="120" viewBox="0 0 160 120">
          {[0, 1, 2, 3, 4].map((f) => (
            <line key={f} x1="25" y1={20 + f * 22} x2="135" y2={20 + f * 22} stroke="#343f52" strokeWidth={f === 0 ? 3 : 1} />
          ))}
          {strings.map((label, i) => {
            const x = 30 + i * 33;
            return (
              <g key={label}>
                <line x1={x} y1="20" x2={x} y2="108" stroke="#7f8ba0" strokeWidth="1.8" />
                <text x={x} y="14" textAnchor="middle" fill="#aeb8c9" fontSize="11" fontWeight="600">{label}</text>
              </g>
            );
          })}
          {fret === 0 ? (
            <circle cx={30 + strIdx * 33} cy="12" r="5" fill="none" stroke="#14b8a6" strokeWidth="2.5" />
          ) : (
            <circle cx={30 + strIdx * 33} cy={20 + (fret - 0.5) * 22} r="8" fill="#14b8a6" />
          )}
        </svg>
      </div>
    );
  }

  const shape = GUITAR_SHAPES[lookup] || GUITAR_SHAPES[root] || [-1, 3, 2, 0, 1, 0];
  const minPos = Math.min(...shape.filter((n) => n > 0), 1);
  const startFret = minPos > 3 ? minPos : 1;
  const strings = ['E', 'A', 'D', 'G', 'B', 'e'];

  return (
    <div className="p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] inline-flex flex-col items-center gap-2">
      <div className="text-lg font-semibold text-[#14b8a6]">{chord || '—'}</div>
      <svg width="180" height="130" viewBox="0 0 180 130">
        {startFret > 1 && (
          <text x="8" y="38" fill="#aeb8c9" fontSize="11" fontWeight="700">{startFret}fr</text>
        )}
        {[0, 1, 2, 3, 4].map((f) => (
          <line key={f} x1="28" y1={24 + f * 22} x2="158" y2={24 + f * 22} stroke="#343f52" strokeWidth={f === 0 && startFret === 1 ? 3 : 1} />
        ))}
        {strings.map((label, i) => {
          const x = 28 + i * 26;
          const fret = shape[i];
          return (
            <g key={i}>
              <line x1={x} y1="24" x2={x} y2="112" stroke="#7f8ba0" strokeWidth="1.5" />
              <text x={x} y="126" textAnchor="middle" fill="#7f8ba0" fontSize="10">{label}</text>
              {fret === -1 && (
                <text x={x} y="17" textAnchor="middle" fill="#ef4444" fontSize="12" fontWeight="700">×</text>
              )}
              {fret === 0 && (
                <circle cx={x} cy="13" r="4" fill="none" stroke="#22c55e" strokeWidth="2" />
              )}
              {fret > 0 && (
                <circle cx={x} cy={24 + (fret - startFret + 0.5) * 22} r="7" fill="#14b8a6" />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

function hzToNote(hz: number): string {
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  const note = NOTES[((midi % 12) + 12) % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${octave}`;
}

export function SingPitchHero({
  syncedLyrics,
  currentTime,
}: {
  syncedLyrics: SyncedLine[];
  currentTime: number;
}) {
  const [micActive, setMicActive] = useState(false);
  const [detectedHz, setDetectedHz] = useState<number | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopMic = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    setMicActive(false);
    setDetectedHz(null);
  };

  useEffect(() => () => stopMic(), []);

  const toggleMic = async () => {
    if (micActive) {
      stopMic();
      return;
    }
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      streamRef.current = stream;
      ctxRef.current = ctx;
      setMicActive(true);

      const buf = new Float32Array(analyser.fftSize);
      let lastTick = 0;
      const loop = (now: number) => {
        if (now - lastTick > 75) {
          lastTick = now;
          analyser.getFloatTimeDomainData(buf);
          setDetectedHz(detectPitchFromBuffer(buf, ctx.sampleRate));
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch {
      setMicError('Mic blocked');
    }
  };

  const activeIdx = syncedLyrics.reduce((acc, l, idx) => (l.timeSec <= currentTime ? idx : acc), -1);
  const curLine = activeIdx >= 0 ? syncedLyrics[activeIdx] : null;
  const nextLine = activeIdx >= 0 && activeIdx + 1 < syncedLyrics.length ? syncedLyrics[activeIdx + 1] : null;
  const pitchPct = detectedHz ? Math.max(5, Math.min(95, ((Math.log2(detectedHz / 110) / 3) * 100))) : 50;

  return (
    <div className="space-y-4 p-4 rounded-2xl bg-[#0d1016] border border-white/[0.07]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Badge tone={micActive ? 'ok' : 'neutral'}>{micActive ? 'LIVE' : 'MIC'}</Badge>
          {detectedHz && <Badge tone="accent">{hzToNote(detectedHz)} · {Math.round(detectedHz)} Hz</Badge>}
          {micError && <Badge tone="danger">{micError}</Badge>}
        </div>
        <IconButton
          icon={micActive ? <MicOff /> : <Mic />}
          title={micActive ? 'Disable microphone' : 'Enable live vocal pitch monitor'}
          variant={micActive ? 'danger' : 'primary'}
          size="sm"
          onClick={() => void toggleMic()}
        />
      </div>

      {/* Pitch highway */}
      <div className="relative h-32 rounded-xl bg-[#0b0d10] border border-white/[0.07] overflow-hidden">
        {[20, 40, 60, 80].map((y) => (
          <div key={y} className="absolute left-0 right-0 border-t border-[#1b212b]" style={{ top: `${y}%` }} />
        ))}
        <div
          className="absolute left-6 w-4 h-4 rounded-full bg-[#14b8a6] transition-all duration-75 -translate-y-1/2"
          style={{ top: `${100 - pitchPct}%`, opacity: detectedHz ? 1 : 0.25 }}
        />
      </div>

      <div className="space-y-1.5 text-center py-2">
        <div className="text-xl sm:text-2xl font-semibold text-white min-h-[2rem]">
          {curLine?.text || '—'}
        </div>
        {nextLine && <div className="text-base text-[#7f8ba0]">{nextLine.text}</div>}
      </div>
    </div>
  );
}
