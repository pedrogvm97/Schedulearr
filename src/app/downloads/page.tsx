'use client';

import React, { Suspense } from 'react';
import { DownloadsWorkspace } from '@/ui/downloads/DownloadsWorkspace';

export default function DownloadsPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-base text-[#7f8ba0]">Loading...</div>}>
      <DownloadsWorkspace />
    </Suspense>
  );
}
