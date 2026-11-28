'use client';

import React from 'react';
import { Save } from 'lucide-react';
import {
  VOICE_STYLE_PRESETS,
  REAL_PERSON_VOICES,
  calculateVoiceCombinations,
} from '@/lib/audiobookStudioShared';
import { Switch, Badge, IconButton } from '@/ui/primitives';

export interface AudiobookVoicePickerProps {
  enabled: boolean;
  onToggleEnabled?: (enabled: boolean) => void;
  selectedStyles: string[];
  onToggleStyle: (styleId: string) => void;
  selectedPersons: string[];
  onTogglePerson: (personId: string) => void;
  disabled?: boolean;
  onSave?: () => void;
  saving?: boolean;
}

export function AudiobookVoicePicker({
  enabled,
  onToggleEnabled,
  selectedStyles,
  onToggleStyle,
  selectedPersons,
  onTogglePerson,
  disabled = false,
  onSave,
  saving = false,
}: AudiobookVoicePickerProps) {
  const combos = calculateVoiceCombinations(selectedStyles, selectedPersons);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
        <div className="flex items-center gap-2.5">
          <span className="text-base font-semibold text-white">Voice</span>
          <Badge tone={enabled ? 'ok' : 'neutral'}>{enabled ? 'ON' : 'OFF'}</Badge>
        </div>
        <div className="flex items-center gap-2.5">
          {onSave && (
            <IconButton
              icon={<Save />}
              title="Save voice configuration"
              variant="primary"
              size="sm"
              loading={saving}
              disabled={disabled}
              onClick={onSave}
            />
          )}
          {onToggleEnabled && (
            <Switch
              checked={enabled}
              onChange={onToggleEnabled}
              disabled={disabled}
              title="Toggle voice mastering"
            />
          )}
        </div>
      </div>

      {enabled && (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[#aeb8c9]">Styles</span>
              <Badge tone="accent">{selectedStyles.length}</Badge>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {VOICE_STYLE_PRESETS.map((st) => {
                const active = selectedStyles.includes(st.id);
                return (
                  <button
                    key={st.id}
                    type="button"
                    disabled={disabled}
                    title={st.description}
                    onClick={() => onToggleStyle(st.id)}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-40 ${
                      active
                        ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-white'
                        : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1] hover:border-white/[0.15]'
                    }`}
                  >
                    <div className="text-base font-semibold truncate">{st.label}</div>
                    <div className="text-sm text-[#7f8ba0] truncate mt-0.5">{st.subtitle}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[#aeb8c9]">Models</span>
              <Badge tone="accent">{selectedPersons.length}</Badge>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {REAL_PERSON_VOICES.map((p) => {
                const active = selectedPersons.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={disabled}
                    title={p.description}
                    onClick={() => onTogglePerson(p.id)}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-40 ${
                      active
                        ? 'bg-[#14b8a6]/16 border-[#14b8a6]/55 text-white'
                        : 'bg-[#0d1016] border-white/[0.07] text-[#cbd4e1] hover:border-white/[0.15]'
                    }`}
                  >
                    <div className="text-base font-semibold truncate">{p.name}</div>
                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                      <Badge tone={p.engineType === 'neural' ? 'info' : p.engineType === 'dsp' ? 'accent' : 'neutral'}>
                        {p.engineType === 'neural' ? 'Neural' : p.engineType === 'dsp' ? 'DSP' : 'Original'}
                      </Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-[#0d1016] border border-white/[0.07]">
            <div className="text-sm font-semibold text-[#cbd4e1] tabular-nums">
              1 + {combos.totalExtraIterations} ({Math.max(1, selectedStyles.length)} Ã— {Math.max(1, selectedPersons.length)})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {combos.combinations.slice(0, 4).map((c, idx) => (
                <Badge key={idx} tone="neutral">{c.label}</Badge>
              ))}
              {combos.combinations.length > 4 && (
                <Badge tone="accent">+{combos.combinations.length - 4}</Badge>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
