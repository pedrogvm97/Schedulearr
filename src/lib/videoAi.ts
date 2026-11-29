import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { spawn, ChildProcess } from 'child_process';
import axios from 'axios';
import {
    getSetting,
    setSetting,
    getInstances,
    getTheaterLibraries,
    getMediaCache,
    getVideoAiSubtitles,
    upsertVideoAiSubtitle,
    deleteVideoAiSubtitle,
    getVideoAiHistory,
    logVideoAiHistory,
    clearVideoAiHistory,
    VideoAiSubtitle,
    VideoAiHistoryEntry
} from './db';
import { ensureLocalWhisperModel, getAudiobookStudioConfig, isAiGloballyPaused } from './audiobookStudio';
import {
    resolveAccessibleMediaPath,
    generateSrtFromLines,
    SttTranscriptLine
} from './speechToText';
import { isStreamGuardActive } from './streamGuard';

export type VideoAiQueuePriority =
    | 'no_subtitles_recent'
    | 'missing_target_recent'
    | 'recently_added'
    | 'oldest_added'
    | 'alphabetical'
    | 'smallest_size';

export type VideoWhisperModelId =
    | 'medium-q5_0'
    | 'large-v3-turbo-q5_0'
    | 'small'
    | 'base'
    | 'tiny';

export interface VideoWhisperModelOption {
    id: VideoWhisperModelId;
    label: string;
    fileName: string;
    url: string;
    sizeMb: number;
    qualityTier: string;
}

export const VIDEO_WHISPER_MODELS: VideoWhisperModelOption[] = [
    {
        id: 'medium-q5_0',
        label: 'Medium Q5 (Quality)',
        fileName: 'ggml-medium-q5_0.bin',
        url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-medium-q5_0.bin',
        sizeMb: 539,
        qualityTier: 'High'
    },
    {
        id: 'large-v3-turbo-q5_0',
        label: 'Large v3 Turbo Q5 (Max)',
        fileName: 'ggml-large-v3-turbo-q5_0.bin',
        url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin',
        sizeMb: 574,
        qualityTier: 'Maximum'
    },
    {
        id: 'small',
        label: 'Small (Balanced)',
        fileName: 'ggml-small.bin',
        url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin',
        sizeMb: 466,
        qualityTier: 'Good'
    },
    {
        id: 'base',
        label: 'Base (Fast)',
        fileName: 'ggml-base.bin',
        url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin',
        sizeMb: 142,
        qualityTier: 'Standard'
    },
    {
        id: 'tiny',
        label: 'Tiny (Fastest)',
        fileName: 'ggml-tiny.bin',
        url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin',
        sizeMb: 75,
        qualityTier: 'Basic'
    }
];

export interface SubtitleLanguageOption {
    code: string;
    name: string;
    flag: string;
    iso3: string;
    translateCode: string;
}

export const SUPPORTED_SUBTITLE_LANGUAGES: SubtitleLanguageOption[] = [
    { code: 'pt', name: 'Portuguese (PT)', flag: '🇵🇹', iso3: 'por', translateCode: 'pt-PT' },
    { code: 'pt-br', name: 'Portuguese (BR)', flag: '🇧🇷', iso3: 'por', translateCode: 'pt-BR' },
    { code: 'en', name: 'English', flag: '🇬🇧', iso3: 'eng', translateCode: 'en' },
    { code: 'es', name: 'Spanish', flag: '🇪🇸', iso3: 'spa', translateCode: 'es' },
    { code: 'fr', name: 'French', flag: '🇫🇷', iso3: 'fre', translateCode: 'fr' },
    { code: 'de', name: 'German', flag: '🇩🇪', iso3: 'ger', translateCode: 'de' },
    { code: 'it', name: 'Italian', flag: '🇮🇹', iso3: 'ita', translateCode: 'it' },
    { code: 'nl', name: 'Dutch', flag: '🇳🇱', iso3: 'dut', translateCode: 'nl' },
    { code: 'pl', name: 'Polish', flag: '🇵🇱', iso3: 'pol', translateCode: 'pl' },
    { code: 'ja', name: 'Japanese', flag: '🇯🇵', iso3: 'jpn', translateCode: 'ja' },
    { code: 'ko', name: 'Korean', flag: '🇰🇷', iso3: 'kor', translateCode: 'ko' },
    { code: 'zh', name: 'Chinese', flag: '🇨🇳', iso3: 'chi', translateCode: 'zh-CN' },
    { code: 'ru', name: 'Russian', flag: '🇷🇺', iso3: 'rus', translateCode: 'ru' },
    { code: 'sv', name: 'Swedish', flag: '🇸🇪', iso3: 'swe', translateCode: 'sv' },
    { code: 'tr', name: 'Turkish', flag: '🇹🇷', iso3: 'tur', translateCode: 'tr' },
    { code: 'ar', name: 'Arabic', flag: '🇸🇦', iso3: 'ara', translateCode: 'ar' }
];

export interface VideoAiQueueItem {
    id: string;
    videoPath: string;
    mediaTitle: string;
    year?: number;
    mediaType: 'movie' | 'episode' | 'recording';
    libraryId: string;
    libraryName: string;
    sizeBytes: number;
    addedTimestamp: number;
    priorityRank: number;
    status: 'queued' | 'processing' | 'completed' | 'failed';
    pinned?: boolean;
    hasAnySubtitles: boolean;
    detectedSubLanguages: string[];
    missingTargetLanguages: string[];
    hasCheckpoint?: boolean;
    checkpointPct?: number;
}

export interface VideoAiActiveJob {
    title: string;
    videoPath: string;
    language: string;
    stage: 'probing' | 'downloading_model' | 'transcribing' | 'translating' | 'muxing' | 'saving';
    stageLabel: string;
    modelId: string;
    currentChunk: number;
    totalChunks: number;
    progressPct: number;
    startedAt: string;
    elapsedSeconds: number;
    etaSeconds: number | null;
    cpuPowerPct: number;
    cuesDetected: number;
}

export interface CpuTelemetry {
    systemCpuPercent: number;
    cores: number;
    model: string;
    speedMhz: number;
    threadsAllocated: number;
    isProcessingActive: boolean;
    currentJob: VideoAiActiveJob | null;
}

const g = globalThis as any;
if (!g.__videoAiState) {
    g.__videoAiState = {
        lastCpuSample: { idle: 0, total: 0, time: 0 },
        activeJob: null as (Omit<VideoAiActiveJob, 'elapsedSeconds' | 'cpuPowerPct'> & {
            startTimeMs: number;
            chunkTimesMs: number[];
            childProcess?: ChildProcess | null;
        }) | null,
        workerRunning: false,
        cancelRequested: false,
        modelDownloadPromise: null as Promise<string | null> | null
    };
}

const state = g.__videoAiState as {
    lastCpuSample: { idle: number; total: number; time: number };
    activeJob: (Omit<VideoAiActiveJob, 'elapsedSeconds' | 'cpuPowerPct'> & {
        startTimeMs: number;
        chunkTimesMs: number[];
        childProcess?: ChildProcess | null;
    }) | null;
    workerRunning: boolean;
    cancelRequested: boolean;
    modelDownloadPromise: Promise<string | null> | null;
};

// ── Settings Getters / Setters ──

export function isVideoAiEnabled(): boolean {
    return getSetting('video_ai_enabled') === 'true';
}

export function setVideoAiEnabled(enabled: boolean): boolean {
    setSetting('video_ai_enabled', enabled ? 'true' : 'false');
    if (enabled) {
        state.cancelRequested = false;
        setTimeout(() => {
            void triggerVideoAiQueueWorker();
        }, 250);
    }
    return enabled;
}

export function getVideoWhisperModelId(): VideoWhisperModelId {
    const saved = getSetting('video_ai_whisper_model') as VideoWhisperModelId | null;
    if (saved && VIDEO_WHISPER_MODELS.some(m => m.id === saved)) {
        return saved;
    }
    return 'medium-q5_0';
}

export function setVideoWhisperModelId(modelId: string): VideoWhisperModelId {
    const valid = VIDEO_WHISPER_MODELS.find(m => m.id === modelId)?.id || 'medium-q5_0';
    setSetting('video_ai_whisper_model', valid);
    return valid;
}

export function getVideoSubBrandLabel(): string {
    const raw = (getSetting('video_ai_brand_label') || 'FlashSubs').trim();
    return raw || 'FlashSubs';
}

export function setVideoSubBrandLabel(label: string): string {
    const clean = (label || 'FlashSubs').replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 32) || 'FlashSubs';
    setSetting('video_ai_brand_label', clean);
    return clean;
}

export function isEmbedMkvTitleEnabled(): boolean {
    return getSetting('video_ai_embed_mkv_title') === 'true';
}

export function setEmbedMkvTitleEnabled(enabled: boolean): boolean {
    setSetting('video_ai_embed_mkv_title', enabled ? 'true' : 'false');
    return enabled;
}

export function getQueuePriorityRule(): VideoAiQueuePriority {
    const saved = getSetting('video_ai_queue_priority') as VideoAiQueuePriority | null;
    if (
        saved === 'no_subtitles_recent' ||
        saved === 'missing_target_recent' ||
        saved === 'recently_added' ||
        saved === 'oldest_added' ||
        saved === 'alphabetical' ||
        saved === 'smallest_size'
    ) {
        return saved;
    }
    return 'no_subtitles_recent';
}

export function setQueuePriorityRule(rule: VideoAiQueuePriority): void {
    setSetting('video_ai_queue_priority', rule);
}

export function getCpuThreadsAllocation(): number {
    const cores = Math.max(1, os.cpus().length || 2);
    const saved = parseInt(getSetting('video_ai_cpu_threads') || '2', 10) || 2;
    return Math.max(1, Math.min(cores, saved));
}

export function setCpuThreadsAllocation(threads: number): void {
    const safeThreads = Math.max(1, Math.min(32, threads));
    setSetting('video_ai_cpu_threads', String(safeThreads));
}

export function getTargetSubtitleLanguages(): string[] {
    try {
        const val = getSetting('video_ai_target_languages');
        if (val) {
            const parsed = JSON.parse(val);
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed.map(x => String(x).toLowerCase().trim()).filter(Boolean);
            }
        }
    } catch {}
    return ['pt', 'en'];
}

export function setTargetSubtitleLanguages(langs: string[]): string[] {
    const normalized = Array.from(
        new Set(
            (langs || [])
                .map(l => String(l).toLowerCase().trim())
                .filter(l => SUPPORTED_SUBTITLE_LANGUAGES.some(s => s.code === l))
        )
    );
    const finalLangs = normalized.length > 0 ? normalized : ['pt'];
    setSetting('video_ai_target_languages', JSON.stringify(finalLangs));
    return finalLangs;
}

export function getPinnedVideoPaths(): string[] {
    try {
        const raw = getSetting('video_ai_pinned_queue');
        if (raw) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) return arr.map(String).filter(Boolean);
        }
    } catch {}
    return [];
}

export function pinVideoPathToQueue(videoPath: string, toTop = true): string[] {
    const clean = videoPath.trim();
    if (!clean) return getPinnedVideoPaths();
    // Unskip if previously skipped
    const skipped = getSkippedVideoPaths().filter(p => p.toLowerCase() !== clean.toLowerCase());
    setSetting('video_ai_skipped_paths', JSON.stringify(skipped));

    const current = getPinnedVideoPaths().filter(p => p.toLowerCase() !== clean.toLowerCase());
    const next = toTop ? [clean, ...current] : [...current, clean];
    setSetting('video_ai_pinned_queue', JSON.stringify(next.slice(0, 100)));
    return next;
}

export function unpinVideoPath(videoPath: string): string[] {
    const next = getPinnedVideoPaths().filter(p => p.toLowerCase() !== videoPath.trim().toLowerCase());
    setSetting('video_ai_pinned_queue', JSON.stringify(next));
    return next;
}

