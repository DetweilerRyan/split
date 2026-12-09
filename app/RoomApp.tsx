'use client';

import dynamic from 'next/dynamic';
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

// The home page and the old-link page render on the server; these add only what needs the browser.
export const OldLinkRedirect = dynamic(
  async () => {
    await loadTemporalPolyfill();
    return import('./_home-page/OldLinkRedirect');
  },
  { ssr: false },
);
// Shows the MCP server's path until the browser knows the site's origin.
export const McpServerAddress = dynamic(
  async () => {
    await loadTemporalPolyfill();
    return import('./_home-page/McpServerAddress');
  },
  { ssr: false, loading: () => <>/api/mcp</> },
);
export const ForgetOldLink = dynamic(
  async () => {
    await loadTemporalPolyfill();
    return import('./ingest/_old-link-page/ForgetOldLink');
  },
  { ssr: false },
);
export const RoomViewRoot = dynamic(
  async () => {
    await loadTemporalPolyfill();
    return import('./r/[room]/_room-view/RoomView.root');
  },
  { ssr: false, loading },
);
