'use client';

import React, { Suspense } from 'react';
import { TheaterWorkspace } from '@/ui/theater/TheaterWorkspace';

export default function TheaterPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-base text-[#7f8ba0]">Loading...</div>}>
      <TheaterWorkspace />
    </Suspense>
  );
}