export function getSkippedVideoPaths(): string[] {
    try {
        const raw = getSetting('video_ai_skipped_paths');
        if (raw) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) return arr.map(String).filter(Boolean);
        }
    } catch {}
    return [];
}

export function skipVideoPathInQueue(videoPath: string): string[] {
    const clean = videoPath.trim();
    if (!clean) return getSkippedVideoPaths();
    unpinVideoPath(clean);
    const current = getSkippedVideoPaths().filter(p => p.toLowerCase() !== clean.toLowerCase());
    const next = [clean, ...current].slice(0, 500);
    setSetting('video_ai_skipped_paths', JSON.stringify(next));
    return next;
}

export function clearSkippedVideoPaths(): void {
    setSetting('video_ai_skipped_paths', '[]');
}

export function stopActiveVideoAiJob(): boolean {
    if (!state.activeJob) return false;
    state.cancelRequested = true;
    try {
        if (state.activeJob.childProcess) {
            state.activeJob.childProcess.kill('SIGKILL');
        }
    } catch {}
    return true;
}

// ── CPU & Live Job Telemetry ──

export function getCpuTelemetry(): CpuTelemetry {
    const cpus = os.cpus();
    const cores = cpus.length || 1;
    const model = cpus[0]?.model || 'Generic CPU';
    const speedMhz = cpus[0]?.speed || 0;

    let idle = 0;
    let total = 0;
    for (const cpu of cpus) {
        for (const type in cpu.times) {
            total += cpu.times[type as keyof typeof cpu.times];
        }
        idle += cpu.times.idle;
    }

    const now = Date.now();
    let systemCpuPercent = 0;

    if (state.lastCpuSample.time > 0 && now - state.lastCpuSample.time >= 200) {
        const idleDiff = idle - state.lastCpuSample.idle;
        const totalDiff = total - state.lastCpuSample.total;
        if (totalDiff > 0) {
            systemCpuPercent = Math.max(0, Math.min(100, Math.round(((totalDiff - idleDiff) / totalDiff) * 100)));
        }
    } else {
        systemCpuPercent = total > 0 ? Math.max(0, Math.min(100, Math.round(((total - idle) / total) * 100))) : 0;
    }
    state.lastCpuSample = { idle, total, time: now };

    const threadsAllocated = getCpuThreadsAllocation();

    const active = state.activeJob;
    const currentJob: VideoAiActiveJob | null = active
        ? {
              title: active.title,
              videoPath: active.videoPath,
              language: active.language,
              stage: active.stage,
              stageLabel: active.stageLabel,
              modelId: active.modelId,
              currentChunk: active.currentChunk,
              totalChunks: active.totalChunks,
              progressPct: active.progressPct,
              startedAt: active.startedAt,
              elapsedSeconds: Math.max(0, Math.round((now - active.startTimeMs) / 1000)),
              etaSeconds: active.etaSeconds,
              cpuPowerPct: Math.min(100, Math.round(systemCpuPercent * (threadsAllocated / Math.max(1, cores)) + systemCpuPercent * 0.3)),
              cuesDetected: active.cuesDetected
          }
        : null;

    return {
        systemCpuPercent,
        cores,
        model,
        speedMhz,
        threadsAllocated,
        isProcessingActive: Boolean(active),
        currentJob
    };
}

export function getLibraryAutoProcessSettings(): {
    libraries: Array<{
        id: string;
        name: string;
        type: 'radarr' | 'sonarr' | 'iptv_dvr';
        color?: string;
        autoProcess: boolean;
        itemCount?: number;
    }>;
} {
    const savedRaw = getSetting('video_ai_libraries_auto_process');
    let savedMap: Record<string, boolean> = {};
    if (savedRaw) {
        try {
            savedMap = JSON.parse(savedRaw);
        } catch {}
    }

    const instances = getInstances();
    const theaterLibs = getTheaterLibraries();
    const result: Array<{
        id: string;
        name: string;
        type: 'radarr' | 'sonarr' | 'iptv_dvr';
        color?: string;
        autoProcess: boolean;
        itemCount?: number;
    }> = [];

    for (const inst of instances) {
        if (inst.type === 'radarr' && inst.enabled) {
            const movies = getMediaCache(inst.id, 'radarr_movies') || [];
            result.push({
                id: inst.id,
                name: inst.name,
                type: 'radarr',
                color: inst.color || 'bg-amber-500',
                autoProcess: savedMap[inst.id] !== undefined ? Boolean(savedMap[inst.id]) : true,
                itemCount: movies.length
            });
        } else if (inst.type === 'sonarr' && inst.enabled) {
            const series = getMediaCache(inst.id, 'sonarr_series') || [];
            result.push({
                id: inst.id,
                name: inst.name,
                type: 'sonarr',
                color: inst.color || 'bg-sky-500',
                autoProcess: savedMap[inst.id] !== undefined ? Boolean(savedMap[inst.id]) : false,
                itemCount: series.length
            });
        }
    }

    const dvrLib = theaterLibs.find(l => l.type === 'dvr');
    if (dvrLib) {
        result.push({
            id: 'iptv_dvr',
            name: dvrLib.name || 'IPTV DVR Recordings',
            type: 'iptv_dvr',
            color: 'bg-rose-500',
            autoProcess: savedMap['iptv_dvr'] !== undefined ? Boolean(savedMap['iptv_dvr']) : false
        });
    }

    return { libraries: result };
}

export function setLibraryAutoProcess(libraryId: string, enabled: boolean): void {
    const savedRaw = getSetting('video_ai_libraries_auto_process');
    let savedMap: Record<string, boolean> = {};
    if (savedRaw) {
        try {
            savedMap = JSON.parse(savedRaw);
        } catch {}
    }
    savedMap[libraryId] = enabled;
    setSetting('video_ai_libraries_auto_process', JSON.stringify(savedMap));
}

// ── Quality Whisper Model Manager ──

function getWhisperModelsDir(): string {
    const base = fs.existsSync('/app/data') ? '/app/data' : path.join(process.cwd(), 'data');
    const dir = path.join(base, 'whisper-models');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
}

function getCheckpointsDir(): string {
    const base = fs.existsSync('/app/data') ? '/app/data' : path.join(process.cwd(), 'data');
    const dir = path.join(base, 'video-ai-checkpoints');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
}

export function getInstalledWhisperModels(): string[] {
    try {
        const dir = getWhisperModelsDir();
        const files = fs.readdirSync(dir);
        return VIDEO_WHISPER_MODELS.filter(m => {
            if (!files.includes(m.fileName)) return false;
            try {
                return fs.statSync(path.join(dir, m.fileName)).size > 20 * 1024 * 1024;
            } catch {
                return false;
            }
        }).map(m => m.id);
    } catch {
        return [];
    }
}

export async function ensureVideoWhisperModel(
    requestedModelId?: VideoWhisperModelId,
    onProgress?: (pct: number, msg: string) => void
): Promise<{ modelPath: string | null; modelId: VideoWhisperModelId }> {
    const targetId = requestedModelId || getVideoWhisperModelId();
    const modelsDir = getWhisperModelsDir();
    const spec = VIDEO_WHISPER_MODELS.find(m => m.id === targetId) || VIDEO_WHISPER_MODELS[0];
    const targetPath = path.join(modelsDir, spec.fileName);

    if (fs.existsSync(targetPath) && fs.statSync(targetPath).size > 20 * 1024 * 1024) {
        return { modelPath: targetPath, modelId: spec.id };
    }

    const downloadModel = async (opt: VideoWhisperModelOption): Promise<string | null> => {
        const dest = path.join(modelsDir, opt.fileName);
        if (fs.existsSync(dest) && fs.statSync(dest).size > 20 * 1024 * 1024) return dest;
        const partPath = `${dest}.part`;
        try {
            console.log(`⬇️ [FlashSubs] Downloading Whisper quality model ${opt.fileName} (~${opt.sizeMb} MB)...`);
            onProgress?.(0, `Downloading ${opt.label} (${opt.sizeMb} MB)`);
            const res = await axios.get(opt.url, {
                responseType: 'stream',
                timeout: 15 * 60 * 1000,
                maxRedirects: 5,
                headers: { 'User-Agent': 'Schedulearr/FlashSubs' }
            });
            const totalBytes = Number(res.headers['content-length'] || opt.sizeMb * 1024 * 1024);
            let received = 0;
            const writer = fs.createWriteStream(partPath);
            await new Promise<void>((resolve, reject) => {
                res.data.on('data', (chunk: Buffer) => {
                    received += chunk.length;
                    const pct = Math.min(99, Math.round((received / Math.max(1, totalBytes)) * 100));
                    onProgress?.(pct, `Downloading ${opt.label} (${Math.round(received / 1048576)}/${Math.round(totalBytes / 1048576)} MB)`);
                });
                res.data.pipe(writer);
                writer.on('finish', resolve);
                writer.on('error', reject);
                res.data.on('error', reject);
            });
            if (fs.existsSync(partPath) && fs.statSync(partPath).size > 20 * 1024 * 1024) {
                fs.renameSync(partPath, dest);
                console.log(`✅ [FlashSubs] Whisper model ready: ${dest}`);
                onProgress?.(100, `${opt.label} ready`);
                return dest;
            }
        } catch (err: any) {
            console.warn(`⚠️ [FlashSubs] Failed downloading ${opt.fileName}: ${err?.message || err}`);
            try { if (fs.existsSync(partPath)) fs.unlinkSync(partPath); } catch {}
        }
        return null;
    };

    const downloaded = await downloadModel(spec);
    if (downloaded) return { modelPath: downloaded, modelId: spec.id };

    // Fallback chain: any already-installed model (best first), else small -> tiny
    for (const fallback of VIDEO_WHISPER_MODELS) {
        const p = path.join(modelsDir, fallback.fileName);
        if (fs.existsSync(p) && fs.statSync(p).size > 20 * 1024 * 1024) {
            return { modelPath: p, modelId: fallback.id };
        }
    }

    const tinyPath = await ensureLocalWhisperModel();
    return { modelPath: tinyPath, modelId: 'tiny' };
}

// ── Language Helpers & Subtitle Detection ──

const LANG_NAME_TO_CODE: Record<string, string> = {
    english: 'en', eng: 'en', en: 'en',
    portuguese: 'pt', por: 'pt', pt: 'pt', 'pt-pt': 'pt', 'pt-br': 'pt-br', pob: 'pt-br',
    spanish: 'es', spa: 'es', es: 'es',
    french: 'fr', fre: 'fr', fra: 'fr', fr: 'fr',
    german: 'de', ger: 'de', deu: 'de', de: 'de',
    italian: 'it', ita: 'it', it: 'it',
    dutch: 'nl', dut: 'nl', nld: 'nl', nl: 'nl',
    polish: 'pl', pol: 'pl', pl: 'pl',
    japanese: 'ja', jpn: 'ja', ja: 'ja',
    korean: 'ko', kor: 'ko', ko: 'ko',
    chinese: 'zh', chi: 'zh', zho: 'zh', zh: 'zh',
    russian: 'ru', rus: 'ru', ru: 'ru',
    swedish: 'sv', swe: 'sv', sv: 'sv',
    turkish: 'tr', tur: 'tr', tr: 'tr',
    arabic: 'ar', ara: 'ar', ar: 'ar'
};

function normalizeLangToken(raw?: string | null): string {
    if (!raw) return '';
    const clean = raw.toLowerCase().trim();
    if (LANG_NAME_TO_CODE[clean]) return LANG_NAME_TO_CODE[clean];
    const two = clean.slice(0, 2);
    if (LANG_NAME_TO_CODE[two]) return LANG_NAME_TO_CODE[two];
    return '';
}

