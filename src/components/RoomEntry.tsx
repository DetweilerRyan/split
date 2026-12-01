'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  INGEST_PATH,
  parseIngestUrl,
  parseRoomHash,
  pendingSeedKey,
  seedJson,
} from '../sync/seedCodec';
import { roomPath } from '../domain/room/roomPath';
import { createRoomId, type RoomId } from '../domain/room/roomId';
import type { ReceiptSeed } from '../domain/receipt/receiptSeed';

function stashSeed(roomId: RoomId, seed: ReceiptSeed | null) {
  if (seed === null) return;
  try {
    window.sessionStorage.setItem(pendingSeedKey(roomId), seedJson(seed));
  } catch {}
}

/**
 * The room an old room link opens, a new one when it names none, with the seed it carries; or why
 * its seed was refused.
 */
function legacyEntry(
  hash: string,
): { readonly roomId: RoomId; readonly seed: ReceiptSeed | null } | { readonly error: string } {
  const legacy = parseRoomHash(hash);
  if ('error' in legacy) return legacy;
  return { roomId: legacy.roomId ?? createRoomId(), seed: legacy.seed };
}

export default function RoomEntry({ mode = 'root' }: { readonly mode?: 'root' | 'ingest' }) {
  const router = useRouter();
  const [error, setError] = useState('');

  useEffect(() => {
    const ingest = parseIngestUrl(window.location.href);
    // Old ingest links pointed at the root; forward them to the explicit path.
    if (mode === 'root' && ingest !== null) {
      router.replace(`${INGEST_PATH}${window.location.search}${window.location.hash}`);
      return;
    }
    if (mode === 'ingest' && ingest === null) {
      // The link is read from window.location, which exists only in the browser, not during render.
      // oxlint-disable-next-line react/set-state-in-effect
      setError('This page needs an ingest link containing receipt data.');
      return;
    }
    const entry = ingest ?? legacyEntry(window.location.hash);
    if ('error' in entry) {
      setError(entry.error);
      return;
    }
    stashSeed(entry.roomId, entry.seed);
    router.replace(roomPath(entry.roomId));
  }, [router, mode]);

  if (error !== '') {
    return <main className="mx-auto max-w-xl p-8 text-center text-rose-700">{error}</main>;
  }
  return (
    <main className="mx-auto max-w-xl p-8 text-center text-slate-600">Preparing your receipt…</main>
  );
}
