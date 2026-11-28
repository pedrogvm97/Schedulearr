'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Play,
  Music,
  Film,
  Tv,
  RefreshCw,
  Copy,
  Check,
  Download,
  Smartphone,
  MonitorPlay,
  ExternalLink,
  FolderOpen,
  HardDrive,
  ArrowUpNarrowWide,
  ArrowDownWideNarrow,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  IconButton,
  TextButton,
  Modal,
  Select,
  SearchBar,
  Card,
  Badge,
  EmptyState,
  MediaThumb,
} from '@/ui/primitives';
import { ConnectedDevicesToggle } from '@/ui/shared';
import { usePlayer } from '@/ui/player/PlayerContext';
import {
  formatBytes,
  formatRelative,
  proxyImageUrl,
  copyToClipboard,
} from '@/ui/utils/format';

export interface LocalMediaItem {
  id: string;
  name: string;
  title: string;
  artist?: string;
  album?: string;
  category: 'music' | 'movie' | 'show';
  path: string;
  sizeBytes: number;
  modifiedAt: string;
  extension: string;
  posterUrl?: string;
  streamUrl: string;
  source: string;
}

type CategoryFilter = 'all' | 'music' | 'movie' | 'show';
type SortBy = 'recent' | 'name' | 'size';

export function LocalDownloadsTab() {
  const { playTrack } = usePlayer();

  const [items, setItems] = useState<LocalMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('recent');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [actionBusyKey, setActionBusyKey] = useState<string | null>(null);
  const [previewVideo, setPreviewVideo] = useState<LocalMediaItem | null>(null);
  const [syncMedia, setSyncMedia] = useState<LocalMediaItem | null>(null);

  const fetchLocalItems = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch('/api/downloads/local');
      if (!res.ok) throw new Error('Rescan failed');
      const data = await res.json().catch(() => ({} as any));
      const list = Array.isArray(data.items) ? data.items : [];
      setItems(list);
      if (isManual) {
        toast.success(`Found ${list.length} local files`);
      }
    } catch {
      if (isManual) toast.error('Failed to scan local downloads');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchLocalItems(false);
  }, [fetchLocalItems]);

  const counts = useMemo(() => {
    const c = { all: items.length, music: 0, movie: 0, show: 0 };
    for (const it of items) {
      if (it.category === 'music') c.music++;
      else if (it.category === 'movie') c.movie++;
      else if (it.category === 'show') c.show++;
    }
    return c;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        String(item.title || '').toLowerCase().includes(q) ||
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.artist || '').toLowerCase().includes(q) ||
        String(item.album || '').toLowerCase().includes(q) ||
        String(item.source || '').toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'name') {
        const cmp = (a.title || a.name).localeCompare(b.title || b.name, undefined, { sensitivity: 'base' });
        return sortOrder === 'asc' ? cmp : -cmp;
      }
      if (sortBy === 'size') {
        const diff = (a.sizeBytes || 0) - (b.sizeBytes || 0);
        return sortOrder === 'asc' ? diff : -diff;
      }
      const diff = new Date(a.modifiedAt || 0).getTime() - new Date(b.modifiedAt || 0).getTime();
      return sortOrder === 'asc' ? diff : -diff;
    });

    return list;
  }, [items, categoryFilter, searchQuery, sortBy, sortOrder]);

  const handleSortByChange = (next: string) => {
    const s = next as SortBy;
    setSortBy(s);
    // Default name sorting to A-Z ascending; recent & size to descending
    setSortOrder(s === 'name' ? 'asc' : 'desc');
  };

  const handlePlayInApp = (item: LocalMediaItem) => {
    if (item.category === 'music') {
      const musicQueue = filteredItems
        .filter((i) => i.category === 'music')
        .map((i) => ({
          id: i.id,
          title: i.title,
          artist: i.artist,
          album: i.album,
          path: i.path,
          streamUrl: i.streamUrl,
          posterUrl: i.posterUrl,
          sizeBytes: i.sizeBytes,
          extension: i.extension,
          source: i.source,
        }));
      const idx = musicQueue.findIndex((t) => t.id === item.id);
      const track = musicQueue[idx >= 0 ? idx : 0] || {
        id: item.id,
        title: item.title,
        artist: item.artist,
        album: item.album,
        path: item.path,
        streamUrl: item.streamUrl,
        posterUrl: item.posterUrl,
        sizeBytes: item.sizeBytes,
        extension: item.extension,
        source: item.source,
      };
      playTrack(track, musicQueue.length > 0 ? musicQueue : undefined, idx >= 0 ? idx : 0);
      toast.success(`Playing ${item.title}`);
    } else {
      setPreviewVideo(item);
    }
  };

  const handleCopyPath = async (item: LocalMediaItem) => {
    const ok = await copyToClipboard(item.path);
    if (ok) {
      setCopiedId(item.id);
      toast.success('Path copied');
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
    } else {
      toast.error('Copy failed');
    }
  };

  const handleServerOpen = async (item: LocalMediaItem, action: 'vlc' | 'default' | 'reveal') => {
    const key = `${item.id}:${action}`;
    setActionBusyKey(key);
    try {
      const res = await fetch('/api/system/open-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: item.path, action }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok) {
        toast.error(data.error || 'Server open failed');
        return;
      }
      toast.success(data.message || 'Opened on server');
    } catch {
      toast.error('Server open failed');
    } finally {
      setActionBusyKey(null);
    }
  };

  const getCategoryFallback = (cat: LocalMediaItem['category']) => {
    if (cat === 'music') return <Music />;
    if (cat === 'show') return <Tv />;
    return <Film />;
  };

  const getCategoryTone = (cat: LocalMediaItem['category']): 'warn' | 'info' | 'accent' => {
    if (cat === 'music') return 'warn';
    if (cat === 'show') return 'info';
    return 'accent';
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <Card padding="sm" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `All (${counts.all})` },
                { id: 'music', label: `Music (${counts.music})` },
                { id: 'movie', label: `Movies (${counts.movie})` },
                { id: 'show', label: `Shows (${counts.show})` },
              ] as Array<{ id: CategoryFilter; label: string }>
            ).map((f) => (
              <TextButton
                key={f.id}
                size="sm"
                active={categoryFilter === f.id}
                onClick={() => setCategoryFilter(f.id)}
              >
                {f.label}
              </TextButton>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Select
              value={sortBy}
              onChange={handleSortByChange}
              title="Sort local files"
              options={[
                { value: 'recent', label: 'Recent' },
                { value: 'name', label: 'Name' },
                { value: 'size', label: 'Size' },
              ]}
              className="w-32"
            />
            <IconButton
              icon={sortOrder === 'asc' ? <ArrowUpNarrowWide /> : <ArrowDownWideNarrow />}
              title={sortOrder === 'asc' ? 'Ascending order â€” click to reverse' : 'Descending order â€” click to reverse'}
              onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
            />
            <IconButton
              icon={<RefreshCw />}
              title="Rescan local media folders"
              loading={refreshing}
              onClick={() => void fetchLocalItems(true)}
            />
          </div>
        </div>

        <SearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search files"
          title="Search local files by title, artist, album, or source"
        />
      </Card>

      {/* Content */}
      {loading ? (
        <Card className="flex items-center justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-[#14b8a6]" />
        </Card>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<HardDrive />}
          title="Empty"
          action={
            <IconButton
              icon={<RefreshCw />}
              title="Rescan local downloads"
              variant="primary"
              onClick={() => void fetchLocalItems(true)}
            />
          }
        />
      ) : (
        <div className="space-y-2.5">
          {filteredItems.map((item) => {
            const isCopied = copiedId === item.id;
            return (
              <Card
                key={item.id}
                padding="sm"
                className="hover:border-white/[0.15] transition-colors"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  {/* Left: Thumb + Metadata */}
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    <MediaThumb
                      src={item.posterUrl ? proxyImageUrl(item.posterUrl) : ''}
                      alt={item.title}
                      fallback={getCategoryFallback(item.category)}
                      className="w-14 h-14 rounded-xl shrink-0 border border-white/[0.07]"
                    />

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="text-base font-semibold text-[#f4f6f9] truncate"
                          title={item.title}
                        >
                          {item.title}
                        </span>
                        <Badge tone={getCategoryTone(item.category)}>
                          {item.category === 'music' ? 'Music' : item.category === 'show' ? 'Show' : 'Movie'}
                        </Badge>
                        {item.extension && (
                          <Badge tone="neutral">{item.extension.toUpperCase()}</Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#aeb8c9]">
                        {item.artist && <span className="truncate max-w-[200px]">{item.artist}</span>}
                        {item.album && <span className="text-[#7f8ba0] truncate max-w-[200px]">{item.album}</span>}
                        <span className="tabular-nums font-medium text-[#f4f6f9]">
                          {formatBytes(item.sizeBytes)}
                        </span>
                        <span className="text-[#7f8ba0]">{formatRelative(item.modifiedAt)}</span>
                        <span className="text-[#7f8ba0] truncate max-w-[220px]" title={item.source}>
                          {item.source}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Pure Symbol Action Bar */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <IconButton
                      icon={<Play />}
                      title="Play in app"
                      variant="primary"
                      size="sm"
                      onClick={() => handlePlayInApp(item)}
                    />
                    <IconButton
                      icon={isCopied ? <Check /> : <Copy />}
                      title={`Copy path: ${item.path}`}
                      variant={isCopied ? 'active' : 'default'}
                      size="sm"
                      onClick={() => void handleCopyPath(item)}
                    />
                    <a
                      href={item.streamUrl}
                      download={item.name}
                      title={`Download ${item.name}`}
                      aria-label={`Download ${item.name}`}
                      className="inline-flex items-center justify-center h-10 min-w-10 px-2.5 rounded-lg border bg-[#1b212b] border-white/[0.1] text-[#dce3ee] hover:bg-[#232b38] hover:text-white hover:border-white/[0.16] transition-colors shrink-0 [&>svg]:w-5 [&>svg]:h-5"
                    >
                      <Download />
                    </a>
                    <IconButton
                      icon={<Smartphone />}
                      title="Sync to connected device"
                      size="sm"
                      onClick={() => setSyncMedia(item)}
                    />
                    <IconButton
                      icon={<MonitorPlay />}
                      title="Open in VLC on server"
                      size="sm"
                      loading={actionBusyKey === `${item.id}:vlc`}
                      onClick={() => void handleServerOpen(item, 'vlc')}
                    />
                    <IconButton
                      icon={<ExternalLink />}
                      title="Open with default player on server"
                      size="sm"
                      loading={actionBusyKey === `${item.id}:default`}
                      onClick={() => void handleServerOpen(item, 'default')}
                    />
                    <IconButton
                      icon={<FolderOpen />}
                      title="Reveal in server folder"
                      size="sm"
                      loading={actionBusyKey === `${item.id}:reveal`}
                      onClick={() => void handleServerOpen(item, 'reveal')}
                    />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* In-App Video Preview Modal */}
      <Modal
        open={Boolean(previewVideo)}
        onClose={() => setPreviewVideo(null)}
        title={previewVideo?.title || 'Video'}
        size="xl"
        headerRight={
          previewVideo ? (
            <div className="flex items-center gap-1.5">
              <IconButton
                icon={<MonitorPlay />}
                title="Open in VLC on server"
                size="sm"
                loading={actionBusyKey === `${previewVideo.id}:vlc`}
                onClick={() => void handleServerOpen(previewVideo, 'vlc')}
              />
              <IconButton
                icon={<FolderOpen />}
                title="Reveal in server folder"
                size="sm"
                loading={actionBusyKey === `${previewVideo.id}:reveal`}
                onClick={() => void handleServerOpen(previewVideo, 'reveal')}
              />
            </div>
          ) : null
        }
      >
        {previewVideo && (
          <div className="space-y-4">
            <div className="w-full rounded-xl overflow-hidden bg-black border border-white/[0.07]">
              <video
                src={previewVideo.streamUrl}
                controls
                autoPlay
                className="w-full max-h-[65dvh] object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#aeb8c9]">
              <span className="font-mono truncate max-w-full" title={previewVideo.path}>
                {previewVideo.path}
              </span>
              <Badge tone="neutral">{formatBytes(previewVideo.sizeBytes)}</Badge>
            </div>
          </div>
        )}
      </Modal>

      {/* Sync to Device Modal */}
      <Modal
        open={Boolean(syncMedia)}
        onClose={() => setSyncMedia(null)}
        title={syncMedia?.title || 'Sync'}
        size="md"
      >
        {syncMedia && (
          <ConnectedDevicesToggle
            media={{
              id: syncMedia.id,
              title: syncMedia.title,
              category: syncMedia.category,
              path: syncMedia.path,
              streamUrl: syncMedia.streamUrl,
              sizeBytes: syncMedia.sizeBytes,
              provenance: syncMedia.source,
            }}
          />
        )}
      </Modal>
    </div>
  );
}
