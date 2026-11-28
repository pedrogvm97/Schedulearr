'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Activity, Zap } from 'lucide-react';
import { PageHeader, IconTabs } from '@/ui/primitives';
import { StreamsAnalyticsTab } from './StreamsAnalyticsTab';
import { AiQuotasTab } from './AiQuotasTab';

export function AnalyticsWorkspace() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [tab, setTab] = useState<'streams' | 'apis'>('streams');

  useEffect(() => {
    const t = (searchParams.get('tab') || '').toLowerCase();
    if (t === 'apis' || t === 'ai' || t === 'quotas') setTab('apis');
    else if (t === 'streams' || t === 'plex') setTab('streams');
  }, [searchParams]);

  const switchTab = (next: 'streams' | 'apis') => {
    setTab(next);
    router.replace(next === 'streams' ? '/analytics' : '/analytics?tab=apis', { scroll: false });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Analytics"
        tabs={
          <IconTabs
            activeId={tab}
            onChange={(id) => switchTab(id as 'streams' | 'apis')}
            items={[
              { id: 'streams', icon: <Activity />, title: 'Streaming telemetry & watch history' },
              { id: 'apis', icon: <Zap />, title: 'AI providers, load & quotas' },
            ]}
          />
        }
      />
      {tab === 'streams' ? <StreamsAnalyticsTab /> : <AiQuotasTab />}
    </div>
  );
}
