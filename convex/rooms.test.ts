// @vitest-environment edge-runtime
import { makeFunctionReference } from 'convex/server';
import { describe, expect, it } from 'vitest';

import { type RoomId, createRoomId } from '@/domain/room/roomId';
import { type RoomEdit, editRoom, showRoom } from '@/domain/room/sharedRoom';
import { sharedRoomIds } from '@/domain/room/sharedRoomIds';
import {
  type SharedCopy,
  type Version,
  compact,
  emptyCopy,
  messageFor,
  receive,
  versionOf,
} from '@/utils/sharedDocument';

import { testBackend } from './schema.testing';

type Room = { readonly roomId: string };

const version = makeFunctionReference<'query', Room, string>('rooms:version');
const message = makeFunctionReference<'query', Room & { readonly theirs: string }, string>(
  'rooms:message',
);
const take = makeFunctionReference<'mutation', Room & { readonly message: string }, null>(
  'rooms:take',
);

const ids = sharedRoomIds((count) => crypto.getRandomValues(new Uint8Array(count)));

function newRoomId() {
  return createRoomId(() => crypto.randomUUID());
}

function join(name: string): RoomEdit {
  return { kind: 'addPerson', person: ids.person(), name };
}

/** `start` after `phone` adds a person of each name. */
function copyWith(phone: string, names: readonly string[], start = emptyCopy()): SharedCopy {
  return names.reduce((copy, name) => editRoom(copy, phone, join(name))!, start);
}

/** A backend, and how a browser with a pass for a room calls it. */
function backendWith() {
  const backend = testBackend();
  /** A browser's calls to `roomId`. Each call of `browser` is another browser, with its own pass. */
  function browser(roomId: RoomId) {
    const server = backend.as(roomId);
    return {
      /** Sends what a copy at version `theirs` lacks of `copy`. */
      send: async (copy: SharedCopy, theirs: Version = {}) =>
        server.mutation(take, { roomId, message: JSON.stringify(messageFor(copy, theirs)) }),
      take: async (text: string) => server.mutation(take, { roomId, message: text }),
      /** Everything the server sends a copy at version `theirs`. */
      async sent(theirs: Version = {}): Promise<unknown> {
        const text = await server.query(message, { roomId, theirs: JSON.stringify(theirs) });
        return JSON.parse(text);
      },
      async version(): Promise<unknown> {
        return JSON.parse(await server.query(version, { roomId }));
      },
    };
  }
  return { ...backend, browser };
}

describe("the server's copy of a room", () => {
  it('holds what phones send it, and says which changes it has', async () => {
    const server = backendWith().browser(newRoomId());
    expect(await server.version()).toEqual({});

    const copy = copyWith('b', ['Cleo'], copyWith('a', ['Ana', 'Bob']));
    await server.send(copy);
    expect(await server.version()).toEqual(versionOf(copy));
    expect(showRoom(receive(emptyCopy(), await server.sent()))).toEqual(showRoom(copy));
  });

  it('keeps each room apart', async () => {
    const { browser } = backendWith();
    const [server, other] = [browser(newRoomId()), browser(newRoomId())];
    await server.send(copyWith('a', ['Ana']));
    expect(await other.sent()).toEqual({ kind: 'changes', changes: [] });
  });

  it('sends only the changes a copy lacks, however often it was sent them', async () => {
    const server = backendWith().browser(newRoomId());
    const copy = copyWith('b', ['Cleo'], copyWith('a', ['Ana', 'Bob']));
    await server.send(copy);
    await server.send(copy);

    expect(await server.sent()).toEqual(messageFor(copy, {}));
    expect(await server.sent({ a: 1, b: 1 })).toEqual({ kind: 'changes', changes: [copy.log[1]] });
  });

  it('sends a copy more than 500 changes behind the whole room', async () => {
    const server = backendWith().browser(newRoomId());
    const person = ids.person();
    let copy = editRoom(emptyCopy(), 'a', { kind: 'addPerson', person, name: 'Ana' })!;
    for (let made = 1; made < 501; made++) {
      copy = editRoom(copy, 'a', { kind: 'renamePerson', person, name: `Ana ${String(made)}` })!;
    }
    await server.send(copy);

    expect(await server.sent()).toEqual({ kind: 'whole', state: copy.state });
    expect(await server.sent({ a: 1 })).toEqual({ kind: 'changes', changes: copy.log.slice(1) });
  });
});

