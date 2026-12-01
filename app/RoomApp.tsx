'use client';

import dynamic from 'next/dynamic';
import { loadTemporalPolyfill } from '@/polyfills/temporal';

// Each loader installs the Temporal polyfill, where the browser lacks `Temporal`, before it
// imports its chunk, so no app code runs without it. A failed download rejects the loader, as a
// failed chunk does, so the same page reports either: the room route's error.tsx, or Next.js's
// own error page on a route without one. Keep the chunk's `import()` the loader's only one:
// Next's `dynamic` transform records the `import()` it finds there.
// Nothing this module imports statically may reach `Temporal`, as
// scripts/check-entry-imports/README.md says.

function loading() {
  return (
    <main className="mx-auto max-w-xl p-8 text-center text-slate-600">Restoring this room…</main>
  );
}

export const RoomEntry = dynamic(
  async () => {
    await loadTemporalPolyfill();
    return import('@/components/RoomEntry');
  },
  { ssr: false, loading },
);
export const IngestEntry = dynamic(
  async () => {
    await loadTemporalPolyfill();
    return import('./ingest/_ingest-entry/IngestEntry');
  },
  { ssr: false, loading },
);
export const RoomViewRoot = dynamic(
  async () => {
    await loadTemporalPolyfill();
    return import('./r/[room]/_room-view/RoomView.root');
  },
  { ssr: false, loading },
);
