'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function IndexersPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/downloads?tab=indexers');
  }, [router]);

  return null;
}
