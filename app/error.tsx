'use client';

/**
 * What every page shows when it fails to load, such as when the `Temporal` polyfill or an app
 * chunk can't download. It names no technical cause, since the person can only check their
 * connection and refresh. Next.js logs the error itself.
 */
export default function AppError() {
  return (
    <main className="mx-auto max-w-xl p-8 text-center">
      <p className="font-medium text-rose-700">SplitSmart couldn&apos;t finish loading.</p>
      <p className="mt-2 text-sm text-slate-600">Check your connection, then refresh the page.</p>
    </main>
  );
}
