import { describe, expect, inject, it, onTestFinished, vi } from 'vitest';

import { zeroAmount } from '@/domain/money/amount';
import { createParticipantId, itemIdSchema } from '@/domain/receipt/roomSnapshot';
import { type RoomId, createRoomId } from '@/domain/room/roomId';
import { type RoomEdit, editRoom, showRoom } from '@/domain/room/sharedRoom';
import {
  type SharedCopy,
  type Version,
  compact,
  emptyCopy,
  messageFor,
  receive,
  versionOf,
} from '@/utils/sharedDocument';

import { connectToConvex } from './convexRoomServer';
import { type RoomCopyStorage, openRoomCopy } from './roomCopyStore';

function connect() {
  const server = connectToConvex(inject('convexUrl'));
  onTestFinished(() => server.close());
  return server;
}
type Server = ReturnType<typeof connect>;

function newRoomId() {
  return createRoomId(() => crypto.randomUUID());
}

function join(name: string): RoomEdit {
  return { kind: 'addPerson', person: createParticipantId(() => crypto.randomUUID()), name };
}

function copyWith(phone: string, names: readonly string[], start = emptyCopy()): SharedCopy {
  return names.reduce((copy, name) => editRoom(copy, phone, join(name))!, start);
}

/** Everything the server sends a copy at version `theirs`. */
async function sent(server: Server, roomId: RoomId, theirs: Version = {}) {
  const message: unknown = JSON.parse(await server.messageFor(roomId, JSON.stringify(theirs)));
  return message;
}

/** A phone with a connection and a storage of its own. */
async function openPhone(roomId: RoomId) {
  let stored: unknown;
  const storage: RoomCopyStorage = {
    update: async (_roomId, change) => {
      stored = change(stored) ?? stored;
      return Promise.resolve();
    },
  };
  const onError = vi.fn<(error: unknown) => void>();
  const store = await openRoomCopy(roomId, {
    server: connect(),
    storage,
    newPhoneId: () => crypto.randomUUID(),
    onError,
  });
  onTestFinished(async () => {
    await store.close();
    expect(onError).not.toHaveBeenCalled();
  });
  return store;
}

describe('connectToConvex', () => {
  it('brings phones that change a room at once to the same room', async () => {
    const roomId = newRoomId();
    const phones = await Promise.all([1, 2, 3].map(() => openPhone(roomId)));
    // A name with every kind of character JSON or Convex could mangle, and an item id Convex
    // wouldn't take as a field's name.
    const names = ['Ana', 'Zoë "Z" \\ 🍟', 'Cleo'];
    const item = itemIdSchema.parse('$frites — 2×\u0000');
    phones.forEach((phone, index) => phone.edit(join(names[index]!)));
    phones[0]!.edit({
      kind: 'addItem',
      item,
      fields: { name: 'Frites', en: 'Fries', eur: zeroAmount },
    });
    await vi.waitFor(
      () => {
        const states = phones.map((phone) => phone.state());
        expect(states.map(({ synced }) => synced)).toEqual([true, true, true]);
        expect(states[0]!.room.participants.map(({ name }) => name).toSorted()).toEqual(
          names.toSorted(),
        );
        expect(states[0]!.room.items.map(({ id }) => id)).toEqual([item]);
        expect(states[1]).toEqual(states[0]);
        expect(states[2]).toEqual(states[0]);
      },
      { timeout: 5_000 },
    );
  });

  it('keeps each room apart', async () => {
    const server = connect();
    const [roomId, other] = [newRoomId(), newRoomId()];
    await server.take(roomId, JSON.stringify(messageFor(copyWith('a', ['Ana']), {})));
    expect(await sent(server, other)).toEqual({ kind: 'changes', changes: [] });
  });

  it('sends only the changes a copy lacks, however often it was sent them', async () => {
    const server = connect();
    const roomId = newRoomId();
    const copy = copyWith('b', ['Cleo'], copyWith('a', ['Ana', 'Bob']));
    const message = JSON.stringify(messageFor(copy, {}));
    await Promise.all([server.take(roomId, message), server.take(roomId, message)]);
    expect(await sent(server, roomId)).toEqual(messageFor(copy, {}));
    expect(await sent(server, roomId, { a: 1, b: 1 })).toEqual({
      kind: 'changes',
      changes: [copy.log[1]],
    });
  });

  it('takes a whole room over changes it held, and sends it whole from then on', async () => {
    const server = connect();
    const roomId = newRoomId();
    const first = copyWith('a', ['Ana']);
    await server.take(roomId, JSON.stringify(messageFor(first, {})));
    const whole = compact(copyWith('a', ['Bob'], first));
    await server.take(roomId, JSON.stringify(messageFor(whole, {})));
    const later = copyWith('b', ['Cleo'], whole);
    await server.take(roomId, JSON.stringify(messageFor(later, versionOf(whole))));
    expect(await sent(server, roomId)).toEqual({ kind: 'whole', state: later.state });
    expect(await sent(server, roomId, versionOf(whole))).toEqual({
      kind: 'changes',
      changes: later.log,
    });
  });

  it('sends a copy more than 500 changes behind the whole room', async () => {
    const server = connect();
    const roomId = newRoomId();
    const person = createParticipantId(() => crypto.randomUUID());
    let copy = editRoom(emptyCopy(), 'a', { kind: 'addPerson', person, name: 'Ana' })!;
    for (let made = 1; made < 501; made++) {
      copy = editRoom(copy, 'a', { kind: 'renamePerson', person, name: `Ana ${String(made)}` })!;
    }
    await server.take(roomId, JSON.stringify(messageFor(copy, {})));
    expect(await sent(server, roomId)).toEqual({ kind: 'whole', state: copy.state });
    expect(await sent(server, roomId, { a: 1 })).toEqual({
      kind: 'changes',
      changes: copy.log.slice(1),
    });
  });

  it('takes nothing from a message it cannot read, and keeps the room', async () => {
    const server = connect();
    const roomId = newRoomId();
    const copy = copyWith('a', ['Ana']);
    await server.take(roomId, JSON.stringify(messageFor(copy, {})));
    for (const broken of ['', '{"kind":', 'null', '{"kind":"whole","state":{"format":999}}']) {
      await server.take(roomId, broken);
    }
    const held = receive(emptyCopy(), await sent(server, roomId));
    expect(showRoom(held)).toEqual(showRoom(copy));
  });

  it("refuses a room id that isn't one", async () => {
    const server = connect();
    const notARoom = 'lunch' as RoomId;
    await expect(server.take(notARoom, '{}')).rejects.toThrow(/"lunch" isn't a room's id\./);
  });
});
