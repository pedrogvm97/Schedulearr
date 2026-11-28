'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import { Check, Trash2, X, Star } from 'lucide-react';
import { Modal, IconButton, TextButton, Badge, MediaThumb } from '@/ui/primitives';

export type MediaTypeForGrading = 'book' | 'movie' | 'show';

export interface GradeCategory {
  key: string;
  label: string;
}

export const GRADE_CATEGORIES: Record<MediaTypeForGrading, GradeCategory[]> = {
  book: [
    { key: 'plot', label: 'Plot' },
    { key: 'characters', label: 'Cast' },
    { key: 'worldbuilding', label: 'World' },
    { key: 'pacing', label: 'Pacing' },
    { key: 'writing', label: 'Prose' },
    { key: 'theme', label: 'Theme' },
  ],
  movie: [
    { key: 'story', label: 'Story' },
    { key: 'acting', label: 'Acting' },
    { key: 'visuals', label: 'Visuals' },
    { key: 'direction', label: 'Direction' },
    { key: 'sound', label: 'Sound' },
    { key: 'pacing', label: 'Pacing' },
  ],
  show: [
    { key: 'story', label: 'Story' },
    { key: 'characters', label: 'Cast' },
    { key: 'world', label: 'World' },
    { key: 'pacing', label: 'Pacing' },
    { key: 'production', label: 'Craft' },
    { key: 'payoff', label: 'Payoff' },
  ],
};

export function scoreTierLabel(score: number): string {
  if (score >= 90) return 'Masterpiece';
  if (score >= 80) return 'Exceptional';
  if (score >= 70) return 'Recommended';
  if (score >= 55) return 'Solid';
  if (score >= 40) return 'Mixed';
  return 'Weak';
}