function parseRadarrMediaInfoSubs(raw?: string | null): string[] {
    if (!raw || typeof raw !== 'string') return [];
    const tokens = raw.split(/[\/,;|]+/).map(s => s.trim()).filter(Boolean);
    const out = new Set<string>();
    for (const t of tokens) {
        const code = normalizeLangToken(t);
        if (code) out.add(code);
        else if (t.length >= 2 && t.length <= 16 && !/^none|unknown|und$/i.test(t)) out.add(t.toLowerCase());
    }
    return Array.from(out);
}

export function detectExternalSubtitlesForVideo(videoPath: string): {
    languages: string[];
    files: string[];
} {
    const languages = new Set<string>();
    const files: string[] = [];
    try {
        const dir = path.dirname(videoPath);
        if (!fs.existsSync(dir)) return { languages: [], files: [] };
        const base = path.basename(videoPath, path.extname(videoPath)).toLowerCase();
        const entries = fs.readdirSync(dir);
        for (const f of entries) {
            const ext = path.extname(f).toLowerCase();
            if (!['.srt', '.vtt', '.ass', '.ssa', '.sub'].includes(ext)) continue;
            const lower = f.toLowerCase();
            if (!lower.startsWith(base)) continue;
            const full = path.join(dir, f);
            try {
                if (fs.statSync(full).size < 32) continue;
            } catch {
                continue;
            }
            files.push(full);
            const suffix = lower.slice(base.length, lower.length - ext.length); // e.g. ".pt" or ".pt-br.sdh"
            const parts = suffix.split('.').filter(Boolean).filter(p => !['sdh', 'hi', 'forced', 'default', 'cc', 'flashsubs'].includes(p));
            const matched = parts.map(normalizeLangToken).find(Boolean);
            languages.add(matched || 'und');
        }
    } catch {}
    return { languages: Array.from(languages), files };
}

interface ProbedVideoInfo {
    durationSec: number;
    bestAudioIndex: number;
    audioChannels: number;
    audioLanguage: string;
    embeddedSubLanguages: string[];
}

export async function probeVideoFile(videoPath: string): Promise<ProbedVideoInfo> {
    return new Promise((resolve) => {
        const fallback: ProbedVideoInfo = {
            durationSec: 7200,
            bestAudioIndex: 0,
            audioChannels: 2,
            audioLanguage: 'und',
            embeddedSubLanguages: []
        };
        try {
            const proc = spawn('ffprobe', [
                '-v', 'quiet',
                '-print_format', 'json',
                '-show_format',
                '-show_streams',
                videoPath
            ]);
            let stdout = '';
            proc.stdout.on('data', (d) => { stdout += d.toString(); });
            const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} resolve(fallback); }, 25000);
            proc.on('close', () => {
                clearTimeout(timer);
                try {
                    const data = JSON.parse(stdout || '{}');
                    const durationSec = Math.max(60, Math.round(Number(data?.format?.duration || 0)));
                    const streams: any[] = Array.isArray(data?.streams) ? data.streams : [];
                    const audioStreams = streams.filter(s => s.codec_type === 'audio');
                    const subStreams = streams.filter(s => s.codec_type === 'subtitle');

                    // Prefer non-commentary default or English audio stream
                    let bestIdx = 0;
                    let bestScore = -999;
                    audioStreams.forEach((a, idx) => {
                        let score = 0;
                        const title = String(a?.tags?.title || '').toLowerCase();
                        const lang = normalizeLangToken(a?.tags?.language);
                        if (/commentary|director|audio\s*description|descriptive/i.test(title)) score -= 100;
                        if (a?.disposition?.default) score += 20;
                        if (lang === 'en') score += 10;
                        if (Number(a?.channels || 0) >= 6) score += 5;
                        if (score > bestScore) {
                            bestScore = score;
                            bestIdx = idx;
                        }
                    });

                    const chosenAudio = audioStreams[bestIdx] || audioStreams[0];
                    const embeddedSubs = Array.from(
                        new Set(
                            subStreams
                                .map(s => normalizeLangToken(s?.tags?.language) || String(s?.tags?.language || 'und').toLowerCase())
                                .filter(Boolean)
                        )
                    );

                    resolve({
                        durationSec: durationSec || 7200,
                        bestAudioIndex: bestIdx,
                        audioChannels: Number(chosenAudio?.channels || 2),
                        audioLanguage: normalizeLangToken(chosenAudio?.tags?.language) || 'und',
                        embeddedSubLanguages: embeddedSubs
                    });
                } catch {
                    resolve(fallback);
                }
            });
            proc.on('error', () => {
                clearTimeout(timer);
                resolve(fallback);
            });
        } catch {
            resolve(fallback);
        }
    });
}

// ── Subtitle Cleaning, Branding & Resilient Translation ──

const HALLUCINATION_PATTERNS = [
    /^thank you for watching\.?!*$/i,
    /^thanks for watching\.?!*$/i,
    /^please subscribe\.?!*$/i,
    /^subscribe to/i,
    /^subtitles? by/i,
    /^translated by/i,
    /^captioned by/i,
    /^www\.[a-z0-9.-]+/i,
    /^\[?(music|applause|laughter|silence|blank_audio|inaudible|no audio)\]?$/i,
    /^\((music|applause|laughter|silence)\)$/i,
    /^♪+\s*♪*$/
];

function cleanAndNormalizeSubtitleLines(rawLines: SttTranscriptLine[]): SttTranscriptLine[] {
    if (!rawLines || rawLines.length === 0) return [];
    const sorted = [...rawLines].sort((a, b) => a.time - b.time);
    const cleaned: SttTranscriptLine[] = [];
    let repeatCount = 0;
    let lastNorm = '';

    for (const line of sorted) {
        const text = String(line.text || '')
            .replace(/\s+/g, ' ')
            .replace(/\[_?TT_\d+\]/g, '')
            .trim();
        if (!text || text.length < 2) continue;
        if (HALLUCINATION_PATTERNS.some(re => re.test(text))) continue;

        const norm = text.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!norm) continue;
        if (norm === lastNorm) {
            repeatCount++;
            if (repeatCount >= 2) continue;
        } else {
            repeatCount = 0;
            lastNorm = norm;
        }

        const startSec = Math.max(0, Number(line.time) || 0);
        const rawEnd = line.endTime && line.endTime > startSec ? line.endTime : startSec + 3.5;
        const endSec = Math.min(startSec + 7.5, Math.max(startSec + 0.8, rawEnd));

        if (cleaned.length > 0) {
            const prev = cleaned[cleaned.length - 1];
            if (prev.endTime && prev.endTime > startSec) {
                prev.endTime = Math.max(prev.time + 0.5, startSec - 0.05);
            }
        }

        cleaned.push({ time: startSec, endTime: endSec, text });
    }

    return cleaned;
}

function addFlashSubsHeaderCue(srtContent: string, langCode: string): string {
    const brand = getVideoSubBrandLabel();
    const label = `${brand} - ${langCode.toUpperCase()}`;
    const clean = srtContent.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
    if (!clean) return `1\n00:00:00,500 --> 00:00:04,000\n${label}\n`;

    // Avoid duplicating header if already present
    if (clean.slice(0, 220).toLowerCase().includes(brand.toLowerCase())) {
        return clean + '\n';
    }

    const blocks = clean.split(/\n\s*\n/).filter(b => b.trim().length > 0);
    // Inspect first timestamp to ensure zero overlap
    const firstMatch = blocks[0]?.match(/(\d{2}):(\d{2}):(\d{2}),(\d{3})/);
    const firstSec = firstMatch
        ? parseInt(firstMatch[1], 10) * 3600 + parseInt(firstMatch[2], 10) * 60 + parseInt(firstMatch[3], 10) + parseInt(firstMatch[4], 10) / 1000
        : 10;

    if (firstSec < 1.8) {
        return clean + '\n';
    }

    const headerEnd = firstSec >= 4.2 ? '00:00:03,800' : `00:00:0${Math.max(1, Math.floor(firstSec - 0.3))},500`;
    const renumbered = blocks.map((blk, i) => {
        const lines = blk.split('\n');
        if (lines.length >= 2 && /^\d+$/.test(lines[0].trim())) {
            lines[0] = String(i + 2);
            return lines.join('\n');
        }
        return blk;
    });

    return `1\n00:00:00,500 --> ${headerEnd}\n${label}\n\n${renumbered.join('\n\n')}\n`;
}

