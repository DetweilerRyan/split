'use client';

import dynamic from 'next/dynamic';
import { type ComponentProps, Suspense } from 'react';
import { loadTemporalPolyfill } from '@/polyfills/temporal';

// Each loader installs the Temporal polyfill, where the browser lacks `Temporal`, before it
// imports its chunk, so no app code runs without it. A failed download rejects the loader, as a
// failed chunk does, so app/error.tsx reports either. Keep the chunk's `import()` the loader's
// only one: Next's `dynamic` transform records the `import()` it finds there.
// Nothing this module imports statically may reach `Temporal`, as
// scripts/check-entry-imports/README.md says.

function loading() {
  return (
    <main className="mx-auto max-w-xl p-8 text-center text-slate-600">Restoring this room…</main>
  );
}

const RoomViewChunk = dynamic(
  async () => {
    await loadTemporalPolyfill();
    return import('./r/[room]/_room-view/RoomView.root');
  },
  { ssr: false, loading },
);

/**
 * The room, once its chunk has loaded, showing that it's restoring the room while the chunk loads
 * and while the room suspends. The boundary is here, not in a route's `loading.tsx`, so the room's
 * page can call `notFound()` before anything streams, and a broken link answers 404.
 */
export function RoomViewRoot(props: ComponentProps<typeof RoomViewChunk>) {
  return (
    <Suspense fallback={loading()}>
      <RoomViewChunk {...props} />
    </Suspense>
  );
}