export function HexagonRadarPlot({
  categories,
  scores,
  size = 240,
  showLabels = true,
}: {
  categories: GradeCategory[];
  scores: Record<string, number>;
  size?: number;
  showLabels?: boolean;
}) {
  const uid = useId().replace(/:/g, '');
  const cx = size / 2;
  const cy = size / 2;
  const radius = showLabels ? size * 0.34 : size * 0.42;

  const pointAt = (idx: number, pct: number) => {
    const angle = (Math.PI * 2 * idx) / categories.length - Math.PI / 2;
    const r = radius * (pct / 100);
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
  };

  const ringPoints = (pct: number) =>
    categories.map((_, i) => {
      const p = pointAt(i, pct);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    }).join(' ');

  const dataPoints = categories
    .map((c, i) => {
      const val = Math.max(0, Math.min(100, Number(scores[c.key] ?? 75)));
      const p = pointAt(i, val);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="select-none shrink-0">
      <defs>
        <linearGradient id={`rad-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.25" />
        </linearGradient>
      </defs>
      {[25, 50, 75, 100].map((pct) => (
        <polygon key={pct} points={ringPoints(pct)} fill="none" stroke="#2b3444" strokeWidth="1" />
      ))}
      {categories.map((_, i) => {
        const edge = pointAt(i, 100);
        return <line key={i} x1={cx} y1={cy} x2={edge.x} y2={edge.y} stroke="#232a36" strokeWidth="1" />;
      })}
      <polygon points={dataPoints} fill={`url(#rad-${uid})`} stroke="#14b8a6" strokeWidth="2.2" />
      {categories.map((c, i) => {
        const val = Math.max(0, Math.min(100, Number(scores[c.key] ?? 75)));
        const p = pointAt(i, val);
        const lp = pointAt(i, 128);
        return (
          <g key={c.key}>
            <circle cx={p.x} cy={p.y} r="3.5" fill="#5eead4" />
            {showLabels && (
              <text
                x={lp.x}
                y={lp.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#cbd4e1"
                fontSize="12"
                fontWeight="600"
              >
                {c.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function MediaGradingDialog({
  open,
  onClose,
  itemKey,
  title,
  subtitle,
  posterUrl,
  mediaType,
  initialRating,
  onSaveRating,
  onDeleteRating,
}: {
  open: boolean;
  onClose: () => void;
  itemKey: string;
  title: string;
  subtitle?: string;
  posterUrl?: string;
  mediaType: MediaTypeForGrading;
  initialRating?: { overallScore?: number; categories?: Record<string, number>; notes?: string } | null;
  onSaveRating: (rating: {
    itemKey: string;
    mediaType: MediaTypeForGrading;
    title: string;
    overallScore: number;
    categories: Record<string, number>;
    notes: string;
  }) => void | Promise<void>;
  onDeleteRating?: (itemKey: string) => void | Promise<void>;
}) {
  const categories = GRADE_CATEGORIES[mediaType];
  const [scores, setScores] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const next: Record<string, number> = {};
    const existing = initialRating?.categories || {};
    for (const c of categories) {
      let val = existing[c.key];
      if (val === undefined && c.key === 'theme' && existing['narration'] !== undefined) {
        val = existing['narration'];
      }
      next[c.key] = val !== undefined ? Number(val) : 75;
    }
    setScores(next);
    setNotes(initialRating?.notes || '');
  }, [open, initialRating, mediaType, categories]);

  const overall = useMemo(() => {
    const vals = categories.map((c) => scores[c.key] ?? 75);
    return Math.round(vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length));
  }, [categories, scores]);

  const handleSave = async () => {
    setBusy(true);
    try {
      await onSaveRating({ itemKey, mediaType, title, overallScore: overall, categories: scores, notes });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!onDeleteRating) return;
    setBusy(true);
    try {
      await onDeleteRating(itemKey);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Grade"
      size="lg"
      zIndexClass="z-[360]"
      footer={
        <>
          {initialRating?.overallScore !== undefined && onDeleteRating && (
            <IconButton
              icon={<Trash2 />}
              title="Delete rating"
              variant="danger"
              loading={busy}
              onClick={() => void handleDelete()}
              className="mr-auto"
            />
          )}
          <IconButton icon={<X />} title="Cancel" onClick={onClose} disabled={busy} />
          <IconButton icon={<Check />} title="Save rating" variant="primary" loading={busy} onClick={() => void handleSave()} />
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row items-center gap-5">
          <div className="flex items-center gap-4 flex-1 min-w-0 w-full">
            <MediaThumb src={posterUrl} alt={title} fallback={<Star />} className="w-20 h-28 rounded-xl shrink-0" />
            <div className="min-w-0 space-y-1.5">
              <div className="text-xl font-semibold text-white line-clamp-2">{title}</div>
              {subtitle && <div className="text-sm text-[#aeb8c9] truncate">{subtitle}</div>}
              <div className="flex items-center gap-2 pt-1">
                <Badge tone="accent">{overall}</Badge>
                <Badge tone="neutral">{scoreTierLabel(overall)}</Badge>
              </div>
            </div>
          </div>
          <HexagonRadarPlot categories={categories} scores={scores} size={220} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {categories.map((c) => {
            const val = scores[c.key] ?? 75;
            return (
              <div key={c.key} className="p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-base font-semibold text-white">{c.label}</span>
                  <span className="text-base font-semibold tabular-nums text-[#14b8a6]">{val}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={val}
                  onChange={(e) => setScores((s) => ({ ...s, [c.key]: Number(e.target.value) }))}
                  className="w-full accent-[#14b8a6] cursor-pointer"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  {[50, 75, 90, 100].map((preset) => (
                    <TextButton
                      key={preset}
                      size="sm"
                      active={val === preset}
                      onClick={() => setScores((s) => ({ ...s, [c.key]: preset }))}
                      className="h-9 px-2"
                    >
                      {preset}
                    </TextButton>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="space-y-1.5">
          <span className="text-sm font-semibold text-[#aeb8c9]">Notes</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes"
            className="w-full p-3 rounded-xl bg-[#0b0d10] border border-white/[0.1] text-base text-white placeholder:text-[#7f8ba0] focus:border-[#14b8a6] focus:outline-none"
          />
        </div>
      </div>
    </Modal>
  );
}
