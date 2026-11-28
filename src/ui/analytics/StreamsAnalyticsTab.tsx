'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Film,
  Tv,
  Music,
  Camera,
  Clock,
  HardDrive,
  Users,
  RefreshCw,
  Square,
  Trash2,
  Folder,
  ChevronRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { toast } from 'sonner';
import {
  Card,
  Badge,
  IconButton,
  TextButton,
  SearchBar,
  ProgressBar,
  ConfirmDialog,
  MediaThumb,
  EmptyState,
  Popover,
  MenuSection,
} from '@/ui/primitives';
import { MediaDetailsModal, LibraryExplorerModal, UserActivityModal } from '@/ui/shared';
import { formatClock, formatHoursFromMs, proxyImageUrl, safeDate } from '@/ui/utils/format';

const PALETTE = ['#14b8a6', '#38bdf8', '#f59e0b', '#a78bfa', '#ec4899', '#22c55e', '#fb923c', '#818cf8'];

function deterministicColor(name: string, customMap: Record<string, string>): string {
  if (customMap[name]) return customMap[name];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

function safeImg(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('/api/proxy') || url.startsWith('/')) return url;
  return proxyImageUrl(url);
}

function normalizeHistoryItem(h: any) {
  const userName = typeof h?.user === 'string' ? h.user : h?.user?.name || h?.userName || 'Unknown';
  const userThumb = typeof h?.user === 'object' ? h?.user?.thumb || undefined : h?.userThumb;
  const platform =
    typeof h?.player === 'object'
      ? h?.player?.platform || h?.player?.title || ''
      : h?.platform || (typeof h?.player === 'string' ? h.player : '');
  const posterUrl = h?.poster || h?.posterUrl || h?.thumb || '';
  return {
    ...h,
    user: String(userName),
    userThumb,
    platform: String(platform || ''),
    posterUrl,
    mediaType: String(h?.mediaType || h?.type || 'movie'),
    viewedAt: h?.viewedAt ?? h?.date,
    durationMs: Number(h?.durationMs || 0),
  };
}

function normalizeSessionItem(s: any) {
  const userName = typeof s?.user === 'string' ? s.user : s?.user?.name || 'Viewer';
  const playerTitle =
    typeof s?.player === 'object'
      ? s?.player?.title || s?.player?.platform || 'Player'
      : s?.player || s?.platform || 'Player';
  const durationMs = Number(s?.playback?.durationMs ?? s?.durationMs ?? 0);
  const viewOffsetMs = Number(s?.playback?.viewOffsetMs ?? s?.viewOffsetMs ?? 0);
  const progressPercent =
    s?.playback?.progressPercent !== undefined
      ? Number(s.playback.progressPercent)
      : durationMs > 0
        ? Math.round((viewOffsetMs / durationMs) * 100)
        : 0;
  const bandwidthMbps = s?.playback?.bandwidthMbps ?? s?.bandwidthMbps ?? '0';
  const isTranscoding =
    typeof s?.isTranscoding === 'boolean'
      ? s.isTranscoding
      : String(s?.transcode?.streamType || '').toLowerCase() === 'transcode' ||
        s?.transcode?.videoDecision === 'transcode';
  return {
    ...s,
    user: String(userName),
    playerLabel: String(playerTitle),
    posterUrl: s?.poster || s?.posterUrl || s?.thumb || '',
    durationMs,
    viewOffsetMs,
    progressPercent,
    bandwidthMbps,
    isTranscoding,
    streamLabel: s?.transcode?.streamType || (isTranscoding ? 'Transcode' : 'Direct'),
  };
}

const RANGES = [
  { days: 1, label: '24h', limit: 300 },
  { days: 7, label: '7d', limit: 600 },
  { days: 30, label: '30d', limit: 2000 },
  { days: 90, label: '90d', limit: 5000 },
  { days: 365, label: '1y', limit: 5000 },
  { days: 9999, label: 'All', limit: 5000 },
];

