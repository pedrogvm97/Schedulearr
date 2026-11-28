'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Plus, Film, Tv, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Modal, IconButton, TextButton, SearchBar, Select, Badge, MediaThumb } from '@/ui/primitives';
import { MediaDetailsModal } from './MediaDetailsModal';
import { proxyImageUrl } from '@/ui/utils/format';

export function LibraryExplorerModal({
  library,
  onClose,
}: {
  library: { id: string; title: string; type: string; instanceName: string; instanceId?: string; locations?: string[] } | null;
  onClose: () => void;
}) {
  const isMovie = library?.type === 'movie';
  const [instances, setInstances] = useState<any[]>([]);
  const [selectedInstId, setSelectedInstId] = useState('');
  const [plexItems, setPlexItems] = useState<any[]>([]);
  const [arrItems, setArrItems] = useState<any[]>([]);
  const [filterMode, setFilterMode] = useState<'all' | 'linked' | 'plex_only'>('all');
  const [localFilter, setLocalFilter] = useState('');
  const [arrSearch, setArrSearch] = useState('');
  const [arrResults, setArrResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState<any>(null);

  const selectedInst = useMemo(
    () => instances.find((i) => i.id === selectedInstId) || null,
    [instances, selectedInstId]
  );

  const loadLibrary = useCallback(async () => {
    if (!library) return;
    setLoading(true);
    try {
      const pUrl = `/api/plex/section?sectionId=${encodeURIComponent(library.id)}&instanceName=${encodeURIComponent(library.instanceName || '')}${
        library.instanceId ? `&instanceId=${encodeURIComponent(library.instanceId)}` : ''
      }`;
      const [pRes, aRes] = await Promise.all([
        fetch(pUrl).then((r) => (r.ok ? r.json() : ({} as any))),
        fetch(isMovie ? '/api/radarr/all' : '/api/sonarr/all').then((r) => (r.ok ? r.json() : ([] as any))),
      ]);
      setPlexItems(pRes.items || pRes.media || []);
      const rawArr = Array.isArray(aRes) ? aRes : aRes.items || [];
      setArrItems(rawArr);
    } catch {} finally {
      setLoading(false);
    }
  }, [library, isMovie]);

  useEffect(() => {
    if (!library) return;
    fetch('/api/instances')
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        const target = isMovie ? 'radarr' : 'sonarr';
        const matched = (Array.isArray(list) ? list : []).filter((i: any) => i.type === target && i.enabled);
        setInstances(matched);
        if (matched[0]) setSelectedInstId(matched[0].id);
      })
      .catch(() => {});
    void loadLibrary();
  }, [library, isMovie, loadLibrary]);

  useEffect(() => {
    if (!arrSearch.trim() || !selectedInst) {
      setArrResults([]);
      return;
    }
    const t = setTimeout(() => {
      fetch(`/api/${selectedInst.type}/lookup?instanceId=${encodeURIComponent(selectedInst.id)}&term=${encodeURIComponent(arrSearch.trim())}`)
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => setArrResults(Array.isArray(d) ? d : d.results || []))
        .catch(() => setArrResults([]));
    }, 450);
    return () => clearTimeout(t);
  }, [arrSearch, selectedInst]);

  const scopedArr = useMemo(
    () => (selectedInstId ? arrItems.filter((a) => a.instanceId === selectedInstId) : arrItems),
    [arrItems, selectedInstId]
  );

  const matchInArr = useCallback(
    (p: any) => {
      return scopedArr.find((a) => {
        if (p.tmdbId && a.tmdbId && Number(p.tmdbId) === Number(a.tmdbId)) return true;
        if (p.tvdbId && a.tvdbId && Number(p.tvdbId) === Number(a.tvdbId)) return true;
        return String(a.title || '').toLowerCase() === String(p.title || '').toLowerCase();
      });
    },
    [scopedArr]
  );

  const enrichedPlex = useMemo(() => {
    const q = localFilter.trim().toLowerCase();
    return plexItems
      .map((p) => ({ ...p, arrMatch: matchInArr(p) }))
      .filter((p) => {
        if (filterMode === 'linked' && !p.arrMatch) return false;
        if (filterMode === 'plex_only' && p.arrMatch) return false;
        if (q && !String(p.title || '').toLowerCase().includes(q)) return false;
        return true;
      });
  }, [plexItems, matchInArr, filterMode, localFilter]);

  const handleAdd = async (item: any) => {
    if (!selectedInst) {
      toast.warning('No Arr instance linked');
      return;
    }
    try {
      const [pRes, rRes] = await Promise.all([
        fetch(`/api/instances/profiles?instanceId=${encodeURIComponent(selectedInst.id)}`).then((r) => (r.ok ? r.json() : [])),
        fetch(`/api/${selectedInst.type}/rootfolder?instanceId=${encodeURIComponent(selectedInst.id)}`).then((r) => (r.ok ? r.json() : [])),
      ]);
      const profs = Array.isArray(pRes) ? pRes : pRes.profiles || [];
      const roots = Array.isArray(rRes) ? rRes : rRes.folders || [];
      const res = await fetch(`/api/${selectedInst.type}/add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instanceId: selectedInst.id,
          qualityProfileId: profs[0]?.id || 1,
          rootFolderPath: roots[0]?.path || '',
          startSearch: true,
          item: {
            id: 0,
            tmdbId: item.tmdbId || undefined,
            tvdbId: item.tvdbId || undefined,
            title: item.title,
            year: item.year,
            overview: item.overview || '',
          },
        }),
      });
      if (!res.ok) throw new Error();
      toast.success(`Added ${item.title}`);
      await loadLibrary();
    } catch {
      toast.error('Failed to add to Arr');
    }
  };

  const handleQuickSearch = async (item: any) => {
    if (!selectedInst) return;
    const isRadarr = selectedInst.type === 'radarr';
    try {
      const res = await fetch(isRadarr ? '/api/radarr/command' : '/api/sonarr/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isRadarr
            ? { instanceId: selectedInst.id, name: 'MoviesSearch', movieIds: [Number(item.id)] }
            : { instanceId: selectedInst.id, name: 'SeriesSearch', seriesId: Number(item.id) }
        ),
      });
      if (!res.ok) throw new Error();
      toast.success('Search triggered');
    } catch {
      toast.error('Search failed');
    }
  };

  return (
    <>
      <Modal
        open={Boolean(library)}
        onClose={onClose}
        title={library?.title || 'Library'}
        size="full"
        zIndexClass="z-[260]"
        headerRight={
          <div className="flex items-center gap-2">
            {instances.length > 0 && (
              <Select
                value={selectedInstId}
                onChange={setSelectedInstId}
                title="Linked Arr instance"
                options={instances.map((i) => ({ value: i.id, label: i.name }))}
                className="w-40"
              />
            )}
            <IconButton icon={<RefreshCw />} title="Refresh" size="sm" loading={loading} onClick={() => void loadLibrary()} />
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <SearchBar value={localFilter} onChange={setLocalFilter} placeholder="Filter library" title="Filter Plex items" />
            <SearchBar value={arrSearch} onChange={setArrSearch} placeholder="Add lookup" title="Search external catalog to add" />
          </div>

          {!arrSearch.trim() ? (
            <>
              <div className="flex flex-wrap gap-2">
                <TextButton size="sm" active={filterMode === 'all'} onClick={() => setFilterMode('all')}>
                  All ({plexItems.length})
                </TextButton>
                <TextButton size="sm" active={filterMode === 'linked'} onClick={() => setFilterMode('linked')}>
                  Linked
                </TextButton>
                <TextButton size="sm" active={filterMode === 'plex_only'} onClick={() => setFilterMode('plex_only')}>
                  Plex
                </TextButton>
              </div>

              {loading ? (
                <div className="flex justify-center py-16">
                  <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                  {enrichedPlex.map((p, i) => (
                    <div
                      key={p.ratingKey || p.id || i}
                      onClick={() => setSelectedMedia(p.arrMatch ? { ...p.arrMatch, type: isMovie ? 'movie' : 'series' } : { ...p, type: isMovie ? 'movie' : 'series' })}
                      className="rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden cursor-pointer flex flex-col"
                    >
                      <MediaThumb
                        src={
                          (p.poster || p.posterUrl || p.thumb || '').startsWith('/api/')
                            ? p.poster || p.posterUrl || p.thumb
                            : proxyImageUrl(p.poster || p.posterUrl || p.thumb)
                        }
                        alt={p.title}
                        fallback={isMovie ? <Film /> : <Tv />}
                        className="w-full aspect-[2/3]"
                      />
                      <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                        <div className="text-sm font-semibold text-white line-clamp-2">{p.title}</div>
                        <div className="flex items-center justify-between gap-1">
                          <Badge tone={p.arrMatch ? 'ok' : 'neutral'}>{p.arrMatch ? 'Linked' : 'Plex'}</Badge>
                          {!p.arrMatch && selectedInst && (
                            <IconButton
                              icon={<Plus />}
                              title={`Add ${p.title} to ${selectedInst.name}`}
                              size="sm"
                              variant="primary"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleAdd(p);
                              }}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {arrResults.map((r, i) => (
                <div key={r.tmdbId || r.tvdbId || i} className="rounded-xl bg-[#0d1016] border border-white/[0.07] overflow-hidden flex flex-col">
                  <MediaThumb
                    src={proxyImageUrl(r.remotePoster || r.poster)}
                    alt={r.title}
                    fallback={isMovie ? <Film /> : <Tv />}
                    className="w-full aspect-[2/3]"
                  />
                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                    <div className="text-sm font-semibold text-white line-clamp-2">{r.title}</div>
                    <div className="flex justify-end">
                      <IconButton icon={<Plus />} title={`Add ${r.title}`} size="sm" variant="primary" onClick={() => void handleAdd(r)} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {selectedMedia && (
        <MediaDetailsModal
          item={selectedMedia}
          onClose={() => setSelectedMedia(null)}
          onAdd={(m) => void handleAdd(m)}
          onQuickSearch={(m) => void handleQuickSearch(m)}
        />
      )}
    </>
  );
}
