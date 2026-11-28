'use client';

import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Card, Badge, IconButton, TextButton } from '@/ui/primitives';
import {
  DEFAULT_SUBTITLE_APPEARANCE,
  applySubtitleCssVariables,
  getStoredSubtitleAppearance,
  subtitleAppearanceClasses,
  type SubtitleAppearance,
} from '@/ui/utils/subtitles';

const DEFAULT_LANGS = [
  { code: 'pt', label: 'PT' },
  { code: 'en', label: 'EN' },
  { code: 'es', label: 'ES' },
  { code: 'fr', label: 'FR' },
  { code: 'de', label: 'DE' },
  { code: 'it', label: 'IT' },
  { code: 'nl', label: 'NL' },
  { code: 'pl', label: 'PL' },
  { code: 'ja', label: 'JA' },
  { code: 'ko', label: 'KO' },
  { code: 'zh', label: 'ZH' },
];

export function SubtitlesTab({
  allSettings,
  onUpdateSetting,
}: {
  allSettings: Record<string, string>;
  onUpdateSetting: (key: string, value: string) => Promise<boolean>;
}) {
  const [config, setConfig] = useState<SubtitleAppearance>(() => getStoredSubtitleAppearance());
  const [languages, setLanguages] = useState<string[]>(['en', 'pt']);
  const [supported, setSupported] = useState(DEFAULT_LANGS);

  useEffect(() => {
    if (allSettings.subtitle_appearance) {
      try {
        const parsed = { ...DEFAULT_SUBTITLE_APPEARANCE, ...JSON.parse(allSettings.subtitle_appearance) };
        setConfig(parsed);
        applySubtitleCssVariables(parsed);
      } catch {}
    }
  }, [allSettings.subtitle_appearance]);

  useEffect(() => {
    fetch('/api/ai/video')
      .then((r) => (r.ok ? r.json() : ({} as any)))
      .then((d) => {
        if (Array.isArray(d.targetLanguages) && d.targetLanguages.length > 0) setLanguages(d.targetLanguages);
        if (Array.isArray(d.supportedLanguages) && d.supportedLanguages.length > 0) {
          setSupported(
            d.supportedLanguages.map((l: any) =>
              typeof l === 'string' ? { code: l, label: l.toUpperCase() } : { code: l.code, label: l.label || l.name || l.code.toUpperCase() }
            )
          );
        }
      })
      .catch(() => {});
  }, []);

  const updateAppearance = async (patch: Partial<SubtitleAppearance>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    applySubtitleCssVariables(next);
    const ok = await onUpdateSetting('subtitle_appearance', JSON.stringify(next));
    if (ok) toast.success('Subtitles updated');
    else toast.error('Save failed');
  };

  const toggleLanguage = async (code: string) => {
    const prev = languages;
    if (prev.includes(code) && prev.length <= 1) {
      toast.warning('Keep at least one language');
      return;
    }
    const next = prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code];
    setLanguages(next);
    try {
      const res = await fetch('/api/ai/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_target_languages', languages: next }),
      });
      if (!res.ok) throw new Error();
      toast.success('Languages updated');
    } catch {
      setLanguages(prev);
      toast.error('Failed to save languages');
    }
  };

  const cls = subtitleAppearanceClasses(config);

  return (
    <div className="space-y-5">
      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xl font-semibold text-white">Preview</span>
          <IconButton
            icon={<RotateCcw />}
            title="Reset subtitle appearance to defaults"
            size="sm"
            onClick={() => void updateAppearance(DEFAULT_SUBTITLE_APPEARANCE)}
          />
        </div>
        <div className="relative h-44 rounded-2xl bg-[#0b0d10] border border-white/[0.07] flex items-center justify-center p-4 overflow-hidden">
          <div
            className={`absolute left-1/2 -translate-x-1/2 px-5 py-2.5 rounded-xl text-center max-w-[90%] ${
              config.position === 'top' ? 'top-5' : 'bottom-5'
            } ${cls.bg} ${cls.textSize} ${cls.weight} ${cls.color}`}
          >
            The stars shone quietly above the dark horizon.
          </div>
        </div>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-lg font-semibold text-white">Languages</span>
          <Badge tone="accent">{languages.length}</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          {supported.map((l) => (
            <TextButton key={l.code} size="sm" active={languages.includes(l.code)} onClick={() => void toggleLanguage(l.code)}>
              {l.label}
            </TextButton>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card padding="sm" className="space-y-2.5">
          <span className="text-base font-semibold text-white">Size</span>
          <div className="flex flex-wrap gap-1.5">
            {(['small', 'medium', 'large', 'xlarge', 'massive'] as const).map((s) => (
              <TextButton key={s} size="sm" active={config.fontSize === s} onClick={() => void updateAppearance({ fontSize: s })}>
                {s === 'small' ? 'S' : s === 'medium' ? 'M' : s === 'large' ? 'L' : s === 'xlarge' ? 'XL' : '2XL'}
              </TextButton>
            ))}
          </div>
        </Card>

        <Card padding="sm" className="space-y-2.5">
          <span className="text-base font-semibold text-white">Weight</span>
          <div className="flex flex-wrap gap-1.5">
            {(['normal', 'bold', 'heavy'] as const).map((w) => (
              <TextButton key={w} size="sm" active={config.fontWeight === w} onClick={() => void updateAppearance({ fontWeight: w })}>
                {w.charAt(0).toUpperCase() + w.slice(1)}
              </TextButton>
            ))}
          </div>
        </Card>

        <Card padding="sm" className="space-y-2.5">
          <span className="text-base font-semibold text-white">Backdrop</span>
          <div className="flex flex-wrap gap-1.5">
            {(['translucent', 'solid', 'shadow'] as const).map((b) => (
              <TextButton key={b} size="sm" active={config.backdrop === b} onClick={() => void updateAppearance({ backdrop: b })}>
                {b.charAt(0).toUpperCase() + b.slice(1)}
              </TextButton>
            ))}
          </div>
        </Card>

        <Card padding="sm" className="space-y-2.5">
          <span className="text-base font-semibold text-white">Color</span>
          <div className="flex flex-wrap gap-1.5">
            {(['white', 'amber', 'emerald', 'sky'] as const).map((c) => (
              <TextButton key={c} size="sm" active={config.highlightColor === c} onClick={() => void updateAppearance({ highlightColor: c })}>
                {c.charAt(0).toUpperCase() + c.slice(1)}
              </TextButton>
            ))}
          </div>
        </Card>

        <Card padding="sm" className="space-y-2.5">
          <span className="text-base font-semibold text-white">Position</span>
          <div className="flex flex-wrap gap-1.5">
            {(['bottom', 'top'] as const).map((p) => (
              <TextButton key={p} size="sm" active={config.position === p} onClick={() => void updateAppearance({ position: p })}>
                {p.charAt(0).toUpperCase() + p.slice(1)}
              </TextButton>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