export function StreamsAnalyticsTab() {
  const [rangeDays, setRangeDays] = useState(7);
  const [sessionsData, setSessionsData] = useState<any>({ sessions: [], activeStreamsCount: 0, totalBandwidthMbps: '0' });
  const [history, setHistory] = useState<any[]>([]);
  const [statsLibs, setStatsLibs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [userColors, setUserColors] = useState<Record<string, string>>({});
  const [historySearch, setHistorySearch] = useState('');
  const [historyLimit, setHistoryLimit] = useState(50);

  const [selectedMedia, setSelectedMedia] = useState<any>(null);
  const [selectedLib, setSelectedLib] = useState<any>(null);
  const [selectedUser, setSelectedUser] = useState<{ name: string; thumb?: string; color: string } | null>(null);
  const [confirmEnd, setConfirmEnd] = useState<{ mode: 'one'; id: string; instanceName: string; title: string } | { mode: 'all' } | null>(null);
  const [endingSession, setEndingSession] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('plexUserColors');
      if (saved) setUserColors(JSON.parse(saved));
    } catch {}
  }, []);

  const fetchSessions = useCallback(async () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    try {
      const r = await fetch('/api/plex/sessions');
      if (r.ok) {
        const d = await r.json();
        setSessionsData({
          ...d,
          sessions: Array.isArray(d?.sessions) ? d.sessions.map(normalizeSessionItem) : [],
        });
      }
    } catch {}
  }, []);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    const limit = RANGES.find((r) => r.days === rangeDays)?.limit || 600;
    try {
      const [sRes, hRes, stRes] = await Promise.all([
        fetch('/api/plex/sessions').then((r) => (r.ok ? r.json() : null)),
        fetch(`/api/plex/history?limit=${limit}`).then((r) => (r.ok ? r.json() : ({} as any))),
        fetch('/api/plex/stats').then((r) => (r.ok ? r.json() : ({} as any))),
      ]);
      if (sRes) {
        setSessionsData({
          ...sRes,
          sessions: Array.isArray(sRes?.sessions) ? sRes.sessions.map(normalizeSessionItem) : [],
        });
      }
      setHistory(Array.isArray(hRes?.history) ? hRes.history.map(normalizeHistoryItem) : []);
      setStatsLibs(Array.isArray(stRes?.stats) ? stRes.stats : []);
    } catch {} finally {
      setLoading(false);
    }
  }, [rangeDays]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    const id = setInterval(fetchSessions, 10000);
    return () => clearInterval(id);
  }, [fetchSessions]);

  const filteredHistory = useMemo(() => {
    if (rangeDays >= 9999) return history;
    const cutoff = Date.now() - rangeDays * 86400000;
    return history.filter((h) => {
      const d = safeDate(h.date || h.viewedAt);
      return d ? d.getTime() >= cutoff : false;
    });
  }, [history, rangeDays]);

  const kpis = useMemo(() => {
    let shows = 0;
    let movies = 0;
    let songs = 0;
    let totalMs = 0;
    let totalGb = 0;
    const userMap = new Map<string, { name: string; thumb?: string; platform: string; shows: number; movies: number; songs: number; durationMs: number; gb: number; plays: number }>();
    const titleMap = new Map<string, { title: string; type: string; poster?: string; durationMs: number; item: any }>();

    for (const h of filteredHistory) {
      const t = String(h.mediaType || '').toLowerCase();
      const durMs = Number(h.durationMs || 0);
      const hrs = durMs / 3600000;
      let estGb = hrs * 2.0;
      if (t === 'movie') {
        movies++;
        estGb = hrs * 2.5;
      } else if (t === 'audio' || t === 'music' || t === 'track') {
        songs++;
        estGb = Math.max(0.015, hrs * 0.08);
      } else if (t === 'livetv' || t === 'live') {
        estGb = hrs * 2.5;
      } else {
        shows++;
      }
      totalMs += durMs;
      totalGb += estGb;

      const uName = h.user || 'Unknown';
      const u = userMap.get(uName) || {
        name: uName,
        thumb: h.userThumb,
        platform: h.platform || '',
        shows: 0,
        movies: 0,
        songs: 0,
        durationMs: 0,
        gb: 0,
        plays: 0,
      };
      if (t === 'movie') u.movies++;
      else if (t === 'audio' || t === 'music' || t === 'track') u.songs++;
      else u.shows++;
      u.durationMs += durMs;
      u.gb += estGb;
      u.plays += 1;
      userMap.set(uName, u);

      const label = h.seriesTitle || h.title;
      const curT = titleMap.get(label) || { title: label, type: t || 'show', poster: h.posterUrl || h.thumb, durationMs: 0, item: h };
      curT.durationMs += durMs;
      titleMap.set(label, curT);
    }

    const users = Array.from(userMap.values()).sort((a, b) => b.durationMs - a.durationMs);
    const mostWatched = Array.from(titleMap.values()).sort((a, b) => b.durationMs - a.durationMs).slice(0, 4);
    return { shows, movies, songs, totalMs, totalGb, users, mostWatched };
  }, [filteredHistory]);

  const topUsers = useMemo(() => kpis.users.slice(0, 8), [kpis.users]);

  // Fixed timeline bucketing (24h snaps BOTH buckets & events to 3-hour multiples!)
  const chartData = useMemo(() => {
    const now = new Date();
    const buckets: Array<{ key: string; label: string; values: Record<string, number> }> = [];

    if (rangeDays === 1) {
      const snappedHour = Math.floor(now.getHours() / 3) * 3;
      const anchor = new Date(now.getFullYear(), now.getMonth(), now.getDate(), snappedHour, 0, 0, 0);
      for (let i = 7; i >= 0; i--) {
        const dt = new Date(anchor.getTime() - i * 3 * 3600000);
        const key = `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}-${dt.getHours()}`;
        const label = `${String(dt.getHours()).padStart(2, '0')}:00`;
        buckets.push({ key, label, values: {} });
      }
      for (const h of filteredHistory) {
        const d = safeDate(h.date || h.viewedAt);
        if (!d) continue;
        const sh = Math.floor(d.getHours() / 3) * 3;
        const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${sh}`;
        const b = buckets.find((x) => x.key === key);
        if (b) {
          const u = h.user || 'Unknown';
          b.values[u] = (b.values[u] || 0) + Number(h.durationMs || 0) / 3600000;
        }
      }
    } else if (rangeDays <= 30) {
      for (let i = rangeDays - 1; i >= 0; i--) {
        const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const key = `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`;
        const label = dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        buckets.push({ key, label, values: {} });
      }
      for (const h of filteredHistory) {
        const d = safeDate(h.date || h.viewedAt);
        if (!d) continue;
        const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        const b = buckets.find((x) => x.key === key);
        if (b) {
          const u = h.user || 'Unknown';
          b.values[u] = (b.values[u] || 0) + Number(h.durationMs || 0) / 3600000;
        }
      }
    } else {
      const months = rangeDays <= 90 ? 4 : 12;
      for (let i = months - 1; i >= 0; i--) {
        const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${dt.getFullYear()}-${dt.getMonth()}`;
        const label = dt.toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
        buckets.push({ key, label, values: {} });
      }
      for (const h of filteredHistory) {
        const d = safeDate(h.date || h.viewedAt);
        if (!d) continue;
        const key = `${d.getFullYear()}-${d.getMonth()}`;
        const b = buckets.find((x) => x.key === key);
        if (b) {
          const u = h.user || 'Unknown';
          b.values[u] = (b.values[u] || 0) + Number(h.durationMs || 0) / 3600000;
        }
      }
    }

    return buckets.map((b) => {
      const row: Record<string, any> = { label: b.label };
      for (const u of topUsers) {
        row[u.name] = Number((b.values[u.name] || 0).toFixed(2));
      }
      return row;
    });
  }, [filteredHistory, rangeDays, topUsers]);

  const handleConfirmEnd = async () => {
    if (!confirmEnd) return;
    setEndingSession(true);
    try {
      const url =
        confirmEnd.mode === 'all'
          ? '/api/plex/sessions?action=clear-all'
          : `/api/plex/sessions?sessionId=${encodeURIComponent(confirmEnd.id)}&instanceName=${encodeURIComponent(confirmEnd.instanceName)}`;
      const res = await fetch(url, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      toast.success(confirmEnd.mode === 'all' ? 'Cleared streams' : 'Stream ended');
      setConfirmEnd(null);
      void fetchSessions();
    } catch {
      toast.error('Failed to end stream');
    } finally {
      setEndingSession(false);
    }
  };

  const setCustomUserColor = (name: string, hex: string) => {
    const next = { ...userColors, [name]: hex };
    setUserColors(next);
    try {
      window.localStorage.setItem('plexUserColors', JSON.stringify(next));
    } catch {}
  };

  const searchedHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return filteredHistory.filter((h) => {
      if (!q) return true;
      return `${h.title || ''} ${h.seriesTitle || ''} ${h.user || ''} ${h.platform || ''}`.toLowerCase().includes(q);
    });
  }, [filteredHistory, historySearch]);

  const libIcon = (type: string) => {
    const t = String(type || '').toLowerCase();
    if (t === 'movie') return <Film className="w-5 h-5 text-[#14b8a6]" />;
    if (t === 'artist' || t === 'music') return <Music className="w-5 h-5 text-[#f59e0b]" />;
    if (t === 'photo') return <Camera className="w-5 h-5 text-[#a78bfa]" />;
    if (t === 'show') return <Tv className="w-5 h-5 text-[#38bdf8]" />;
    return <Folder className="w-5 h-5 text-[#aeb8c9]" />;
  };

  const sessions: any[] = sessionsData?.sessions || [];

  const activeRangeLabel = RANGES.find((r) => r.days === rangeDays)?.label || '7d';

  return (
    <div className="space-y-6">
      {/* Minimal Single Control Strip + Flat Hairline KPI Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-white/[0.07]">
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-6 sm:divide-x sm:divide-white/[0.07] flex-1">
          {[
            { label: 'Shows', value: kpis.shows },
            { label: 'Movies', value: kpis.movies },
            { label: 'Songs', value: kpis.songs },
            { label: 'Hours', value: formatHoursFromMs(kpis.totalMs) },
            { label: 'Data', value: `${kpis.totalGb.toFixed(1)} GB` },
            { label: 'Users', value: kpis.users.length },
          ].map((k) => (
            <div key={k.label} className="sm:pl-5 first:pl-0">
              <div className="text-xs text-[#657185]">{k.label}</div>
              <div className="text-2xl font-semibold tabular-nums text-[#f2f4f8] mt-0.5">{k.value}</div>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Popover
            align="right"
            widthClass="w-52"
            trigger={({ toggle }) => (
              <TextButton size="sm" onClick={toggle} title="Change time range">
                {activeRangeLabel}
              </TextButton>
            )}
          >
            {({ close }) => (
              <MenuSection label="Range">
                <div className="grid grid-cols-2 gap-1.5">
                  {RANGES.map((r) => (
                    <TextButton
                      key={r.days}
                      size="sm"
                      active={rangeDays === r.days}
                      onClick={() => {
                        setRangeDays(r.days);
                        close();
                      }}
                    >
                      {r.label}
                    </TextButton>
                  ))}
                </div>
              </MenuSection>
            )}
          </Popover>
          <IconButton icon={<RefreshCw />} title="Refresh analytics" size="sm" loading={loading} onClick={() => void fetchAll()} />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Main Left 8 cols */}
        <div className="xl:col-span-8 space-y-5">
          {/* Live Streams */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Activity className="w-5 h-5 text-[#14b8a6]" />
                <span className="text-lg font-semibold text-white">Live</span>
                <Badge tone={sessions.length > 0 ? 'ok' : 'neutral'}>
                  {sessions.length} · {sessionsData?.totalBandwidthMbps || '0'} Mbps
                </Badge>
              </div>
              {sessions.length > 0 && (
                <IconButton
                  icon={<Trash2 />}
                  title="Terminate all active streams"
                  size="sm"
                  variant="danger"
                  onClick={() => setConfirmEnd({ mode: 'all' })}
                />
              )}
            </div>

            {sessions.length === 0 ? (
              <div className="py-6 text-center text-base text-[#7f8ba0]">0 active streams</div>
            ) : (
              <div className="space-y-3">
                {sessions.map((s: any, idx: number) => {
                  const pct = s.progressPercent ?? (s.durationMs > 0 ? Math.round((s.viewOffsetMs / s.durationMs) * 100) : 0);
                  return (
                    <div key={s.id || idx} className="flex flex-col sm:flex-row gap-3.5 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                      <MediaThumb
                        src={safeImg(s.posterUrl)}
                        alt={s.title}
                        fallback={<Film />}
                        className="w-16 h-24 rounded-xl shrink-0"
                      />
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-base font-semibold text-white truncate">
                              {s.seriesTitle ? `${s.seriesTitle} — ${s.title}` : s.title}
                            </div>
                            <div className="text-sm text-[#aeb8c9] truncate">
                              {s.user} · {s.playerLabel} · {s.bandwidthMbps || 0} Mbps
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge tone={s.isTranscoding ? 'warn' : 'ok'}>
                              {s.streamLabel}
                            </Badge>
                            <IconButton
                              icon={<Square />}
                              title={`Stop ${s.user}'s stream`}
                              size="sm"
                              variant="danger"
                              onClick={() => setConfirmEnd({ mode: 'one', id: s.id, instanceName: s.instanceName || '', title: s.title })}
                            />
                          </div>
                        </div>
                        <ProgressBar percent={pct} height="sm" />
                        <div className="flex justify-between text-sm font-mono tabular-nums text-[#7f8ba0]">
                          <span>{formatClock((s.viewOffsetMs || 0) / 1000)}</span>
                          <span>{formatClock((s.durationMs || 0) / 1000)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Activity Timeline Chart */}
          <Card className="space-y-4">
            <div className="text-lg font-semibold text-white">Timeline</div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#232a36" />
                  <XAxis dataKey="label" stroke="#7f8ba0" tick={{ fill: '#aeb8c9', fontSize: 13 }} />
                  <YAxis stroke="#7f8ba0" tick={{ fill: '#aeb8c9', fontSize: 13 }} unit="h" />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#13171e', borderColor: '#2b3444', borderRadius: 12, color: '#f4f6f9' }}
                  />
                  <Legend />
                  {topUsers.map((u) => (
                    <Bar key={u.name} dataKey={u.name} stackId="a" fill={deterministicColor(u.name, userColors)} radius={[3, 3, 0, 0]} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Per-User Table */}
          <Card className="space-y-3">
            <div className="text-lg font-semibold text-white">Users</div>
            <div className="space-y-2">
              {kpis.users.map((u) => {
                const col = deterministicColor(u.name, userColors);
                const share = kpis.totalMs > 0 ? Math.round((u.durationMs / kpis.totalMs) * 100) : 0;
                return (
                  <button
                    key={u.name}
                    type="button"
                    onClick={() => setSelectedUser({ name: u.name, thumb: u.thumb, color: col })}
                    className="w-full grid grid-cols-2 sm:grid-cols-12 gap-2 items-center p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-white/[0.15] text-left cursor-pointer"
                  >
                    <div className="col-span-2 sm:col-span-4 flex items-center gap-2.5 min-w-0">
                      <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: col }} />
                      <span className="text-base font-semibold text-white truncate">{u.name}</span>
                    </div>
                    <div className="sm:col-span-2 text-sm text-[#aeb8c9] tabular-nums">{u.shows} TV · {u.movies} M</div>
                    <div className="sm:col-span-2 text-sm text-[#aeb8c9] tabular-nums">{formatHoursFromMs(u.durationMs)}</div>
                    <div className="sm:col-span-2 text-sm text-[#aeb8c9] tabular-nums">{u.gb.toFixed(1)} GB</div>
                    <div className="sm:col-span-2 text-right">
                      <Badge tone="neutral">{share}%</Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Watch History Feed */}
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-lg font-semibold text-white">History</span>
                <Badge tone="neutral">{searchedHistory.length}</Badge>
              </div>
              <SearchBar value={historySearch} onChange={setHistorySearch} placeholder="Filter" className="w-60" />
            </div>

            {searchedHistory.length === 0 ? (
              <EmptyState icon={<Clock />} title="Empty" className="border-0 bg-transparent py-8" />
            ) : (
              <div className="space-y-2">
                {searchedHistory.slice(0, historyLimit).map((h, i) => {
                  const col = deterministicColor(h.user || 'Unknown', userColors);
                  return (
                    <button
                      key={h.id || i}
                      type="button"
                      onClick={() => setSelectedMedia({ ...h, title: h.seriesTitle || h.title, type: h.mediaType === 'movie' ? 'movie' : 'series' })}
                      className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-white/[0.15] text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <MediaThumb
                          src={safeImg(h.posterUrl || h.thumb)}
                          alt={h.title}
                          fallback={<Film />}
                          className="w-10 h-14 rounded-lg shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-base font-medium text-white truncate">
                            {h.seriesTitle ? `${h.seriesTitle} — ${h.title}` : h.title}
                          </div>
                          <div className="text-sm text-[#7f8ba0] truncate">
                            <span style={{ color: col }} className="font-semibold">{h.user}</span> · {safeDate(h.date || h.viewedAt)?.toLocaleString() || ''}
                          </div>
                        </div>
                      </div>
                      {h.platform && <Badge tone="neutral">{h.platform}</Badge>}
                    </button>
                  );
                })}
                {searchedHistory.length > historyLimit && (
                  <div className="flex justify-center pt-2">
                    <TextButton size="sm" onClick={() => setHistoryLimit((l) => l + 50)}>+50</TextButton>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>

        {/* Right Sidebar 4 cols */}
        <div className="xl:col-span-4 space-y-5">
          {/* Top Users with Color Picker */}
          <Card className="space-y-3">
            <div className="text-lg font-semibold text-white">Top</div>
            <div className="space-y-2">
              {topUsers.map((u, idx) => {
                const col = deterministicColor(u.name, userColors);
                return (
                  <div key={u.name} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <label title="Change user chart color" className="relative cursor-pointer shrink-0">
                        <span className="block w-8 h-8 rounded-full border-2 border-white/[0.1]" style={{ backgroundColor: col }} />
                        <input
                          type="color"
                          value={col}
                          onChange={(e) => setCustomUserColor(u.name, e.target.value)}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setSelectedUser({ name: u.name, thumb: u.thumb, color: col })}
                        className="text-base font-semibold text-white truncate hover:text-[#5eead4] cursor-pointer"
                      >
                        #{idx + 1} {u.name}
                      </button>
                    </div>
                    <Badge tone="neutral">{formatHoursFromMs(u.durationMs)}</Badge>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Most Watched */}
          <Card className="space-y-3">
            <div className="text-lg font-semibold text-white">Popular</div>
            <div className="grid grid-cols-2 gap-3">
              {kpis.mostWatched.map((m) => (
                <button
                  key={m.title}
                  type="button"
                  onClick={() => setSelectedMedia({ ...m.item, title: m.title, type: m.type === 'movie' ? 'movie' : 'series' })}
                  className="text-left rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden cursor-pointer"
                >
                  <MediaThumb src={safeImg(m.poster)} alt={m.title} fallback={<Film />} className="w-full aspect-[2/3]" />
                  <div className="p-2.5">
                    <div className="text-sm font-semibold text-white line-clamp-2">{m.title}</div>
                    <div className="text-sm text-[#7f8ba0] tabular-nums">{formatHoursFromMs(m.durationMs)}</div>
                  </div>
                </button>
              ))}
            </div>
          </Card>

          {/* Library Sections */}
          {statsLibs.length > 0 && (
            <Card className="space-y-3">
              <div className="text-lg font-semibold text-white">Libraries</div>
              <div className="space-y-2">
                {statsLibs.map((lib: any) => (
                  <button
                    key={`${lib.instanceId || ''}-${lib.id}`}
                    type="button"
                    onClick={() => setSelectedLib(lib)}
                    className="w-full flex items-center justify-between gap-2.5 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6]/60 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {libIcon(lib.type)}
                      <div className="min-w-0">
                        <div className="text-base font-semibold text-white truncate">{lib.title}</div>
                        {lib.locations?.[0] && <div className="text-sm font-mono text-[#7f8ba0] truncate">{lib.locations[0]}</div>}
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-[#7f8ba0] shrink-0" />
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmEnd)}
        onClose={() => setConfirmEnd(null)}
        onConfirm={handleConfirmEnd}
        title="Stop"
        message={confirmEnd?.mode === 'all' ? 'End all active Plex streams?' : `End stream: ${confirmEnd?.title}?`}
        variant="danger"
        loading={endingSession}
      />

      {selectedMedia && (
        <MediaDetailsModal
          item={selectedMedia}
          watchHistory={filteredHistory}
          onClose={() => setSelectedMedia(null)}
        />
      )}

      <LibraryExplorerModal library={selectedLib} onClose={() => setSelectedLib(null)} />

      {selectedUser && (
        <UserActivityModal
          open={Boolean(selectedUser)}
          userName={selectedUser.name}
          userThumb={selectedUser.thumb}
          userColor={selectedUser.color}
          history={filteredHistory}
          onClose={() => setSelectedUser(null)}
        />
      )}
    </div>
  );
}
