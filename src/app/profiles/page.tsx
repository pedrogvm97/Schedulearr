'use client';

import { useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function ProfilesRedirect() {
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    const tab = params.get('tab');
    const target = tab === 'indexers' ? 'indexers' : tab === 'plex-users' || tab === 'users' ? 'users' : 'profiles';
    router.replace(`/downloads?tab=${target}`);
  }, [router, params]);

  return null;
}

export default function ProfilesPage() {
  return (
    <Suspense fallback={null}>
      <ProfilesRedirect />
    </Suspense>
  );
}
