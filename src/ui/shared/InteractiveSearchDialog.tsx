'use client';

import React, { useMemo, useState } from 'react';
import { Download, Loader2, Film, EyeOff, Eye } from 'lucide-react';
import { Modal, IconButton, SearchBar, Select, Badge, MediaThumb, EmptyState } from '@/ui/primitives';
import { formatBytes, proxyImageUrl } from '@/ui/utils/format';

export interface ReleaseItem {
  guid: string;
  indexerId: number;
  title: string;
  size: number;
  indexer?: string;
  protocol?: string;
  quality?: { quality?: { name?: string } } | string;
  customFormatScore?: number;
  seeders?: number;
  leechers?: number;
  age?: number;
  rejected?: boolean;
  rejections?: string[];
}

export function InteractiveSearchDialog({
  open,
  onClose,
  item,
  releases,
  loading,
  grabbingGuid,
  onGrab,
}: {
  open: boolean;
  onClose: () => void;
  item: {
    type: 'movie' | 'series' | 'episode';
    id: number;
    instanceId: string;
    title: string;
    poster?: string;
    sizeOnDisk?: number;
    statistics?: { sizeOnDisk?: number };
  } | null;
  releases: ReleaseItem[];
  loading: boolean;
  grabbingGuid: string | null;
  onGrab: (guid: string, indexerId: number) => void;
}) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'score' | 'size' | 'seeders'>('score');
  const [hideRejected, setHideRejected] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return releases
      .filter((r) => {
        if (hideRejected && r.rejected) return false;
        if (q && !r.title.toLowerCase().includes(q) && !(r.indexer || '').toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'size') return (b.size || 0) - (a.size || 0);
        if (sortBy === 'seeders') return (b.seeders || 0) - (a.seeders || 0);
        return (b.customFormatScore || 0) - (a.customFormatScore || 0);
      });
  }, [releases, search, sortBy, hideRejected]);

  if (!item) return null;

  const diskBytes = item.sizeOnDisk ?? item.statistics?.sizeOnDisk ?? 0;

  return (
    <Modal open={open} onClose={onClose} title="Releases" size="xl" zIndexClass="z-[350]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-4 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
          <MediaThumb
            src={proxyImageUrl(item.poster)}
            alt={item.title}
            fallback={<Film />}
            className="w-12 h-16 rounded-lg shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-lg font-semibold text-white truncate">{item.title}</div>
            {diskBytes > 0 && <div className="text-sm text-[#aeb8c9] tabular-nums">{formatBytes(diskBytes)}</div>}
          </div>
          <Badge tone="accent">{filtered.length}</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SearchBar value={search} onChange={setSearch} placeholder="Filter" title="Filter releases" className="flex-1 min-w-[200px]" />
          <Select
            value={sortBy}
            onChange={(v) => setSortBy(v as any)}
            title="Sort releases"
            options={[
              { value: 'score', label: 'Score' },
              { value: 'seeders', label: 'Seeders' },
              { value: 'size', label: 'Size' },
            ]}
            className="w-36"
          />
          <IconButton
            icon={hideRejected ? <EyeOff /> : <Eye />}
            title={hideRejected ? 'Show rejected releases' : 'Hide rejected releases'}
            active={hideRejected}
            onClick={() => setHideRejected((h) => !h)}
          />
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-14">
            <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Film />} title="Empty" />
        ) : (
          <div className="space-y-2.5">
            {filtered.map((rel, i) => {
              const qual = typeof rel.quality === 'string' ? rel.quality : rel.quality?.quality?.name || '';
              return (
                <div
                  key={`${rel.guid}-${i}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#0d1016] border border-white/[0.07]"
                >
                  <div className="min-w-0 space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="neutral">#{i + 1}</Badge>
                      <Badge tone={(rel.customFormatScore || 0) > 0 ? 'accent' : 'neutral'}>
                        {rel.customFormatScore ?? 0}
                      </Badge>
                      {qual && <Badge tone="info">{qual}</Badge>}
                      <Badge tone="neutral">{formatBytes(rel.size)}</Badge>
                      {rel.seeders !== undefined && <Badge tone="ok">S:{rel.seeders}</Badge>}
                      {rel.indexer && <Badge tone="neutral">{rel.indexer}</Badge>}
                      {rel.rejected && <Badge tone="danger">Rejected</Badge>}
                    </div>
                    <div className="text-base font-medium text-white break-words">{rel.title}</div>
                    {rel.rejections && rel.rejections.length > 0 && (
                      <div className="text-sm text-[#fca5a5]">{rel.rejections.join(' · ')}</div>
                    )}
                  </div>
                  <IconButton
                    icon={<Download />}
                    title={`Grab ${rel.title}`}
                    variant={rel.rejected ? 'warning' : 'primary'}
                    loading={grabbingGuid === rel.guid}
                    disabled={grabbingGuid !== null}
                    onClick={() => onGrab(rel.guid, rel.indexerId)}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