export async function translateSrtContent(
    srt: string,
    targetLang: string,
    onProgress?: (pct: number) => void
): Promise<string> {
    const cleanLang = (targetLang || 'en').toLowerCase().trim();
    const langSpec = SUPPORTED_SUBTITLE_LANGUAGES.find(l => l.code === cleanLang);
    const tl = langSpec?.translateCode || cleanLang;

    if (!srt || srt.trim().length === 0) return srt;
    if (cleanLang === 'en') return srt;

    const blocks = srt.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split(/\n\s*\n/).filter(b => b.trim().length > 0);
    if (blocks.length === 0) return srt;

    const parsedBlocks = blocks.map((block, idx) => {
        const lines = block.split('\n');
        if (lines.length >= 3) {
            return {
                seq: lines[0].trim() || String(idx + 1),
                time: lines[1].trim(),
                text: lines.slice(2).join(' ').trim()
            };
        }
        return { seq: String(idx + 1), time: '', text: block.trim() };
    });

    const translatedBlocks: Array<{ seq: string; time: string; text: string }> = [];
    const batchSize = 20;
    const totalBatches = Math.max(1, Math.ceil(parsedBlocks.length / batchSize));

    for (let bIdx = 0; bIdx < totalBatches; bIdx++) {
        if (state.cancelRequested) break;
        const chunk = parsedBlocks.slice(bIdx * batchSize, (bIdx + 1) * batchSize);
        const dialogueLines = chunk.map(c => c.text.replace(/\r?\n/g, ' ').trim());
        const combinedText = dialogueLines.join('\n');

        let translatedLines: string[] = [];

        // Tier 1: Google Translate dict-chrome-ex (source = en master -> target language)
        for (let attempt = 0; attempt < 2 && translatedLines.length !== chunk.length; attempt++) {
            try {
                const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(combinedText)}`;
                const res = await axios.get(url, { timeout: 12000, headers: { 'User-Agent': 'Mozilla/5.0' } });
                let transStr = '';
                if (Array.isArray(res.data)) {
                    if (typeof res.data[0] === 'string') transStr = res.data[0];
                    else if (Array.isArray(res.data[0]) && typeof res.data[0][0] === 'string') transStr = res.data[0][0];
                }
                if (transStr) {
                    const splitOut = transStr.split('\n');
                    if (splitOut.length === dialogueLines.length) {
                        translatedLines = splitOut;
                    }
                }
            } catch {
                await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
            }
        }

        // Tier 2: Google Translate gtx endpoint (JSON sentence array)
        if (translatedLines.length !== chunk.length) {
            try {
                const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(combinedText)}`;
                const res = await axios.get(url, { timeout: 12000, headers: { 'User-Agent': 'Mozilla/5.0' } });
                const segs = Array.isArray(res.data?.[0]) ? res.data[0] : [];
                const joined = segs.map((s: any) => (Array.isArray(s) ? String(s[0] || '') : '')).join('');
                const splitOut = joined.split('\n');
                if (splitOut.length === dialogueLines.length) {
                    translatedLines = splitOut;
                }
            } catch {}
        }

        // Tier 3: Configured Gemini LLM batch fallback (only if key available & AI not paused)
        if (translatedLines.length !== chunk.length && !isAiGloballyPaused()) {
            try {
                const studioCfg = getAudiobookStudioConfig();
                const geminiKey = studioCfg.geminiApiKey || (studioCfg.apiKeys || []).find(k => k.provider === 'gemini' && k.valid)?.key;
                if (geminiKey) {
                    const numbered = dialogueLines.map((l, i) => `${i + 1}|${l}`).join('\n');
                    const resp = await axios.post(
                        `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${encodeURIComponent(geminiKey)}`,
                        {
                            contents: [{
                                parts: [{
                                    text: `Translate each numbered subtitle line from English to ${langSpec?.name || tl}. Keep EXACTLY the same "N|translated text" format, one per line, no extra text.\n\n${numbered}`
                                }]
                            }],
                            generationConfig: { temperature: 0.1, maxOutputTokens: 4096 }
                        },
                        { timeout: 25000 }
                    );
                    const outText = String(resp.data?.candidates?.[0]?.content?.parts?.[0]?.text || '');
                    const outLines = outText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
                    const mapped = new Array<string>(chunk.length).fill('');
                    for (const ol of outLines) {
                        const m = ol.match(/^(\d+)\s*\|\s*(.+)$/);
                        if (m) {
                            const idx = parseInt(m[1], 10) - 1;
                            if (idx >= 0 && idx < chunk.length) mapped[idx] = m[2].trim();
                        }
                    }
                    if (mapped.filter(Boolean).length >= Math.floor(chunk.length * 0.8)) {
                        translatedLines = mapped.map((v, i) => v || dialogueLines[i]);
                    }
                }
            } catch {}
        }

        // Tier 4: MyMemory per-line fallback
        if (translatedLines.length !== chunk.length) {
            translatedLines = [];
            for (const item of chunk) {
                if (!item.text || item.text.startsWith('[')) {
                    translatedLines.push(item.text);
                    continue;
                }
                try {
                    const myMemUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(item.text)}&langpair=en|${encodeURIComponent(tl)}`;
                    const mmRes = await axios.get(myMemUrl, { timeout: 5000 });
                    const trans = mmRes.data?.responseData?.translatedText;
                    translatedLines.push(trans && !String(trans).includes('MYMEMORY WARNING') ? String(trans) : item.text);
                } catch {
                    translatedLines.push(item.text);
                }
                await new Promise(r => setTimeout(r, 120));
            }
        }

        chunk.forEach((item, idx) => {
            translatedBlocks.push({
                seq: item.seq || String(translatedBlocks.length + 1),
                time: item.time,
                text: (translatedLines[idx] || item.text).trim()
            });
        });

        onProgress?.(Math.round(((bIdx + 1) / totalBatches) * 100));
        await new Promise(r => setTimeout(r, 320)); // polite rate-limit pacing
    }

    return translatedBlocks
        .filter(b => b.time && b.text)
        .map((b, i) => `${i + 1}\n${b.time}\n${b.text}`)
        .join('\n\n') + '\n';
}

// ── File Resolution & Plex-Compatible Saving ──

export function findVideoPathForMedia(titleOrFile: string, mediaType?: string): string | null {
    if (!titleOrFile) return null;
    const clean = titleOrFile.trim();

    if (fs.existsSync(clean)) return clean;
    const resolved = resolveAccessibleMediaPath(clean, mediaType as any);
    if (resolved && fs.existsSync(resolved)) return resolved;

    try {
        const instances = getInstances();
        for (const inst of instances) {
            if (inst.type === 'radarr' && (!mediaType || mediaType === 'movie')) {
                const movies = getMediaCache(inst.id, 'radarr_movies') || [];
                for (const m of movies) {
                    const mPath = m.movieFile?.path || m.path;
                    if (!mPath) continue;
                    const mBase = path.basename(mPath, path.extname(mPath)).toLowerCase();
                    const qClean = clean.toLowerCase();
                    if (mBase === qClean || m.title?.toLowerCase() === qClean || mBase.includes(qClean) || qClean.includes(mBase)) {
                        const acc = resolveAccessibleMediaPath(mPath, 'movie');
                        if (acc && fs.existsSync(acc)) return acc;
                    }
                }
            }
            if (inst.type === 'sonarr' && (!mediaType || mediaType === 'episode')) {
                const series = getMediaCache(inst.id, 'sonarr_series') || [];
                for (const s of series) {
                    const sTitle = (s.title || '').toLowerCase();
                    if (clean.toLowerCase().includes(sTitle) || sTitle.includes(clean.toLowerCase())) {
                        const sPath = s.path;
                        if (sPath) {
                            const acc = resolveAccessibleMediaPath(sPath, 'episode');
                            if (acc && fs.existsSync(acc)) {
                                try {
                                    const entries = fs.readdirSync(acc);
                                    for (const f of entries) {
                                        if (['.mkv', '.mp4', '.avi', '.m4v'].includes(path.extname(f).toLowerCase())) {
                                            if (f.toLowerCase().includes(clean.toLowerCase()) || clean.toLowerCase().includes(path.basename(f, path.extname(f)).toLowerCase())) {
                                                return path.join(acc, f);
                                            }
                                        }
                                    }
                                } catch {}
                            }
                        }
                    }
                }
            }
        }
    } catch {}

    const roots = [
        '/mnt/user/NAS_PlexMedia/Movies',
        '/mnt/user/NAS_PlexMedia/Series',
        '/mnt/user/NAS_PlexMedia/Anime',
        '/mnt/user/data/media/movies',
        '/mnt/user/data/media/tv',
        '/data/media/movies',
        '/data/media/tv'
    ];

    for (const root of roots) {
        if (!fs.existsSync(root)) continue;
        try {
            const candidateDir = path.join(root, titleOrFile);
            if (fs.existsSync(candidateDir)) {
                const stat = fs.statSync(candidateDir);
                if (stat.isDirectory()) {
                    const entries = fs.readdirSync(candidateDir);
                    const vid = entries.find(e => ['.mkv', '.mp4', '.avi', '.m4v'].includes(path.extname(e).toLowerCase()));
                    if (vid) return path.join(candidateDir, vid);
                } else if (['.mkv', '.mp4', '.avi', '.m4v'].includes(path.extname(candidateDir).toLowerCase())) {
                    return candidateDir;
                }
            }
        } catch {}
    }

    return null;
}

/**
 * Saves a Plex-detectable companion subtitle alongside the video file:
 *   <videoBase>.<plexLang>.[modifier].srt
 * Encoded in clean UTF-8 without BOM with recognizable `FlashSubs - <LANG>` opening cue.
 */
export function saveCompanionSubtitle(params: {
    videoPath: string;
    langCode: string;
    content: string;
    modifier?: 'forced' | 'sdh' | 'default';
    includeBrandCue?: boolean;
}): {
    success: boolean;
    savedPath: string;
    isAlongsideVideo: boolean;
    error?: string;
} {
    const { videoPath, langCode, content, modifier, includeBrandCue = true } = params;
    const cleanLang = (langCode || 'en').toLowerCase().trim();
    const plexLang = cleanLang === 'pt-br' ? 'pt-BR' : cleanLang;
    const branded = includeBrandCue ? addFlashSubsHeaderCue(content, cleanLang) : content;
    const cleanContent = branded.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim() + '\n';

    const resolvedVideo = resolveAccessibleMediaPath(videoPath) || videoPath;
    const videoDir = path.dirname(resolvedVideo);
    const videoExt = path.extname(resolvedVideo);
    const videoBase = path.basename(resolvedVideo, videoExt);

    const parts = [videoBase, plexLang];
    if (modifier) parts.push(modifier);
    parts.push('srt');
    const companionPath = path.join(videoDir, parts.join('.'));

    try {
        if (fs.existsSync(videoDir)) {
            fs.writeFileSync(companionPath, cleanContent, 'utf8');
            console.log(`✅ [FlashSubs] Saved Plex companion subtitle: ${companionPath}`);
            return { success: true, savedPath: companionPath, isAlongsideVideo: true };
        }
    } catch (writeErr: any) {
        console.warn(`⚠️ [FlashSubs] Cannot write to ${companionPath}: ${writeErr.message}. Falling back to appdata...`);
    }

    const fallbackDir = path.join(process.cwd(), 'data', 'subtitles');
    if (!fs.existsSync(fallbackDir)) fs.mkdirSync(fallbackDir, { recursive: true });
    const fallbackPath = path.join(fallbackDir, parts.join('.'));
    try {
        fs.writeFileSync(fallbackPath, cleanContent, 'utf8');
        return { success: true, savedPath: fallbackPath, isAlongsideVideo: false };
    } catch (err: any) {
        return { success: false, savedPath: fallbackPath, isAlongsideVideo: false, error: err.message };
    }
}

/**
 * Optionally embeds generated SRT tracks into an MKV container using lossless `-c copy`
 * with explicit track title metadata (e.g. `FlashSubs - PT`) so Plex's subtitle dropdown
 * literally displays `FlashSubs - PT`. Uses atomic temp-file swap + size verification.
 */
async function embedSubtitlesIntoMkvSafely(
    videoPath: string,
    tracks: Array<{ subPath: string; langCode: string; title: string }>
): Promise<boolean> {
    if (!videoPath.toLowerCase().endsWith('.mkv') || tracks.length === 0) return false;
    if (!fs.existsSync(videoPath)) return false;

    const origSize = fs.statSync(videoPath).size;
    if (origSize < 1024 * 1024) return false;

    // Count existing subtitle streams to append cleanly
    const existingSubCount = await new Promise<number>((resolve) => {
        const p = spawn('ffprobe', ['-v', 'quiet', '-select_streams', 's', '-show_entries', 'stream=index', '-of', 'csv=p=0', videoPath]);
        let out = '';
        p.stdout.on('data', d => { out += d.toString(); });
        p.on('close', () => resolve(out.trim() ? out.trim().split('\n').length : 0));
        p.on('error', () => resolve(0));
    });

    const dir = path.dirname(videoPath);
    const base = path.basename(videoPath, '.mkv');
    const tmpMkv = path.join(dir, `.${base}.flashsubs_tmp_${Date.now()}.mkv`);

    const args: string[] = ['-y', '-i', videoPath];
    for (const t of tracks) {
        args.push('-i', t.subPath);
    }
    args.push('-map', '0');
    tracks.forEach((_, idx) => {
        args.push('-map', `${idx + 1}:0`);
    });
    args.push('-c', 'copy', '-c:s', 'srt');
    tracks.forEach((t, idx) => {
        const sIdx = existingSubCount + idx;
        const spec = SUPPORTED_SUBTITLE_LANGUAGES.find(l => l.code === t.langCode.toLowerCase());
        args.push(`-metadata:s:s:${sIdx}`, `language=${spec?.iso3 || 'und'}`);
        args.push(`-metadata:s:s:${sIdx}`, `title=${t.title}`);
        args.push(`-disposition:s:${sIdx}`, '0');
    });
    args.push(tmpMkv);

    const ok = await new Promise<boolean>((resolve) => {
        const ff = spawn('ffmpeg', args);
        if (state.activeJob) state.activeJob.childProcess = ff;
        const timer = setTimeout(() => { try { ff.kill('SIGKILL'); } catch {} resolve(false); }, 30 * 60 * 1000);
        ff.on('close', (code) => {
            clearTimeout(timer);
            resolve(code === 0);
        });
        ff.on('error', () => {
            clearTimeout(timer);
            resolve(false);
        });
    });

    try {
        if (ok && fs.existsSync(tmpMkv)) {
            const newSize = fs.statSync(tmpMkv).size;
            if (newSize >= origSize * 0.95) {
                fs.renameSync(tmpMkv, videoPath);
                console.log(`✅ [FlashSubs] Embedded ${tracks.length} named subtitle track(s) into MKV: ${videoPath}`);
                return true;
            }
        }
    } catch (err: any) {
        console.warn(`⚠️ [FlashSubs] Atomic MKV swap failed: ${err?.message || err}`);
    }
    try { if (fs.existsSync(tmpMkv)) fs.unlinkSync(tmpMkv); } catch {}
    return false;
}

/**
 * Triggers a targeted single-folder Plex library scan so newly created FlashSubs appear immediately in Plex.
 */
async function triggerPlexFolderRefresh(videoDir: string): Promise<void> {
    try {
        const plexInstances = getInstances().filter(i => i.type === 'plex' && i.enabled && i.url && i.api_key);
        for (const plex of plexInstances) {
            try {
                const base = plex.url.replace(/\/$/, '');
                const secRes = await axios.get(`${base}/library/sections`, {
                    headers: { 'X-Plex-Token': plex.api_key, Accept: 'application/json' },
                    timeout: 5000
                });
                const dirs: any[] = secRes.data?.MediaContainer?.Directory || [];
                for (const d of dirs) {
                    if (d.type !== 'movie' && d.type !== 'show') continue;
                    const locs: string[] = (d.Location || []).map((l: any) => String(l.path || ''));
                    const matchedLoc = locs.find(loc => {
                        const tail = path.basename(loc).toLowerCase();
                        return videoDir.toLowerCase().includes(loc.toLowerCase()) || (tail && videoDir.toLowerCase().includes(`/${tail}/`));
                    });
                    if (matchedLoc) {
                        // Translate container path back into Plex's configured location root if needed
                        const tail = path.basename(matchedLoc);
                        const idx = videoDir.toLowerCase().indexOf(`/${tail.toLowerCase()}/`);
                        const plexTargetPath = idx >= 0 ? path.join(matchedLoc, videoDir.slice(idx + tail.length + 2)) : videoDir;
                        await axios.get(
                            `${base}/library/sections/${d.key}/refresh?path=${encodeURIComponent(plexTargetPath)}`,
                            { headers: { 'X-Plex-Token': plex.api_key }, timeout: 5000 }
                        );
                        console.log(`🔄 [FlashSubs] Triggered Plex folder scan on "${d.title}" -> ${plexTargetPath}`);
                    }
                }
            } catch {}
        }
    } catch {}
}

export function syncSubtitlesToMediaFolders(): {
    scanned: number;
    migrated: number;
    alreadyCompanion: number;
    failed: number;
    details: Array<{ file: string; targetPath?: string; status: 'migrated' | 'already_present' | 'no_video_found' | 'error'; error?: string }>;
} {
    const subDir = path.join(process.cwd(), 'data', 'subtitles');
    if (!fs.existsSync(subDir)) {
        return { scanned: 0, migrated: 0, alreadyCompanion: 0, failed: 0, details: [] };
    }

    const files = fs.readdirSync(subDir);
    let scanned = 0;
    let migrated = 0;
    let alreadyCompanion = 0;
    let failed = 0;
    const details: any[] = [];
    const existingDbSubs = getVideoAiSubtitles(1000);

    for (const f of files) {
        if (!f.endsWith('.srt') && !f.endsWith('.vtt')) continue;
        scanned++;
        const fullSource = path.join(subDir, f);
        const ext = path.extname(f);
        const baseWithoutExt = path.basename(f, ext);

        const parts = baseWithoutExt.split('.');
        let langCode = 'en';
        let mediaTitle = baseWithoutExt;

        if (parts.length > 1 && parts[parts.length - 1].length <= 5) {
            langCode = parts[parts.length - 1].toLowerCase();
            mediaTitle = parts.slice(0, -1).join('.');
        }

        const dbMatch = existingDbSubs.find(s =>
            s.sub_path === fullSource ||
            path.basename(s.sub_path) === f ||
            (s.media_title && s.media_title.toLowerCase() === mediaTitle.toLowerCase() && s.language === langCode)
        );

        let videoPath = dbMatch?.video_path || '';
        if (!videoPath || !fs.existsSync(videoPath)) {
            videoPath = findVideoPathForMedia(mediaTitle) || '';
        }

        if (!videoPath || !fs.existsSync(videoPath)) {
            failed++;
            details.push({ file: f, status: 'no_video_found', error: 'Matching video file not found in media library' });
            continue;
        }

        const videoDir = path.dirname(videoPath);
        const videoBase = path.basename(videoPath, path.extname(videoPath));
        const plexLang = langCode === 'pt-br' ? 'pt-BR' : langCode;
        const targetCompanion = path.join(videoDir, `${videoBase}.${plexLang}.srt`);

        try {
            const rawContent = fs.readFileSync(fullSource, 'utf8');
            const cleanContent = rawContent.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim() + '\n';

            if (!fs.existsSync(targetCompanion) || fs.statSync(targetCompanion).size === 0) {
                fs.writeFileSync(targetCompanion, cleanContent, 'utf8');
                migrated++;
                details.push({ file: f, targetPath: targetCompanion, status: 'migrated' });

                if (dbMatch) {
                    upsertVideoAiSubtitle({
                        ...dbMatch,
                        video_path: videoPath,
                        sub_path: targetCompanion,
                        sub_size_bytes: Buffer.byteLength(cleanContent, 'utf8'),
                        updated_at: new Date().toISOString()
                    });
                }

                try { fs.unlinkSync(fullSource); } catch {}
            } else {
                alreadyCompanion++;
                details.push({ file: f, targetPath: targetCompanion, status: 'already_present' });
                try { fs.unlinkSync(fullSource); } catch {}
            }
        } catch (err: any) {
            failed++;
            details.push({ file: f, status: 'error', error: err.message });
        }
    }

    return { scanned, migrated, alreadyCompanion, failed, details };
}

export async function translateExistingSubtitle(params: {
    videoPath?: string;
    subId?: string;
    targetLangs?: string[];
}): Promise<{
    success: boolean;
    subtitles?: VideoAiSubtitle[];
    error?: string;
}> {
    const { videoPath: rawVideoPath, subId, targetLangs } = params;
    const langs = Array.isArray(targetLangs) && targetLangs.length > 0
        ? targetLangs
        : getTargetSubtitleLanguages();

    let sourceSrtPath = '';
    let resolvedVideoPath = '';
    let mediaTitle = '';
    let mediaType: 'movie' | 'episode' | 'recording' = 'movie';
    let libraryId = '';
    let libraryName = '';

    if (subId) {
        const subs = getVideoAiSubtitles(500);
        const match = subs.find(s => s.id === subId);
        if (match) {
            sourceSrtPath = match.sub_path;
            resolvedVideoPath = match.video_path;
            mediaTitle = match.media_title;
            mediaType = (match.media_type as any) || 'movie';
            libraryId = match.library_id || '';
            libraryName = match.library_name || '';
        }
    }

    if (!sourceSrtPath && rawVideoPath) {
        resolvedVideoPath = resolveAccessibleMediaPath(rawVideoPath) || rawVideoPath;
        const videoDir = path.dirname(resolvedVideoPath);
        const videoBase = path.basename(resolvedVideoPath, path.extname(resolvedVideoPath));
        mediaTitle = videoBase;
        const candidateEn = path.join(videoDir, `${videoBase}.en.srt`);
        const candidateDefault = path.join(videoDir, `${videoBase}.srt`);
        if (fs.existsSync(candidateEn)) sourceSrtPath = candidateEn;
        else if (fs.existsSync(candidateDefault)) sourceSrtPath = candidateDefault;
    }

    if (!sourceSrtPath || !fs.existsSync(sourceSrtPath)) {
        return { success: false, error: 'Source subtitle file not found on disk' };
    }

    const srtContent = fs.readFileSync(sourceSrtPath, 'utf8');
    const videoBase = path.basename(resolvedVideoPath || sourceSrtPath, path.extname(resolvedVideoPath || sourceSrtPath)).replace(/\.[a-z-]{2,5}$/i, '');
    const createdSubs: VideoAiSubtitle[] = [];
    const brand = getVideoSubBrandLabel();

    for (const lCode of langs) {
        const cleanCode = lCode.toLowerCase().trim();
        const langSpec = SUPPORTED_SUBTITLE_LANGUAGES.find(l => l.code === cleanCode);
        const langName = langSpec?.name || cleanCode.toUpperCase();
        const tStart = Date.now();
        const translated = await translateSrtContent(srtContent, cleanCode);

        const saveRes = saveCompanionSubtitle({
            videoPath: resolvedVideoPath || sourceSrtPath,
            langCode: cleanCode,
            content: translated,
            includeBrandCue: true
        });
        const savedPath = saveRes.savedPath;
        const fileSize = fs.existsSync(savedPath) ? fs.statSync(savedPath).size : Buffer.byteLength(translated, 'utf8');
        const dur = Date.now() - tStart;

        const subRecord: VideoAiSubtitle = {
            id: `sub_${crypto.createHash('md5').update(`${resolvedVideoPath}:${cleanCode}`).digest('hex').slice(0, 12)}`,
            video_path: resolvedVideoPath,
            media_title: mediaTitle || videoBase,
            media_type: mediaType,
            library_id: libraryId,
            library_name: libraryName,
            language: cleanCode,
            language_name: `${brand} - ${cleanCode.toUpperCase()} (${langName})`,
            sub_path: savedPath,
            sub_size_bytes: fileSize,
            status: 'completed',
            duration_ms: dur,
            cpu_power_pct: 0,
            cpu_threads: 1,
            updated_at: new Date().toISOString()
        };

        upsertVideoAiSubtitle(subRecord);
        logVideoAiHistory({
            id: `hist_${Date.now()}_${cleanCode}_${Math.random().toString(36).substring(2, 6)}`,
            video_path: resolvedVideoPath,
            media_title: mediaTitle || videoBase,
            library_id: libraryId,
            library_name: libraryName,
            language: cleanCode,
            action: 'translate_subtitle',
            status: 'completed',
            duration_ms: dur,
            cpu_power_pct: 0,
            cpu_threads: 1,
            details: `${brand} - ${cleanCode.toUpperCase()} translated & saved for Plex`
        });

        createdSubs.push(subRecord);
    }

    if (resolvedVideoPath) {
        void triggerPlexFolderRefresh(path.dirname(resolvedVideoPath));
    }

    return { success: true, subtitles: createdSubs };
}

// ── Quality-First Local Whisper Chunk Transcription Helper ──

async function transcribeMovieChunkLocally(params: {
    videoPath: string;
    modelPath: string;
    startOffsetSec: number;
    durationSec: number;
    audioStreamIndex: number;
    audioChannels: number;
    cpuThreads: number;
}): Promise<{ ok: boolean; eof: boolean; lines: SttTranscriptLine[]; error?: string }> {
    const { videoPath, modelPath, startOffsetSec, durationSec, audioStreamIndex, audioChannels, cpuThreads } = params;
    const tmpDir = os.tmpdir();
    const tmpId = `flashsubs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const tmpWav = path.join(tmpDir, `${tmpId}.wav`);
    const outPrefix = path.join(tmpDir, `${tmpId}_out`);
    const srtOut = `${outPrefix}.srt`;

    const cleanup = () => {
        try { if (fs.existsSync(tmpWav)) fs.unlinkSync(tmpWav); } catch {}
        try { if (fs.existsSync(srtOut)) fs.unlinkSync(srtOut); } catch {}
    };

    try {
        // 1. Extract 16kHz dialogue-enhanced mono WAV via FFmpeg
        const audioFilter =
            audioChannels >= 6
                ? 'pan=mono|c0=0.15*FL+0.15*FR+0.70*FC,highpass=f=80,lowpass=f=7500,dynaudnorm=f=150:g=15'
                : 'highpass=f=80,lowpass=f=7500,dynaudnorm=f=150:g=15';

        const extractOk = await new Promise<boolean>((resolve) => {
            const ffArgs = [
                '-y',
                '-threads', String(Math.max(1, cpuThreads)),
                '-ss', String(startOffsetSec),
                '-i', videoPath,
                '-t', String(durationSec),
                '-map', `0:a:${audioStreamIndex}`,
                '-vn',
                '-af', audioFilter,
                '-ac', '1',
                '-ar', '16000',
                '-c:a', 'pcm_s16le',
                tmpWav
            ];
            const ff = spawn('ffmpeg', ffArgs);
            if (state.activeJob) state.activeJob.childProcess = ff;
            const timer = setTimeout(() => { try { ff.kill('SIGKILL'); } catch {} resolve(false); }, 180000);
            ff.on('close', (code) => {
                clearTimeout(timer);
                resolve(code === 0);
            });
            ff.on('error', () => {
                clearTimeout(timer);
                resolve(false);
            });
        });

        // Retry extraction without complex filter if surround channel layout was non-standard
        if (!extractOk || !fs.existsSync(tmpWav) || fs.statSync(tmpWav).size < 2048) {
            await new Promise<void>((resolve) => {
                const ff = spawn('ffmpeg', [
                    '-y', '-threads', String(Math.max(1, cpuThreads)),
                    '-ss', String(startOffsetSec),
                    '-i', videoPath,
                    '-t', String(durationSec),
                    '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le',
                    tmpWav
                ]);
                if (state.activeJob) state.activeJob.childProcess = ff;
                const timer = setTimeout(() => { try { ff.kill('SIGKILL'); } catch {} resolve(); }, 180000);
                ff.on('close', () => { clearTimeout(timer); resolve(); });
                ff.on('error', () => { clearTimeout(timer); resolve(); });
            });
        }

        if (!fs.existsSync(tmpWav) || fs.statSync(tmpWav).size < 2048) {
            cleanup();
            return { ok: true, eof: true, lines: [] };
        }

        if (state.cancelRequested) {
            cleanup();
            return { ok: false, eof: false, lines: [], error: 'Cancelled' };
        }

        // 2. Run whisper-cli with quality-first flags (30-minute generous timeout per 5m chunk!)
        const whisperBin = fs.existsSync('/usr/local/bin/whisper-cli') ? '/usr/local/bin/whisper-cli' : 'whisper-cli';
        const runWhisper = (args: string[]) =>
            new Promise<boolean>((resolve) => {
                const proc = spawn(whisperBin, args);
                if (state.activeJob) state.activeJob.childProcess = proc;
                const timer = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} resolve(false); }, 30 * 60 * 1000);
                proc.on('close', (code) => {
                    clearTimeout(timer);
                    resolve(code === 0 && fs.existsSync(srtOut));
                });
                proc.on('error', () => {
                    clearTimeout(timer);
                    resolve(false);
                });
            });

        // Quality pass: beam search 5, best-of 5, hallucination threshold, auto-detect + translate to English master
        let ran = await runWhisper([
            '-m', modelPath,
            '-f', tmpWav,
            '-osrt',
            '-of', outPrefix,
            '-t', String(cpuThreads),
            '-np',
            '-l', 'auto',
            '-tr',
            '-bs', '5',
            '-bo', '5',
            '-et', '2.4',
            '-ml', '84',
            '-sow'
        ]);

        // Guaranteed-flags fallback if binary rejects an optional tuning flag
        if (!ran && !state.cancelRequested) {
            ran = await runWhisper([
                '-m', modelPath,
                '-f', tmpWav,
                '-osrt',
                '-of', outPrefix,
                '-t', String(cpuThreads),
                '-np',
                '-l', 'auto',
                '-tr'
            ]);
        }

        if (!ran || !fs.existsSync(srtOut)) {
            cleanup();
            return { ok: false, eof: false, lines: [], error: state.cancelRequested ? 'Cancelled' : 'whisper-cli failed on chunk' };
        }

        const rawSrt = fs.readFileSync(srtOut, 'utf8');
        cleanup();

        const blocks = rawSrt.split(/\r?\n\r?\n/);
        const lines: SttTranscriptLine[] = [];
        for (const b of blocks) {
            const m = b.match(/(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*\r?\n([\s\S]+)/);
            if (m) {
                const startRel = parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10) + parseInt(m[4], 10) / 1000;
                const endRel = parseInt(m[5], 10) * 3600 + parseInt(m[6], 10) * 60 + parseInt(m[7], 10) + parseInt(m[8], 10) / 1000;
                const txt = m[9].replace(/\r?\n/g, ' ').replace(/\[[_A-Z0-9\s]+\]/g, '').trim();
                if (txt && txt.length > 1) {
                    lines.push({
                        time: Math.round((startOffsetSec + startRel) * 100) / 100,
                        endTime: Math.round((startOffsetSec + endRel) * 100) / 100,
                        text: txt
                    });
                }
            }
        }

        return { ok: true, eof: false, lines };
    } catch (err: any) {
        cleanup();
        return { ok: false, eof: false, lines: [], error: err?.message || 'Chunk transcription error' };
    }
}

