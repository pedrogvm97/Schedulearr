import { NextResponse } from 'next/server';
import {
    getAllActiveEpgSyncs,
    checkAndRunScheduledEpgSyncs,
    getEpgSyncStatus,
    deriveXtreamEpgUrl,
    executeEpgSync
} from '@/lib/iptvEpgSync';
import {
    getAudiobookStudioConfig,
    saveAudiobookStudioConfig,
    getAudiobookStudioStatus,
    getQueueBreakdownAndHistory,
    getStudioQueueHistory,
    triggerAudiobookQueueWorker,
    resetAndRedoAudiobookAssets,
    purgeAllFakeSvgArtFromDbAndDisk,
    cleanGeneratedAudiobookData,
    setAiGloballyPaused,
    isAiGloballyPaused
} from '@/lib/audiobookStudio';
import {
    getDvrRecordings,
    getDvrRules,
    getAllAudiobooksMeta,
    getAudiobookMeta,
    getAudiobookChaptersMeta,
    upsertAudiobookMeta,
    upsertAudiobookChapterMeta,
    resetAudiobookAssetsInDb,
    recalculateAudiobookTotals,
    getRecentAudiobookActivity,
    getSetting,
    setSetting,
    getSchedulerConfig,
    setSchedulerConfig,
    getSystemLogs,
    getTheaterLibraries,
    updateTheaterLibrary,
    getIptvEpgCountForLibrary,
    setCalendarSyncConfig,
    getUnifiedLibraryProcessingMetrics
} from '@/lib/db';
import { getActiveStreamHubsSummary } from '@/lib/iptvStreamHub';
import { cancelRecordingProcess } from '@/lib/iptvDvrScheduler';
import { getNextSchedulerRun, runBatchSearch } from '@/lib/scheduler';
import { runAutoCleanup, runSmartCleanup } from '@/lib/autoCleanup';
import { getCalendarSyncLiveStatus, runPeriodicCalendarSync } from '@/lib/calendarSync';
import musicDownloadQueue from '@/lib/musicDownloadQueue';
import { getStreamGuardStatus, updateStreamGuardSettings } from '@/lib/streamGuard';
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
    skipVideoPathInQueue,
    clearSkippedVideoPaths,
    stopActiveVideoAiJob,
    startVideoSubtitleInBackground,
    triggerVideoAiQueueWorker,
    translateExistingSubtitle,
    syncSubtitlesToMediaFolders
} from '@/lib/videoAi';
import {
    deleteVideoAiSubtitle,
    clearVideoAiHistory
} from '@/lib/db';
import fs from 'fs';
import {
    getPhoneBackupTasksSummary,
    triggerPhoneBackupBatch,
    triggerGooglePhotosCleanup,
    wakeGooglePhotosAndScan,
    retryPhoneBackupItem,
    clearCleanedPhoneBackup
} from '@/lib/pixelBackupSuite';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        // 1. Live TV Stream Hubs
        const activeStreamHubs = getActiveStreamHubsSummary();

        // 2. Live TV EPG Syncs & Per-Library EPG Sync Schedules
        const activeEpgSyncs = getAllActiveEpgSyncs();
        const theaterLibs = getTheaterLibraries();
        const liveLibs = theaterLibs.filter(l => l.type === 'live');
        const epgSchedules = liveLibs.map(lib => {
            const streamUrl = lib.folders?.[0] || '';
            const epgUrl = (lib.folders?.[1] || deriveXtreamEpgUrl(streamUrl)).trim();
            const intervalHoursRaw = parseInt(lib.folders?.[2] || '24', 10);
            const intervalHours = isNaN(intervalHoursRaw) ? 24 : intervalHoursRaw;
            const lastSync = lib.folders?.[3] || null;
            const scope = lib.folders?.[4] || 'all';
            const lastSyncMs = lastSync ? new Date(lastSync).getTime() : 0;
            const nextSyncTimestamp = (intervalHours > 0 && lastSyncMs > 0)
                ? new Date(lastSyncMs + intervalHours * 3600 * 1000).toISOString()
                : (intervalHours > 0 && epgUrl ? new Date(Date.now() + 60 * 1000).toISOString() : null);
            const liveSyncState = getEpgSyncStatus(lib.id);
            const dbProgCount = getIptvEpgCountForLibrary(lib.id);
            return {
                libraryId: lib.id,
                libraryName: lib.name,
                hasEpgUrl: Boolean(epgUrl),
                intervalHours,
                lastSync,
                nextSyncTimestamp,
                scope,
                programCount: dbProgCount || liveSyncState.programCount || 0,
                status: liveSyncState.status,
                progressPercent: liveSyncState.progressPercent,
                message: liveSyncState.message
            };
        });

        // 3. Live TV DVR Recordings & Rules
        const allDvrRecordings = getDvrRecordings();
        const activeDvrRecordings = allDvrRecordings.filter(r => r.status === 'recording');
        const scheduledDvrRecordings = allDvrRecordings.filter(r => r.status === 'scheduled');
        const recentDvrRecordings = allDvrRecordings
            .filter(r => r.status === 'completed' || r.status === 'failed' || r.status === 'cancelled')
            .slice(0, 15);
        const dvrRules = getDvrRules();

        // 4. Audiobook Studio Background Worker & Real Telemetry
        const studioConfig = getAudiobookStudioConfig();
        const studioStatus = getAudiobookStudioStatus();
        const queueBreakdown = getQueueBreakdownAndHistory();
        const studioHistory = getStudioQueueHistory().slice(0, 20);
        const allBooks = getAllAudiobooksMeta();
        const queuedBooksRaw = allBooks
            .filter(b => b.queue_enabled)
            .sort((a, b) => (a.queue_priority || 100) - (b.queue_priority || 100));
        const availableBooks = allBooks
            .filter(b => !b.queue_enabled)
            .slice(0, 100)
            .map(b => ({
                book_key: b.book_key,
                title: b.title,
                author: b.author,
                total_chapters: b.total_chapters
            }));

        // Compute exact chapter-level totals across queued books (and fallback to all books if none queued)
        let sttDone = 0;
        let sttTotal = 0;
        let sttPending = 0;
        let sttFailed = 0;

        let llmScenesDoneChapters = 0;
        let llmScenesTotalChapters = 0;
        let llmDetectedScenesCount = 0;
        let llmScenesPendingChapters = 0;

        let artDoneChapters = 0;
        let artTotalChapters = 0;
        let artKeptScenes = 0;
        let artPendingChapters = 0;
        let artFailedChapters = 0;

        let voiceDone = 0;
        let voiceTotal = 0;
        let voicePending = 0;
        let voiceFailed = 0;

        let lastErrorMsg = '';
        const failedItems: Array<{
            id: string;
            category: 'stt' | 'art' | 'voice' | 'video' | 'general';
            title: string;
            item: string;
            stage: string;
            error: string;
            bookKey?: string;
            chapterKey?: string;
        }> = [];

        const queuedBooks = queuedBooksRaw.map(book => {
            const chapters = getAudiobookChaptersMeta(book.book_key);
            const chCount = Math.max(book.total_chapters || 0, chapters.length);
            let bookFailedCount = 0;
            let bookLastError = '';
            let bookDetectedScenes = 0;
            let bookPaintedScenes = 0;
            let bookScenedChapters = 0;
            let bookPaintedChapters = 0;

            for (const ch of chapters) {
                const hasTranscript = ch.transcription_status === 'completed' && Boolean(ch.synced_lyrics && ch.synced_lyrics.trim().length > 20);
                if (book.transcribe_enabled) {
                    if (hasTranscript) sttDone++;
                    else if (ch.transcription_status === 'failed') {
                        sttFailed++;
                        bookFailedCount++;
                        const err = ch.error_message || 'Speech-to-Text transcription timed out or failed';
                        if (!bookLastError) bookLastError = err;
                        failedItems.push({
                            id: `stt_${ch.chapter_key}`,
                            category: 'stt',
                            title: book.title,
                            item: ch.title || `Chapter ${ch.chapter_index != null ? ch.chapter_index + 1 : ''}`,
                            stage: 'Speech-to-Text',
                            error: err,
                            bookKey: book.book_key,
                            chapterKey: ch.chapter_key
                        });
                    } else sttPending++;
                }
                const validScenes = (ch.images || []).filter(i => i.kept !== false && !String(i.url || '').toLowerCase().includes('.svg'));
                const paintedImgs = validScenes.filter(i => Boolean(i.url));
                if (validScenes.length > 0) bookScenedChapters++;
                if (validScenes.length > 0 && paintedImgs.length >= validScenes.length) bookPaintedChapters++;

                llmDetectedScenesCount += validScenes.length;
                bookDetectedScenes += validScenes.length;
                artKeptScenes += paintedImgs.length;
                bookPaintedScenes += paintedImgs.length;

                if (book.illustrate_enabled) {
                    if (validScenes.length > 0) llmScenesDoneChapters++;
                    else llmScenesPendingChapters++;

                    if (ch.illustration_status === 'completed' && paintedImgs.length > 0 && paintedImgs.length >= validScenes.length) artDoneChapters++;
                    else if (ch.illustration_status === 'failed') {
                        artFailedChapters++;
                        bookFailedCount++;
                        const err = ch.error_message || 'Scene artwork painting failed';
                        if (!bookLastError) bookLastError = err;
                        failedItems.push({
                            id: `art_${ch.chapter_key}`,
                            category: 'art',
                            title: book.title,
                            item: ch.title || `Chapter ${ch.chapter_index != null ? ch.chapter_index + 1 : ''}`,
                            stage: 'Scene Artwork',
                            error: err,
                            bookKey: book.book_key,
                            chapterKey: ch.chapter_key
                        });
                    } else artPendingChapters++;
                }
                if (book.enhance_audio_enabled) {
                    if (ch.audio_enhance_status === 'completed') voiceDone++;
                    else if (ch.audio_enhance_status === 'failed') {
                        voiceFailed++;
                        bookFailedCount++;
                        const err = ch.error_message || 'Voice DSP enhancement failed';
                        if (!bookLastError) bookLastError = err;
                        failedItems.push({
                            id: `voice_${ch.chapter_key}`,
                            category: 'voice',
                            title: book.title,
                            item: ch.title || `Chapter ${ch.chapter_index != null ? ch.chapter_index + 1 : ''}`,
                            stage: 'Voice DSP',
                            error: err,
                            bookKey: book.book_key,
                            chapterKey: ch.chapter_key
                        });
                    } else voicePending++;
                }
            }

            if (book.transcribe_enabled) sttTotal += chCount;
            if (book.illustrate_enabled) {
                llmScenesTotalChapters += chCount;
                artTotalChapters += chCount;
            }
            if (book.enhance_audio_enabled) voiceTotal += chCount;
            if (bookLastError && !lastErrorMsg) lastErrorMsg = bookLastError;

            return {
                ...book,
                synced_chapters_count: chapters.length,
                detected_scenes_count: bookDetectedScenes,
                painted_scenes_count: bookPaintedScenes,
                scened_chapters_count: bookScenedChapters,
                painted_chapters_count: bookPaintedChapters,
                failed_chapters_count: bookFailedCount,
                last_error: bookLastError
            };
        });

        // Compute explicit live idleReason so UI never shows a vague "Idle / Ready" when blocked
        let idleReason = studioStatus.lastLog || 'Idle';
        const quotaReached = studioConfig.imagesGeneratedToday >= studioConfig.dailyImageQuota;
        if (!studioStatus.isRunning) {
            if (!studioConfig.enabled) {
                idleReason = 'Paused by user';
            } else if (queuedBooks.length === 0) {
                idleReason = 'No books in queue';
            } else if (quotaReached && artPendingChapters > 0 && sttPending === 0 && llmScenesPendingChapters === 0 && voicePending === 0) {
                idleReason = `Quota Paused: ${studioConfig.imagesGeneratedToday} / ${studioConfig.dailyImageQuota} daily images used (${artPendingChapters} chapters waiting)`;
            } else if ((sttFailed + artFailedChapters + voiceFailed) > 0 && sttPending === 0 && (!quotaReached || artPendingChapters === 0) && voicePending === 0) {
                idleReason = `Failed: ${sttFailed + artFailedChapters + voiceFailed} chapter task(s) errored${lastErrorMsg ? ` — ${lastErrorMsg.slice(0, 80)}` : ''}`;
            } else if (queuedBooks.every(b => b.synced_chapters_count === 0)) {
                idleReason = 'Waiting: Queued books have 0 synced chapters (open book in Media tab first)';
            } else if (studioConfig.scheduleMode === 'manual_only') {
                idleReason = 'Schedule set to Manual Only — Click Run to start';
            } else if (studioConfig.scheduleMode === 'overnight') {
                const hour = new Date().getHours();
                if (hour < 1 || hour >= 7) {
                    idleReason = 'Scheduled for Overnight (01:00–07:00) — Click Run to start now';
                }
            }
        }

        // 5. Arr Batch Scheduler & Cleanup Guard Telemetry
        const arrCfg = getSchedulerConfig();
        const nextArrRun = getNextSchedulerRun();
        const diskAutocleanEnabled = getSetting('disk_autoclean_enabled') === 'true';
        const diskThresholdPercent = parseInt(getSetting('disk_autoclean_threshold') || getSetting('disk_pause_threshold') || '85') || 85;
        const qbitCleanupIntervalMin = parseInt(getSetting('qbit_cleanup_interval_min') || '15') || 15;

        // 6. Music & Audio Transfers
        const transferJobs = musicDownloadQueue.getJobs();
        const activeTransfers = transferJobs.filter((t: any) => t.status === 'downloading' || t.status === 'queued');
        const recentTransfers = transferJobs.filter((t: any) => t.status === 'completed' || t.status === 'failed').slice(0, 10);

        const recentAudiobookChapters = getRecentAudiobookActivity(12);
        const recentSystemLogs = getSystemLogs(250);

        // 7. Phone Backup Suite (Immich -> Pixel Bridge -> Google Photos)
        const phoneBackupSuite = await getPhoneBackupTasksSummary();

        // 8. Movie & Video AI Subtitles (FlashSubs)
        const videoSubtitles = getVideoAiDashboardSummary();

        const activeCount =
            activeStreamHubs.length +
            activeEpgSyncs.length +
            activeDvrRecordings.length +
            (studioStatus.isRunning ? 1 : 0) +
            (videoSubtitles.cpu.isProcessingActive ? 1 : 0) +
            activeTransfers.length +
            (phoneBackupSuite.activeTransfer ? 1 : 0);

        const queuedCount =
            scheduledDvrRecordings.length +
            queuedBooks.length +
            (videoSubtitles.enabled ? videoSubtitles.queueCount : 0) +
            phoneBackupSuite.counts.queued;

        const libraryProcessingSummary = getUnifiedLibraryProcessingMetrics();

        return NextResponse.json({
            ok: true,
            activeCount,
            queuedCount,
            failedItems,
            totalFailedCount: failedItems.length,
            libraryProcessingSummary,
            liveStreams: activeStreamHubs,
            epgSyncs: activeEpgSyncs,
            epgSchedules,
            dvr: {
                active: activeDvrRecordings,
                scheduled: scheduledDvrRecordings,
                recent: recentDvrRecordings,
                rulesCount: dvrRules.length
            },
            videoSubtitles,
            audiobookStudio: {
                config: {
                    enabled: studioConfig.enabled && !isAiGloballyPaused(),
                    aiPaused: isAiGloballyPaused(),
                    autoQueueRandomBooks: Boolean(studioConfig.autoQueueRandomBooks),
                    scheduleMode: studioConfig.scheduleMode,
                    sttEngine: studioConfig.sttEngine,
                    artProvider: studioConfig.artProvider,
                    detectedProvider: studioConfig.detectedProvider,
                    imagesPerChapter: studioConfig.imagesPerChapter,
                    dailyImageQuota: studioConfig.dailyImageQuota,
                    imagesGeneratedToday: studioConfig.imagesGeneratedToday,
                    rateLimitRpm: studioConfig.maxRequestsPerMinute || 10,
                    apiKeysCount: (studioConfig.apiKeys || []).length,
                    apiKeys: (studioConfig.apiKeys || []).map(k => ({
                        id: k.id,
                        label: k.label,
                        provider: k.provider,
                        status: k.valid ? 'valid' : 'invalid',
                        rpmLimit: k.rateLimitInfo
                    })),
                    apiMetrics: studioConfig.apiMetrics
                },
                status: {
                    ...studioStatus,
                    idleReason
                },
                totals: {
                    transcriptions: {
                        done: sttDone,
                        total: sttTotal,
                        pending: sttPending,
                        failed: sttFailed
                    },
                    llmScenes: {
                        doneChapters: llmScenesDoneChapters,
                        totalChapters: llmScenesTotalChapters,
                        detectedScenes: llmDetectedScenesCount,
                        pendingChapters: llmScenesPendingChapters
                    },
                    art: {
                        doneChapters: artDoneChapters,
                        totalChapters: artTotalChapters,
                        keptScenes: artKeptScenes,
                        pendingChapters: artPendingChapters,
                        failedChapters: artFailedChapters
                    },
                    voices: {
                        done: voiceDone,
                        total: voiceTotal,
                        pending: voicePending,
                        failed: voiceFailed
                    }
                },
                queuedBooksCount: queuedBooks.length,
                totalBooksCount: allBooks.length,
                queuedBooks,
                availableBooks,
                queueBreakdown,
                history: studioHistory,
                recentChapters: recentAudiobookChapters
            },
            arrScheduler: {
                enabled: arrCfg.enabled,
                interval: arrCfg.interval,
                batchSize: arrCfg.batchSize,
                nextRunTimestamp: nextArrRun,
                diskAutocleanEnabled,
                diskThresholdPercent,
                qbitCleanupIntervalMin
            },
            calendarSync: getCalendarSyncLiveStatus(),
            streamGuard: getStreamGuardStatus(),
            phoneBackupSuite,
            transfers: {
                active: activeTransfers,
                recent: recentTransfers
            },
            recentSystemLogs,
            timestamp: new Date().toISOString()
        });
    } catch (e: any) {
        return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
    }
}

