'use client';

import { useEffect } from 'react';

/** Where the error screen logs a server error's digest, such as the browser's console. */
export type DigestLog = { readonly error: (message: string) => void };

/**
 * Logs the digest of an error the server threw, which Next.js gives the browser's copy in place of
 * its message. The server's log line for the error carries the same digest, so a debugger can find
 * it. An error the browser threw has none, and logs nothing here.
 */
function useLoggedDigest(error: unknown, log: DigestLog): void {
  useEffect(() => {
    if (error instanceof Error && 'digest' in error && typeof error.digest === 'string') {
      log.error(`The server failed. Its log line for this error has the digest "${error.digest}".`);
    }
  }, [error, log]);
}

/**
 * What every page shows when it fails to load, such as when the `Temporal` polyfill or an app
 * chunk can't download. It names no technical cause, since the person can only check their
 * connection and refresh. Next.js logs the error itself; this adds the digest of a server error to
 * `log`.
 */
export function AppErrorScreen({
  error,
  log,
}: {
  readonly error: unknown;
  readonly log: DigestLog;
}) {
  useLoggedDigest(error, log);
  return (
    <main className="mx-auto max-w-xl p-8 text-center">
      <p className="font-medium text-rose-700">SplitSmart couldn&apos;t finish loading.</p>
      <p className="mt-2 text-sm text-slate-600">Check your connection, then refresh the page.</p>
    </main>
  );
}

/** The error screen Next.js renders, logging to the browser's console. */
export default function AppError({ error }: { readonly error: unknown }) {
  return <AppErrorScreen error={error} log={console} />;
}