// ── Checkpoint Helpers ──

interface MovieCheckpoint {
    videoPath: string;
    mtimeMs: number;
    modelId: string;
    durationSec: number;
    chunkDurationSec: number;
    totalChunks: number;
    completedChunks: Record<string, SttTranscriptLine[]>;
    updatedAt: string;
}

function getCheckpointFile(videoPath: string): string {
    const hash = crypto.createHash('sha1').update(videoPath.toLowerCase()).digest('hex');
    return path.join(getCheckpointsDir(), `${hash}.json`);
}

function loadCheckpoint(videoPath: string, mtimeMs: number): MovieCheckpoint | null {
    try {
        const fp = getCheckpointFile(videoPath);
        if (!fs.existsSync(fp)) return null;
        const parsed = JSON.parse(fs.readFileSync(fp, 'utf8')) as MovieCheckpoint;
        if (parsed && Math.abs((parsed.mtimeMs || 0) - mtimeMs) < 5000 && parsed.completedChunks) {
            return parsed;
        }
    } catch {}
    return null;
}

function saveCheckpoint(cp: MovieCheckpoint): void {
    try {
        const fp = getCheckpointFile(cp.videoPath);
        fs.writeFileSync(fp, JSON.stringify(cp), 'utf8');
    } catch {}
}

