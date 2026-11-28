'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { PageHeader } from '@/ui/primitives';
import { InstancesTab, type InstanceItem } from './InstancesTab';
import { AiSettingsTab, type AiSubTab } from './AiSettingsTab';
import { AutomationTab } from './AutomationTab';
import { CleanersTab, type CleanerSubTab } from './CleanersTab';
import { SubtitlesTab } from './SubtitlesTab';
import { SystemTab } from './SystemTab';

type SettingsTab = 'instances' | 'ai' | 'automation' | 'cleaners' | 'subtitles' | 'system';

function resolveTab(raw: string | null): { tab: SettingsTab; aiSub?: AiSubTab } {
  const s = String(raw || '').toLowerCase();
  if (s === 'ai_matrix') return { tab: 'ai', aiSub: 'matrix' };
  if (s === 'ai' || s === 'ai_studio' || s === 'ai_settings' || s === 'aisettings' || s === 'ai_telemetry') {
    return { tab: 'ai', aiSub: 'studio' };
  }
  if (s === 'cleaners' || s === 'cleaner' || s === 'cleanup' || s === 'storage') return { tab: 'cleaners' };
  if (s === 'automation') return { tab: 'automation' };
  if (s === 'subtitles' || s === 'subtitle' || s === 'captions') return { tab: 'subtitles' };
  if (s === 'system') return { tab: 'system' };
  return { tab: 'instances' };
}

function resolveCleanerSubTab(raw: string | null): CleanerSubTab | undefined {
  const s = String(raw || '').toLowerCase();
  if (s === 'torrents' || s === 'downloads' || s === 'transfers') return 'torrents';
  if (s === 'nvme' || s === 'cache' || s === 'ssd') return 'nvme';
  if (s === 'audiobooks' || s === 'audiobook') return 'audiobooks';
  if (s === 'database' || s === 'db') return 'database';
  if (s === 'vdisk' || s === 'docker' || s === 'images') return 'vdisk';
  if (s === 'media' || s === 'libraries') return 'media';
  return undefined;
}

export function SettingsWorkspace() {
  const searchParams = useSearchParams();

  const initial = resolveTab(searchParams.get('subtopic') || searchParams.get('tab'));
  const [activeTab, setActiveTab] = useState<SettingsTab>(initial.tab);
  const [aiSubTab, setAiSubTab] = useState<AiSubTab>(initial.aiSub || 'studio');
  const [instances, setInstances] = useState<InstanceItem[]>([]);
  const [allSettings, setAllSettings] = useState<Record<string, string>>({});

  useEffect(() => {
    if (searchParams.get('addType') || searchParams.get('instanceType') || searchParams.get('type')) {
      setActiveTab('instances');
      return;
    }
    const res = resolveTab(searchParams.get('subtopic') || searchParams.get('tab'));
    setActiveTab(res.tab);
    if (res.aiSub) setAiSubTab(res.aiSub);
  }, [searchParams]);

  const fetchInstances = useCallback(async () => {
    try {
      const r = await fetch('/api/instances');
      if (r.ok) {
        const d = await r.json();
        setInstances(Array.isArray(d) ? d : []);
      }
    } catch {}
  }, []);

  const fetchSettings = useCallback(async () => {
    try {
      const r = await fetch('/api/settings');
      if (r.ok) {
        const d = await r.json();
        if (d && typeof d === 'object') setAllSettings(d);
      }
    } catch {}
  }, []);

  useEffect(() => {
    void fetchInstances();
    void fetchSettings();
  }, [fetchInstances, fetchSettings]);

  // FIXED: immediately updates allSettings React state so Streaming Countries & Cleaners react live!
  const updateSetting = useCallback(async (key: string, value: string | number | boolean): Promise<boolean> => {
    const strVal = String(value);
    setAllSettings((prev) => ({ ...prev, [key]: strVal }));
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value: strVal }),
      });
      if (!res.ok) throw new Error();
      return true;
    } catch {
      void fetchSettings();
      return false;
    }
  }, [fetchSettings]);

  const addType = searchParams.get('addType') || searchParams.get('instanceType') || searchParams.get('type') || undefined;
  const mediaParam = searchParams.get('media') || undefined;
  const cleanerSub = resolveCleanerSubTab(searchParams.get('subTab') || searchParams.get('subtab'));

  const SUB_LABELS: Record<SettingsTab, string> = {
    instances: 'Instances',
    ai: 'AI',
    automation: 'Automation',
    cleaners: 'Cleaners',
    subtitles: 'Subtitles',
    system: 'System',
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader title="Settings" subtitle={SUB_LABELS[activeTab]} />

      {activeTab === 'instances' && (
        <InstancesTab
          instances={instances}
          allSettings={allSettings}
          initialAddType={addType}
          onRefreshInstances={fetchInstances}
          onUpdateSetting={updateSetting}
        />
      )}

      {activeTab === 'ai' && (
        <AiSettingsTab
          initialSubTab={aiSubTab}
          initialMedia={mediaParam}
          onSubTabChange={setAiSubTab}
        />
      )}

      {activeTab === 'automation' && (
        <AutomationTab onInstancesRestored={fetchInstances} />
      )}

      {activeTab === 'cleaners' && (
        <CleanersTab
          initialSubTab={cleanerSub}
          instances={instances}
          allSettings={allSettings}
          onUpdateSetting={updateSetting}
        />
      )}

      {activeTab === 'subtitles' && (
        <SubtitlesTab allSettings={allSettings} onUpdateSetting={updateSetting} />
      )}

      {activeTab === 'system' && (
        <SystemTab allSettings={allSettings} onUpdateSetting={updateSetting} />
      )}
    </div>
  );
}
