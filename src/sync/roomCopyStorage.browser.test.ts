import { describe, expect, it, vi } from 'vitest';

import { createParticipantId } from '@/domain/receipt/roomSnapshot';
import { createRoomId } from '@/domain/room/roomId';
import { editRoom } from '@/domain/room/sharedRoom';
import {
  type SharedCopy,
  type Stored,
  emptyCopy,
  loadCopy,
  shared,
  storable,
} from '@/utils/shared-document/sharedDocument';

import { createRoomCopyStorage } from './roomCopyStorage';
import type { RoomCopyStorage } from './roomCopyStore';

function newRoomId() {
  return createRoomId(() => crypto.randomUUID());
}

function newStorage() {
  return createRoomCopyStorage(indexedDB, `copies-${crypto.randomUUID()}`);
}

/** A copy with one person in it, as storage takes one. */
function copyWith(name: string): Stored<SharedCopy> {
  const person = createParticipantId(() => crypto.randomUUID());
  return storable(editRoom(emptyCopy(), 'phone-a', { kind: 'addPerson', person, name })!);
}

/** What's stored for the room, read without changing it. */
async function storedIn(storage: RoomCopyStorage, roomId: ReturnType<typeof newRoomId>) {
  const read: unknown[] = [];
  await storage.update(roomId, (stored) => {
    read.push(stored);
    return null;
  });
  return read;
}

describe('createRoomCopyStorage', () => {
  it("keeps each room's copy apart, and has nothing for a room it never stored", async () => {
    const storage = newStorage();
    const [first, second, third] = [newRoomId(), newRoomId(), newRoomId()];
    const [ana, bob] = [copyWith('Ana'), copyWith('Bob')];
    await storage.update(first, () => ana);
    await storage.update(second, () => bob);
    expect(await storedIn(storage, first)).toEqual([ana]);
    expect(await storedIn(storage, second)).toEqual([bob]);
    expect(await storedIn(storage, third)).toEqual([undefined]);
  });

  it('stores a date and a time, and gives back what loads as the same ones', async () => {
    const storage = newStorage();
    const roomId = newRoomId();
    const dated = shared.record({ on: shared.plainDate(), at: shared.unknown() });
    const values = {
      on: Temporal.PlainDate.from('2026-12-19'),
      at: { time: Temporal.PlainTime.from('20:15') },
    };
    const first = dated.on(emptyCopy(), 'phone-a').on.set(values.on)!;
    const copy = dated.on(first, 'phone-a').at.set(values.at)!;
    await storage.update(roomId, () => storable(copy));
    const [stored] = await storedIn(storage, roomId);

    expect(dated.read(loadCopy(stored)!)).toStrictEqual(values);
  });

  it('gives each of two updates made at once what the other stored', async () => {
    const storage = newStorage();
    const roomId = newRoomId();
    const [ana, bob] = [copyWith('Ana'), copyWith('Bob')];
    const read: unknown[] = [];
    await Promise.all(
      [ana, bob].map((copy) =>
        storage.update(roomId, (stored) => {
          read.push(stored);
          return copy;
        }),
      ),
    );
    expect(read).toEqual([undefined, ana]);
    expect(await storedIn(storage, roomId)).toEqual([bob]);
  });

  it('keeps what was stored, and fails, when a change throws', async () => {
    const storage = newStorage();
    const roomId = newRoomId();
    const ana = copyWith('Ana');
    await storage.update(roomId, () => ana);
    // The browser reports an error a listener throws as the window's own, as well as aborting.
    const uncaught = vi.fn((event: Readonly<Pick<ErrorEvent, 'preventDefault'>>) =>
      event.preventDefault(),
    );
    window.addEventListener('error', uncaught, { once: true });
    const failing = storage.update(roomId, () => {
      throw new Error('The change failed.');
    });
    await expect(failing).rejects.toThrow(`IndexedDB couldn't store "${roomId}".`);
    expect(uncaught).toHaveBeenCalledOnce();
    expect(await storedIn(storage, roomId)).toEqual([ana]);
  });
});