function clearCheckpoint(videoPath: string): void {
    try {
        const fp = getCheckpointFile(videoPath);
        if (fs.existsSync(fp)) fs.unlinkSync(fp);
    } catch {}
}

// ── Full-Movie Quality Subtitle Generator ──

export async function processVideoSubtitleLocallyOnCpu(params: {
    videoPath: string;
    mediaTitle: string;
    targetLang?: string;
    targetLanguages?: string[];
    libraryId?: string;
    libraryName?: string;
    mediaType?: 'movie' | 'episode' | 'recording';
}): Promise<{
    success: boolean;
    paused?: boolean;
    subtitle?: VideoAiSubtitle;
    subtitles?: VideoAiSubtitle[];
    error?: string;
}> {
    const {
        videoPath: rawVideoPath,
        mediaTitle,
        targetLang,
        targetLanguages,
        libraryId = '',
        libraryName = '',
        mediaType = 'movie'
    } = params;

    const normalizedType = mediaType === 'recording' ? 'episode' : mediaType;
    const resolvedVideoPath = resolveAccessibleMediaPath(rawVideoPath, normalizedType as 'movie' | 'episode' | 'audiobook' | 'music') || rawVideoPath;
    if (!resolvedVideoPath || !fs.existsSync(resolvedVideoPath)) {
        return { success: false, error: 'Video file does not exist on disk' };
    }

    const cpuThreads = getCpuThreadsAllocation();
    const videoBase = path.basename(resolvedVideoPath, path.extname(resolvedVideoPath));
    const startTimeMs = Date.now();
    const stat = fs.statSync(resolvedVideoPath);
    const chosenModelId = getVideoWhisperModelId();
    const brand = getVideoSubBrandLabel();

    const chosenLangs = Array.isArray(targetLanguages) && targetLanguages.length > 0
        ? targetLanguages.map(l => l.toLowerCase().trim())
        : targetLang
            ? [targetLang.toLowerCase().trim()]
            : getTargetSubtitleLanguages();

    state.cancelRequested = false;
    state.activeJob = {
        title: mediaTitle || videoBase,
        videoPath: resolvedVideoPath,
        language: chosenLangs.map(l => l.toUpperCase()).join(', '),
        stage: 'probing',
        stageLabel: 'Probing movie streams',
        modelId: chosenModelId,
        currentChunk: 0,
        totalChunks: 1,
        progressPct: 1,
        startedAt: new Date().toISOString(),
        startTimeMs,
        etaSeconds: null,
        cuesDetected: 0,
        chunkTimesMs: [],
        childProcess: null
    };

    try {
        // Step 1: Probe exact duration & dialogue audio stream
        const probed = await probeVideoFile(resolvedVideoPath);
        const chunkDurationSec = 300; // 5-minute chunks for resilient checkpointing
        const totalChunks = Math.max(1, Math.ceil(probed.durationSec / chunkDurationSec));

        // Step 2: Ensure quality Whisper model is downloaded
        if (state.activeJob) {
            state.activeJob.stage = 'downloading_model';
            state.activeJob.stageLabel = `Preparing Whisper (${chosenModelId})`;
            state.activeJob.totalChunks = totalChunks;
        }
        const { modelPath, modelId } = await ensureVideoWhisperModel(chosenModelId, (pct, msg) => {
            if (state.activeJob) {
                state.activeJob.stage = 'downloading_model';
                state.activeJob.stageLabel = msg;
                state.activeJob.progressPct = Math.max(1, Math.round(pct * 0.05));
            }
        });

        if (!modelPath || !fs.existsSync(modelPath)) {
            throw new Error('Local Whisper model unavailable');
        }

        // Step 3: Load or initialize resumable checkpoint
        let checkpoint = loadCheckpoint(resolvedVideoPath, stat.mtimeMs);
        if (!checkpoint || checkpoint.totalChunks !== totalChunks || checkpoint.modelId !== modelId) {
            checkpoint = {
                videoPath: resolvedVideoPath,
                mtimeMs: stat.mtimeMs,
                modelId,
                durationSec: probed.durationSec,
                chunkDurationSec,
                totalChunks,
                completedChunks: {},
                updatedAt: new Date().toISOString()
            };
        }

        if (state.activeJob) {
            state.activeJob.modelId = modelId;
            state.activeJob.stage = 'transcribing';
            state.activeJob.totalChunks = totalChunks;
        }

        // Step 4: Transcribe EVERY 5-minute chunk from 0 to full movie duration (resumable!)
        for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx++) {
            if (state.cancelRequested) {
                saveCheckpoint(checkpoint);
                return { success: false, paused: true, error: 'Stopped by user (checkpoint saved)' };
            }
            if (isStreamGuardActive()) {
                saveCheckpoint(checkpoint);
                console.log(`🛡️ [FlashSubs] Stream Guard active — saved checkpoint at chunk ${chunkIdx}/${totalChunks} for "${mediaTitle}"`);
                return { success: false, paused: true, error: 'Paused by Stream Guard (checkpoint saved)' };
            }

            if (checkpoint.completedChunks[String(chunkIdx)]) {
                const doneCount = Object.keys(checkpoint.completedChunks).length;
                if (state.activeJob) {
                    state.activeJob.currentChunk = doneCount;
                    state.activeJob.progressPct = Math.min(85, Math.round((doneCount / totalChunks) * 85));
                    state.activeJob.cuesDetected = Object.values(checkpoint.completedChunks).reduce((acc, l) => acc + l.length, 0);
                }
                continue;
            }

            const offsetSec = chunkIdx * chunkDurationSec;
            const remainSec = Math.min(chunkDurationSec, Math.max(10, probed.durationSec - offsetSec));
            const chunkStart = Date.now();

            if (state.activeJob) {
                state.activeJob.stage = 'transcribing';
                state.activeJob.currentChunk = chunkIdx + 1;
                state.activeJob.stageLabel = `Transcribing ${chunkIdx + 1}/${totalChunks} (${modelId})`;
            }

            let chunkRes = await transcribeMovieChunkLocally({
                videoPath: resolvedVideoPath,
                modelPath,
                startOffsetSec: offsetSec,
                durationSec: remainSec,
                audioStreamIndex: probed.bestAudioIndex,
                audioChannels: probed.audioChannels,
                cpuThreads
            });

            // Retry once on unexpected failure
            if (!chunkRes.ok && !state.cancelRequested) {
                await new Promise(r => setTimeout(r, 2000));
                chunkRes = await transcribeMovieChunkLocally({
                    videoPath: resolvedVideoPath,
                    modelPath,
                    startOffsetSec: offsetSec,
                    durationSec: remainSec,
                    audioStreamIndex: probed.bestAudioIndex,
                    audioChannels: probed.audioChannels,
                    cpuThreads
                });
            }

            if (state.cancelRequested) {
                saveCheckpoint(checkpoint);
                return { success: false, paused: true, error: 'Stopped by user (checkpoint saved)' };
            }

            if (chunkRes.eof) {
                checkpoint.completedChunks[String(chunkIdx)] = [];
                saveCheckpoint(checkpoint);
                break;
            }

            if (!chunkRes.ok) {
                // Save checkpoint and keep going with empty chunk if only one segment failed,
                // unless zero chunks have succeeded yet and we're at the start
                if (chunkIdx === 0 && Object.keys(checkpoint.completedChunks).length === 0) {
                    throw new Error(chunkRes.error || 'Failed to transcribe opening movie chunk');
                }
                console.warn(`⚠️ [FlashSubs] Chunk ${chunkIdx + 1}/${totalChunks} failed (${chunkRes.error}); saving empty segment and continuing.`);
                checkpoint.completedChunks[String(chunkIdx)] = [];
            } else {
                checkpoint.completedChunks[String(chunkIdx)] = chunkRes.lines;
            }

            checkpoint.updatedAt = new Date().toISOString();
            saveCheckpoint(checkpoint);

            const chunkElapsed = Date.now() - chunkStart;
            if (state.activeJob) {
                state.activeJob.chunkTimesMs.push(chunkElapsed);
                const avgMs = state.activeJob.chunkTimesMs.reduce((a, b) => a + b, 0) / state.activeJob.chunkTimesMs.length;
                const remaining = Math.max(0, totalChunks - (chunkIdx + 1));
                state.activeJob.etaSeconds = Math.round((avgMs * remaining) / 1000);
                state.activeJob.currentChunk = chunkIdx + 1;
                state.activeJob.progressPct = Math.min(85, Math.max(5, Math.round(((chunkIdx + 1) / totalChunks) * 85)));
                state.activeJob.cuesDetected = Object.values(checkpoint.completedChunks).reduce((acc, l) => acc + l.length, 0);
            }
        }

        // Step 5: Merge, filter hallucinations, and generate clean English master SRT
        const mergedRaw: SttTranscriptLine[] = [];
        for (let i = 0; i < totalChunks; i++) {
            const arr = checkpoint.completedChunks[String(i)];
            if (Array.isArray(arr)) mergedRaw.push(...arr);
        }
        const cleanedLines = cleanAndNormalizeSubtitleLines(mergedRaw);
        if (cleanedLines.length === 0) {
            throw new Error('No dialogue cues detected across movie audio');
        }

        const masterEnglishSrt = generateSrtFromLines(cleanedLines);
        const createdSubs: VideoAiSubtitle[] = [];
        const tracksToEmbed: Array<{ subPath: string; langCode: string; title: string }> = [];
        const totalDurationMs = Date.now() - startTimeMs;
        const cpuUsage = getCpuTelemetry().systemCpuPercent;

        // Step 6: Produce & save Plex-ready FlashSubs for EVERY chosen target language
        for (let li = 0; li < chosenLangs.length; li++) {
            if (state.cancelRequested) {
                return { success: false, paused: true, error: 'Stopped by user' };
            }
            const cleanCode = chosenLangs[li];
            const langSpec = SUPPORTED_SUBTITLE_LANGUAGES.find(l => l.code === cleanCode);
            const langName = langSpec?.name || cleanCode.toUpperCase();
            const trackLabel = `${brand} - ${cleanCode.toUpperCase()}`;

            if (state.activeJob) {
                state.activeJob.stage = cleanCode === 'en' ? 'saving' : 'translating';
                state.activeJob.stageLabel = cleanCode === 'en' ? `Saving ${trackLabel}` : `Translating ${trackLabel}`;
                state.activeJob.progressPct = 85 + Math.round((li / Math.max(1, chosenLangs.length)) * 12);
            }

            const transStart = Date.now();
            const finalSrt =
                cleanCode === 'en'
                    ? masterEnglishSrt
                    : await translateSrtContent(masterEnglishSrt, cleanCode, (pct) => {
                          if (state.activeJob) {
                              state.activeJob.progressPct = Math.min(97, 85 + Math.round(((li + pct / 100) / Math.max(1, chosenLangs.length)) * 12));
                          }
                      });

            const saveRes = saveCompanionSubtitle({
                videoPath: resolvedVideoPath,
                langCode: cleanCode,
                content: finalSrt,
                includeBrandCue: true
            });

            if (!saveRes.success) {
                throw new Error(saveRes.error || `Failed to save ${trackLabel}`);
            }

            tracksToEmbed.push({ subPath: saveRes.savedPath, langCode: cleanCode, title: trackLabel });

            const fileSize = fs.existsSync(saveRes.savedPath) ? fs.statSync(saveRes.savedPath).size : Buffer.byteLength(finalSrt, 'utf8');
            const subDuration = cleanCode === 'en' ? totalDurationMs : Date.now() - transStart;

            const subRecord: VideoAiSubtitle = {
                id: `sub_${crypto.createHash('md5').update(`${resolvedVideoPath}:${cleanCode}`).digest('hex').slice(0, 12)}`,
                video_path: resolvedVideoPath,
                media_title: mediaTitle || videoBase,
                media_type: mediaType,
                library_id: libraryId,
                library_name: libraryName,
                language: cleanCode,
                language_name: `${trackLabel} (${langName})`,
                sub_path: saveRes.savedPath,
                sub_size_bytes: fileSize,
                status: 'completed',
                duration_ms: subDuration,
                cpu_power_pct: cpuUsage,
                cpu_threads: cpuThreads,
                updated_at: new Date().toISOString()
            };

            upsertVideoAiSubtitle(subRecord);
            logVideoAiHistory({
                id: `hist_${Date.now()}_${cleanCode}_${Math.random().toString(36).substring(2, 6)}`,
                video_path: resolvedVideoPath,
                media_title: mediaTitle || videoBase,
                library_id: libraryId,
                library_name: libraryName,
                language: cleanCode,
                action: cleanCode === 'en' ? 'speech_to_text_transcribe' : 'translate_subtitle',
                status: 'completed',
                duration_ms: subDuration,
                cpu_power_pct: cpuUsage,
                cpu_threads: cpuThreads,
                details: `${trackLabel} saved (${cleanedLines.length} cues, Whisper ${modelId})`
            });

            createdSubs.push(subRecord);
        }

        // Step 7: Optional MKV track title embedding ("FlashSubs - PT") if enabled
        if (isEmbedMkvTitleEnabled() && resolvedVideoPath.toLowerCase().endsWith('.mkv') && tracksToEmbed.length > 0) {
            if (state.activeJob) {
                state.activeJob.stage = 'muxing';
                state.activeJob.stageLabel = `Embedding ${brand} track names in MKV`;
                state.activeJob.progressPct = 98;
            }
            await embedSubtitlesIntoMkvSafely(resolvedVideoPath, tracksToEmbed);
        }

        // Step 8: Clean up checkpoint, remove from pinned queue, and notify Plex
        clearCheckpoint(resolvedVideoPath);
        unpinVideoPath(resolvedVideoPath);
        void triggerPlexFolderRefresh(path.dirname(resolvedVideoPath));

        return { success: true, subtitle: createdSubs[0], subtitles: createdSubs };
    } catch (err: any) {
        const durationMs = Date.now() - startTimeMs;
        logVideoAiHistory({
            id: `hist_${Date.now()}_err_${Math.random().toString(36).substring(2, 6)}`,
            video_path: resolvedVideoPath,
            media_title: mediaTitle || videoBase,
            library_id: libraryId,
            library_name: libraryName,
            language: chosenLangs[0] || 'en',
            action: 'speech_to_text_transcribe',
            status: 'failed',
            duration_ms: durationMs,
            cpu_power_pct: 0,
            cpu_threads: cpuThreads,
            details: err?.message || 'Processing failed'
        });
        return { success: false, error: err?.message || 'Processing failed' };
    } finally {
        state.activeJob = null;
    }
}

