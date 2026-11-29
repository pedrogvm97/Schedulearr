import { NextResponse } from 'next/server';
import db, { getInstances, getTheaterLibraries, getCachedTheaterItems, getSetting } from '@/lib/db';
import axios from 'axios';
import { sanitizeSongMetadata } from '@/lib/songSanitizer';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    try {
        const { searchParams } = new URL(req.url);
        const q = (searchParams.get('q') || '').trim();

        if (!q) {
            return NextResponse.json({ inLibraries: [], externalAvailable: [] });
        }

        const cleanQ = encodeURIComponent(q);
        const inLibraries: any[] = [];
        const externalAvailable: any[] = [];
        const people: any[] = [];
        const personCreditTitles: Array<{
            title: string;
            type: 'movie' | 'series';
            tmdbId: number;
            year?: string;
            personName: string;
            character?: string;
        }> = [];

        // 1. Search Local Theater Libraries in SQLite Cache
        try {
            const libs = getTheaterLibraries();
            const qLower = q.toLowerCase();
            let count = 0;
            for (const lib of libs) {
                if (count >= 20) break;
                const cached = getCachedTheaterItems(lib.id);
                if (cached?.items && Array.isArray(cached.items)) {
                    for (const item of cached.items) {
                        const title = (item.title || item.name || '').toLowerCase();
                        const artist = (item.artist || '').toLowerCase();
                        const album = (item.album || '').toLowerCase();
                        if (title.includes(qLower) || artist.includes(qLower) || album.includes(qLower)) {
                            inLibraries.push({
                                id: item.id,
                                name: item.title || item.name,
                                title: item.title || item.name,
                                artist: item.artist,
                                album: item.album,
                                category: item.category || lib.type || 'audio',
                                extension: item.extension,
                                posterUrl: item.posterUrl || item.poster_url,
                                streamUrl: item.streamUrl || item.stream_url || (item.path ? `/api/theater/stream?path=${encodeURIComponent(item.path)}` : undefined),
                                source: `Local (${lib.name || 'Server Library'})`,
                                location: item.folder || item.path,
                                isLocal: true,
                                path: item.path,
                                ratingKey: item.ratingKey
                            });
                            count++;
                            if (count >= 20) break;
                        }
                    }
                }
            }
        } catch (e: any) {
            console.warn('Theater local search error:', e.message);
        }

        // 2. Query Radarr & Sonarr for Movies & TV Series
        const instances = getInstances().filter(i => i.enabled);
        const radarrInst = instances.find(i => i.type === 'radarr');
        const sonarrInst = instances.find(i => i.type === 'sonarr');

        const promises: Promise<any>[] = [];

        // Radarr Lookup
        if (radarrInst) {
            promises.push(
                axios.get(`${radarrInst.url.replace(/\/$/, '')}/api/v3/movie/lookup?term=${cleanQ}`, {
                    headers: { 'X-Api-Key': radarrInst.api_key },
                    timeout: 5000
                }).then(res => {
                    if (Array.isArray(res.data)) {
                        res.data.slice(0, 6).forEach((movie: any) => {
                            const isDownloaded = movie.hasFile || movie.isAvailable;
                            const poster = movie.images?.find((img: any) => img.coverType === 'poster')?.remoteUrl;
                            const entry = {
                                id: `radarr-${movie.tmdbId || movie.id}`,
                                title: movie.title,
                                year: movie.year,
                                overview: movie.overview,
                                posterUrl: poster,
                                category: 'video',
                                type: 'movie',
                                source: 'Radarr / TMDB',
                                isLocal: isDownloaded,
                                ratings: movie.ratings?.imdb?.value || movie.ratings?.tmdb?.value,
                                raw: movie
                            };
                            if (isDownloaded) {
                                inLibraries.push(entry);
                            } else {
                                externalAvailable.push(entry);
                            }
                        });
                    }
                }).catch(() => null)
            );
        }

        // Sonarr Lookup
        if (sonarrInst) {
            promises.push(
                axios.get(`${sonarrInst.url.replace(/\/$/, '')}/api/v3/series/lookup?term=${cleanQ}`, {
                    headers: { 'X-Api-Key': sonarrInst.api_key },
                    timeout: 5000
                }).then(res => {
                    if (Array.isArray(res.data)) {
                        res.data.slice(0, 6).forEach((series: any) => {
                            const isDownloaded = (series.statistics?.episodeFileCount || 0) > 0;
                            const poster = series.images?.find((img: any) => img.coverType === 'poster')?.remoteUrl;
                            const entry = {
                                id: `sonarr-${series.tvdbId || series.id}`,
                                title: series.title,
                                year: series.year,
                                overview: series.overview,
                                posterUrl: poster,
                                category: 'video',
                                type: 'series',
                                network: series.network,
                                source: 'Sonarr / TVDB',
                                isLocal: isDownloaded,
                                ratings: series.ratings?.value,
                                raw: series
                            };
                            if (isDownloaded) {
                                inLibraries.push(entry);
                            } else {
                                externalAvailable.push(entry);
                            }
                        });
                    }
                }).catch(() => null)
            );
        }

        // 2.5 TMDB Direct Search (movies, TV shows, AND people/actors/directors + their filmography!)
        promises.push(
            (async () => {
                try {
                    const TMDB_KEY = (getSetting('tmdb_api_key') || process.env.TMDB_API_KEY || '').trim();
                    if (!TMDB_KEY) return;
                    const res = await axios.get(`https://api.themoviedb.org/3/search/multi?api_key=${TMDB_KEY}&query=${cleanQ}&include_adult=false`, {
                        timeout: 5000
                    });
                    const results = Array.isArray(res.data?.results) ? res.data.results : [];
                    const matchedPeople: any[] = [];

                    for (const item of results) {
                        if (item.media_type === 'person') {
                            const profileUrl = item.profile_path
                                ? `https://image.tmdb.org/t/p/w300${item.profile_path}`
                                : null;
                            const knownFor = Array.isArray(item.known_for)
                                ? item.known_for
                                      .map((k: any) => k.title || k.name)
                                      .filter(Boolean)
                                      .slice(0, 4)
                                : [];
                            const pObj = {
                                id: item.id,
                                tmdbId: item.id,
                                name: item.name,
                                department: item.known_for_department || 'Acting',
                                profileUrl,
                                popularity: Number(item.popularity || 0),
                                knownFor,
                            };
                            matchedPeople.push(pObj);
                            if (people.length < 6 && !people.some((p) => p.id === pObj.id)) {
                                people.push(pObj);
                            }
                            continue;
                        }

                        if (item.media_type !== 'movie' && item.media_type !== 'tv') continue;
                        const isMovie = item.media_type === 'movie';
                        const title = isMovie ? item.title : item.name;
                        const year = (isMovie ? item.release_date : item.first_air_date)?.split('-')[0];
                        const poster = item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : null;

                        const exists = externalAvailable.some(e => e.title?.toLowerCase() === title?.toLowerCase()) ||
                                       inLibraries.some(e => e.title?.toLowerCase() === title?.toLowerCase());
                        if (!exists) {
                            externalAvailable.push({
                                id: `tmdb-${item.id}`,
                                tmdbId: item.id,
                                isTmdb: true,
                                title,
                                year,
                                overview: item.overview,
                                posterUrl: poster,
                                category: 'video',
                                type: isMovie ? 'movie' : 'series',
                                source: 'Streaming & Online',
                                isLocal: false,
                                ratings: item.vote_average,
                                raw: item
                            });
                        }
                    }

                    // If the query matched an actor/director (e.g. "Daniel Craig"), expand their combined credits
                    // so BOTH local library movies/shows AND online discovery return their real filmography!
                    const topPerson = matchedPeople.sort((a, b) => b.popularity - a.popularity)[0];
                    if (topPerson?.id) {
                        try {
                            const credRes = await axios.get(
                                `https://api.themoviedb.org/3/person/${topPerson.id}/combined_credits?api_key=${TMDB_KEY}`,
                                { timeout: 4500 }
                            );
                            const castList = Array.isArray(credRes.data?.cast) ? credRes.data.cast : [];
                            const crewList = Array.isArray(credRes.data?.crew)
                                ? credRes.data.crew.filter((c: any) =>
                                      ['Director', 'Writer', 'Creator', 'Executive Producer'].includes(c.job)
                                  )
                                : [];
                            const combined = [...castList, ...crewList];
                            const seenCredit = new Set<string>();
                            combined.sort((a: any, b: any) => {
                                const scoreA = Number(a.vote_count || 0) * 0.4 + Number(a.popularity || 0) * 10;
                                const scoreB = Number(b.vote_count || 0) * 0.4 + Number(b.popularity || 0) * 10;
                                return scoreB - scoreA;
                            });

                            let addedExtFromPerson = 0;
                            for (const c of combined) {
                                if (c.media_type !== 'movie' && c.media_type !== 'tv') continue;
                                const isMovie = c.media_type === 'movie';
                                const title = isMovie ? c.title : c.name;
                                if (!title) continue;
                                const key = `${c.media_type}:${c.id}`;
                                if (seenCredit.has(key)) continue;
                                seenCredit.add(key);

                                const year = (isMovie ? c.release_date : c.first_air_date)?.split('-')[0];
                                const poster = c.poster_path ? `https://image.tmdb.org/t/p/w500${c.poster_path}` : null;

                                personCreditTitles.push({
                                    title,
                                    type: isMovie ? 'movie' : 'series',
                                    tmdbId: c.id,
                                    year,
                                    personName: topPerson.name,
                                    character: c.character || c.job || undefined,
                                });

                                if (addedExtFromPerson < 24 && poster) {
                                    const exists = externalAvailable.some(
                                        (e) =>
                                            (e.tmdbId && e.tmdbId === c.id) ||
                                            e.title?.toLowerCase() === title.toLowerCase()
                                    );
                                    if (!exists) {
                                        addedExtFromPerson += 1;
                                        externalAvailable.push({
                                            id: `tmdb-person-${c.media_type}-${c.id}`,
                                            tmdbId: c.id,
                                            isTmdb: true,
                                            title,
                                            year,
                                            overview: c.overview,
                                            posterUrl: poster,
                                            category: 'video',
                                            type: isMovie ? 'movie' : 'series',
                                            source: topPerson.name,
                                            character: c.character || c.job || undefined,
                                            isLocal: false,
                                            ratings: c.vote_average,
                                            popularity: c.popularity,
                                            raw: c,
                                        });
                                    }
                                }
                            }
                        } catch {}
                    }
                } catch {}
            })()
        );

        // 3. Query Online Music (Deezer + iTunes + YouTube Scrape)
        promises.push(
            (async () => {
                const addedMusicKeys = new Set<string>();

                // Deezer Search
                try {
                    const deezerRes = await axios.get(`https://api.deezer.com/search?q=${cleanQ}&limit=8`, {
                        headers: { 'User-Agent': 'Schedulearr/0.5.28' },
                        timeout: 4000
                    });
                    if (Array.isArray(deezerRes.data?.data)) {
                        for (const item of deezerRes.data.data) {
                            const title = item.title || 'Track';
                            const artist = item.artist?.name || 'Artist';
                            const dedupeKey = `${artist.toLowerCase()} - ${title.toLowerCase()}`;
                            if (!addedMusicKeys.has(dedupeKey)) {
                                addedMusicKeys.add(dedupeKey);
                                externalAvailable.push({
                                    id: `deezer-${item.id}`,
                                    name: title,
                                    title,
                                    artist,
                                    album: item.album?.title || 'Single',
                                    duration: `${Math.floor((item.duration || 180) / 60)}:${Math.floor((item.duration || 180) % 60).toString().padStart(2, '0')}`,
                                    durationMs: (parseInt(item.duration, 10) || 180) * 1000,
                                    category: 'audio',
                                    type: 'music',
                                    extension: 'MP3',
                                    posterUrl: item.album?.cover_xl || item.album?.cover_medium || item.artist?.picture_medium || '',
                                    source: 'Deezer',
                                    previewUrl: item.preview || '',
                                    streamUrl: `/api/theater/music/stream?q=${encodeURIComponent(`${artist} ${title}`)}`,
                                    isLocal: false
                                });
                            }
                        }
                    }
                } catch (e: any) {
                    console.warn('Global Deezer search error:', e.message);
                }

                // iTunes Search
                try {
                    const itunesRes = await axios.get(`https://itunes.apple.com/search?term=${cleanQ}&media=music&limit=8`, {
                        headers: { 'User-Agent': 'Schedulearr/0.5.28' },
                        timeout: 4000
                    });
                    if (itunesRes.data?.results) {
                        itunesRes.data.results.forEach((track: any) => {
                            const title = track.trackName || 'Track';
                            const artist = track.artistName || 'Artist';
                            const dedupeKey = `${artist.toLowerCase()} - ${title.toLowerCase()}`;
                            if (!addedMusicKeys.has(dedupeKey)) {
                                addedMusicKeys.add(dedupeKey);
                                const artwork = track.artworkUrl100 ? track.artworkUrl100.replace('100x100bb', '600x600bb') : '';
                                externalAvailable.push({
                                    id: `itunes-${track.trackId}`,
                                    name: title,
                                    title,
                                    artist,
                                    album: track.collectionName || 'Single',
                                    duration: `${Math.floor((track.trackTimeMillis || 180000) / 60000)}:${Math.floor(((track.trackTimeMillis || 180000) % 60000) / 1000).toString().padStart(2, '0')}`,
                                    durationMs: track.trackTimeMillis || 180000,
                                    category: 'audio',
                                    type: 'music',
                                    extension: 'AAC',
                                    posterUrl: artwork,
                                    streamUrl: track.previewUrl || `/api/theater/music/stream?q=${encodeURIComponent(`${artist} ${title}`)}`,
                                    previewUrl: track.previewUrl || '',
                                    source: 'Apple Music',
                                    isLocal: false
                                });
                            }
                        });
                    }
                } catch (e: any) {
                    console.warn('Global iTunes search error:', e.message);
                }

                // YouTube Music Scrape
                try {
                    const searchUrl = `https://www.youtube.com/results?search_query=${cleanQ}+audio`;
                    const ytRes = await axios.get(searchUrl, {
                        headers: {
                            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                            'Cookie': 'SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg'
                        },
                        timeout: 5000
                    });

                    const html = ytRes.data;
                    const jsonMatch = html.match(/ytInitialData\s*=\s*({.+?});/);
                    if (jsonMatch && jsonMatch[1]) {
                        const data = JSON.parse(jsonMatch[1]);
                        const contents = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents || [];

                        for (const item of contents) {
                            const video = item.videoRenderer;
                            if (video && video.videoId) {
                                const title = video.title?.runs?.[0]?.text || 'Track';
                                const artist = video.ownerText?.runs?.[0]?.text || video.channelTitle || 'Artist';
                                const dedupeKey = `${artist.toLowerCase()} - ${title.toLowerCase()}`;
                                if (!addedMusicKeys.has(dedupeKey)) {
                                    addedMusicKeys.add(dedupeKey);
                                    const duration = video.lengthText?.simpleText || '3:30';
                                    const dParts = duration.split(':').map(Number);
                                    const durationSec = dParts.length === 2 ? dParts[0] * 60 + dParts[1] : (dParts.length === 3 ? dParts[0] * 3600 + dParts[1] * 60 + dParts[2] : 210);
                                    const durationMs = durationSec * 1000;
                                    const thumbnail = video.thumbnail?.thumbnails?.[video.thumbnail.thumbnails.length - 1]?.url || '';

                                    externalAvailable.push({
                                        id: `yt-${video.videoId}`,
                                        name: title,
                                        title,
                                        artist,
                                        album: 'YouTube Music',
                                        duration,
                                        durationMs,
                                        category: 'audio',
                                        type: 'music',
                                        extension: 'STREAM',
                                        posterUrl: thumbnail,
                                        source: 'YouTube Music',
                                        streamUrl: `/api/theater/music/stream?ytId=${video.videoId}`,
                                        youtubeId: video.videoId,
                                        isLocal: false
                                    });
                                }
                                if (addedMusicKeys.size >= 25) break;
                            }
                        }
                    }
                } catch (e: any) {
                    console.warn('Global YouTube search error:', e.message);
                }
            })()
        );

        await Promise.all(promises);

        // Sort external results: exact title match first, then by rating/popularity descending
        const qLower = q.toLowerCase();
        externalAvailable.sort((a, b) => {
            const aTitle = (a.title || '').toLowerCase();
            const bTitle = (b.title || '').toLowerCase();
            const aExact = aTitle === qLower ? 0 : aTitle.startsWith(qLower) ? 1 : aTitle.includes(qLower) ? 2 : 3;
            const bExact = bTitle === qLower ? 0 : bTitle.startsWith(qLower) ? 1 : bTitle.includes(qLower) ? 2 : 3;
            if (aExact !== bExact) return aExact - bExact;
            // Within same relevance tier, sort by rating desc
            const aRating = Number(a.ratings || a.raw?.vote_average || 0);
            const bRating = Number(b.ratings || b.raw?.vote_average || 0);
            return bRating - aRating;
        });

        return NextResponse.json({
            query: q,
            inLibraries,
            externalAvailable,
            people,
            personCreditTitles,
            totalFound: inLibraries.length + externalAvailable.length + people.length
        });
    } catch (error: any) {
        console.error('API /search/global error:', error);
        return NextResponse.json({ error: error.message, inLibraries: [], externalAvailable: [] }, { status: 500 });
    }
}
