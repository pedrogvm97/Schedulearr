'use client';

import React, { useMemo } from 'react';
import { User, Film, Tv, Music, Radio } from 'lucide-react';
import { Modal, Badge, MediaThumb } from '@/ui/primitives';
import { formatHoursFromMs, proxyImageUrl, safeDate } from '@/ui/utils/format';

export interface HistoryItemLike {
  id?: string;
  user: string | { name?: string; thumb?: string | null };
  userThumb?: string;
  title: string;
  seriesTitle?: string;
  mediaType?: string;
  platform?: string;
  player?: string | { title?: string; platform?: string };
  date?: string | number;
  viewedAt?: string | number;
  durationMs?: number;
  poster?: string;
  posterUrl?: string;
  thumb?: string;
}

function getHistUser(h: HistoryItemLike): string {
  return typeof h.user === 'string' ? h.user : h.user?.name || 'Unknown';
}

function getHistPlatform(h: HistoryItemLike): string {
  if (typeof h.player === 'object' && h.player) return h.player.platform || h.player.title || '';
  return h.platform || (typeof h.player === 'string' ? h.player : '');
}

function safeHistImg(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('/api/proxy') || url.startsWith('/')) return url;
  return proxyImageUrl(url);
}

export function UserActivityModal({
  open,
  userName,
  userThumb,
  userColor,
  history,
  onClose,
}: {
  open: boolean;
  userName: string;
  userThumb?: string;
  userColor: string;
  history: HistoryItemLike[];
  onClose: () => void;
}) {
  const userHistory = useMemo(
    () => history.filter((h) => getHistUser(h) === userName),
    [history, userName]
  );

  const stats = useMemo(() => {
    let movies = 0;
    let episodes = 0;
    let songs = 0;
    let live = 0;
    let durationMs = 0;
    const byTitle = new Map<string, { title: string; type: string; poster?: string; durationMs: number; plays: number }>();

    for (const h of userHistory) {
      const t = (h.mediaType || '').toLowerCase();
      if (t === 'movie') movies++;
      else if (t === 'audio' || t === 'music' || t === 'track') songs++;
      else if (t === 'livetv' || t === 'live') live++;
      else episodes++;

      const dur = Number(h.durationMs || 0);
      durationMs += dur;

      const label = h.seriesTitle || h.title;
      const poster = h.poster || h.posterUrl || h.thumb;
      const cur = byTitle.get(label) || {
        title: label,
        type: t || 'show',
        poster,
        durationMs: 0,
        plays: 0,
      };
      cur.durationMs += dur;
      cur.plays += 1;
      if (!cur.poster && poster) cur.poster = poster;
      byTitle.set(label, cur);
    }

    const top = Array.from(byTitle.values())
      .sort((a, b) => b.durationMs - a.durationMs || b.plays - a.plays)
      .slice(0, 8);

    return { movies, episodes, songs, live, totalPlays: userHistory.length, durationMs, top };
  }, [userHistory]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={userName}
      size="xl"
      zIndexClass="z-[350]"
      headerLeft={
        userThumb ? (
          <img src={userThumb} alt={userName} className="w-10 h-10 rounded-full object-cover border-2" style={{ borderColor: userColor }} />
        ) : (
          <div className="w-10 h-10 rounded-full flex items-center justify-center font-semibold text-white" style={{ backgroundColor: userColor }}>
            {userName.slice(0, 2).toUpperCase()}
          </div>
        )
      }
      headerRight={
        <div className="flex items-center gap-2">
          <Badge tone="accent">{stats.totalPlays}</Badge>
          <Badge tone="neutral">{formatHoursFromMs(stats.durationMs)}</Badge>
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Movies', val: stats.movies, icon: <Film className="w-5 h-5 text-[#14b8a6]" /> },
              { label: 'Episodes', val: stats.episodes, icon: <Tv className="w-5 h-5 text-[#38bdf8]" /> },
              { label: 'Songs', val: stats.songs, icon: <Music className="w-5 h-5 text-[#f59e0b]" /> },
              { label: 'Live', val: stats.live, icon: <Radio className="w-5 h-5 text-[#ef4444]" /> },
            ].map((s) => (
              <div key={s.label} className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[#aeb8c9]">{s.label}</span>
                  {s.icon}
                </div>
                <div className="text-2xl font-semibold tabular-nums text-white">{s.val}</div>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <div className="text-lg font-semibold text-white">Top</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {stats.top.map((item) => (
                <div key={item.title} className="rounded-xl bg-[#0d1016] border border-white/[0.07] overflow-hidden">
                  <MediaThumb
                    src={safeHistImg(item.poster)}
                    alt={item.title}
                    fallback={<User />}
                    className="w-full aspect-[2/3]"
                  />
                  <div className="p-2.5 space-y-1">
                    <div className="text-sm font-semibold text-white line-clamp-2">{item.title}</div>
                    <div className="text-sm text-[#7f8ba0] tabular-nums">
                      {formatHoursFromMs(item.durationMs)} · {item.plays}×
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-3">
          <div className="text-lg font-semibold text-white">Timeline</div>
          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
            {userHistory.slice(0, 100).map((h, i) => {
              const d = safeDate(h.date || h.viewedAt);
              const plat = getHistPlatform(h);
              return (
                <div key={h.id || i} className="flex items-center gap-3 p-2.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                  <MediaThumb
                    src={safeHistImg(h.poster || h.posterUrl || h.thumb)}
                    alt={h.title}
                    fallback={<Film />}
                    className="w-11 h-14 rounded-lg shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white truncate">
                      {h.seriesTitle ? `${h.seriesTitle} — ${h.title}` : h.title}
                    </div>
                    <div className="text-sm text-[#7f8ba0] truncate">
                      {d ? d.toLocaleString() : ''} {plat ? `· ${plat}` : ''}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}