export function scanExistingSubtitles(): VideoAiSubtitle[] {
    const existingFromDb = getVideoAiSubtitles(500);
    if (existingFromDb.length > 0) {
        return existingFromDb;
    }

    const discovered: VideoAiSubtitle[] = [];
    const subDir = path.join(process.cwd(), 'data', 'subtitles');
    if (fs.existsSync(subDir)) {
        try {
            const files = fs.readdirSync(subDir);
            for (const f of files) {
                if (f.endsWith('.srt') || f.endsWith('.vtt')) {
                    const full = path.join(subDir, f);
                    const stat = fs.statSync(full);
                    const base = path.basename(f, path.extname(f));
                    const parts = base.split('.');
                    const lang = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : 'en';
                    const itemTitle = parts.length > 1 ? parts.slice(0, -1).join('.') : base;

                    const item: VideoAiSubtitle = {
                        id: `disc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                        video_path: full,
                        media_title: itemTitle,
                        media_type: 'movie',
                        library_id: 'local',
                        library_name: 'Local Storage',
                        language: lang,
                        language_name: `${getVideoSubBrandLabel()} - ${lang.toUpperCase()}`,
                        sub_path: full,
                        sub_size_bytes: stat.size,
                        status: 'completed',
                        duration_ms: 15000,
                        cpu_power_pct: 22,
                        cpu_threads: 2,
                        created_at: stat.mtime.toISOString(),
                        updated_at: stat.mtime.toISOString()
                    };
                    upsertVideoAiSubtitle(item);
                    discovered.push(item);
                }
            }
        } catch {}
    }

    return discovered;
}

export function getVideoAiQueueList(): VideoAiQueueItem[] {
    const priorityRule = getQueuePriorityRule();
    const autoLibSettings = getLibraryAutoProcessSettings();
    const enabledLibs = autoLibSettings.libraries.filter(l => l.autoProcess);
    const targetLangs = getTargetSubtitleLanguages();
    const pinnedPaths = getPinnedVideoPaths();
    const pinnedIndexMap = new Map<string, number>();
    pinnedPaths.forEach((p, idx) => pinnedIndexMap.set(p.toLowerCase(), idx));
    const skippedSet = new Set(getSkippedVideoPaths().map(p => p.toLowerCase()));

    const generatedSubs = getVideoAiSubtitles(1000);
    const generatedByPath = new Map<string, Set<string>>();
    for (const s of generatedSubs) {
        if (s.status !== 'completed') continue;
        const k = s.video_path.toLowerCase();
        if (!generatedByPath.has(k)) generatedByPath.set(k, new Set());
        generatedByPath.get(k)!.add(String(s.language || '').toLowerCase());
    }

    const queue: VideoAiQueueItem[] = [];
    const seenPaths = new Set<string>();
    const instances = getInstances();

    const inspectAndMaybePush = (candidate: {
        id: string;
        rawVideoPath: string;
        mediaTitle: string;
        year?: number;
        mediaType: 'movie' | 'episode' | 'recording';
        libraryId: string;
        libraryName: string;
        sizeBytes: number;
        addedTimestamp: number;
        mediaInfoSubtitles?: string;
    }) => {
        const resolvedPath =
            resolveAccessibleMediaPath(
                candidate.rawVideoPath,
                candidate.mediaType === 'recording' ? 'episode' : candidate.mediaType
            ) || candidate.rawVideoPath;
        const normKey = resolvedPath.toLowerCase();
        if (seenPaths.has(normKey)) return;
        seenPaths.add(normKey);

        const isPinned = pinnedIndexMap.has(normKey) || pinnedIndexMap.has(candidate.rawVideoPath.toLowerCase());
        if (!isPinned && (skippedSet.has(normKey) || skippedSet.has(candidate.rawVideoPath.toLowerCase()))) {
            return;
        }

        const diskExt = detectExternalSubtitlesForVideo(resolvedPath);
        const embeddedSubs = parseRadarrMediaInfoSubs(candidate.mediaInfoSubtitles);
        const dbFlashLangs = Array.from(generatedByPath.get(normKey) || generatedByPath.get(candidate.rawVideoPath.toLowerCase()) || []);

        const allDetected = Array.from(new Set([...embeddedSubs, ...diskExt.languages, ...dbFlashLangs]));
        const hasAnySubtitles = allDetected.length > 0;

        // Check which target languages are STILL missing (neither generated by FlashSubs nor existing sidecar/embedded)
        const missingTargets = targetLangs.filter(tl => {
            if (dbFlashLangs.includes(tl)) return false;
            if (diskExt.languages.includes(tl)) return false;
            if (embeddedSubs.includes(tl)) return false;
            // Treat pt and pt-br as distinct only if user specifically selected pt-br
            return true;
        });

        // Skip movies that already have ALL selected target languages (unless manually pinned by user!)
        if (!isPinned && missingTargets.length === 0) return;

        let hasCheckpoint = false;
        let checkpointPct = 0;
        try {
            const cpFile = getCheckpointFile(resolvedPath);
            if (fs.existsSync(cpFile)) {
                const cp = JSON.parse(fs.readFileSync(cpFile, 'utf8')) as MovieCheckpoint;
                const done = Object.keys(cp.completedChunks || {}).length;
                if (done > 0 && cp.totalChunks > 0) {
                    hasCheckpoint = true;
                    checkpointPct = Math.min(85, Math.round((done / cp.totalChunks) * 85));
                }
            }
        } catch {}

        const isProcessing = Boolean(state.activeJob && state.activeJob.videoPath.toLowerCase() === normKey);

        queue.push({
            id: candidate.id,
            videoPath: resolvedPath,
            mediaTitle: candidate.mediaTitle,
            year: candidate.year,
            mediaType: candidate.mediaType,
            libraryId: candidate.libraryId,
            libraryName: candidate.libraryName,
            sizeBytes: candidate.sizeBytes,
            addedTimestamp: candidate.addedTimestamp,
            priorityRank: 1,
            status: isProcessing ? 'processing' : 'queued',
            pinned: isPinned,
            hasAnySubtitles,
            detectedSubLanguages: allDetected,
            missingTargetLanguages: missingTargets.length > 0 ? missingTargets : targetLangs,
            hasCheckpoint,
            checkpointPct
        });
    };

    // 1. Radarr instances (Movies)
    for (const inst of instances) {
        if (inst.type === 'radarr' && inst.enabled) {
            const isLibEnabled = enabledLibs.some(l => l.id === inst.id);
            const cachedMovies = getMediaCache(inst.id, 'radarr_movies') || [];
            for (const m of cachedMovies) {
                const rawVideoPath = m.movieFile?.path || (m.hasFile && m.path ? m.path : null);
                if (!rawVideoPath) continue;
                const isPinned = pinnedIndexMap.has(rawVideoPath.toLowerCase());
                if (!isLibEnabled && !isPinned) continue;
                inspectAndMaybePush({
                    id: `q_movie_${inst.id}_${m.id}`,
                    rawVideoPath,
                    mediaTitle: m.title || path.basename(rawVideoPath, path.extname(rawVideoPath)),
                    year: m.year,
                    mediaType: 'movie',
                    libraryId: inst.id,
                    libraryName: inst.name || 'Movies',
                    sizeBytes: m.movieFile?.size || m.sizeOnDisk || 0,
                    addedTimestamp: m.movieFile?.dateAdded
                        ? new Date(m.movieFile.dateAdded).getTime()
                        : m.added
                            ? new Date(m.added).getTime()
                            : 0,
                    mediaInfoSubtitles: m.movieFile?.mediaInfo?.subtitles || ''
                });
            }
        } else if (inst.type === 'sonarr' && inst.enabled) {
            const isLibEnabled = enabledLibs.some(l => l.id === inst.id);
            if (!isLibEnabled) continue;
            const cachedSeries = getMediaCache(inst.id, 'sonarr_series') || [];
            for (const s of cachedSeries) {
                if (Array.isArray(s.episodes)) {
                    for (const ep of s.episodes) {
                        const rawVideoPath = ep.episodeFile?.path;
                        if (!rawVideoPath) continue;
                        inspectAndMaybePush({
                            id: `q_ep_${inst.id}_${ep.id}`,
                            rawVideoPath,
                            mediaTitle: `${s.title} - S${String(ep.seasonNumber || 1).padStart(2, '0')}E${String(ep.episodeNumber || 1).padStart(2, '0')}`,
                            mediaType: 'episode',
                            libraryId: inst.id,
                            libraryName: inst.name || 'TV Shows',
                            sizeBytes: ep.episodeFile?.size || 0,
                            addedTimestamp: ep.episodeFile?.dateAdded ? new Date(ep.episodeFile.dateAdded).getTime() : 0,
                            mediaInfoSubtitles: ep.episodeFile?.mediaInfo?.subtitles || ''
                        });
                    }
                }
            }
        }
    }

    // 2. DVR folder if enabled
    const dvrEnabled = enabledLibs.some(l => l.type === 'iptv_dvr');
    if (dvrEnabled) {
        const dvrDir = path.join(process.cwd(), 'data', 'recordings');
        if (fs.existsSync(dvrDir)) {
            try {
                const files = fs.readdirSync(dvrDir);
                for (const f of files) {
                    if (['.mp4', '.mkv', '.ts'].includes(path.extname(f).toLowerCase())) {
                        const full = path.join(dvrDir, f);
                        const stat = fs.statSync(full);
                        inspectAndMaybePush({
                            id: `q_dvr_${f}`,
                            rawVideoPath: full,
                            mediaTitle: path.basename(f, path.extname(f)),
                            mediaType: 'recording',
                            libraryId: 'iptv_dvr',
                            libraryName: 'IPTV DVR Recordings',
                            sizeBytes: stat.size,
                            addedTimestamp: stat.mtimeMs
                        });
                    }
                }
            } catch {}
        }
    }

    // Sort: 1) Active processing job first, 2) Resumable checkpoint, 3) Manually pinned order, 4) Priority rule
    queue.sort((a, b) => {
        if (a.status === 'processing' && b.status !== 'processing') return -1;
        if (b.status === 'processing' && a.status !== 'processing') return 1;

        if (a.hasCheckpoint && !b.hasCheckpoint) return -1;
        if (b.hasCheckpoint && !a.hasCheckpoint) return 1;

        const pinA = pinnedIndexMap.get(a.videoPath.toLowerCase());
        const pinB = pinnedIndexMap.get(b.videoPath.toLowerCase());
        if (pinA !== undefined && pinB !== undefined) return pinA - pinB;
        if (pinA !== undefined) return -1;
        if (pinB !== undefined) return 1;

        if (priorityRule === 'no_subtitles_recent') {
            if (a.hasAnySubtitles !== b.hasAnySubtitles) return a.hasAnySubtitles ? 1 : -1;
            return b.addedTimestamp - a.addedTimestamp;
        }
        if (priorityRule === 'missing_target_recent') {
            if (b.missingTargetLanguages.length !== a.missingTargetLanguages.length) {
                return b.missingTargetLanguages.length - a.missingTargetLanguages.length;
            }
            return b.addedTimestamp - a.addedTimestamp;
        }
        if (priorityRule === 'recently_added') {
            return b.addedTimestamp - a.addedTimestamp;
        }
        if (priorityRule === 'oldest_added') {
            return a.addedTimestamp - b.addedTimestamp;
        }
        if (priorityRule === 'alphabetical') {
            return a.mediaTitle.localeCompare(b.mediaTitle);
        }
        if (priorityRule === 'smallest_size') {
            return a.sizeBytes - b.sizeBytes;
        }
        return b.addedTimestamp - a.addedTimestamp;
    });

    return queue.map((item, idx) => ({
        ...item,
        priorityRank: idx + 1
    }));
}

/**
 * Starts a background single-movie or continuous queue run without blocking HTTP requests.
 */
export function startVideoSubtitleInBackground(params: {
    videoPath: string;
    mediaTitle: string;
    libraryId?: string;
    libraryName?: string;
    mediaType?: 'movie' | 'episode' | 'recording';
    targetLanguages?: string[];
}): { started: boolean; message: string } {
    if (state.workerRunning || state.activeJob) {
        pinVideoPathToQueue(params.videoPath, true);
        return { started: false, message: `Pinned "${params.mediaTitle}" to #1 (worker currently busy)` };
    }
    state.workerRunning = true;
    setTimeout(async () => {
        try {
            await processVideoSubtitleLocallyOnCpu({
                videoPath: params.videoPath,
                mediaTitle: params.mediaTitle,
                libraryId: params.libraryId,
                libraryName: params.libraryName,
                mediaType: params.mediaType || 'movie',
                targetLanguages: params.targetLanguages || getTargetSubtitleLanguages()
            });
        } catch (err) {
            console.error('[FlashSubs] Background movie job error:', err);
        } finally {
            state.workerRunning = false;
            if (isVideoAiEnabled() && !state.cancelRequested) {
                setTimeout(() => void triggerVideoAiQueueWorker(), 2000);
            }
        }
    }, 50);
    return { started: true, message: `Started FlashSubs for "${params.mediaTitle}"` };
}

export async function triggerVideoAiQueueWorker(forceRunOne = false): Promise<void> {
    if (state.workerRunning || state.activeJob) return;
    if (!forceRunOne && (!isVideoAiEnabled() || isAiGloballyPaused())) return;
    if (isStreamGuardActive()) return;

    const queue = getVideoAiQueueList();
    if (queue.length === 0) return;

    const target = queue[0];
    state.workerRunning = true;
    try {
        console.log(`🎬 [FlashSubs] Processing "${target.mediaTitle}" -> [${getTargetSubtitleLanguages().join(', ').toUpperCase()}]...`);
        const res = await processVideoSubtitleLocallyOnCpu({
            videoPath: target.videoPath,
            mediaTitle: target.mediaTitle,
            libraryId: target.libraryId,
            libraryName: target.libraryName,
            mediaType: target.mediaType,
            targetLanguages: getTargetSubtitleLanguages()
        });
        // If still enabled and not stopped/paused, chain into next movie smoothly
        if (res.success && isVideoAiEnabled() && !state.cancelRequested && !isAiGloballyPaused() && !isStreamGuardActive()) {
            setTimeout(() => void triggerVideoAiQueueWorker(false), 3000);
        }
    } catch (e) {
        console.error('[FlashSubs] Worker error:', e);
    } finally {
        state.workerRunning = false;
    }
}

export function getVideoAiDashboardSummary() {
    const cpu = getCpuTelemetry();
    const enabled = isVideoAiEnabled();
    const modelId = getVideoWhisperModelId();
    const brandLabel = getVideoSubBrandLabel();
    const embedMkvTitle = isEmbedMkvTitleEnabled();
    const targetLanguages = getTargetSubtitleLanguages();
    const priorityRule = getQueuePriorityRule();
    const cpuThreads = getCpuThreadsAllocation();
    const { libraries } = getLibraryAutoProcessSettings();
    const queue = getVideoAiQueueList();
    const subtitles = scanExistingSubtitles();
    const history = getVideoAiHistory(60);
    const installedModels = getInstalledWhisperModels();
    const skippedCount = getSkippedVideoPaths().length;

    return {
        enabled,
        modelId,
        models: VIDEO_WHISPER_MODELS,
        installedModels,
        brandLabel,
        embedMkvTitle,
        targetLanguages,
        supportedLanguages: SUPPORTED_SUBTITLE_LANGUAGES,
        priorityRule,
        cpuThreads,
        libraries,
        cpu,
        queueCount: queue.length,
        noSubsCount: queue.filter(q => !q.hasAnySubtitles).length,
        queue: queue.slice(0, 120),
        subtitles: subtitles.slice(0, 120),
        history,
        skippedCount
    };
}
