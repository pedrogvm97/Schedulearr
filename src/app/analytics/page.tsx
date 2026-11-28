'use client';

import React, { Suspense } from 'react';
import { AnalyticsWorkspace } from '@/ui/analytics/AnalyticsWorkspace';

export default function AnalyticsPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-base text-[#7f8ba0]">Loading...</div>}>
      <AnalyticsWorkspace />
    </Suspense>
  );
}