export async function POST(request: Request) {
    try {
        const body = await request.json();
        const { action } = body;

        if (action === 'trigger_audiobook_worker') {
            setAiGloballyPaused(false);
            triggerAudiobookQueueWorker(body.bookKey || undefined, body.chapterKey || undefined, true);
            return NextResponse.json({
                ok: true,
                message: 'Started Audiobook worker (bypassing quota & retrying failed chapters).'
            });
        }

        if (action === 'toggle_audiobook_worker' || action === 'set_ai_paused') {
            const currentlyPaused = isAiGloballyPaused();
            const nextPaused =
                typeof body.paused === 'boolean'
                    ? body.paused
                    : typeof body.enabled === 'boolean'
                    ? !body.enabled
                    : !currentlyPaused;
            const saved = setAiGloballyPaused(nextPaused);
            return NextResponse.json({
                ok: true,
                enabled: saved.enabled && !nextPaused,
                aiPaused: nextPaused,
                message: nextPaused ? 'All AI tasks paused.' : 'AI worker resumed.'
            });
        }

        if (action === 'clean_generated_data') {
            const target = (body.target || 'all') as 'images' | 'scenes' | 'transcripts' | 'voices' | 'api_history' | 'all';
            const bookKey = body.bookKey ? String(body.bookKey) : undefined;
            const pauseAiFirst = Boolean(body.pauseAiFirst);
            const res = cleanGeneratedAudiobookData({ target, bookKey, pauseAiFirst });
            return NextResponse.json({
                ok: true,
                ...res,
                message: `Cleaned ${target}: ${res.deletedFiles} file(s) deleted, ${res.chaptersUpdated} chapter(s) reset.`
            });
        }

        if (action === 'update_calendar_sync' || action === 'trigger_calendar_sync') {
            if (typeof body.enabled === 'boolean' || typeof body.intervalMin === 'number') {
                setCalendarSyncConfig({
                    enabled: body.enabled,
                    intervalMin: body.intervalMin
                });
            }
            if (action === 'trigger_calendar_sync' || body.runNow) {
                runPeriodicCalendarSync(true).catch(() => {});
                return NextResponse.json({
                    ok: true,
                    calendarSync: getCalendarSyncLiveStatus(),
                    message: 'Release calendar sync started across instances.'
                });
            }
            return NextResponse.json({
                ok: true,
                calendarSync: getCalendarSyncLiveStatus(),
                message: 'Release calendar sync schedule updated.'
            });
        }

        if (action === 'update_studio_limits') {
            const current = getAudiobookStudioConfig();
            const next = { ...current };
            if (typeof body.dailyImageQuota === 'number') {
                next.dailyImageQuota = Math.max(1, body.dailyImageQuota);
            }
            if (typeof body.imagesPerChapter === 'number') {
                next.imagesPerChapter = Math.max(1, Math.min(12, body.imagesPerChapter));
            }
            if (typeof body.rateLimitRpm === 'number') {
                next.maxRequestsPerMinute = Math.max(1, Math.min(120, body.rateLimitRpm));
            }
            if (typeof body.scheduleMode === 'string') {
                next.scheduleMode = body.scheduleMode as any;
            }
            if (typeof body.autoQueueRandomBooks === 'boolean') {
                next.autoQueueRandomBooks = body.autoQueueRandomBooks;
            }
            if (body.resetDailyUsage === true) {
                next.imagesGeneratedToday = 0;
            }
            const saved = saveAudiobookStudioConfig(next);
            if (saved.enabled && (body.resetDailyUsage || typeof body.dailyImageQuota === 'number' || body.autoQueueRandomBooks === true)) {
                triggerAudiobookQueueWorker();
            }
            return NextResponse.json({
                ok: true,
                config: saved,
                message: body.resetDailyUsage
                    ? 'Daily art counter reset to 0.'
                    : typeof body.autoQueueRandomBooks === 'boolean'
                        ? (body.autoQueueRandomBooks ? 'Auto-queue random books enabled.' : 'Auto-queue random books disabled.')
                        : 'Updated Studio limits.'
            });
        }

        if (action === 'video_ai_action') {
            const subAction = String(body.subAction || '');
            if (subAction === 'toggle_enabled') {
                const enabled = setVideoAiEnabled(Boolean(body.enabled));
                return NextResponse.json({ ok: true, enabled, message: enabled ? 'Movie Subtitles enabled.' : 'Movie Subtitles paused.' });
            }
            if (subAction === 'set_languages' && Array.isArray(body.languages)) {
                const langs = setTargetSubtitleLanguages(body.languages);
                return NextResponse.json({ ok: true, targetLanguages: langs, message: 'Languages: ' + langs.map(l => l.toUpperCase()).join(', ') });
            }
            if (subAction === 'set_priority' && body.rule) {
                setQueuePriorityRule(body.rule);
                return NextResponse.json({ ok: true, message: 'Subtitle queue priority updated.' });
            }
            if (subAction === 'set_model' && body.modelId) {
                const m = setVideoWhisperModelId(String(body.modelId));
                return NextResponse.json({ ok: true, modelId: m, message: 'Whisper model set to ' + m + '.' });
            }
            if (subAction === 'set_threads' && body.threads) {
                setCpuThreadsAllocation(Number(body.threads));
                return NextResponse.json({ ok: true, message: 'CPU threads set to ' + body.threads + '.' });
            }
            if (subAction === 'set_brand_label') {
                const brand = setVideoSubBrandLabel(String(body.brandLabel || 'FlashSubs'));
                return NextResponse.json({ ok: true, brandLabel: brand, message: 'Subtitle label set to ' + brand + '.' });
            }
            if (subAction === 'set_embed_mkv') {
                const en = setEmbedMkvTitleEnabled(Boolean(body.enabled));
                return NextResponse.json({ ok: true, embedMkvTitle: en, message: en ? 'MKV track title embedding enabled.' : 'Sidecar .srt mode only.' });
            }
            if (subAction === 'toggle_library' && body.libraryId) {
                setLibraryAutoProcess(String(body.libraryId), Boolean(body.enabled));
                return NextResponse.json({ ok: true, message: 'Subtitle library filter updated.' });
            }
            if (subAction === 'pin_movie' && body.videoPath) {
                pinVideoPathToQueue(String(body.videoPath), true);
                return NextResponse.json({ ok: true, message: 'Moved movie to #1 in subtitle queue.' });
            }
            if (subAction === 'skip_movie' && body.videoPath) {
                skipVideoPathInQueue(String(body.videoPath));
                return NextResponse.json({ ok: true, message: 'Skipped movie in subtitle queue.' });
            }
            if (subAction === 'clear_skipped') {
                clearSkippedVideoPaths();
                return NextResponse.json({ ok: true, message: 'Restored skipped movies.' });
            }
            if (subAction === 'run_next') {
                setTimeout(() => void triggerVideoAiQueueWorker(true), 50);
                return NextResponse.json({ ok: true, message: 'Started next movie subtitle job.' });
            }
            if (subAction === 'run_movie' && body.videoPath) {
                const r = startVideoSubtitleInBackground({
                    videoPath: String(body.videoPath),
                    mediaTitle: String(body.mediaTitle || 'Movie'),
                    libraryId: body.libraryId ? String(body.libraryId) : '',
                    libraryName: body.libraryName ? String(body.libraryName) : '',
                    mediaType: (body.mediaType as any) || 'movie'
                });
                return NextResponse.json({ ok: true, ...r });
            }
            if (subAction === 'stop_current') {
                const stopped = stopActiveVideoAiJob();
                return NextResponse.json({ ok: true, message: stopped ? 'Stopped active subtitle job (checkpoint saved).' : 'No active job.' });
            }
            if (subAction === 'translate_subtitle') {
                const res = await translateExistingSubtitle({
                    videoPath: body.videoPath,
                    subId: body.subId,
                    targetLangs: body.targetLangs
                });
                return NextResponse.json({ ok: res.success, ...res, message: res.success ? 'Translated subtitles saved for Plex.' : res.error });
            }
            if (subAction === 'delete_subtitle' && body.id) {
                deleteVideoAiSubtitle(String(body.id));
                if (body.subPath && fs.existsSync(String(body.subPath))) {
                    try { fs.unlinkSync(String(body.subPath)); } catch {}
                }
                return NextResponse.json({ ok: true, message: 'Subtitle deleted.' });
            }
            if (subAction === 'sync_to_media') {
                const res = syncSubtitlesToMediaFolders();
                return NextResponse.json({ ok: true, ...res, message: 'Synced ' + res.migrated + ' subtitle(s) to media folders.' });
            }
            if (subAction === 'clear_history') {
                clearVideoAiHistory();
                return NextResponse.json({ ok: true, message: 'Subtitle history cleared.' });
            }
        }

        if (action === 'book_queue_action' && body.bookKey) {
            const bookKey = String(body.bookKey);
            const subAction = String(body.subAction || '');
            const existing = getAudiobookMeta(bookKey);
            if (!existing) {
                return NextResponse.json({ ok: false, error: 'Book not found' }, { status: 404 });
            }

            if (subAction === 'start_now') {
                upsertAudiobookMeta({
                    ...existing,
                    queue_enabled: true,
                    status: 'queued'
                });
                triggerAudiobookQueueWorker(bookKey, undefined, true);
                return NextResponse.json({ ok: true, message: `Started "${existing.title}".` });
            }

            if (subAction === 'prioritize_top') {
                const all = getAllAudiobooksMeta().filter(b => b.queue_enabled);
                const minPriority = all.reduce((m, b) => Math.min(m, b.queue_priority || 100), 10);
                upsertAudiobookMeta({
                    ...existing,
                    queue_enabled: true,
                    queue_priority: Math.max(1, minPriority - 1)
                });
                triggerAudiobookQueueWorker(bookKey, undefined, true);
                return NextResponse.json({ ok: true, message: `Moved "${existing.title}" to top of queue.` });
            }

            if (subAction === 'add_queue') {
                upsertAudiobookMeta({
                    ...existing,
                    queue_enabled: true,
                    transcribe_enabled: true,
                    illustrate_enabled: true,
                    status: 'queued'
                });
                triggerAudiobookQueueWorker();
                return NextResponse.json({ ok: true, message: `Queued "${existing.title}".` });
            }

            if (subAction === 'remove_queue') {
                upsertAudiobookMeta({
                    ...existing,
                    queue_enabled: false,
                    status: 'idle'
                });
                return NextResponse.json({ ok: true, message: `Removed "${existing.title}" from queue.` });
            }

            if (subAction === 'toggle_flag') {
                const field = String(body.field || '');
                if (
                    field === 'transcribe_enabled' ||
                    field === 'scening_enabled' ||
                    field === 'illustrate_enabled' ||
                    field === 'enhance_audio_enabled' ||
                    field === 'queue_enabled'
                ) {
                    const nextVal = !existing[field];
                    upsertAudiobookMeta({
                        ...existing,
                        [field]: nextVal,
                        ...(field === 'queue_enabled' ? { status: nextVal ? 'queued' : 'idle' } : {})
                    });
                    recalculateAudiobookTotals(bookKey);
                    if (field === 'queue_enabled' && nextVal) {
                        triggerAudiobookQueueWorker();
                    }
                    return NextResponse.json({ ok: true, message: `Updated ${existing.title}.` });
                }
            }

            if (subAction === 'retry_failed') {
                const chapters = getAudiobookChaptersMeta(bookKey);
                for (const ch of chapters) {
                    if (ch.transcription_status === 'failed' || ch.illustration_status === 'failed' || ch.audio_enhance_status === 'failed') {
                        upsertAudiobookChapterMeta({
                            chapter_key: ch.chapter_key,
                            book_key: bookKey,
                            transcription_status: ch.transcription_status === 'failed' ? 'queued' : ch.transcription_status,
                            illustration_status: ch.illustration_status === 'failed' ? 'queued' : ch.illustration_status,
                            audio_enhance_status: ch.audio_enhance_status === 'failed' ? 'queued' : ch.audio_enhance_status,
                            error_message: ''
                        });
                    }
                }
                recalculateAudiobookTotals(bookKey);
                triggerAudiobookQueueWorker(bookKey, undefined, true);
                return NextResponse.json({ ok: true, message: `Retrying failed chapters for "${existing.title}".` });
            }

            if (subAction === 'redo_art' || subAction === 'redo_transcriptions' || subAction === 'redo_all') {
                const target = subAction === 'redo_art' ? 'art' : subAction === 'redo_transcriptions' ? 'transcriptions' : 'all';
                await resetAndRedoAudiobookAssets({ bookKey, target, redoNow: true });
                return NextResponse.json({ ok: true, message: `Reset ${target} for "${existing.title}" and queued regeneration.` });
            }
        }

        if (action === 'retry_all_failed_tasks') {
            const queuedBooksRaw = getAllAudiobooksMeta().filter(b => b.queue_enabled);
            let retriedCount = 0;
            for (const book of queuedBooksRaw) {
                const chapters = getAudiobookChaptersMeta(book.book_key);
                let bookHadFailed = false;
                for (const ch of chapters) {
                    if (ch.transcription_status === 'failed' || ch.illustration_status === 'failed' || ch.audio_enhance_status === 'failed') {
                        bookHadFailed = true;
                        retriedCount++;
                        upsertAudiobookChapterMeta({
                            chapter_key: ch.chapter_key,
                            book_key: book.book_key,
                            transcription_status: ch.transcription_status === 'failed' ? 'queued' : ch.transcription_status,
                            illustration_status: ch.illustration_status === 'failed' ? 'queued' : ch.illustration_status,
                            audio_enhance_status: ch.audio_enhance_status === 'failed' ? 'queued' : ch.audio_enhance_status,
                            error_message: ''
                        });
                    }
                }
                if (bookHadFailed) {
                    recalculateAudiobookTotals(book.book_key);
                    triggerAudiobookQueueWorker(book.book_key, undefined, true);
                }
            }
            console.log(`[TASKS] Retried ${retriedCount} failed tasks across audiobooks`);
            return NextResponse.json({ ok: true, message: `Retrying ${retriedCount} failed task(s) now.` });
        }

        if (action === 'clear_failed_tasks') {
            const queuedBooksRaw = getAllAudiobooksMeta().filter(b => b.queue_enabled);
            let clearedCount = 0;
            for (const book of queuedBooksRaw) {
                const chapters = getAudiobookChaptersMeta(book.book_key);
                for (const ch of chapters) {
                    if (ch.transcription_status === 'failed' || ch.illustration_status === 'failed' || ch.audio_enhance_status === 'failed') {
                        clearedCount++;
                        upsertAudiobookChapterMeta({
                            chapter_key: ch.chapter_key,
                            book_key: book.book_key,
                            transcription_status: ch.transcription_status === 'failed' ? 'idle' : ch.transcription_status,
                            illustration_status: ch.illustration_status === 'failed' ? 'idle' : ch.illustration_status,
                            audio_enhance_status: ch.audio_enhance_status === 'failed' ? 'idle' : ch.audio_enhance_status,
                            error_message: ''
                        });
                    }
                }
                recalculateAudiobookTotals(book.book_key);
            }
            console.log(`[TASKS] Cleared error flags on ${clearedCount} tasks`);
            return NextResponse.json({ ok: true, message: `Cleared ${clearedCount} error(s).` });
        }

        if (action === 'retry_task_item') {
            const { bookKey, chapterKey } = body;
            if (bookKey && chapterKey) {
                const chapters = getAudiobookChaptersMeta(bookKey);
                const targetCh = chapters.find(c => c.chapter_key === chapterKey);
                if (targetCh) {
                    upsertAudiobookChapterMeta({
                        chapter_key: chapterKey,
                        book_key: bookKey,
                        transcription_status: targetCh.transcription_status === 'failed' ? 'queued' : targetCh.transcription_status,
                        illustration_status: targetCh.illustration_status === 'failed' ? 'queued' : targetCh.illustration_status,
                        audio_enhance_status: targetCh.audio_enhance_status === 'failed' ? 'queued' : targetCh.audio_enhance_status,
                        error_message: ''
                    });
                    recalculateAudiobookTotals(bookKey);
                    triggerAudiobookQueueWorker(bookKey, undefined, true);
                    console.log(`[TASKS] Retried chapter task "${targetCh.title || chapterKey}"`);
                    return NextResponse.json({ ok: true, message: `Retrying "${targetCh.title || chapterKey}".` });
                }
            }
        }

        if (action === 'update_arr_scheduler') {
            const current = getSchedulerConfig();
            const next = {
                enabled: typeof body.enabled === 'boolean' ? body.enabled : current.enabled,
                interval: typeof body.interval === 'number' ? Math.max(1, body.interval) : current.interval,
                batchSize: typeof body.batchSize === 'number' ? Math.max(1, body.batchSize) : current.batchSize,
                batchBehavior: current.batchBehavior,
                maxAttempts: current.maxAttempts
            };
            setSchedulerConfig(next);
            if (body.runNow) {
                runBatchSearch(true).catch(() => {});
                return NextResponse.json({ ok: true, message: 'Arr batch search triggered.' });
            }
            return NextResponse.json({ ok: true, message: 'Arr scheduler updated.' });
        }

        if (action === 'update_cleanup_scheduler') {
            if (typeof body.diskAutocleanEnabled === 'boolean') {
                setSetting('disk_autoclean_enabled', body.diskAutocleanEnabled ? 'true' : 'false');
            }
            if (typeof body.diskThresholdPercent === 'number') {
                setSetting('disk_autoclean_threshold', String(body.diskThresholdPercent));
                setSetting('disk_pause_threshold', String(body.diskThresholdPercent));
            }
            if (typeof body.qbitCleanupIntervalMin === 'number') {
                setSetting('qbit_cleanup_interval_min', String(Math.max(1, body.qbitCleanupIntervalMin)));
            }
            if (body.runNow) {
                Promise.all([runAutoCleanup(), runSmartCleanup()]).catch(() => {});
                return NextResponse.json({ ok: true, message: 'Cleanup & Disk Guard triggered.' });
            }
            return NextResponse.json({ ok: true, message: 'Cleanup guard updated.' });
        }

        if (action === 'update_epg_schedule') {
            const libs = getTheaterLibraries().filter(l => l.type === 'live');
            const targets = body.libraryId ? libs.filter(l => l.id === body.libraryId) : libs;
            for (const lib of targets) {
                const streamUrl = lib.folders?.[0] || '';
                const epgUrl = lib.folders?.[1] || deriveXtreamEpgUrl(streamUrl);
                const nextInterval = body.intervalHours !== undefined ? String(body.intervalHours) : (lib.folders?.[2] || '24');
                const lastSync = lib.folders?.[3] || '';
                const nextScope = body.scope !== undefined ? String(body.scope) : (lib.folders?.[4] || 'all');
                updateTheaterLibrary(lib.id, [streamUrl, epgUrl, nextInterval, lastSync, nextScope]);
                if (body.runNow && epgUrl) {
                    executeEpgSync(lib.id, epgUrl, nextScope).catch(() => {});
                }
            }
            return NextResponse.json({
                ok: true,
                message: body.runNow ? 'EPG schedule saved and sync started.' : 'EPG sync schedule updated.'
            });
        }

        if (action === 'trigger_epg_sync') {
            const libs = getTheaterLibraries().filter(l => l.type === 'live');
            const targets = body.libraryId ? libs.filter(l => l.id === body.libraryId) : libs;
            let started = 0;
            for (const lib of targets) {
                const streamUrl = lib.folders?.[0] || '';
                const epgUrl = (lib.folders?.[1] || deriveXtreamEpgUrl(streamUrl)).trim();
                const scope = lib.folders?.[4] || 'all';
                if (epgUrl) {
                    started++;
                    executeEpgSync(lib.id, epgUrl, scope).catch(() => {});
                }
            }
            if (started === 0) {
                checkAndRunScheduledEpgSyncs().catch(() => {});
            }
            return NextResponse.json({
                ok: true,
                message: started > 0 ? `EPG sync started for ${started} provider(s).` : 'Checked scheduled EPG syncs.'
            });
        }

        if (action === 'purge_fake_svg') {
            const res = purgeAllFakeSvgArtFromDbAndDisk(true);
            return NextResponse.json({
                ok: true,
                ...res,
                message: `Purged ${res.deletedFiles} fake SVG files.`
            });
        }

        if (action === 'stop_dvr_recording' && body.recordingId) {
            cancelRecordingProcess(String(body.recordingId));
            return NextResponse.json({
                ok: true,
                message: 'Stopped DVR recording.'
            });
        }

        if (action === 'update_stream_guard') {
            const updated = updateStreamGuardSettings(body.settings || {});
            return NextResponse.json({
                ok: true,
                streamGuard: getStreamGuardStatus(),
                message: 'Stream Guard settings updated.'
            });
        }

        if (action === 'trigger_phone_backup_batch') {
            const res = await triggerPhoneBackupBatch(body.batchSize);
            return NextResponse.json({ ok: true, ...res });
        }

        if (action === 'trigger_phone_backup_clean') {
            const res = await triggerGooglePhotosCleanup();
            return NextResponse.json({ ok: true, ...res });
        }

        if (action === 'trigger_google_photos_wake') {
            const res = await wakeGooglePhotosAndScan();
            return NextResponse.json({ ok: true, ...res });
        }

        if (action === 'retry_phone_backup_item' && body.itemId) {
            const item = retryPhoneBackupItem(body.itemId);
            return NextResponse.json({ ok: true, item });
        }

        if (action === 'clear_cleaned_phone_backup') {
            clearCleanedPhoneBackup();
            return NextResponse.json({ ok: true, message: 'Purged cleaned items from history.' });
        }

        return NextResponse.json({ ok: false, error: 'Unknown action' }, { status: 400 });
    } catch (e: any) {
        return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
    }
}
