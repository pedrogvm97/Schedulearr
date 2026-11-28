'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { PageHeader } from '@/ui/primitives';
import { StreamsAnalyticsTab } from './StreamsAnalyticsTab';
import { AiQuotasTab } from './AiQuotasTab';

export function AnalyticsWorkspace() {
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<'streams' | 'apis'>('streams');

  useEffect(() => {
    const t = (searchParams.get('tab') || '').toLowerCase();
    if (t === 'apis' || t === 'ai' || t === 'quotas') setTab('apis');
    else setTab('streams');
  }, [searchParams]);

  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" subtitle={tab === 'streams' ? 'Streams' : 'Quotas'} />
      {tab === 'streams' ? <StreamsAnalyticsTab /> : <AiQuotasTab />}
    </div>
  );
}
