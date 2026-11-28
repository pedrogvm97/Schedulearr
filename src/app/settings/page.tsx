'use client';

import React, { Suspense } from 'react';
import { SettingsWorkspace } from '@/ui/settings/SettingsWorkspace';

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="py-20 text-center text-base text-[#7f8ba0]">Loading...</div>}>
      <SettingsWorkspace />
    </Suspense>
  );
}
