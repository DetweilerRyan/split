import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';

import { roomIdSchema } from '@/domain/room/roomId';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { indexedDbName, restoreInTime } from './savedCopy';

const mocks = vi.hoisted(() => ({ IndexeddbPersistence: vi.fn() }));

vi.mock('y-indexeddb', () => ({ IndexeddbPersistence: mocks.IndexeddbPersistence }));

const roomId = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001');
const database = 'splitsmart-p2p-urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000001';

/** A saved copy whose database opens and whose restore ends when the test says, or never. */
function fakeSavedCopy(opens: Promise<unknown> = Promise.resolve()) {
  const restore = Promise.withResolvers<undefined>();
  const destroy = vi.fn<() => Promise<void>>(async () => Promise.resolve());
  mocks.IndexeddbPersistence.mockImplementation(function () {
    return { _db: opens, whenSynced: restore.promise, destroy };
  });
  return { restores: restore.resolve, destroy };
}

describe("a phone's saved copy of a room", () => {
  beforeEach(() => {
    mocks.IndexeddbPersistence.mockReset();
  });

  it("is kept in a database named for the room's id", () => {
    expect(indexedDbName(roomId)).toBe(database);
  });

  it('is restored into the document given, and stops being timed once it is', async () => {
    const { restores, destroy } = fakeSavedCopy();
    const scheduler = fakeScheduler();
    const doc = new Y.Doc();

    const restoring = restoreInTime(roomId, doc, 30_000, scheduler);
    expect(mocks.IndexeddbPersistence).toHaveBeenCalledExactlyOnceWith(database, doc);
    expect(scheduler.pending()).toBe(1);
    restores(undefined);
    await restoring;

    expect(scheduler.pending()).toBe(0);
    expect(destroy).not.toHaveBeenCalled();
  });

  it("rejects, naming the database and why, when it can't be opened, and stops the copy", async () => {
    const refused = new Error('The user denied permission to access the database.');
    const { destroy } = fakeSavedCopy(Promise.reject(refused));
    const scheduler = fakeScheduler();

    const failure = await restoreInTime(roomId, new Y.Doc(), 30_000, scheduler).catch(
      (error: unknown) => error,
    );

    expect(failure).toMatchObject({
      message: `Could not open the room's IndexedDB database "${database}".`,
      cause: refused,
    });
    expect(destroy).toHaveBeenCalledOnce();
    expect(scheduler.pending()).toBe(0);
  });

  it('rejects once it has taken as long as it may, and no sooner, and stops the copy', async () => {
    const { destroy } = fakeSavedCopy();
    const scheduler = fakeScheduler();
    const settled = vi.fn<(outcome: unknown) => void>();
    void restoreInTime(roomId, new Y.Doc(), 30_000, scheduler).then(settled, settled);

    scheduler.advance(29_999);
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    scheduler.advance(1);
    await vi.waitFor(() => {
      expect(settled).toHaveBeenCalledOnce();
    });

    expect(settled.mock.calls[0]?.[0]).toMatchObject({
      message: `The room's IndexedDB database "${database}" didn't restore within "30000" ms.`,
    });
    expect(destroy).toHaveBeenCalledOnce();
  });
});
