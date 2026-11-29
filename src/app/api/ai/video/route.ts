import { NextResponse } from 'next/server';
import fs from 'fs';
import {
    getVideoAiDashboardSummary,
    setVideoAiEnabled,
    setVideoWhisperModelId,
    setVideoSubBrandLabel,
    setEmbedMkvTitleEnabled,
    setQueuePriorityRule,
    setCpuThreadsAllocation,
    setLibraryAutoProcess,
    setTargetSubtitleLanguages,
    pinVideoPathToQueue,
    unpinVideoPath,
    skipVideoPathInQueue,
    clearSkippedVideoPaths,
    stopActiveVideoAiJob,
    startVideoSubtitleInBackground,
    triggerVideoAiQueueWorker,
    processVideoSubtitleLocallyOnCpu,
    translateExistingSubtitle,
    syncSubtitlesToMediaFolders
} from '@/lib/videoAi';
import {
    deleteVideoAiSubtitle,
    clearVideoAiHistory
} from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        const summary = getVideoAiDashboardSummary();
        return NextResponse.json({
            ok: true,
            ...summary
        });
    } catch (err: any) {
        console.error('GET /api/ai/video error:', err);
        return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const body = await req.json();
        const { action } = body;

        if (action === 'toggle_enabled') {
            const enabled = setVideoAiEnabled(Boolean(body.enabled));
            return NextResponse.json({ ok: true, enabled, message: enabled ? 'Movie Subtitles enabled' : 'Movie Subtitles paused' });
        }

        if (action === 'set_model') {
            const modelId = setVideoWhisperModelId(String(body.modelId || 'medium-q5_0'));
            return NextResponse.json({ ok: true, modelId, message: `Whisper model set to ${modelId}` });
        }

        if (action === 'set_brand_label') {
            const brandLabel = setVideoSubBrandLabel(String(body.brandLabel || 'FlashSubs'));
            return NextResponse.json({ ok: true, brandLabel, message: `Subtitle label set to ${brandLabel}` });
        }

        if (action === 'set_embed_mkv') {
            const embedMkvTitle = setEmbedMkvTitleEnabled(Boolean(body.enabled));
            return NextResponse.json({
                ok: true,
                embedMkvTitle,
                message: embedMkvTitle ? 'MKV track title embedding enabled' : 'MKV track title embedding disabled (sidecar .srt only)'
            });
        }

        if (action === 'toggle_library') {
            const { libraryId, enabled } = body;
            if (!libraryId) {
                return NextResponse.json({ ok: false, error: 'Missing libraryId' }, { status: 400 });
            }
            setLibraryAutoProcess(libraryId, Boolean(enabled));
            return NextResponse.json({ ok: true, message: 'Library auto-processing updated' });
        }

        if (action === 'set_priority_rule') {
            const { rule } = body;
            if (!rule) {
                return NextResponse.json({ ok: false, error: 'Missing priority rule' }, { status: 400 });
            }
            setQueuePriorityRule(rule);
            return NextResponse.json({ ok: true, message: `Queue priority updated` });
        }

        if (action === 'set_cpu_threads') {
            const { threads } = body;
            const parsed = parseInt(String(threads), 10);
            if (isNaN(parsed) || parsed < 1) {
                return NextResponse.json({ ok: false, error: 'Invalid thread count' }, { status: 400 });
            }
            setCpuThreadsAllocation(parsed);
            return NextResponse.json({ ok: true, message: `CPU threads set to ${parsed}` });
        }

        if (action === 'pin_movie' || action === 'prioritize_top') {
            const { videoPath } = body;
            if (!videoPath) return NextResponse.json({ ok: false, error: 'Missing videoPath' }, { status: 400 });
            pinVideoPathToQueue(String(videoPath), true);
            return NextResponse.json({ ok: true, message: 'Moved movie to top of subtitle queue' });
        }

        if (action === 'unpin_movie') {
            const { videoPath } = body;
            if (!videoPath) return NextResponse.json({ ok: false, error: 'Missing videoPath' }, { status: 400 });
            unpinVideoPath(String(videoPath));
            return NextResponse.json({ ok: true, message: 'Unpinned movie' });
        }

        if (action === 'skip_movie') {
            const { videoPath } = body;
            if (!videoPath) return NextResponse.json({ ok: false, error: 'Missing videoPath' }, { status: 400 });
            skipVideoPathInQueue(String(videoPath));
            return NextResponse.json({ ok: true, message: 'Skipped movie in subtitle queue' });
        }

        if (action === 'clear_skipped') {
            clearSkippedVideoPaths();
            return NextResponse.json({ ok: true, message: 'Restored skipped movies to queue' });
        }

        if (action === 'run_next') {
            setTimeout(() => void triggerVideoAiQueueWorker(true), 50);
            return NextResponse.json({ ok: true, message: 'Started next queued movie subtitle job' });
        }

        if (action === 'stop_current') {
            const stopped = stopActiveVideoAiJob();
            return NextResponse.json({
                ok: true,
                stopped,
                message: stopped ? 'Stopped active subtitle job (checkpoint saved)' : 'No active subtitle job'
            });
        }

        if (action === 'transcribe_now') {
            const { videoPath, mediaTitle, targetLang, targetLanguages, libraryId, libraryName, mediaType, blocking } = body;
            if (!videoPath) {
                return NextResponse.json({ ok: false, error: 'Missing videoPath' }, { status: 400 });
            }
            if (blocking === true) {
                const result = await processVideoSubtitleLocallyOnCpu({
                    videoPath,
                    mediaTitle,
                    targetLang,
                    targetLanguages,
                    libraryId,
                    libraryName,
                    mediaType
                });
                return NextResponse.json({ ok: result.success, ...result });
            }
            const res = startVideoSubtitleInBackground({
                videoPath,
                mediaTitle: mediaTitle || 'Movie',
                libraryId,
                libraryName,
                mediaType,
                targetLanguages: targetLanguages || (targetLang ? [targetLang] : undefined)
            });
            return NextResponse.json({ ok: true, success: true, ...res });
        }

        if (action === 'delete_subtitle') {
            const { id, subPath } = body;
            if (!id) {
                return NextResponse.json({ ok: false, error: 'Missing subtitle id' }, { status: 400 });
            }
            deleteVideoAiSubtitle(id);
            if (subPath && fs.existsSync(subPath)) {
                try { fs.unlinkSync(subPath); } catch {}
            }
            return NextResponse.json({ ok: true, message: 'Subtitle removed' });
        }

        if (action === 'set_target_languages') {
            const { languages } = body;
            if (!Array.isArray(languages)) {
                return NextResponse.json({ ok: false, error: 'Languages must be an array of codes' }, { status: 400 });
            }
            const updated = setTargetSubtitleLanguages(languages);
            return NextResponse.json({ ok: true, targetLanguages: updated, message: `Languages: ${updated.map(l => l.toUpperCase()).join(', ')}` });
        }

        if (action === 'translate_subtitle') {
            const { videoPath, subId, targetLangs } = body;
            const res = await translateExistingSubtitle({ videoPath, subId, targetLangs });
            return NextResponse.json({ ok: res.success, ...res, message: res.success ? 'Translated subtitles saved for Plex' : res.error });
        }

        if (action === 'clear_history') {
            clearVideoAiHistory();
            return NextResponse.json({ ok: true, message: 'Processing history cleared' });
        }

        if (action === 'sync_to_media') {
            const result = syncSubtitlesToMediaFolders();
            return NextResponse.json({ ok: true, ...result, message: `Synced ${result.migrated} subtitle(s) to media folders` });
        }

        return NextResponse.json({ ok: false, error: 'Unknown action' }, { status: 400 });
    } catch (err: any) {
        console.error('POST /api/ai/video error:', err);
        return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
    }
}
