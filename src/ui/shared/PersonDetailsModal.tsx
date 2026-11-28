'use client';

import React, { useEffect, useState } from 'react';
import { User, Film, Loader2, Star } from 'lucide-react';
import { Modal, Badge, MediaThumb } from '@/ui/primitives';
import { proxyImageUrl } from '@/ui/utils/format';

function safeImg(src?: string | null): string {
  if (!src) return '';
  if (src.startsWith('/api/') || src.startsWith('data:') || src.startsWith('blob:')) return src;
  return proxyImageUrl(src);
}

export function PersonDetailsModal({
  personId,
  tmdbApiKey: propKey,
  onClose,
  onSelectMedia,
}: {
  personId: number | null;
  tmdbApiKey?: string;
  onClose: () => void;
  onSelectMedia: (media: any) => void;
}) {
  const [apiKey, setApiKey] = useState(propKey || '');
  const [person, setPerson] = useState<any>(null);
  const [credits, setCredits] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (propKey) {
      setApiKey(propKey);
      return;
    }
    fetch('/api/settings')
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => setApiKey(d.tmdb_api_key || d.tmdbApiKey || ''))
      .catch(() => {});
  }, [propKey]);

  useEffect(() => {
    if (!personId || !apiKey) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setPerson(null);
    setCredits([]);

    Promise.all([
      fetch(`https://api.themoviedb.org/3/person/${personId}?api_key=${apiKey}&append_to_response=images`).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch(`https://api.themoviedb.org/3/person/${personId}/combined_credits?api_key=${apiKey}`).then((r) =>
        r.ok ? r.json() : null
      ),
    ])
      .then(([pData, cData]) => {
        setPerson(pData);
        const cast = (cData?.cast || []).map((c: any) => ({ ...c, _role: c.character || '' }));
        const dir = (cData?.crew || [])
          .filter((c: any) => c.job === 'Director')
          .map((c: any) => ({ ...c, _role: 'Director' }));

        const merged = [...cast, ...dir].filter((m: any) => {
          if (!m.poster_path) return false;
          const role = String(m._role || '').toLowerCase();
          if (/\b(self|thanks|uncredited)\b/.test(role)) return false;
          return true;
        });

        const seen = new Set<string>();
        const unique = merged.filter((m: any) => {
          const k = `${m.media_type}:${m.id}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });

        unique.sort((a: any, b: any) => {
          const sa = (a.vote_count || 1) * (a.vote_average || 1) * (a.popularity || 1);
          const sb = (b.vote_count || 1) * (b.vote_average || 1) * (b.popularity || 1);
          return sb - sa;
        });

        setCredits(unique.slice(0, 48));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [personId, apiKey]);

  return (
    <Modal
      open={Boolean(personId)}
      onClose={onClose}
      title={person?.name || 'Person'}
      size="xl"
      zIndexClass="z-[360]"
    >
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
        </div>
      ) : !person ? (
        <div className="text-center py-14 text-base text-[#7f8ba0]">Unavailable</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-4">
            <MediaThumb
              src={person.profile_path ? safeImg(`https://image.tmdb.org/t/p/w500${person.profile_path}`) : ''}
              alt={person.name}
              fallback={<User />}
              className="w-full max-w-[280px] aspect-[2/3] rounded-2xl mx-auto lg:mx-0"
            />
            <div className="space-y-2">
              {person.known_for_department && <Badge tone="accent">{person.known_for_department}</Badge>}
              {person.birthday && (
                <div className="text-sm text-[#aeb8c9]">
                  {person.birthday}
                  {person.deathday ? ` – ${person.deathday}` : ''}
                </div>
              )}
              {person.place_of_birth && <div className="text-sm text-[#7f8ba0]">{person.place_of_birth}</div>}
            </div>
          </div>

          <div className="lg:col-span-8 space-y-6">
            {person.biography && (
              <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] text-base text-[#cbd4e1] leading-relaxed whitespace-pre-line max-h-60 overflow-y-auto">
                {person.biography}
              </div>
            )}

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-lg font-semibold text-white">Credits</span>
                <Badge tone="neutral">{credits.length}</Badge>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {credits.map((m: any) => {
                  const yr = String(m.release_date || m.first_air_date || '').slice(0, 4);
                  const rating = m.vote_average ? Number(m.vote_average).toFixed(1) : '';
                  return (
                    <button
                      key={`${m.media_type}-${m.id}`}
                      type="button"
                      onClick={() => {
                        onSelectMedia({
                          ...m,
                          id: m.id,
                          title: m.title || m.name,
                          type: m.media_type === 'tv' ? 'series' : 'movie',
                          isTmdb: true,
                          tmdbId: m.id,
                          poster: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : undefined,
                        });
                      }}
                      className="text-left rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden transition-colors cursor-pointer"
                    >
                      <MediaThumb
                        src={safeImg(`https://image.tmdb.org/t/p/w342${m.poster_path}`)}
                        alt={m.title || m.name}
                        fallback={<Film />}
                        className="w-full aspect-[2/3]"
                      />
                      <div className="p-2.5 space-y-1">
                        <div className="text-sm font-semibold text-white line-clamp-2 leading-snug">{m.title || m.name}</div>
                        <div className="text-sm text-[#7f8ba0] truncate">
                          {m._role || (m.media_type === 'tv' ? 'Series' : 'Movie')}
                        </div>
                        {(yr || rating) && (
                          <div className="flex items-center gap-2 text-xs text-[#9aa6b8] tabular-nums">
                            {yr && <span>{yr}</span>}
                            {rating && (
                              <span className="inline-flex items-center gap-0.5 text-[#f59e0b]">
                                <Star className="w-3.5 h-3.5 fill-current" />
                                {rating}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
