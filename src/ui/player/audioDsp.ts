export interface DspNodes {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  highPass: BiquadFilterNode;
  lowShelf: BiquadFilterNode;
  midPeak: BiquadFilterNode;
  lowPass: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  makeupGain: GainNode;
  analyser: AnalyserNode;
}

export interface DspPresetSpec {
  id: string;
  label: string;
  highPassHz: number;
  lowShelfDb: number;
  midPeakHz: number;
  midPeakDb: number;
  lowPassHz: number;
  compThreshold: number;
  compRatio: number;
  gain: number;
  pitchRate: number;
}

export const LIVE_VOICE_PRESETS: DspPresetSpec[] = [
  { id: 'original', label: 'Original', highPassHz: 20, lowShelfDb: 0, midPeakHz: 2500, midPeakDb: 0, lowPassHz: 20000, compThreshold: -10, compRatio: 1, gain: 1, pitchRate: 1 },
  { id: 'clear_voice', label: 'Clarity', highPassHz: 95, lowShelfDb: -1.5, midPeakHz: 3000, midPeakDb: 4.5, lowPassHz: 14500, compThreshold: -22, compRatio: 3.5, gain: 1.15, pitchRate: 1 },
  { id: 'warm_bass', label: 'Warm', highPassHz: 60, lowShelfDb: 4.5, midPeakHz: 2200, midPeakDb: 1.5, lowPassHz: 11500, compThreshold: -20, compRatio: 2.5, gain: 1.1, pitchRate: 1 },
  { id: 'deep_pitch', label: 'Deep', highPassHz: 50, lowShelfDb: 5.5, midPeakHz: 1800, midPeakDb: 1.0, lowPassHz: 10500, compThreshold: -22, compRatio: 3.0, gain: 1.15, pitchRate: 0.92 },
  { id: 'crisp_treble', label: 'Crisp', highPassHz: 110, lowShelfDb: -2.0, midPeakHz: 4200, midPeakDb: 5.5, lowPassHz: 16500, compThreshold: -24, compRatio: 4.0, gain: 1.18, pitchRate: 1 },
  { id: 'bright_pitch', label: 'Bright', highPassHz: 100, lowShelfDb: -1.0, midPeakHz: 3400, midPeakDb: 3.5, lowPassHz: 15500, compThreshold: -20, compRatio: 3.0, gain: 1.12, pitchRate: 1.06 },
  { id: 'night_compress', label: 'Night', highPassHz: 85, lowShelfDb: 2.0, midPeakHz: 2400, midPeakDb: 2.0, lowPassHz: 9000, compThreshold: -32, compRatio: 6.5, gain: 1.32, pitchRate: 1 },
];

const PRESET_ALIAS: Record<string, string> = {
  denoise_clarity: 'clear_voice',
  studio_clarity: 'clear_voice',
  studio: 'clear_voice',
  warm_storyteller: 'warm_bass',
  warm_mids: 'warm_bass',
  warm: 'warm_bass',
  deep_narrator: 'deep_pitch',
  deep_baritone: 'deep_pitch',
  deep_cinema: 'deep_pitch',
  deep: 'deep_pitch',
  crisp_clear: 'crisp_treble',
  crisp_modern: 'crisp_treble',
  crystal_voice: 'crisp_treble',
  bright: 'bright_pitch',
  cheerful: 'bright_pitch',
  soft_velvet: 'bright_pitch',
  velvet_narrator: 'bright_pitch',
  late_night_radio: 'night_compress',
  midnight_leveler: 'night_compress',
  vintage_restore: 'warm_bass',
};

export function resolveDspPreset(presetId: string): DspPresetSpec {
  const canonical = PRESET_ALIAS[presetId] || presetId;
  return LIVE_VOICE_PRESETS.find((p) => p.id === canonical) || LIVE_VOICE_PRESETS[0];
}

export function initAudioDsp(audioEl: HTMLAudioElement): DspNodes | null {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx: AudioContext = new AudioCtx();
    const source = ctx.createMediaElementSource(audioEl);

    const highPass = ctx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 20;

    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 220;
    lowShelf.gain.value = 0;

    const midPeak = ctx.createBiquadFilter();
    midPeak.type = 'peaking';
    midPeak.frequency.value = 2500;
    midPeak.Q.value = 1.2;
    midPeak.gain.value = 0;

    const lowPass = ctx.createBiquadFilter();
    lowPass.type = 'lowpass';
    lowPass.frequency.value = 20000;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.ratio.value = 1;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.2;

    const makeupGain = ctx.createGain();
    makeupGain.gain.value = 1;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.82;

    source
      .connect(highPass)
      .connect(lowShelf)
      .connect(midPeak)
      .connect(lowPass)
      .connect(compressor)
      .connect(makeupGain)
      .connect(analyser)
      .connect(ctx.destination);

    return { ctx, source, highPass, lowShelf, midPeak, lowPass, compressor, makeupGain, analyser };
  } catch {
    return null;
  }
}

