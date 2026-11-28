'use client';

import React, { Suspense } from 'react';
import { DiscoverWorkspace } from '@/ui/discover/DiscoverWorkspace';

export default function DiscoverPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-base text-[#7f8ba0]">Loading...</div>}>
      <DiscoverWorkspace />
    </Suspense>
  );
}
