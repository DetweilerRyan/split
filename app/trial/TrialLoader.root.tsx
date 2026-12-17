'use client';

import { type ComponentType, useEffect, useState } from 'react';

import { loadTemporalPolyfill } from '@/polyfills/temporal';

export function TrialLoader() {
  const [Trial, setTrial] = useState<ComponentType | null>(null);
  useEffect(() => {
    void (async () => {
      await loadTemporalPolyfill();
      const loaded = await import('./Trial.root');
      setTrial(() => loaded.Trial);
    })();
  }, []);
  return Trial === null ? <p className="p-4">Loading…</p> : <Trial />;
}