describe('what the server takes from a phone', () => {
  it('takes no whole state, and still takes its changes one by one', async () => {
    const server = backendWith().browser(newRoomId());
    const first = copyWith('a', ['Ana']);
    await server.send(first);
    // A whole state can't be checked against the changes it counts, so only the server sends one.
    await server.send(compact(copyWith('a', ['Bob'], first)));
    expect(await server.sent()).toEqual({ kind: 'changes', changes: first.log });

    const later = copyWith('b', ['Cleo'], first);
    await server.send(later, versionOf(first));
    expect(await server.sent(versionOf(first))).toEqual({
      kind: 'changes',
      changes: later.log.slice(first.log.length),
    });
  });

  it('takes no change under a phone id that another browser first sent a change under', async () => {
    const { browser } = backendWith();
    const roomId = newRoomId();
    const [mine, theirs] = [browser(roomId), browser(roomId)];
    const first = copyWith('a', ['Ana']);
    await mine.send(first);
    // Another browser sends the phone's next change, forged, beside one under an id of its own.
    const forged = copyWith('z', ['Zed'], copyWith('a', ['Mallory'], first));
    await theirs.send(forged, versionOf(first));
    expect(await mine.sent()).toEqual({ kind: 'changes', changes: [first.log[0], forged.log[2]] });

    // The phone's own next change is the one every copy gets.
    const next = copyWith('a', ['Bob'], first);
    await mine.send(next, versionOf(first));
    expect(await theirs.sent({ a: 1, z: 1 })).toEqual({ kind: 'changes', changes: [next.log[1]] });
  });

  it('takes nothing from a message that names over 100 phones, and doesn’t fail', async () => {
    const server = backendWith().browser(newRoomId());
    function changesBy(phones: number) {
      const changes = Array.from({ length: phones }, (_, n) => ({
        at: { phone: `p${String(n)}`, seq: 1 },
        saw: {},
        writes: [{ kind: 'setValues', values: { title: n } }],
      }));
      return JSON.stringify({ kind: 'changes', changes });
    }
    await server.take(changesBy(101));
    expect(await server.sent()).toEqual({ kind: 'changes', changes: [] });

    await server.take(changesBy(100));
    expect(await server.sent()).toMatchObject({ kind: 'changes', changes: { length: 100 } });
  });

  it('takes nothing from a message it cannot read, and keeps the room', async () => {
    const server = backendWith().browser(newRoomId());
    const copy = copyWith('a', ['Ana']);
    await server.send(copy);
    for (const broken of ['', '{"kind":', 'null', '{"kind":"whole","state":{"format":999}}']) {
      await server.take(broken);
    }
    expect(showRoom(receive(emptyCopy(), await server.sent()))).toEqual(showRoom(copy));
  });

  it("refuses a room id that isn't one", async () => {
    const notARoom = 'lunch' as RoomId;
    const server = backendWith().browser(notARoom);
    await expect(server.take('{}')).rejects.toThrow(/"lunch" isn't a room's id\./);
  });

  it('says so when it can’t read the room it stored', async () => {
    const backend = testBackend();
    const roomId = newRoomId();
    await backend.asNobody.run(async (ctx) => {
      await ctx.db.insert('rooms', { roomId, state: '{"format":999}', compacted: '{}' });
    });
    await expect(backend.as(roomId).query(version, { roomId })).rejects.toThrow(
      /This deploy can't read the stored room/,
    );
  });
});

describe('a caller without a pass for the room', () => {
  it.each([
    ['no pass', (roomId: RoomId) => ({ roomId, server: testBackend().asNobody })],
    [
      'a pass for another room',
      (roomId: RoomId) => ({ roomId, server: testBackend().as(newRoomId()) }),
    ],
  ])('is refused by each function, with %s', async (_what, calling) => {
    const { roomId, server } = calling(newRoomId());

    await expect(server.query(version, { roomId })).rejects.toThrow(/has no pass for the room/);
    await expect(server.query(message, { roomId, theirs: '{}' })).rejects.toThrow(/no pass/);
    await expect(server.mutation(take, { roomId, message: '{}' })).rejects.toThrow(/no pass/);
  });
});
