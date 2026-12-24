import { IndexeddbPersistence } from 'y-indexeddb';
import type * as Y from 'yjs';

import type { RoomId } from '@/domain/room/roomId';
import type { Scheduler } from '@/utils/scheduler';

// The copy of a room's document that a phone keeps in IndexedDB, so the room opens without the
// server, and edits made offline wait there.

/** The IndexedDB database a room's document is persisted in. */
export type IndexedDbName = `splitsmart-p2p-${RoomId}`;

export function indexedDbName(roomId: RoomId): IndexedDbName {
  return `splitsmart-p2p-${roomId}` as const;
}

/**
 * Waits for `persistence` to restore the room's document. It rejects if the database can't be
 * opened, such as in a private window that refuses IndexedDB: y-indexeddb's `whenSynced` only ever
 * resolves, so a failure to open would otherwise leave the room loading for good. lib0's `openDB`
 * rejects with an `Error` whose message is the browser's error, which becomes the cause.
 */
async function restored(
  persistence: Readonly<Pick<IndexeddbPersistence, '_db' | 'whenSynced'>>,
  name: IndexedDbName,
) {
  try {
    await persistence._db;
  } catch (cause) {
    throw new Error(`Could not open the room's IndexedDB database "${name}".`, { cause });
  }
  await persistence.whenSynced;
}

/**
 * Restores the room's document from its IndexedDB database. It rejects if that fails, or takes
 * longer than `withinMs`, such as when another tab blocks the database or a transaction never
 * finishes. Then it stops the persistence, so the database closes if it opens later.
 */
export async function restoreInTime(
  roomId: RoomId,
  doc: Y.Doc,
  withinMs: number,
  scheduler: Pick<Scheduler, 'after'>,
) {
  const name = indexedDbName(roomId);
  const persistence = new IndexeddbPersistence(name, doc);
  let stopTimer: (() => void) | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    stopTimer = scheduler.after(withinMs, () => {
      reject(
        new Error(
          `The room's IndexedDB database "${name}" didn't restore within "${String(withinMs)}" ms.`,
        ),
      );
    });
  });
  try {
    await Promise.race([restored(persistence, name), late]);
  } catch (error) {
    // Destroyed here rather than with the doc, so its promise is one we hold. It rejects only with
    // the database's own failure: thrown on below as the cause, or, after a timeout, reported by the
    // unhandled rejection y-indexeddb's constructor leaves on the same promise, which nothing can
    // catch. A second report would say nothing new.
    persistence.destroy().catch(() => {});
    throw error;
  } finally {
    stopTimer?.();
  }
}