export function applyDspPresetToNodes(
  nodes: DspNodes | null,
  audioEl: HTMLAudioElement | null,
  presetId: string,
  basePlaybackSpeed: number
): void {
  const spec = resolveDspPreset(presetId);
  if (nodes) {
    if (nodes.ctx.state === 'suspended') {
      nodes.ctx.resume().catch(() => {});
    }
    const now = nodes.ctx.currentTime;
    nodes.highPass.frequency.setTargetAtTime(spec.highPassHz, now, 0.03);
    nodes.lowShelf.gain.setTargetAtTime(spec.lowShelfDb, now, 0.03);
    nodes.midPeak.frequency.setTargetAtTime(spec.midPeakHz, now, 0.03);
    nodes.midPeak.gain.setTargetAtTime(spec.midPeakDb, now, 0.03);
    nodes.lowPass.frequency.setTargetAtTime(spec.lowPassHz, now, 0.03);
    nodes.compressor.threshold.setTargetAtTime(spec.compThreshold, now, 0.03);
    nodes.compressor.ratio.setTargetAtTime(spec.compRatio, now, 0.03);
    nodes.makeupGain.gain.setTargetAtTime(spec.gain, now, 0.03);
  }
  if (audioEl) {
    const pitched = spec.pitchRate !== 1;
    (audioEl as any).preservesPitch = !pitched;
    (audioEl as any).webkitPreservesPitch = !pitched;
    audioEl.playbackRate = Math.max(0.5, Math.min(2.5, basePlaybackSpeed * spec.pitchRate));
  }
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function detectChordFromAnalyser(analyser: AnalyserNode): string | null {
  const freqData = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(freqData);
  const sampleRate = analyser.context.sampleRate;
  const binHz = sampleRate / analyser.fftSize;

  const chroma = new Float32Array(12);
  let totalEnergy = 0;

  for (let i = 2; i < freqData.length; i++) {
    const hz = i * binHz;
    if (hz < 65 || hz > 2200) continue;
    const amp = freqData[i];
    if (amp < 20) continue;
    const midi = Math.round(69 + 12 * Math.log2(hz / 440));
    const pc = ((midi % 12) + 12) % 12;
    chroma[pc] += amp * amp;
    totalEnergy += amp * amp;
  }

  if (totalEnergy < 50000) return null;

  let bestName = '';
  let bestScore = -1;

  for (let root = 0; root < 12; root++) {
    const majScore = chroma[root] * 1.2 + chroma[(root + 4) % 12] + chroma[(root + 7) % 12];
    if (majScore > bestScore) {
      bestScore = majScore;
      bestName = NOTE_NAMES[root];
    }
    const minScore = chroma[root] * 1.2 + chroma[(root + 3) % 12] + chroma[(root + 7) % 12];
    if (minScore > bestScore) {
      bestScore = minScore;
      bestName = `${NOTE_NAMES[root]}m`;
    }
  }
  return bestName || null;
}

export function detectPitchFromBuffer(buf: Float32Array, sampleRate: number): number | null {
  const size = buf.length;
  let rms = 0;
  for (let i = 0; i < size; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / size);
  if (rms < 0.015) return null;

  let r1 = 0;
  let r2 = size - 1;
  const threshold = 0.2;
  for (let i = 0; i < size / 2; i++) {
    if (Math.abs(buf[i]) < threshold) {
      r1 = i;
      break;
    }
  }
  for (let i = 1; i < size / 2; i++) {
    if (Math.abs(buf[size - i]) < threshold) {
      r2 = size - i;
      break;
    }
  }

  const trimmed = buf.slice(r1, r2);
  const len = trimmed.length;
  if (len < 64) return null;

  const corr = new Float32Array(len);
  for (let lag = 0; lag < len; lag++) {
    let sum = 0;
    for (let i = 0; i < len - lag; i++) {
      sum += trimmed[i] * trimmed[i + lag];
    }
    corr[lag] = sum;
  }

  let d = 0;
  while (d < len - 1 && corr[d] > corr[d + 1]) d++;
  let maxVal = -1;
  let maxPos = -1;
  for (let i = d; i < len; i++) {
    if (corr[i] > maxVal) {
      maxVal = corr[i];
      maxPos = i;
    }
  }
  if (maxPos <= 0) return null;
  const hz = sampleRate / maxPos;
  if (hz < 70 || hz > 1100) return null;
  return hz;
}

export function transposeChord(chord: string, semitones: number): string {
  if (!chord || semitones === 0) return chord;
  const flatToSharp: Record<string, string> = {
    Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#',
  };
  return chord.replace(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/, (_, root, qual, bass) => {
    const shiftNote = (n: string) => {
      const norm = flatToSharp[n] || n;
      const idx = NOTE_NAMES.indexOf(norm);
      if (idx < 0) return n;
      return NOTE_NAMES[((idx + semitones) % 12 + 12) % 12];
    };
    return `${shiftNote(root)}${qual || ''}${bass ? `/${shiftNote(bass)}` : ''}`;
  });
}

export function simplifyChord(chord: string, level: 'beginner' | 'intermediate' | 'advanced'): string {
  if (!chord || level === 'advanced') return chord;
  if (level === 'beginner') {
    const m = chord.match(/^([A-G][#b]?)(m?)/);
    return m ? `${m[1]}${m[2]}` : chord;
  }
  return chord.replace(/\/[A-G][#b]?$/, '').replace(/(maj9|add9|11|13|sus2|sus4)/g, '');
}
