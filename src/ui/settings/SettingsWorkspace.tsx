'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Server, Sparkles, Clock, Trash2, Subtitles, HardDrive } from 'lucide-react';
import { PageHeader, IconTabs } from '@/ui/primitives';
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
  const router = useRouter();

  const initial = resolveTab(searchParams.get('subtopic') || searchParams.get('tab'));
  const [activeTab, setActiveTab] = useState<SettingsTab>(initial.tab);
  const [aiSubTab, setAiSubTab] = useState<AiSubTab>(initial.aiSub || 'studio');
  const [instances, setInstances] = useState<InstanceItem[]>([]);
  const [allSettings, setAllSettings] = useState<Record<string, string>>({});

  useEffect(() => {
    const res = resolveTab(searchParams.get('subtopic') || searchParams.get('tab'));
    if (searchParams.get('subtopic') || searchParams.get('tab')) {
      setActiveTab(res.tab);
      if (res.aiSub) setAiSubTab(res.aiSub);
    }
    if (searchParams.get('addType') || searchParams.get('instanceType') || searchParams.get('type')) {
      setActiveTab('instances');
    }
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

  const switchTab = (next: SettingsTab) => {
    setActiveTab(next);
    router.replace(next === 'instances' ? '/settings' : `/settings?subtopic=${next}`, { scroll: false });
  };

  const addType = searchParams.get('addType') || searchParams.get('instanceType') || searchParams.get('type') || undefined;
  const mediaParam = searchParams.get('media') || undefined;
  const cleanerSub = resolveCleanerSubTab(searchParams.get('subTab') || searchParams.get('subtab'));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        tabs={
          <IconTabs
            activeId={activeTab}
            onChange={(id) => switchTab(id as SettingsTab)}
            items={[
              { id: 'instances', icon: <Server />, title: 'Instances, Pixel node, TMDB & Regions' },
              { id: 'ai', icon: <Sparkles />, title: 'AI keys, pipeline, voice & Whisper video' },
              { id: 'automation', icon: <Clock />, title: 'Scheduler queue, Stream Guard & backups' },
              { id: 'cleaners', icon: <Trash2 />, title: 'Storage, torrents, NVMe, books, DB & VDisk cleaners' },
              { id: 'subtitles', icon: <Subtitles />, title: 'Subtitle appearance & translation languages' },
              { id: 'system', icon: <HardDrive />, title: 'Updates, changelog & diagnostics' },
            ]}
          />
        }
      />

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
