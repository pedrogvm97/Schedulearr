'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Palette,
  Volume2,
  X,
  Check,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Info,
  Copy,
  Image as ImageIcon,
  Trash2,
  Printer,
  FileCode2,
  Sparkles,
  Pencil,
  User,
  BookOpen,
} from 'lucide-react';
import { toast } from 'sonner';
import type { BookVisualPortfolio } from '@/lib/audiobookStudioShared';
import {
  Modal,
  IconButton,
  TextButton,
  IconTabs,
  Switch,
  Badge,
  SearchBar,
  MediaThumb,
} from '@/ui/primitives';
import { AudiobookVoicePicker } from './AudiobookVoicePicker';
import { ConnectedDevicesToggle } from './ConnectedDevicesToggle';
import { copyToClipboard, escapeHtml, formatClock } from '@/ui/utils/format';

export const UNIFIED_ART_STYLES = [
  'Auto',
  'Cinematic Concept Art',
  'Oil Painting',
  'Dark Fantasy',
  'Watercolor',
  'Graphic Novel',
  'Anime',
  'Vintage Book Plate',
  'Photorealistic',
];

/* ──────────────────────────────────────────────────────────
   1. Audiobook Export ZIP Dialog
   ────────────────────────────────────────────────────────── */
export function AudiobookExportDialog({
  open,
  onClose,
  bookKey,
  bookTitle,
}: {
  open: boolean;
  onClose: () => void;
  bookKey: string;
  bookTitle: string;
}) {
  const [includeVtt, setIncludeVtt] = useState(true);
  const [includeSrt, setIncludeSrt] = useState(true);
  const [includeTxt, setIncludeTxt] = useState(true);
  const [includeJson, setIncludeJson] = useState(true);
  const [includeCover, setIncludeCover] = useState(true);
  const [includeScenes, setIncludeScenes] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(false);
  const [audioSource, setAudioSource] = useState<'original' | 'enhanced'>('original');
  const [includeMetadata, setIncludeMetadata] = useState(true);
  const [exporting, setExporting] = useState(false);

  const hasAny =
    includeVtt || includeSrt || includeTxt || includeJson || includeCover || includeScenes || includeAudio || includeMetadata;

  const handleExport = async () => {
    if (!hasAny) {
      toast.warning('Select at least one asset');
      return;
    }
    setExporting(true);
    try {
      const params = new URLSearchParams({
        bookKey,
        includeAudio: String(includeAudio),
        audioSource,
        includeVtt: String(includeVtt),
        includeSrt: String(includeSrt),
        includeTxt: String(includeTxt),
        includeJson: String(includeJson),
        includeCover: String(includeCover),
        includeScenes: String(includeScenes),
        includeMetadata: String(includeMetadata),
      });
      const url = `/api/theater/audiobooks/export?${params.toString()}`;
      const head = await fetch(url, { method: 'HEAD' }).catch(() => null);
      if (head && !head.ok && head.status !== 405) {
        throw new Error(`Export failed (${head.status})`);
      }
      const a = document.createElement('a');
      a.href = url;
      a.download = `${bookTitle || 'audiobook'}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast.success('Export started');
      onClose();
    } catch (e: any) {
      toast.error(e?.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export"
      size="md"
      zIndexClass="z-[360]"
      footer={
        <>
          <IconButton icon={<X />} title="Cancel" onClick={onClose} />
          <IconButton
            icon={<Download />}
            title="Download ZIP archive"
            variant="primary"
            loading={exporting}
            disabled={!hasAny}
            onClick={() => void handleExport()}
          />
        </>
      }
    >
      <div className="space-y-4">
        <div className="text-base font-semibold text-white truncate">{bookTitle}</div>

        <div className="space-y-2">
          <span className="text-sm font-semibold text-[#aeb8c9]">Text</span>
          <div className="grid grid-cols-4 gap-2">
            <TextButton active={includeVtt} onClick={() => setIncludeVtt((v) => !v)}>VTT</TextButton>
            <TextButton active={includeSrt} onClick={() => setIncludeSrt((v) => !v)}>SRT</TextButton>
            <TextButton active={includeTxt} onClick={() => setIncludeTxt((v) => !v)}>TXT</TextButton>
            <TextButton active={includeJson} onClick={() => setIncludeJson((v) => !v)}>JSON</TextButton>
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-sm font-semibold text-[#aeb8c9]">Art</span>
          <div className="grid grid-cols-2 gap-2">
            <TextButton active={includeCover} onClick={() => setIncludeCover((v) => !v)}>Cover</TextButton>
            <TextButton active={includeScenes} onClick={() => setIncludeScenes((v) => !v)}>Scenes</TextButton>
          </div>
        </div>

        <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
          <span className="text-base font-medium text-white">Audio</span>
          <div className="flex items-center gap-2">
            {includeAudio && (
              <>
                <TextButton size="sm" active={audioSource === 'original'} onClick={() => setAudioSource('original')}>
                  Original
                </TextButton>
                <TextButton size="sm" active={audioSource === 'enhanced'} onClick={() => setAudioSource('enhanced')}>
                  Enhanced
                </TextButton>
              </>
            )}
            <Switch checked={includeAudio} onChange={setIncludeAudio} title="Include audio files" />
          </div>
        </div>

        <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
          <span className="text-base font-medium text-white">Metadata</span>
          <Switch checked={includeMetadata} onChange={setIncludeMetadata} title="Include metadata & storyboard" />
        </div>

        <ConnectedDevicesToggle
          media={{ id: `book-${bookKey}`, title: bookTitle, category: 'audiobook' }}
        />
      </div>
    </Modal>
  );
}

/* ──────────────────────────────────────────────────────────
   2. Audiobook Settings Dialog
   ────────────────────────────────────────────────────────── */
export function AudiobookSettingsDialog({
  open,
  onClose,
  bookKey,
  bookTitle,
  voiceEnabled = true,
  onToggleVoiceEnabled,
  selectedStyles,
  onToggleStyle,
  selectedPersons,
  onTogglePerson,
  currentArtStyle = 'Auto',
  onSelectArtStyle,
}: {
  open: boolean;
  onClose: () => void;
  bookKey: string;
  bookTitle: string;
  voiceEnabled?: boolean;
  onToggleVoiceEnabled?: (en: boolean) => void;
  selectedStyles: string[];
  onToggleStyle: (id: string) => void;
  selectedPersons: string[];
  onTogglePerson: (id: string) => void;
  currentArtStyle?: string;
  onSelectArtStyle?: (style: string) => void;
}) {
  const [tab, setTab] = useState<'voice' | 'art'>('voice');
  const [artStyle, setArtStyle] = useState(currentArtStyle);
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    setArtStyle(currentArtStyle || 'Auto');
  }, [currentArtStyle, open]);

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Settings"
        size="lg"
        zIndexClass="z-[350]"
        headerRight={
          <IconButton
            icon={<Download />}
            title="Export book archive"
            onClick={() => setExportOpen(true)}
            size="sm"
          />
        }
        footer={<IconButton icon={<Check />} title="Done" variant="primary" onClick={onClose} />}
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="text-base font-semibold text-white truncate">{bookTitle}</div>
            <IconTabs
              activeId={tab}
              onChange={(id) => setTab(id as 'voice' | 'art')}
              items={[
                { id: 'voice', icon: <Volume2 />, title: 'Voice mastering' },
                { id: 'art', icon: <Palette />, title: 'Art style' },
              ]}
            />
          </div>

          {tab === 'voice' ? (
            <AudiobookVoicePicker
              enabled={voiceEnabled}
              onToggleEnabled={onToggleVoiceEnabled}
              selectedStyles={selectedStyles}
              onToggleStyle={onToggleStyle}
              selectedPersons={selectedPersons}
              onTogglePerson={onTogglePerson}
            />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {UNIFIED_ART_STYLES.map((style) => (
                <TextButton
                  key={style}
                  active={artStyle === style}
                  onClick={() => {
                    setArtStyle(style);
                    onSelectArtStyle?.(style);
                  }}
                  className="h-14 text-center whitespace-normal leading-tight"
                >
                  {style}
                </TextButton>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <AudiobookExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        bookKey={bookKey}
        bookTitle={bookTitle}
      />
    </>
  );
}

/* ──────────────────────────────────────────────────────────
   3. Audiobook Artbook Document Export Dialog (HTML / PDF)
   ────────────────────────────────────────────────────────── */
export function AudiobookArtbookDialog({
  open,
  book,
  portfolio,
  chapters,
  resolveChapterMeta,
  onClose,
}: {
  open: boolean;
  book: any;
  portfolio: BookVisualPortfolio | null;
  chapters: any[];
  resolveChapterMeta: (bookKey: string, track: any, index: number) => any;
  onClose: () => void;
}) {
  const [includeCover, setIncludeCover] = useState(true);
  const [includePortfolio, setIncludePortfolio] = useState(true);
  const [includeImages, setIncludeImages] = useState(true);
  const [includePrompts, setIncludePrompts] = useState(true);
  const [includeTranscripts, setIncludeTranscripts] = useState(false);

  const totalImages = useMemo(() => {
    let count = 0;
    chapters.forEach((ch, idx) => {
      const meta = resolveChapterMeta(book?.bookKey || '', ch, idx);
      const imgs = (meta?.images || []).filter((i: any) => i.url && !String(i.url).endsWith('.svg'));
      count += imgs.length;
    });
    return count;
  }, [chapters, book, resolveChapterMeta]);

  const buildHtml = () => {
    const title = escapeHtml(book?.title || 'Audiobook');
    const author = escapeHtml(book?.author || '');
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const abs = (u?: string) => (u ? (u.startsWith('http') || u.startsWith('data:') ? u : `${origin}${u}`) : '');
    const parts: string[] = [
      `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>`,
      `<style>body{font-family:Georgia,serif;background:#111318;color:#f4f6f9;margin:0;padding:36px;line-height:1.6}img{max-width:100%;border-radius:10px}.page{page-break-after:always;margin-bottom:48px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:20px}.card{background:#181c24;padding:16px;border-radius:12px;border:1px solid #2b3444}h1,h2,h3{font-family:system-ui,sans-serif}.meta{color:#9ca3af;font-size:14px}</style></head><body>`,
    ];

    if (includeCover) {
      parts.push(`<section class="page" style="text-align:center">`);
      if (book?.coverUrl) parts.push(`<img src="${escapeHtml(abs(book.coverUrl))}" style="max-height:520px;margin-bottom:24px"/>`);
      parts.push(`<h1>${title}</h1><p class="meta">${author}</p></section>`);
    }

    if (includePortfolio && portfolio) {
      parts.push(`<section class="page"><h2>Cast &amp; World</h2><div class="grid">`);
      for (const c of portfolio.characters || []) {
        parts.push(`<div class="card">${c.imageUrl ? `<img src="${escapeHtml(abs(c.imageUrl))}"/>` : ''}<h3>${escapeHtml(c.name)}</h3><p class="meta">${escapeHtml(c.role)}</p><p>${escapeHtml(c.appearance || '')}</p></div>`);
      }
      for (const l of portfolio.locations || []) {
        parts.push(`<div class="card">${l.imageUrl ? `<img src="${escapeHtml(abs(l.imageUrl))}"/>` : ''}<h3>${escapeHtml(l.name)}</h3><p class="meta">${escapeHtml(l.era || '')}</p><p>${escapeHtml(l.visualDescription || '')}</p></div>`);
      }
      parts.push(`</div></section>`);
    }

    if (includeImages || includeTranscripts) {
      chapters.forEach((ch, idx) => {
        const meta = resolveChapterMeta(book?.bookKey || '', ch, idx);
        const imgs = includeImages ? (meta?.images || []).filter((i: any) => i.url && !String(i.url).endsWith('.svg')) : [];
        const lines = includeTranscripts ? meta?.syncedLyrics || [] : [];
        if (imgs.length === 0 && lines.length === 0) return;

        parts.push(`<section class="page"><h2>${escapeHtml(ch.title || `Chapter ${idx + 1}`)}</h2>`);
        if (imgs.length > 0) {
          parts.push(`<div class="grid">`);
          for (const img of imgs) {
            parts.push(`<div class="card"><img src="${escapeHtml(abs(img.url))}"/><h3>${escapeHtml(img.sceneTitle || img.title || '')}</h3>`);
            if (includePrompts && img.prompt) parts.push(`<p class="meta">${escapeHtml(img.prompt)}</p>`);
            parts.push(`</div>`);
          }
          parts.push(`</div>`);
        }
        if (lines.length > 0) {
          parts.push(`<div style="margin-top:20px">`);
          for (const line of lines) {
            parts.push(`<p><span class="meta">[${escapeHtml(formatClock(line.timeSec || line.time || 0))}]</span> ${escapeHtml(line.text || '')}</p>`);
          }
          parts.push(`</div>`);
        }
        parts.push(`</section>`);
      });
    }

    parts.push(`</body></html>`);
    return parts.join('');
  };

  const handleDownloadHtml = () => {
    const html = buildHtml();
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(book?.title || 'Artbook').replace(/[^a-z0-9_-]/gi, '_')}_Artbook.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast.success('HTML downloaded');
  };

  const handlePrintPdf = () => {
    const html = buildHtml();
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 3000);
      }
    };
    const imgs = Array.from(doc.images);
    if (imgs.length === 0) {
      setTimeout(triggerPrint, 300);
    } else {
      Promise.race([
        Promise.all(imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r; })))),
        new Promise((r) => setTimeout(r, 4000)),
      ]).then(triggerPrint);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Artbook"
      size="md"
      zIndexClass="z-[360]"
      footer={
        <>
          <IconButton icon={<X />} title="Cancel" onClick={onClose} />
          <IconButton icon={<FileCode2 />} title="Download HTML" onClick={handleDownloadHtml} />
          <IconButton icon={<Printer />} title="Print or save PDF" variant="primary" onClick={handlePrintPdf} />
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Badge tone="accent">{totalImages} Art</Badge>
          <Badge tone="neutral">{portfolio?.characters?.length || 0} Cast</Badge>
          <Badge tone="neutral">{chapters.length} Chapters</Badge>
        </div>

        {[
          { label: 'Cover', val: includeCover, set: setIncludeCover },
          { label: 'Lore', val: includePortfolio, set: setIncludePortfolio },
          { label: 'Scenes', val: includeImages, set: setIncludeImages },
          ...(includeImages ? [{ label: 'Prompts', val: includePrompts, set: setIncludePrompts }] : []),
          { label: 'Transcripts', val: includeTranscripts, set: setIncludeTranscripts },
        ].map((row) => (
          <div
            key={row.label}
            className="flex items-center justify-between p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]"
          >
            <span className="text-base font-medium text-white">{row.label}</span>
            <Switch checked={row.val} onChange={row.set} title={`Include ${row.label}`} />
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* ──────────────────────────────────────────────────────────
   4. Audiobook Image Lightbox Dialog
   ────────────────────────────────────────────────────────── */
export interface LightboxImageItem {
  url: string;
  title: string;
  chapterTitle?: string;
  prompt?: string;
  startSec?: number;
  endSec?: number;
  characters?: string[];
  transitionReason?: string;
  chapterKey?: string;
  imageId?: string;
  allImages?: LightboxImageItem[];
  currentIndex?: number;
}

export function AudiobookLightboxDialog({
  item,
  onClose,
  onNavigate,
  onSetCustomCover,
  onDeleteImage,
}: {
  item: LightboxImageItem | null;
  onClose: () => void;
  onNavigate?: (dir: 'prev' | 'next') => void;
  onSetCustomCover?: (url: string) => void | Promise<void>;
  onDeleteImage?: (chapterKey: string, imageId: string) => void | Promise<void>;
}) {
  const [zoom, setZoom] = useState(100);
  const [showInfo, setShowInfo] = useState(true);

  useEffect(() => {
    setZoom(100);
  }, [item?.url]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onNavigate?.('prev');
      if (e.key === 'ArrowRight') onNavigate?.('next');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose, onNavigate]);

  if (!item) return null;

  const total = item.allImages?.length || 1;
  const idx = item.currentIndex !== undefined && item.currentIndex >= 0 ? item.currentIndex : 0;

  return (
    <div
      className="fixed inset-0 z-[400] bg-black/92 backdrop-blur-md flex flex-col"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.07] bg-[#0d1016] shrink-0">
        <div className="min-w-0">
          <div className="text-base sm:text-lg font-semibold text-white truncate">{item.title}</div>
          <div className="text-sm text-[#aeb8c9] tabular-nums">
            {item.chapterTitle ? `${item.chapterTitle} · ` : ''}
            {idx + 1} / {total}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <IconButton icon={<ZoomOut />} title="Zoom out" size="sm" onClick={() => setZoom((z) => Math.max(60, z - 25))} />
          <Badge tone="neutral">{zoom}%</Badge>
          <IconButton icon={<ZoomIn />} title="Zoom in" size="sm" onClick={() => setZoom((z) => Math.min(300, z + 25))} />
          <IconButton icon={<RotateCcw />} title="Reset zoom" size="sm" onClick={() => setZoom(100)} />
          <IconButton icon={<Info />} title="Toggle details" size="sm" active={showInfo} onClick={() => setShowInfo((s) => !s)} />
          <a
            href={item.url}
            download
            title="Download image"
            className="inline-flex items-center justify-center h-10 w-10 rounded-lg bg-[#1b212b] border border-white/[0.1] text-[#dce3ee] hover:text-white"
          >
            <Download className="w-5 h-5" />
          </a>
          <IconButton icon={<X />} title="Close" size="sm" variant="ghost" onClick={onClose} />
        </div>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <div className="relative flex-1 overflow-auto flex items-center justify-center p-4">
          {total > 1 && onNavigate && (
            <>
              <div className="fixed lg:absolute left-3 top-1/2 -translate-y-1/2 z-10">
                <IconButton icon={<ChevronLeft />} title="Previous image" onClick={() => onNavigate('prev')} />
              </div>
              <div className="fixed lg:absolute right-3 top-1/2 -translate-y-1/2 z-10">
                <IconButton icon={<ChevronRight />} title="Next image" onClick={() => onNavigate('next')} />
              </div>
            </>
          )}
          <img
            src={item.url}
            alt={item.title}
            style={{ width: `${zoom}%`, maxWidth: zoom === 100 ? '100%' : 'none' }}
            className="max-h-full object-contain rounded-xl transition-all"
          />
        </div>

        {showInfo && (
          <aside className="w-full lg:w-[360px] border-t lg:border-t-0 lg:border-l border-white/[0.07] bg-[#11141a] p-4 space-y-4 overflow-y-auto shrink-0 max-h-[38dvh] lg:max-h-none">
            {(item.startSec !== undefined || item.endSec !== undefined) && (
              <Badge tone="accent">
                {formatClock(item.startSec)} – {formatClock(item.endSec)}
              </Badge>
            )}
            {item.transitionReason && <div className="text-sm text-[#cbd4e1]">{item.transitionReason}</div>}
            {item.characters && item.characters.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {item.characters.map((c) => (
                  <Badge key={c} tone="neutral">{c}</Badge>
                ))}
              </div>
            )}
            {item.prompt && (
              <div className="space-y-2 p-3 rounded-xl bg-[#0d1016] border border-white/[0.07]">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#aeb8c9]">Prompt</span>
                  <IconButton
                    icon={<Copy />}
                    title="Copy prompt"
                    size="sm"
                    onClick={async () => {
                      if (await copyToClipboard(item.prompt!)) toast.success('Copied');
                    }}
                  />
                </div>
                <p className="text-sm text-[#cbd4e1] leading-relaxed">{item.prompt}</p>
              </div>
            )}
            <div className="flex items-center gap-2 pt-2">
              {onSetCustomCover && (
                <IconButton
                  icon={<ImageIcon />}
                  title="Set as book cover"
                  variant="primary"
                  onClick={() => void onSetCustomCover(item.url)}
                />
              )}
              {onDeleteImage && item.chapterKey && item.imageId && (
                <IconButton
                  icon={<Trash2 />}
                  title="Delete image"
                  variant="danger"
                  onClick={async () => {
                    await onDeleteImage(item.chapterKey!, item.imageId!);
                    onClose();
                  }}
                />
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────
   5. Audiobook Transcript Viewer Dialog (Fixes All Chapters bug)
   ────────────────────────────────────────────────────────── */
export function AudiobookTranscriptDialog({
  open,
  bookTitle,
  bookAuthor,
  bookCoverUrl,
  chapters,
  initialChapterIndex = null,
  onClose,
}: {
  open: boolean;
  bookTitle: string;
  bookAuthor?: string;
  bookCoverUrl?: string;
  chapters: Array<{ index: number; title: string; syncedLyrics?: any[]; durationSec?: number }>;
  initialChapterIndex?: number | null;
  onClose: () => void;
}) {
  const [selectedChapter, setSelectedChapter] = useState<number | null>(initialChapterIndex);
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'lrc' | 'prose'>('lrc');
  const [limit, setLimit] = useState(300);

  useEffect(() => {
    if (open) {
      setSelectedChapter(initialChapterIndex ?? null);
      setSearch('');
      setLimit(300);
    }
  }, [open, initialChapterIndex]);

  useEffect(() => {
    setLimit(300);
  }, [selectedChapter, search]);

  const activeChapters = useMemo(() => {
    const base = selectedChapter === null ? chapters : chapters.filter((c) => c.index === selectedChapter);
    const q = search.trim().toLowerCase();
    return base.map((c) => {
      const rawLines = Array.isArray(c.syncedLyrics) ? c.syncedLyrics : [];
      const filtered = q
        ? rawLines.filter((l: any) => String(l.text || '').toLowerCase().includes(q))
        : rawLines;
      return { ...c, lines: filtered };
    });
  }, [chapters, selectedChapter, search]);

  const totalLines = useMemo(
    () => activeChapters.reduce((sum, c) => sum + c.lines.length, 0),
    [activeChapters]
  );

  const buildExportText = () => {
    return activeChapters
      .map((c) => {
        const header = `# ${c.title}`;
        const body = c.lines
          .map((l: any) =>
            mode === 'lrc' ? `[${formatClock(l.timeSec ?? l.time ?? 0)}] ${l.text || ''}` : String(l.text || '')
          )
          .join('\n');
        return `${header}\n${body}`;
      })
      .join('\n\n');
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Transcript"
      size="xl"
      zIndexClass="z-[360]"
      headerLeft={
        <MediaThumb src={bookCoverUrl} alt={bookTitle} fallback={<BookOpen />} className="w-10 h-10 rounded-lg" />
      }
      headerRight={
        <div className="flex items-center gap-1.5">
          <Badge tone="accent">{totalLines}</Badge>
          <IconButton
            icon={<Copy />}
            title="Copy transcript"
            size="sm"
            onClick={async () => {
              if (await copyToClipboard(buildExportText())) toast.success('Copied');
            }}
          />
          <IconButton
            icon={<Download />}
            title="Download transcript"
            size="sm"
            onClick={() => {
              const ext = mode === 'lrc' ? 'lrc' : 'txt';
              const blob = new Blob([buildExportText()], { type: 'text/plain;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${(bookTitle || 'transcript').replace(/[^a-z0-9_-]/gi, '_')}.${ext}`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 4000);
            }}
          />
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-lg font-semibold text-white truncate">{bookTitle}</div>
            {bookAuthor && <div className="text-sm text-[#aeb8c9] truncate">{bookAuthor}</div>}
          </div>
          <div className="flex items-center gap-2">
            <TextButton size="sm" active={mode === 'lrc'} onClick={() => setMode('lrc')}>LRC</TextButton>
            <TextButton size="sm" active={mode === 'prose'} onClick={() => setMode('prose')}>Text</TextButton>
          </div>
        </div>

        <SearchBar value={search} onChange={setSearch} placeholder="Search" title="Filter transcript lines" />

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <TextButton size="sm" active={selectedChapter === null} onClick={() => setSelectedChapter(null)}>
            All ({chapters.length})
          </TextButton>
          {chapters.map((c) => (
            <TextButton
              key={c.index}
              size="sm"
              active={selectedChapter === c.index}
              onClick={() => setSelectedChapter(c.index)}
            >
              Ch {c.index + 1} ({c.syncedLyrics?.length || 0})
            </TextButton>
          ))}
        </div>

        <div className="space-y-4">
          {(() => {
            let remaining = limit;
            return activeChapters.map((c) => {
              if (remaining <= 0) return null;
              const slice = c.lines.slice(0, remaining);
              remaining -= slice.length;
              return (
                <div key={c.index} className="space-y-2">
                  <div className="sticky top-0 z-10 py-1.5 px-3 rounded-lg bg-[#0d1016] border border-white/[0.07] text-sm font-semibold text-[#14b8a6]">
                    {c.title}
                  </div>
                  {slice.length === 0 ? (
                    <div className="text-sm text-[#7f8ba0] px-2">0 lines</div>
                  ) : (
                    <div className="space-y-1.5 px-1">
                      {slice.map((line: any, i: number) => (
                        <div key={i} className="flex items-baseline gap-3 text-base text-[#e5ebf3] leading-relaxed">
                          {mode === 'lrc' && (
                            <span className="text-sm font-mono text-[#7f8ba0] tabular-nums shrink-0">
                              {formatClock(line.timeSec ?? line.time ?? 0)}
                            </span>
                          )}
                          <span>{line.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            });
          })()}

          {totalLines > limit && (
            <div className="flex justify-center pt-2">
              <TextButton onClick={() => setLimit((l) => l + 300)}>
                +{Math.min(300, totalLines - limit)} ({limit} / {totalLines})
              </TextButton>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ──────────────────────────────────────────────────────────
   6. Author Details Dialog (Fixes empty author match & bio cancel)
   ────────────────────────────────────────────────────────── */
export function AuthorDetailsDialog({
  authorName,
  open,
  onClose,
  onSelectBook,
  allBooks = [],
}: {
  authorName: string | null;
  open: boolean;
  onClose: () => void;
  onSelectBook: (book: any) => void;
  allBooks?: any[];
}) {
  const [authorData, setAuthorData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [bioDraft, setBioDraft] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !authorName) return;
    setLoading(true);
    setEditing(false);
    fetch(`/api/theater/audiobooks/author?name=${encodeURIComponent(authorName)}`)
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => {
        setAuthorData(d.author || null);
        setBioDraft(d.author?.bio || '');
      })
      .catch(() => setAuthorData(null))
      .finally(() => setLoading(false));
  }, [open, authorName]);

  const matchingBooks = useMemo(() => {
    const norm = String(authorName || '').trim().toLowerCase();
    if (!norm) return [];
    return allBooks.filter((b) => {
      const ba = String(b.author || b.canonicalAuthor || '').trim().toLowerCase();
      if (!ba) return false;
      return ba === norm || ba.includes(norm) || norm.includes(ba);
    });
  }, [allBooks, authorName]);

  const handleRegenerateBio = async () => {
    if (!authorName) return;
    setBusy(true);
    try {
      const res = await fetch('/api/theater/audiobooks/author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'regenerate_bio', name: authorName }),
      });
      const d = await res.json();
      if (d.author) {
        setAuthorData(d.author);
        setBioDraft(d.author.bio || '');
        toast.success('Biography updated');
      }
    } catch {
      toast.error('Failed to refresh biography');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBio = async () => {
    if (!authorName) return;
    setBusy(true);
    try {
      const res = await fetch('/api/theater/audiobooks/author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: authorName, bio: bioDraft }),
      });
      if (!res.ok) throw new Error();
      setAuthorData((prev: any) => ({ ...(prev || {}), bio: bioDraft }));
      setEditing(false);
      toast.success('Saved');
    } catch {
      toast.error('Failed to save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open && Boolean(authorName)}
      onClose={onClose}
      title={authorName || 'Author'}
      size="lg"
      zIndexClass="z-[350]"
      headerRight={
        <div className="flex items-center gap-1.5">
          <IconButton icon={<Sparkles />} title="Refresh biography with AI" size="sm" loading={busy} onClick={() => void handleRegenerateBio()} />
          <IconButton
            icon={editing ? <X /> : <Pencil />}
            title={editing ? 'Cancel editing' : 'Edit biography'}
            size="sm"
            onClick={() => {
              if (editing) setBioDraft(authorData?.bio || '');
              setEditing((e) => !e);
            }}
          />
        </div>
      }
    >
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <MediaThumb
            src={authorData?.photoUrl}
            alt={authorName || ''}
            fallback={<User />}
            className="w-20 h-20 rounded-full shrink-0 border border-white/[0.1]"
          />
          <div className="min-w-0 space-y-1.5">
            <div className="text-xl font-semibold text-white truncate">{authorName}</div>
            <div className="flex flex-wrap gap-2">
              <Badge tone="accent">{matchingBooks.length} Books</Badge>
              {(authorData?.birthDate || authorData?.deathDate) && (
                <Badge tone="neutral">
                  {authorData.birthDate || '?'} – {authorData.deathDate || ''}
                </Badge>
              )}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-3">
          {loading ? (
            <div className="text-sm text-[#7f8ba0]">Loading...</div>
          ) : editing ? (
            <div className="space-y-3">
              <textarea
                rows={5}
                value={bioDraft}
                onChange={(e) => setBioDraft(e.target.value)}
                className="w-full p-3 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base text-white focus:border-[#14b8a6] focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <IconButton
                  icon={<X />}
                  title="Cancel"
                  onClick={() => {
                    setBioDraft(authorData?.bio || '');
                    setEditing(false);
                  }}
                />
                <IconButton icon={<Check />} title="Save biography" variant="primary" loading={busy} onClick={() => void handleSaveBio()} />
              </div>
            </div>
          ) : (
            <p className="text-base text-[#cbd4e1] leading-relaxed whitespace-pre-line">
              {authorData?.bio || '—'}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {matchingBooks.map((book) => (
            <button
              key={book.bookKey || book.id || book.title}
              type="button"
              onClick={() => {
                onSelectBook(book);
                onClose();
              }}
              className="group text-left rounded-xl bg-[#0d1016] border border-white/[0.07] hover:border-[#14b8a6]/60 overflow-hidden transition-colors cursor-pointer"
            >
              <MediaThumb
                src={book.coverUrl || book.posterUrl}
                alt={book.title}
                fallback={<BookOpen />}
                className="w-full aspect-[3/4]"
              />
              <div className="p-2.5">
                <div className="text-sm font-semibold text-white line-clamp-2">{book.title}</div>
                {book.releaseYear && <div className="text-sm text-[#7f8ba0] tabular-nums">{book.releaseYear}</div>}
              </div>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
